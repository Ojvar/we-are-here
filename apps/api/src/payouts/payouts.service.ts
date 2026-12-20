import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { PayoutRequest, Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { parsePositiveMinorUnits, serializeMinorUnits } from '../money/money.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { CreatePayoutDto } from './dto/create-payout.dto.js';
import type { ReviewPayoutDto } from './dto/review-payout.dto.js';

@Injectable()
export class PayoutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async getBalance(user: AuthenticatedUser, currency: string) {
    await this.settleEligible(user.id, currency);
    const balance = await this.prisma.leaderBalance.findUnique({
      where: { leaderUserId_currency: { leaderUserId: user.id, currency } },
    });
    return this.serializeBalance(
      balance ?? {
        leaderUserId: user.id,
        currency,
        pendingMinorUnits: 0n,
        availableMinorUnits: 0n,
        reservedMinorUnits: 0n,
        paidOutMinorUnits: 0n,
      },
    );
  }

  async requestPayout(user: AuthenticatedUser, dto: CreatePayoutDto) {
    if (!user.roles.includes('TOUR_LEADER')) {
      throw new ForbiddenException('TOUR_LEADER role is required');
    }
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Only active verified leaders can request payouts');
    }

    const existing = await this.prisma.payoutRequest.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existing) {
      if (existing.leaderUserId !== user.id) {
        throw new ConflictException('Idempotency key is already in use');
      }
      return this.serializePayout(existing);
    }

    const amount = parsePositiveMinorUnits(dto.amountMinorUnits);
    if (amount < this.config.payoutMinAmountMinor) {
      throw new BadRequestException('Payout amount is below the configured minimum');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await this.settleEligible(user.id, dto.currency, tx);
      const balance = await tx.leaderBalance.findUnique({
        where: { leaderUserId_currency: { leaderUserId: user.id, currency: dto.currency } },
      });
      if (!balance || balance.availableMinorUnits < amount) {
        throw new BadRequestException('Insufficient available balance for this payout');
      }

      await tx.leaderBalance.update({
        where: { id: balance.id },
        data: {
          availableMinorUnits: { decrement: amount },
          reservedMinorUnits: { increment: amount },
        },
      });

      const payout = await tx.payoutRequest.create({
        data: {
          leaderUserId: user.id,
          amountMinorUnits: amount,
          currency: dto.currency,
          status: 'REQUESTED',
          idempotencyKey: dto.idempotencyKey,
        },
      });

      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'PAYOUT_REQUESTED',
          resourceType: 'payout_request',
          resourceId: payout.id,
        },
        tx,
      );

      return payout;
    });

    return this.serializePayout(created);
  }

  async listMine(user: AuthenticatedUser, query: PageQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where = { leaderUserId: user.id };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.payoutRequest.count({ where }),
      this.prisma.payoutRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serializePayout(item)),
      total,
      page,
      pageSize,
    );
  }

  async listAdmin(query: PageQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.payoutRequest.count(),
      this.prisma.payoutRequest.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serializePayout(item)),
      total,
      page,
      pageSize,
    );
  }

  async review(actorUserId: string, payoutId: string, dto: ReviewPayoutDto) {
    const payout = await this.prisma.payoutRequest.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new NotFoundException('Payout request was not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payout_requests WHERE id = ${payoutId}::uuid FOR UPDATE`;
      const locked = await tx.payoutRequest.findUniqueOrThrow({ where: { id: payoutId } });

      if (dto.status === 'APPROVED') {
        if (locked.status !== 'REQUESTED') {
          throw new ConflictException('Only requested payouts can be approved');
        }
        return this.transition(tx, locked, 'APPROVED', actorUserId);
      }

      if (dto.status === 'REJECTED') {
        if (locked.status !== 'REQUESTED' && locked.status !== 'APPROVED') {
          throw new ConflictException('This payout cannot be rejected');
        }
        await tx.leaderBalance.update({
          where: {
            leaderUserId_currency: {
              leaderUserId: locked.leaderUserId,
              currency: locked.currency,
            },
          },
          data: {
            reservedMinorUnits: { decrement: locked.amountMinorUnits },
            availableMinorUnits: { increment: locked.amountMinorUnits },
          },
        });
        return this.transition(tx, locked, 'REJECTED', actorUserId, dto.rejectionReason);
      }

      if (locked.status !== 'APPROVED') {
        throw new ConflictException('Only approved payouts can be marked paid');
      }

      await tx.leaderBalance.update({
        where: {
          leaderUserId_currency: {
            leaderUserId: locked.leaderUserId,
            currency: locked.currency,
          },
        },
        data: {
          reservedMinorUnits: { decrement: locked.amountMinorUnits },
          paidOutMinorUnits: { increment: locked.amountMinorUnits },
        },
      });

      await this.ledger.postJournal(
        {
          currency: locked.currency,
          description: `Payout ${locked.id}`,
          idempotencyKey: `payout-paid:${locked.id}`,
          payoutRequestId: locked.id,
          lines: [
            {
              ...this.ledger.leaderPayableAccount(locked.leaderUserId, locked.currency),
              direction: 'DEBIT',
              amountMinorUnits: locked.amountMinorUnits,
            },
            {
              ...this.ledger.cashAccount(locked.currency),
              direction: 'CREDIT',
              amountMinorUnits: locked.amountMinorUnits,
            },
          ],
        },
        tx,
      );

      return this.transition(tx, locked, 'PAID', actorUserId);
    });

    return this.serializePayout(updated);
  }

  async settleEligible(leaderUserId: string, currency: string, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma;
    const due = await client.leaderEarning.findMany({
      where: {
        leaderUserId,
        currency,
        status: 'PENDING_HOLD',
        availableAt: { lte: new Date() },
      },
    });
    if (due.length === 0) {
      return;
    }

    const total = due.reduce((sum, earning) => sum + earning.netAmountMinorUnits, 0n);
    await client.leaderEarning.updateMany({
      where: { id: { in: due.map((earning) => earning.id) } },
      data: { status: 'AVAILABLE' },
    });
    await client.leaderBalance.update({
      where: { leaderUserId_currency: { leaderUserId, currency } },
      data: {
        pendingMinorUnits: { decrement: total },
        availableMinorUnits: { increment: total },
      },
    });
  }

  private async transition(
    tx: Prisma.TransactionClient,
    payout: PayoutRequest,
    status: 'APPROVED' | 'REJECTED' | 'PAID',
    actorUserId: string,
    rejectionReason?: string,
  ) {
    const updated = await tx.payoutRequest.update({
      where: { id: payout.id },
      data: {
        status,
        reviewedByUserId: actorUserId,
        reviewedAt: new Date(),
        ...(status === 'PAID' ? { paidAt: new Date() } : {}),
        ...(rejectionReason ? { rejectionReason } : {}),
      },
    });
    await this.audit.record(
      {
        actorUserId,
        action: 'PAYOUT_STATUS_CHANGED',
        resourceType: 'payout_request',
        resourceId: payout.id,
        metadata: { from: payout.status, to: status },
      },
      tx,
    );
    return updated;
  }

  private serializeBalance(balance: {
    leaderUserId: string;
    currency: string;
    pendingMinorUnits: bigint;
    availableMinorUnits: bigint;
    reservedMinorUnits: bigint;
    paidOutMinorUnits: bigint;
  }) {
    return {
      leaderUserId: balance.leaderUserId,
      currency: balance.currency,
      pendingMinorUnits: serializeMinorUnits(balance.pendingMinorUnits),
      availableMinorUnits: serializeMinorUnits(balance.availableMinorUnits),
      reservedMinorUnits: serializeMinorUnits(balance.reservedMinorUnits),
      paidOutMinorUnits: serializeMinorUnits(balance.paidOutMinorUnits),
    };
  }

  serializePayout(payout: PayoutRequest) {
    return {
      id: payout.id,
      leaderUserId: payout.leaderUserId,
      amountMinorUnits: serializeMinorUnits(payout.amountMinorUnits),
      currency: payout.currency,
      status: payout.status,
      rejectionReason: payout.rejectionReason,
      reviewedAt: payout.reviewedAt?.toISOString() ?? null,
      paidAt: payout.paidAt?.toISOString() ?? null,
      createdAt: payout.createdAt.toISOString(),
    };
  }
}
