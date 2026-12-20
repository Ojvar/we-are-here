import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { PrismaService } from '../database/prisma.service.js';
import type {
  Plan,
  Prisma,
  Subscription,
  SubscriptionHistoryAction,
  SubscriptionStatus,
} from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { serializeMinorUnits } from '../money/money.js';
import { OrganizationAuthzService } from '../organizations/organization-authz.service.js';
import { EntitlementsService } from '../plans/entitlements.service.js';
import type { CancelSubscriptionDto } from './dto/cancel-subscription.dto.js';
import type { CreateSubscriptionDto } from './dto/create-subscription.dto.js';
import type { ListSubscriptionsQueryDto } from './dto/list-subscriptions-query.dto.js';
import type { UpgradeSubscriptionDto } from './dto/upgrade-subscription.dto.js';
import { addBillingPeriod } from './subscription-period.js';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orgAuthz: OrganizationAuthzService,
    private readonly entitlements: EntitlementsService,
    private readonly audit: AuditService,
  ) {}

  async create(user: AuthenticatedUser, dto: CreateSubscriptionDto) {
    const plan = await this.requireActivePlan(dto.planId);
    await this.assertCanSubscribe(user, dto, plan);

    const existing = await this.prisma.subscription.findFirst({
      where: {
        status: { in: ['PENDING', 'ACTIVE', 'PAST_DUE'] },
        ...(dto.subscriberType === 'TOUR_LEADER'
          ? { subscriberUserId: user.id }
          : dto.organizationId
            ? { organizationId: dto.organizationId }
            : {}),
      },
    });
    if (existing) {
      throw new ConflictException('An open subscription already exists for this subscriber');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.create({
        data: {
          planId: plan.id,
          subscriberType: dto.subscriberType,
          status: 'PENDING',
          ...(dto.subscriberType === 'TOUR_LEADER'
            ? { subscriberUserId: user.id }
            : dto.organizationId
              ? { organizationId: dto.organizationId }
              : {}),
        },
        include: { plan: true },
      });

      await this.writeHistory(tx, {
        subscriptionId: subscription.id,
        action: 'CREATED',
        toStatus: 'PENDING',
        toPlanId: plan.id,
        actorUserId: user.id,
      });

      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'SUBSCRIPTION_CREATED',
          resourceType: 'subscription',
          resourceId: subscription.id,
          ...(dto.organizationId ? { organizationId: dto.organizationId } : {}),
        },
        tx,
      );

      return subscription;
    });

    if (plan.priceMinorUnits === 0n) {
      return this.activatePaidPeriod(created.id, user.id, 'ACTIVATED');
    }

    return this.serialize(created);
  }

  async listMine(user: AuthenticatedUser, query: ListSubscriptionsQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const managedOrgIds = await this.managedOrganizationIds(user.id);
    const where: Prisma.SubscriptionWhereInput = {
      OR: [{ subscriberUserId: user.id }, { organizationId: { in: managedOrgIds } }],
      ...(query.status ? { status: query.status } : {}),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
    };

    if (query.organizationId) {
      await this.requireSubscriptionAccess(user, {
        subscriberType: 'ORGANIZATION',
        subscriberUserId: null,
        organizationId: query.organizationId,
      });
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.subscription.count({ where }),
      this.prisma.subscription.findMany({
        where,
        include: { plan: true },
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

  async getById(user: AuthenticatedUser, subscriptionId: string) {
    const subscription = await this.requireSubscription(subscriptionId);
    await this.requireSubscriptionAccess(user, subscription);
    return this.serialize(subscription);
  }

  async getEntitlements(user: AuthenticatedUser, subscriptionId: string) {
    const subscription = await this.requireSubscription(subscriptionId);
    await this.requireSubscriptionAccess(user, subscription);
    return this.entitlements.forSubscription(subscriptionId);
  }

  async activate(user: AuthenticatedUser, subscriptionId: string) {
    const subscription = await this.requireSubscription(subscriptionId);
    await this.requireSubscriptionAccess(user, subscription, true);
    if (subscription.status !== 'PENDING' && subscription.status !== 'PAST_DUE') {
      throw new ConflictException('Only pending or past-due subscriptions can be activated');
    }
    if (subscription.plan.priceMinorUnits > 0n) {
      const paid = await this.prisma.subscriptionPayment.findFirst({
        where: { subscriptionId },
      });
      if (!paid) {
        throw new BadRequestException('Paid plans require a successful checkout before activation');
      }
    }
    return this.activatePaidPeriod(subscriptionId, user.id, 'ACTIVATED');
  }

  async upgrade(user: AuthenticatedUser, subscriptionId: string, dto: UpgradeSubscriptionDto) {
    const subscription = await this.requireSubscription(subscriptionId);
    await this.requireSubscriptionAccess(user, subscription, true);
    if (subscription.status !== 'ACTIVE') {
      throw new ConflictException('Only active subscriptions can be upgraded');
    }

    const nextPlan = await this.requireActivePlan(dto.planId);
    this.assertPlanAudience(nextPlan, subscription.subscriberType);
    if (nextPlan.currency !== subscription.plan.currency) {
      throw new BadRequestException('Plan upgrades must keep the same currency');
    }
    if (nextPlan.id === subscription.planId) {
      throw new ConflictException('Subscription is already on this plan');
    }
    if (nextPlan.priceMinorUnits > 0n) {
      throw new BadRequestException(
        'Paid upgrades require checkout with purpose SUBSCRIPTION and the target plan',
      );
    }

    return this.applyPlanChange(subscription, nextPlan, user.id, 'UPGRADED');
  }

  async cancel(user: AuthenticatedUser, subscriptionId: string, dto: CancelSubscriptionDto) {
    const subscription = await this.requireSubscription(subscriptionId);
    await this.requireSubscriptionAccess(user, subscription, true);
    if (subscription.status !== 'ACTIVE' && subscription.status !== 'PENDING') {
      throw new ConflictException('Only pending or active subscriptions can be canceled');
    }

    const atPeriodEnd = dto.atPeriodEnd === true && subscription.status === 'ACTIVE';
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.subscription.update({
        where: { id: subscriptionId },
        data: atPeriodEnd
          ? { cancelAtPeriodEnd: true }
          : { status: 'CANCELED', canceledAt: new Date(), cancelAtPeriodEnd: false },
        include: { plan: true },
      });

      await this.writeHistory(tx, {
        subscriptionId,
        action: 'CANCELED',
        fromStatus: subscription.status,
        toStatus: next.status,
        fromPlanId: subscription.planId,
        toPlanId: subscription.planId,
        actorUserId: user.id,
        metadata: { atPeriodEnd },
      });

      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'SUBSCRIPTION_CANCELED',
          resourceType: 'subscription',
          resourceId: subscriptionId,
          ...(subscription.organizationId ? { organizationId: subscription.organizationId } : {}),
        },
        tx,
      );

      return next;
    });

    return this.serialize(updated);
  }

  async renew(user: AuthenticatedUser, subscriptionId: string) {
    const subscription = await this.requireSubscription(subscriptionId);
    await this.requireSubscriptionAccess(user, subscription, true);
    if (subscription.status !== 'ACTIVE' && subscription.status !== 'EXPIRED') {
      throw new ConflictException('Only active or expired subscriptions can be renewed');
    }
    if (subscription.plan.priceMinorUnits > 0n) {
      throw new BadRequestException('Paid renewals require a successful checkout');
    }
    return this.activatePaidPeriod(subscriptionId, user.id, 'RENEWED');
  }

  async activateFromPayment(
    subscriptionId: string,
    actorUserId: string | undefined,
    action: 'ACTIVATED' | 'RENEWED' | 'UPGRADED',
    nextPlanId?: string,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    const subscription = await client.subscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: true },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription was not found');
    }

    const plan = nextPlanId
      ? await client.plan.findUniqueOrThrow({ where: { id: nextPlanId } })
      : subscription.plan;
    const now = new Date();
    const periodStart =
      action === 'RENEWED' && subscription.currentPeriodEnd && subscription.currentPeriodEnd > now
        ? subscription.currentPeriodEnd
        : now;
    const periodEnd = addBillingPeriod(periodStart, plan.billingInterval);

    const updated = await client.subscription.update({
      where: { id: subscriptionId },
      data: {
        planId: plan.id,
        status: 'ACTIVE',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        activatedAt: subscription.activatedAt ?? now,
      },
      include: { plan: true },
    });

    await this.writeHistory(client, {
      subscriptionId,
      action,
      fromStatus: subscription.status,
      toStatus: 'ACTIVE',
      fromPlanId: subscription.planId,
      toPlanId: plan.id,
      ...(actorUserId ? { actorUserId } : {}),
    });

    return updated;
  }

  async listAdmin(query: ListSubscriptionsQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.SubscriptionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.subscription.count({ where }),
      this.prisma.subscription.findMany({
        where,
        include: { plan: true },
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

  serialize(
    subscription: Subscription & {
      plan: Plan;
    },
  ) {
    return {
      id: subscription.id,
      planId: subscription.planId,
      planCode: subscription.plan.code,
      subscriberType: subscription.subscriberType,
      subscriberUserId: subscription.subscriberUserId,
      organizationId: subscription.organizationId,
      status: subscription.status,
      priceMinorUnits: serializeMinorUnits(subscription.plan.priceMinorUnits),
      currency: subscription.plan.currency,
      currentPeriodStart: subscription.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      canceledAt: subscription.canceledAt?.toISOString() ?? null,
      activatedAt: subscription.activatedAt?.toISOString() ?? null,
      createdAt: subscription.createdAt.toISOString(),
      updatedAt: subscription.updatedAt.toISOString(),
    };
  }

  async requireSubscriptionAccess(
    user: AuthenticatedUser,
    subscription: {
      subscriberType: string;
      subscriberUserId: string | null;
      organizationId: string | null;
    },
    mutate = false,
  ): Promise<void> {
    if (user.roles.includes('PLATFORM_ADMIN')) {
      return;
    }

    if (subscription.subscriberType === 'TOUR_LEADER') {
      if (subscription.subscriberUserId !== user.id) {
        throw new ForbiddenException('You do not have access to this subscription');
      }
      return;
    }

    if (!subscription.organizationId) {
      throw new ForbiddenException('You do not have access to this subscription');
    }

    const membership = await this.orgAuthz.requireActiveMembership(
      subscription.organizationId,
      user.id,
    );
    if (mutate) {
      this.orgAuthz.requireManager(membership);
    }
  }

  private async activatePaidPeriod(
    subscriptionId: string,
    actorUserId: string,
    action: 'ACTIVATED' | 'RENEWED',
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const subscription = await this.activateFromPayment(
        subscriptionId,
        actorUserId,
        action,
        undefined,
        tx,
      );
      await this.audit.record(
        {
          actorUserId,
          action: action === 'RENEWED' ? 'SUBSCRIPTION_RENEWED' : 'SUBSCRIPTION_ACTIVATED',
          resourceType: 'subscription',
          resourceId: subscriptionId,
          ...(subscription.organizationId ? { organizationId: subscription.organizationId } : {}),
        },
        tx,
      );
      return subscription;
    });
    return this.serialize(updated);
  }

  private async applyPlanChange(
    subscription: Subscription & { plan: Plan },
    nextPlan: Plan,
    actorUserId: string,
    action: 'UPGRADED',
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await this.activateFromPayment(
        subscription.id,
        actorUserId,
        action,
        nextPlan.id,
        tx,
      );
      await this.audit.record(
        {
          actorUserId,
          action: 'SUBSCRIPTION_UPGRADED',
          resourceType: 'subscription',
          resourceId: subscription.id,
          ...(subscription.organizationId ? { organizationId: subscription.organizationId } : {}),
        },
        tx,
      );
      return next;
    });
    return this.serialize(updated);
  }

  private async assertCanSubscribe(
    user: AuthenticatedUser,
    dto: CreateSubscriptionDto,
    plan: Plan,
  ) {
    this.assertPlanAudience(plan, dto.subscriberType);
    if (dto.subscriberType === 'TOUR_LEADER') {
      if (!user.roles.includes('TOUR_LEADER') && !user.roles.includes('PLATFORM_ADMIN')) {
        throw new ForbiddenException('TOUR_LEADER role is required');
      }
      return;
    }
    if (!dto.organizationId) {
      throw new BadRequestException('organizationId is required for organization subscriptions');
    }
    const membership = await this.orgAuthz.requireActiveMembership(dto.organizationId, user.id);
    this.orgAuthz.requireManager(membership);
  }

  private assertPlanAudience(plan: Plan, subscriberType: 'TOUR_LEADER' | 'ORGANIZATION') {
    if (plan.audience !== 'BOTH' && plan.audience !== subscriberType) {
      throw new BadRequestException('Plan audience does not match the subscriber type');
    }
  }

  private async requireActivePlan(planId: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan || plan.status !== 'ACTIVE') {
      throw new NotFoundException('Plan was not found');
    }
    return plan;
  }

  private async requireSubscription(subscriptionId: string) {
    const subscription = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: true },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription was not found');
    }
    return subscription;
  }

  private async managedOrganizationIds(userId: string): Promise<string[]> {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { organizationId: true },
    });
    return memberships.map((membership) => membership.organizationId);
  }

  private async writeHistory(
    tx: Prisma.TransactionClient,
    input: {
      subscriptionId: string;
      action: SubscriptionHistoryAction;
      fromStatus?: SubscriptionStatus;
      toStatus: SubscriptionStatus;
      fromPlanId?: string;
      toPlanId?: string;
      actorUserId?: string;
      metadata?: Prisma.InputJsonValue;
    },
  ) {
    await tx.subscriptionHistory.create({
      data: {
        subscriptionId: input.subscriptionId,
        action: input.action,
        toStatus: input.toStatus,
        ...(input.fromStatus ? { fromStatus: input.fromStatus } : {}),
        ...(input.fromPlanId ? { fromPlanId: input.fromPlanId } : {}),
        ...(input.toPlanId ? { toPlanId: input.toPlanId } : {}),
        ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      },
    });
  }
}
