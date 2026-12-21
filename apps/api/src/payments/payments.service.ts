import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { sha256Hex } from '../common/crypto/hash.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Booking, Payment, PaymentProviderCode, Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { PaymentProviderRegistry } from '../integrations/payment-provider.registry.js';
import { CommissionsService } from '../commissions/commissions.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import {
  parsePositiveMinorUnits,
  serializeMinorUnits,
  subtractMinorUnits,
} from '../money/money.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { BOOKINGS_SERVICE } from '../bookings/bookings.tokens.js';
import type { BookingsService } from '../bookings/bookings.service.js';
import type { CheckoutDto } from './dto/checkout.dto.js';
import type { ListPaymentsQueryDto } from './dto/list-payments-query.dto.js';
import type { PaymentCallbackDto } from './dto/payment-callback.dto.js';
import type { RefundPaymentDto } from './dto/refund.dto.js';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: PaymentProviderRegistry,
    private readonly subscriptions: SubscriptionsService,
    private readonly ledger: LedgerService,
    private readonly commissions: CommissionsService,
    private readonly audit: AuditService,
    @Inject(BOOKINGS_SERVICE)
    private readonly bookings: BookingsService,
  ) {}

  async checkout(user: AuthenticatedUser, dto: CheckoutDto) {
    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existing) {
      if (existing.payerUserId !== user.id) {
        throw new ConflictException('Idempotency key is already in use');
      }
      return this.serialize(existing);
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: { id: dto.subscriptionId },
      include: { plan: true },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription was not found');
    }
    await this.subscriptions.requireSubscriptionAccess(user, subscription, true);

    const targetPlan = dto.targetPlanId
      ? await this.prisma.plan.findUnique({ where: { id: dto.targetPlanId } })
      : subscription.plan;
    if (!targetPlan || targetPlan.status !== 'ACTIVE') {
      throw new NotFoundException('Plan was not found');
    }
    if (targetPlan.priceMinorUnits <= 0n) {
      throw new BadRequestException('Free plans do not require checkout');
    }

    const providerRow = await this.prisma.paymentProvider.findUnique({
      where: { code: dto.providerCode },
    });
    if (!providerRow || providerRow.status !== 'ACTIVE') {
      throw new BadRequestException('Payment provider is not available');
    }

    const adapter = this.providers.get(dto.providerCode);
    const payment = await this.prisma.payment.create({
      data: {
        providerId: providerRow.id,
        payerUserId: user.id,
        purpose: 'SUBSCRIPTION',
        subscriptionId: subscription.id,
        amountMinorUnits: targetPlan.priceMinorUnits,
        currency: targetPlan.currency,
        status: 'REQUIRES_ACTION',
        idempotencyKey: dto.idempotencyKey,
        ...(subscription.organizationId ? { organizationId: subscription.organizationId } : {}),
      },
    });

    const checkout = await adapter.createCheckout({
      paymentId: payment.id,
      amountMinorUnits: payment.amountMinorUnits,
      currency: payment.currency,
      idempotencyKey: payment.idempotencyKey,
      description: `Subscription ${subscription.id}`,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.payment.update({
        where: { id: payment.id },
        data: {
          providerCheckoutId: checkout.providerReference,
          checkoutUrl: checkout.redirectUrl,
        },
      });
      await tx.paymentTransaction.create({
        data: {
          paymentId: saved.id,
          providerId: providerRow.id,
          type: 'CHECKOUT_CREATED',
          status: 'REQUIRES_ACTION',
          amountMinorUnits: saved.amountMinorUnits,
          currency: saved.currency,
          idempotencyKey: `checkout:${saved.id}`,
        },
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'PAYMENT_CHECKOUT_CREATED',
          resourceType: 'payment',
          resourceId: saved.id,
          ...(saved.organizationId ? { organizationId: saved.organizationId } : {}),
          metadata: {
            providerCode: dto.providerCode,
            ...(dto.targetPlanId ? { targetPlanId: dto.targetPlanId } : {}),
          },
        },
        tx,
      );
      return saved;
    });

    return this.serialize(updated);
  }

  async checkoutBooking(
    user: AuthenticatedUser,
    booking: Booking,
    providerCode: 'MOCK_IR' | 'MOCK_INTL',
    idempotencyKey: string,
  ) {
    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      if (existing.payerUserId !== user.id) {
        throw new ConflictException('Idempotency key is already in use');
      }
      return this.serialize(existing);
    }

    const existingBookingPayment = await this.prisma.payment.findUnique({
      where: { bookingId: booking.id },
    });
    if (existingBookingPayment) {
      return this.serialize(existingBookingPayment);
    }

    const providerRow = await this.prisma.paymentProvider.findUnique({
      where: { code: providerCode },
    });
    if (!providerRow || providerRow.status !== 'ACTIVE') {
      throw new BadRequestException('Payment provider is not available');
    }

    const leaderUserId = await this.bookings.resolveLeaderUserId(booking.id);
    const adapter = this.providers.get(providerCode);
    const payment = await this.prisma.payment.create({
      data: {
        providerId: providerRow.id,
        payerUserId: user.id,
        purpose: 'TOUR_BOOKING',
        bookingId: booking.id,
        leaderUserId,
        amountMinorUnits: booking.amountMinorUnits,
        currency: booking.currency,
        status: 'REQUIRES_ACTION',
        idempotencyKey,
      },
    });

    const checkout = await adapter.createCheckout({
      paymentId: payment.id,
      amountMinorUnits: payment.amountMinorUnits,
      currency: payment.currency,
      idempotencyKey: payment.idempotencyKey,
      description: `Tour booking ${booking.id}`,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.payment.update({
        where: { id: payment.id },
        data: {
          providerCheckoutId: checkout.providerReference,
          checkoutUrl: checkout.redirectUrl,
        },
      });
      await tx.paymentTransaction.create({
        data: {
          paymentId: saved.id,
          providerId: providerRow.id,
          type: 'CHECKOUT_CREATED',
          status: 'REQUIRES_ACTION',
          amountMinorUnits: saved.amountMinorUnits,
          currency: saved.currency,
          idempotencyKey: `checkout:${saved.id}`,
        },
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'PAYMENT_CHECKOUT_CREATED',
          resourceType: 'payment',
          resourceId: saved.id,
          metadata: { providerCode, bookingId: booking.id },
        },
        tx,
      );
      return saved;
    });

    return this.serialize(updated);
  }

  async handleCallback(providerCode: PaymentProviderCode, dto: PaymentCallbackDto) {
    const adapter = this.providers.get(providerCode);
    let verified;
    try {
      verified = adapter.verifyCallback(dto);
    } catch {
      throw new UnauthorizedException('Payment callback signature is invalid');
    }

    const payment = await this.prisma.payment.findUnique({
      where: { providerCheckoutId: verified.providerReference },
      include: { provider: true, subscription: { include: { plan: true } }, booking: true },
    });
    if (!payment || payment.provider.code !== providerCode) {
      throw new NotFoundException('Payment was not found');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${payment.id}::uuid FOR UPDATE`;
      const locked = await tx.payment.findUniqueOrThrow({
        where: { id: payment.id },
        include: { subscription: { include: { plan: true } } },
      });

      const callbackKey = `callback:${providerCode}:${verified.providerTransactionId}`;
      const existingTx = await tx.paymentTransaction.findUnique({
        where: { idempotencyKey: callbackKey },
      });
      if (existingTx || locked.status === 'SUCCEEDED' || locked.status === 'REFUNDED') {
        return this.serialize(locked);
      }

      if (
        verified.amountMinorUnits !== locked.amountMinorUnits ||
        verified.currency !== locked.currency
      ) {
        throw new BadRequestException('Payment callback amount or currency does not match');
      }

      await tx.paymentTransaction.create({
        data: {
          paymentId: locked.id,
          providerId: locked.providerId,
          providerTransactionId: verified.providerTransactionId,
          type: 'CALLBACK_RECEIVED',
          status: verified.status === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED',
          amountMinorUnits: locked.amountMinorUnits,
          currency: locked.currency,
          payloadHash: sha256Hex(JSON.stringify(dto)),
          idempotencyKey: callbackKey,
        },
      });

      if (verified.status === 'FAILED') {
        const failed = await tx.payment.update({
          where: { id: locked.id },
          data: { status: 'FAILED' },
        });
        return this.serialize(failed);
      }

      const succeeded = await tx.payment.update({
        where: { id: locked.id },
        data: { status: 'SUCCEEDED' },
      });

      await tx.paymentTransaction.create({
        data: {
          paymentId: locked.id,
          providerId: locked.providerId,
          providerTransactionId: `${verified.providerTransactionId}:verify`,
          type: 'VERIFY_SUCCEEDED',
          status: 'SUCCEEDED',
          amountMinorUnits: locked.amountMinorUnits,
          currency: locked.currency,
          idempotencyKey: `verify:${locked.id}`,
        },
      });

      if (locked.purpose === 'SUBSCRIPTION' && locked.subscriptionId && locked.subscription) {
        await this.fulfillSubscriptionPayment(tx, locked, dto);
      }

      if (locked.purpose === 'TOUR_BOOKING') {
        await this.bookings.confirmPaidBooking(tx, succeeded);
        const leaderUserId =
          locked.leaderUserId ??
          (locked.bookingId ? await this.bookings.resolveLeaderUserId(locked.bookingId) : null);
        if (!leaderUserId) {
          throw new BadRequestException('Paid tour bookings require a tour leader for commission');
        }
        await this.commissions.captureExistingPayment(
          tx,
          succeeded,
          leaderUserId,
          locked.payerUserId,
        );
      } else {
        await this.postSubscriptionCapture(tx, succeeded);
      }

      await this.audit.record(
        {
          action: 'PAYMENT_CALLBACK_PROCESSED',
          resourceType: 'payment',
          resourceId: succeeded.id,
          ...(succeeded.organizationId ? { organizationId: succeeded.organizationId } : {}),
          metadata: { providerCode, status: 'SUCCEEDED' },
        },
        tx,
      );

      return this.serialize(succeeded);
    });
  }

  async refund(user: AuthenticatedUser, paymentId: string, dto: RefundPaymentDto) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { refunds: true, provider: true },
    });
    if (!payment) {
      throw new NotFoundException('Payment was not found');
    }
    if (payment.payerUserId !== user.id && !user.roles.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException('You do not have access to this payment');
    }
    if (payment.status !== 'SUCCEEDED' && payment.status !== 'PARTIALLY_REFUNDED') {
      throw new ConflictException('Only captured payments can be refunded');
    }

    const existing = await this.prisma.refund.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existing) {
      return this.serializeRefund(existing);
    }

    const amount = parsePositiveMinorUnits(dto.amountMinorUnits);
    const refunded = payment.refunds
      .filter((refund) => refund.status === 'SUCCEEDED')
      .reduce((sum, refund) => sum + refund.amountMinorUnits, 0n);
    if (amount > payment.amountMinorUnits - refunded) {
      throw new BadRequestException('Refund amount exceeds the remaining captured amount');
    }

    const adapter = this.providers.get(payment.provider.code);
    const providerRefund = await adapter.refund({
      providerReference: payment.providerCheckoutId ?? payment.id,
      amountMinorUnits: amount,
      currency: payment.currency,
      idempotencyKey: dto.idempotencyKey,
    });

    const refund = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${payment.id}::uuid FOR UPDATE`;
      const created = await tx.refund.create({
        data: {
          paymentId: payment.id,
          amountMinorUnits: amount,
          currency: payment.currency,
          status: 'SUCCEEDED',
          idempotencyKey: dto.idempotencyKey,
          providerRefundId: providerRefund.providerRefundId,
          ...(dto.reason ? { reason: dto.reason } : {}),
        },
      });

      const remaining = subtractMinorUnits(payment.amountMinorUnits, refunded + amount);
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: remaining === 0n ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
      });

      if (payment.purpose === 'LEADER_EARNING' || payment.purpose === 'TOUR_BOOKING') {
        if (remaining !== 0n) {
          throw new BadRequestException(
            'Leader earning refunds must reverse the full captured amount',
          );
        }
        await this.commissions.reverseLeaderEarning(payment.id, tx);
      } else {
        const captureJournal = await tx.ledgerJournal.findUnique({
          where: { idempotencyKey: `payment-capture:${payment.id}` },
        });
        if (captureJournal && remaining === 0n) {
          await this.ledger.reverseJournal(
            captureJournal.id,
            `payment-refund:${created.id}`,
            `Refund ${created.id}`,
            tx,
            created.id,
          );
        } else {
          await this.ledger.postJournal(
            {
              currency: payment.currency,
              description: `Partial refund ${created.id}`,
              idempotencyKey: `payment-refund:${created.id}`,
              paymentId: payment.id,
              refundId: created.id,
              lines: [
                {
                  ...this.ledger.subscriptionRevenueAccount(payment.currency),
                  direction: 'DEBIT',
                  amountMinorUnits: amount,
                },
                {
                  ...this.ledger.cashAccount(payment.currency),
                  direction: 'CREDIT',
                  amountMinorUnits: amount,
                },
              ],
            },
            tx,
          );
        }
      }

      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'PAYMENT_REFUNDED',
          resourceType: 'refund',
          resourceId: created.id,
          metadata: { paymentId: payment.id, amountMinorUnits: serializeMinorUnits(amount) },
        },
        tx,
      );

      return created;
    });

    if (payment.purpose === 'TOUR_BOOKING') {
      await this.bookings.releaseAfterRefund(payment.id);
    }

    return this.serializeRefund(refund);
  }

  async getById(user: AuthenticatedUser, paymentId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) {
      throw new NotFoundException('Payment was not found');
    }
    if (payment.payerUserId !== user.id && !user.roles.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException('You do not have access to this payment');
    }
    return this.serialize(payment);
  }

  async listAdmin(query: ListPaymentsQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where = query.status ? { status: query.status } : {};
    const [total, items] = await this.prisma.$transaction([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serialize(item)),
      total,
      page,
      pageSize,
    );
  }

  serialize(payment: Payment) {
    return {
      id: payment.id,
      purpose: payment.purpose,
      status: payment.status,
      amountMinorUnits: serializeMinorUnits(payment.amountMinorUnits),
      currency: payment.currency,
      subscriptionId: payment.subscriptionId,
      bookingId: payment.bookingId,
      organizationId: payment.organizationId,
      checkoutUrl: payment.checkoutUrl,
      providerCheckoutId: payment.providerCheckoutId,
      createdAt: payment.createdAt.toISOString(),
      updatedAt: payment.updatedAt.toISOString(),
    };
  }

  private serializeRefund(refund: {
    id: string;
    paymentId: string;
    amountMinorUnits: bigint;
    currency: string;
    status: string;
    reason: string | null;
    createdAt: Date;
  }) {
    return {
      id: refund.id,
      paymentId: refund.paymentId,
      amountMinorUnits: serializeMinorUnits(refund.amountMinorUnits),
      currency: refund.currency,
      status: refund.status,
      reason: refund.reason,
      createdAt: refund.createdAt.toISOString(),
    };
  }

  private async fulfillSubscriptionPayment(
    tx: Prisma.TransactionClient,
    payment: Payment & {
      subscription: {
        id: string;
        status: string;
        planId: string;
        plan: { billingInterval: 'MONTHLY' | 'YEARLY' };
      } | null;
    },
    dto: PaymentCallbackDto,
  ) {
    if (!payment.subscriptionId || !payment.subscription) {
      return;
    }

    const checkoutAudit = await tx.auditLog.findFirst({
      where: {
        action: 'PAYMENT_CHECKOUT_CREATED',
        resourceId: payment.id,
      },
    });
    const metadata = checkoutAudit?.metadata;
    const targetPlanId =
      metadata &&
      typeof metadata === 'object' &&
      !Array.isArray(metadata) &&
      'targetPlanId' in metadata
        ? String(metadata.targetPlanId)
        : undefined;

    const action =
      payment.subscription.status === 'ACTIVE' && targetPlanId
        ? 'UPGRADED'
        : payment.subscription.status === 'ACTIVE'
          ? 'RENEWED'
          : 'ACTIVATED';

    const updated = await this.subscriptions.activateFromPayment(
      payment.subscriptionId,
      payment.payerUserId,
      action,
      targetPlanId,
      tx,
    );

    await tx.subscriptionPayment.create({
      data: {
        subscriptionId: payment.subscriptionId,
        paymentId: payment.id,
        amountMinorUnits: payment.amountMinorUnits,
        currency: payment.currency,
        periodStart: updated.currentPeriodStart ?? new Date(),
        periodEnd: updated.currentPeriodEnd ?? new Date(),
      },
    });

    await this.audit.record(
      {
        actorUserId: payment.payerUserId,
        action:
          action === 'UPGRADED'
            ? 'SUBSCRIPTION_UPGRADED'
            : action === 'RENEWED'
              ? 'SUBSCRIPTION_RENEWED'
              : 'SUBSCRIPTION_ACTIVATED',
        resourceType: 'subscription',
        resourceId: payment.subscriptionId,
        ...(payment.organizationId ? { organizationId: payment.organizationId } : {}),
        metadata: { paymentId: payment.id, callback: dto.providerTransactionId },
      },
      tx,
    );
  }

  private async postSubscriptionCapture(tx: Prisma.TransactionClient, payment: Payment) {
    if (payment.purpose !== 'SUBSCRIPTION') {
      return;
    }
    await this.ledger.postJournal(
      {
        currency: payment.currency,
        description: `Subscription payment ${payment.id}`,
        idempotencyKey: `payment-capture:${payment.id}`,
        paymentId: payment.id,
        lines: [
          {
            ...this.ledger.cashAccount(payment.currency),
            direction: 'DEBIT',
            amountMinorUnits: payment.amountMinorUnits,
          },
          {
            ...this.ledger.subscriptionRevenueAccount(payment.currency),
            direction: 'CREDIT',
            amountMinorUnits: payment.amountMinorUnits,
          },
        ],
      },
      tx,
    );
  }
}
