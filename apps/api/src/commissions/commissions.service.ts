import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { CommissionRule, Prisma } from '../generated/prisma/client.js';
import { LedgerService, type LedgerPostingLine } from '../ledger/ledger.service.js';
import {
  commissionSplit,
  parseMinorUnits,
  parsePositiveMinorUnits,
  serializeMinorUnits,
} from '../money/money.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { CreateCommissionRuleDto } from './dto/create-commission-rule.dto.js';
import type { RecordLeaderEarningDto } from './dto/record-earning.dto.js';

@Injectable()
export class CommissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async createRule(actorUserId: string, dto: CreateCommissionRuleDto) {
    const latest = await this.prisma.commissionRule.findFirst({
      where: { code: dto.code },
      orderBy: { version: 'desc' },
    });
    const version = (latest?.version ?? 0) + 1;
    const effectiveFrom = dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date();
    if (Number.isNaN(effectiveFrom.getTime())) {
      throw new BadRequestException('effectiveFrom must be an ISO timestamp');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      if (latest && latest.status === 'ACTIVE') {
        await tx.commissionRule.update({
          where: { id: latest.id },
          data: { status: 'SUPERSEDED', effectiveTo: effectiveFrom },
        });
        await this.audit.record(
          {
            actorUserId,
            action: 'COMMISSION_RULE_SUPERSEDED',
            resourceType: 'commission_rule',
            resourceId: latest.id,
          },
          tx,
        );
      }

      const rule = await tx.commissionRule.create({
        data: {
          code: dto.code,
          version,
          status: 'ACTIVE',
          percentBps: dto.percentBps,
          fixedFeeMinorUnits: parseMinorUnits(dto.fixedFeeMinorUnits),
          currency: dto.currency,
          effectiveFrom,
        },
      });

      await this.audit.record(
        {
          actorUserId,
          action: 'COMMISSION_RULE_CREATED',
          resourceType: 'commission_rule',
          resourceId: rule.id,
          metadata: { code: rule.code, version: rule.version },
        },
        tx,
      );

      return rule;
    });

    return this.serializeRule(created);
  }

  async listRules(query: PageQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.commissionRule.count(),
      this.prisma.commissionRule.findMany({
        orderBy: [{ code: 'asc' }, { version: 'desc' }],
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serializeRule(item)),
      total,
      page,
      pageSize,
    );
  }

  async recordLeaderEarning(actorUserId: string, dto: RecordLeaderEarningDto) {
    const existingPayment = await this.prisma.payment.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: { commissionTransaction: true, leaderEarning: true },
    });
    if (existingPayment) {
      return this.serializeEarningResult(existingPayment.id);
    }

    const leader = await this.prisma.user.findUnique({
      where: { id: dto.leaderUserId },
      include: { roles: true },
    });
    if (!leader) {
      throw new NotFoundException('Leader was not found');
    }
    if (!leader.roles.some((role) => role.role === 'TOUR_LEADER')) {
      throw new BadRequestException('Leader earnings require the TOUR_LEADER role');
    }

    const amount = parsePositiveMinorUnits(dto.amountMinorUnits);
    const rule = await this.requireActiveRule(dto.currency);
    const split = commissionSplit(amount, rule.percentBps, rule.fixedFeeMinorUnits);
    const snapshot = this.snapshotRule(rule);
    const holdSeconds = dto.holdSeconds ?? this.config.payoutHoldSeconds;
    const availableAt = new Date(Date.now() + holdSeconds * 1000);
    const immediatelyAvailable = holdSeconds === 0;

    const provider = await this.prisma.paymentProvider.findUnique({ where: { code: 'MOCK_IR' } });
    if (!provider) {
      throw new ConflictException('Sandbox payment provider is not registered');
    }

    const paymentId = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          providerId: provider.id,
          payerUserId: actorUserId,
          leaderUserId: dto.leaderUserId,
          purpose: 'LEADER_EARNING',
          amountMinorUnits: amount,
          currency: dto.currency,
          status: 'SUCCEEDED',
          idempotencyKey: dto.idempotencyKey,
        },
      });

      const commission = await tx.commissionTransaction.create({
        data: {
          paymentId: payment.id,
          commissionRuleId: rule.id,
          leaderUserId: dto.leaderUserId,
          ruleSnapshot: snapshot,
          grossAmountMinorUnits: amount,
          commissionAmountMinorUnits: split.commissionMinorUnits,
          netAmountMinorUnits: split.netMinorUnits,
          currency: dto.currency,
        },
      });

      await tx.leaderEarning.create({
        data: {
          leaderUserId: dto.leaderUserId,
          paymentId: payment.id,
          commissionTransactionId: commission.id,
          currency: dto.currency,
          netAmountMinorUnits: split.netMinorUnits,
          status: immediatelyAvailable ? 'AVAILABLE' : 'PENDING_HOLD',
          availableAt,
        },
      });

      await this.ensureBalance(tx, dto.leaderUserId, dto.currency);
      await tx.leaderBalance.update({
        where: {
          leaderUserId_currency: { leaderUserId: dto.leaderUserId, currency: dto.currency },
        },
        data: immediatelyAvailable
          ? { availableMinorUnits: { increment: split.netMinorUnits } }
          : { pendingMinorUnits: { increment: split.netMinorUnits } },
      });

      const lines: LedgerPostingLine[] = [
        {
          ...this.ledger.cashAccount(dto.currency),
          direction: 'DEBIT',
          amountMinorUnits: amount,
        },
      ];
      if (split.commissionMinorUnits > 0n) {
        lines.push({
          ...this.ledger.commissionRevenueAccount(dto.currency),
          direction: 'CREDIT' as const,
          amountMinorUnits: split.commissionMinorUnits,
        });
      }
      if (split.netMinorUnits > 0n) {
        lines.push({
          ...this.ledger.leaderPayableAccount(dto.leaderUserId, dto.currency),
          direction: 'CREDIT' as const,
          amountMinorUnits: split.netMinorUnits,
        });
      }

      await this.ledger.postJournal(
        {
          currency: dto.currency,
          description: `Leader earning ${payment.id}`,
          idempotencyKey: `leader-earning:${payment.id}`,
          paymentId: payment.id,
          commissionTransactionId: commission.id,
          lines,
        },
        tx,
      );

      await this.audit.record(
        {
          actorUserId,
          action: 'LEADER_EARNING_RECORDED',
          resourceType: 'payment',
          resourceId: payment.id,
          metadata: {
            leaderUserId: dto.leaderUserId,
            commissionRuleId: rule.id,
            commissionVersion: rule.version,
          },
        },
        tx,
      );

      return payment.id;
    });

    return this.serializeEarningResult(paymentId);
  }

  async captureExistingPayment(
    tx: Prisma.TransactionClient,
    payment: {
      id: string;
      amountMinorUnits: bigint;
      currency: string;
    },
    leaderUserId: string,
    actorUserId?: string,
  ) {
    const existing = await tx.commissionTransaction.findUnique({
      where: { paymentId: payment.id },
    });
    if (existing) {
      return existing;
    }

    const leader = await tx.user.findUnique({
      where: { id: leaderUserId },
      include: { roles: true },
    });
    if (!leader) {
      throw new NotFoundException('Leader was not found');
    }
    if (!leader.roles.some((role) => role.role === 'TOUR_LEADER')) {
      throw new BadRequestException('Leader earnings require the TOUR_LEADER role');
    }

    const rule = await tx.commissionRule.findFirst({
      where: { status: 'ACTIVE', currency: payment.currency },
      orderBy: [{ effectiveFrom: 'desc' }, { version: 'desc' }],
    });
    if (!rule) {
      throw new NotFoundException('No active commission rule exists for this currency');
    }

    const split = commissionSplit(
      payment.amountMinorUnits,
      rule.percentBps,
      rule.fixedFeeMinorUnits,
    );
    const holdSeconds = this.config.payoutHoldSeconds;
    const availableAt = new Date(Date.now() + holdSeconds * 1000);
    const immediatelyAvailable = holdSeconds === 0;

    const commission = await tx.commissionTransaction.create({
      data: {
        paymentId: payment.id,
        commissionRuleId: rule.id,
        leaderUserId,
        ruleSnapshot: this.snapshotRule(rule),
        grossAmountMinorUnits: payment.amountMinorUnits,
        commissionAmountMinorUnits: split.commissionMinorUnits,
        netAmountMinorUnits: split.netMinorUnits,
        currency: payment.currency,
      },
    });

    await tx.leaderEarning.create({
      data: {
        leaderUserId,
        paymentId: payment.id,
        commissionTransactionId: commission.id,
        currency: payment.currency,
        netAmountMinorUnits: split.netMinorUnits,
        status: immediatelyAvailable ? 'AVAILABLE' : 'PENDING_HOLD',
        availableAt,
      },
    });

    await this.ensureBalance(tx, leaderUserId, payment.currency);
    await tx.leaderBalance.update({
      where: {
        leaderUserId_currency: { leaderUserId, currency: payment.currency },
      },
      data: immediatelyAvailable
        ? { availableMinorUnits: { increment: split.netMinorUnits } }
        : { pendingMinorUnits: { increment: split.netMinorUnits } },
    });

    const lines: LedgerPostingLine[] = [
      {
        ...this.ledger.cashAccount(payment.currency),
        direction: 'DEBIT',
        amountMinorUnits: payment.amountMinorUnits,
      },
    ];
    if (split.commissionMinorUnits > 0n) {
      lines.push({
        ...this.ledger.commissionRevenueAccount(payment.currency),
        direction: 'CREDIT',
        amountMinorUnits: split.commissionMinorUnits,
      });
    }
    if (split.netMinorUnits > 0n) {
      lines.push({
        ...this.ledger.leaderPayableAccount(leaderUserId, payment.currency),
        direction: 'CREDIT',
        amountMinorUnits: split.netMinorUnits,
      });
    }

    await this.ledger.postJournal(
      {
        currency: payment.currency,
        description: `Tour booking payment ${payment.id}`,
        idempotencyKey: `leader-earning:${payment.id}`,
        paymentId: payment.id,
        commissionTransactionId: commission.id,
        lines,
      },
      tx,
    );

    await this.audit.record(
      {
        ...(actorUserId ? { actorUserId } : {}),
        action: 'LEADER_EARNING_RECORDED',
        resourceType: 'payment',
        resourceId: payment.id,
        metadata: {
          leaderUserId,
          commissionRuleId: rule.id,
          commissionVersion: rule.version,
        },
      },
      tx,
    );

    return commission;
  }

  async reverseLeaderEarning(paymentId: string, tx: Prisma.TransactionClient) {
    const earning = await tx.leaderEarning.findUnique({
      where: { paymentId },
      include: { commissionTransaction: true },
    });
    if (!earning || earning.status === 'REVERSED') {
      return;
    }

    const journal = await tx.ledgerJournal.findUnique({
      where: { idempotencyKey: `leader-earning:${paymentId}` },
    });
    if (journal) {
      await this.ledger.reverseJournal(
        journal.id,
        `leader-earning-reversal:${paymentId}`,
        `Reverse leader earning ${paymentId}`,
        tx,
      );
    }

    await tx.leaderEarning.update({
      where: { id: earning.id },
      data: { status: 'REVERSED' },
    });

    const balance = await tx.leaderBalance.findUnique({
      where: {
        leaderUserId_currency: {
          leaderUserId: earning.leaderUserId,
          currency: earning.currency,
        },
      },
    });
    if (!balance) {
      return;
    }

    if (earning.status === 'AVAILABLE') {
      await tx.leaderBalance.update({
        where: { id: balance.id },
        data: { availableMinorUnits: { decrement: earning.netAmountMinorUnits } },
      });
    } else {
      await tx.leaderBalance.update({
        where: { id: balance.id },
        data: { pendingMinorUnits: { decrement: earning.netAmountMinorUnits } },
      });
    }
  }

  serializeRule(rule: CommissionRule) {
    return {
      id: rule.id,
      code: rule.code,
      version: rule.version,
      status: rule.status,
      percentBps: rule.percentBps,
      fixedFeeMinorUnits: serializeMinorUnits(rule.fixedFeeMinorUnits),
      currency: rule.currency,
      effectiveFrom: rule.effectiveFrom.toISOString(),
      effectiveTo: rule.effectiveTo?.toISOString() ?? null,
      createdAt: rule.createdAt.toISOString(),
    };
  }

  private snapshotRule(rule: CommissionRule): Prisma.InputJsonValue {
    return {
      ruleId: rule.id,
      code: rule.code,
      version: rule.version,
      percentBps: rule.percentBps,
      fixedFeeMinorUnits: serializeMinorUnits(rule.fixedFeeMinorUnits),
      currency: rule.currency,
      effectiveFrom: rule.effectiveFrom.toISOString(),
    };
  }

  private async requireActiveRule(currency: string) {
    const rule = await this.prisma.commissionRule.findFirst({
      where: { status: 'ACTIVE', currency },
      orderBy: [{ effectiveFrom: 'desc' }, { version: 'desc' }],
    });
    if (!rule) {
      throw new NotFoundException('No active commission rule exists for this currency');
    }
    return rule;
  }

  private async ensureBalance(
    tx: Prisma.TransactionClient,
    leaderUserId: string,
    currency: string,
  ) {
    await tx.leaderBalance.upsert({
      where: { leaderUserId_currency: { leaderUserId, currency } },
      create: { leaderUserId, currency },
      update: {},
    });
  }

  private async serializeEarningResult(paymentId: string) {
    const payment = await this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { commissionTransaction: true, leaderEarning: true },
    });
    return {
      paymentId: payment.id,
      amountMinorUnits: serializeMinorUnits(payment.amountMinorUnits),
      currency: payment.currency,
      commission: payment.commissionTransaction
        ? {
            id: payment.commissionTransaction.id,
            ruleSnapshot: payment.commissionTransaction.ruleSnapshot,
            grossAmountMinorUnits: serializeMinorUnits(
              payment.commissionTransaction.grossAmountMinorUnits,
            ),
            commissionAmountMinorUnits: serializeMinorUnits(
              payment.commissionTransaction.commissionAmountMinorUnits,
            ),
            netAmountMinorUnits: serializeMinorUnits(
              payment.commissionTransaction.netAmountMinorUnits,
            ),
          }
        : null,
      earning: payment.leaderEarning
        ? {
            id: payment.leaderEarning.id,
            status: payment.leaderEarning.status,
            availableAt: payment.leaderEarning.availableAt.toISOString(),
            netAmountMinorUnits: serializeMinorUnits(payment.leaderEarning.netAmountMinorUnits),
          }
        : null,
    };
  }
}
