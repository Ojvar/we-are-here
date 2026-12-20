import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { LedgerAccountType, LedgerDirection, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { assertBalancedJournal, assertCurrency, serializeMinorUnits } from '../money/money.js';

export interface LedgerPostingLine {
  accountCode: string;
  accountName: string;
  accountType: LedgerAccountType;
  ownerUserId?: string;
  direction: LedgerDirection;
  amountMinorUnits: bigint;
}

export interface PostJournalInput {
  currency: string;
  description: string;
  idempotencyKey: string;
  lines: LedgerPostingLine[];
  paymentId?: string;
  refundId?: string;
  payoutRequestId?: string;
  commissionTransactionId?: string;
}

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async postJournal(input: PostJournalInput, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma;
    const currency = assertCurrency(input.currency);
    assertBalancedJournal(
      input.lines.map((line) => ({
        direction: line.direction,
        amountMinorUnits: line.amountMinorUnits,
        currency,
      })),
    );

    const existing = await client.ledgerJournal.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { entries: true },
    });
    if (existing) {
      return existing;
    }

    const journal = await client.ledgerJournal.create({
      data: {
        currency,
        description: input.description,
        idempotencyKey: input.idempotencyKey,
        status: 'FINALIZED',
        ...(input.paymentId ? { paymentId: input.paymentId } : {}),
        ...(input.refundId ? { refundId: input.refundId } : {}),
        ...(input.payoutRequestId ? { payoutRequestId: input.payoutRequestId } : {}),
        ...(input.commissionTransactionId
          ? { commissionTransactionId: input.commissionTransactionId }
          : {}),
      },
    });

    for (const line of input.lines) {
      const account = await this.ensureAccount(client, {
        code: line.accountCode,
        name: line.accountName,
        type: line.accountType,
        currency,
        ...(line.ownerUserId ? { ownerUserId: line.ownerUserId } : {}),
      });

      await client.financialLedger.create({
        data: {
          journalId: journal.id,
          accountId: account.id,
          direction: line.direction,
          amountMinorUnits: line.amountMinorUnits,
          currency,
          status: 'FINALIZED',
        },
      });
    }

    return client.ledgerJournal.findUniqueOrThrow({
      where: { id: journal.id },
      include: { entries: true },
    });
  }

  async reverseJournal(
    journalId: string,
    idempotencyKey: string,
    description: string,
    tx?: Prisma.TransactionClient,
    refundId?: string,
  ) {
    const client = tx ?? this.prisma;
    const original = await client.ledgerJournal.findUnique({
      where: { id: journalId },
      include: { entries: { include: { account: true } }, reversedBy: true },
    });
    if (!original) {
      throw new NotFoundException('Ledger journal was not found');
    }
    if (original.reversedBy) {
      return client.ledgerJournal.findUniqueOrThrow({
        where: { id: original.reversedBy.id },
        include: { entries: true },
      });
    }

    const existing = await client.ledgerJournal.findUnique({
      where: { idempotencyKey },
      include: { entries: true },
    });
    if (existing) {
      return existing;
    }

    const reversal = await client.ledgerJournal.create({
      data: {
        currency: original.currency,
        description,
        idempotencyKey,
        status: 'FINALIZED',
        reversesJournalId: original.id,
        ...(original.paymentId ? { paymentId: original.paymentId } : {}),
        ...(refundId ? { refundId } : original.refundId ? { refundId: original.refundId } : {}),
        ...(original.payoutRequestId ? { payoutRequestId: original.payoutRequestId } : {}),
        ...(original.commissionTransactionId
          ? { commissionTransactionId: original.commissionTransactionId }
          : {}),
      },
    });

    for (const entry of original.entries) {
      await client.financialLedger.create({
        data: {
          journalId: reversal.id,
          accountId: entry.accountId,
          direction: entry.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
          amountMinorUnits: entry.amountMinorUnits,
          currency: entry.currency,
          status: 'FINALIZED',
        },
      });
    }

    await client.ledgerJournal.update({
      where: { id: original.id },
      data: { status: 'REVERSED' },
    });

    return client.ledgerJournal.findUniqueOrThrow({
      where: { id: reversal.id },
      include: { entries: true },
    });
  }

  async listJournals(page: number, pageSize: number) {
    const [total, items] = await this.prisma.$transaction([
      this.prisma.ledgerJournal.count(),
      this.prisma.ledgerJournal.findMany({
        include: { entries: { include: { account: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      total,
      items: items.map((journal) => this.serializeJournal(journal)),
    };
  }

  serializeJournal(journal: {
    id: string;
    status: string;
    currency: string;
    description: string;
    idempotencyKey: string;
    paymentId: string | null;
    refundId: string | null;
    reversesJournalId: string | null;
    createdAt: Date;
    finalizedAt: Date;
    entries: Array<{
      id: string;
      direction: string;
      amountMinorUnits: bigint;
      currency: string;
      status: string;
      account: { code: string; name: string; type: string };
    }>;
  }) {
    return {
      id: journal.id,
      status: journal.status,
      currency: journal.currency,
      description: journal.description,
      paymentId: journal.paymentId,
      refundId: journal.refundId,
      reversesJournalId: journal.reversesJournalId,
      createdAt: journal.createdAt.toISOString(),
      finalizedAt: journal.finalizedAt.toISOString(),
      entries: journal.entries.map((entry) => ({
        id: entry.id,
        accountCode: entry.account.code,
        accountName: entry.account.name,
        accountType: entry.account.type,
        direction: entry.direction,
        amountMinorUnits: serializeMinorUnits(entry.amountMinorUnits),
        currency: entry.currency,
        status: entry.status,
      })),
    };
  }

  cashAccount(
    currency: string,
  ): Pick<LedgerPostingLine, 'accountCode' | 'accountName' | 'accountType'> {
    return {
      accountCode: `platform.cash.${currency}`,
      accountName: `Platform cash ${currency}`,
      accountType: 'ASSET',
    };
  }

  subscriptionRevenueAccount(
    currency: string,
  ): Pick<LedgerPostingLine, 'accountCode' | 'accountName' | 'accountType'> {
    return {
      accountCode: `platform.subscription_revenue.${currency}`,
      accountName: `Subscription revenue ${currency}`,
      accountType: 'REVENUE',
    };
  }

  commissionRevenueAccount(
    currency: string,
  ): Pick<LedgerPostingLine, 'accountCode' | 'accountName' | 'accountType'> {
    return {
      accountCode: `platform.commission_revenue.${currency}`,
      accountName: `Commission revenue ${currency}`,
      accountType: 'REVENUE',
    };
  }

  leaderPayableAccount(
    leaderUserId: string,
    currency: string,
  ): Pick<LedgerPostingLine, 'accountCode' | 'accountName' | 'accountType' | 'ownerUserId'> {
    return {
      accountCode: `leader.payable.${leaderUserId}.${currency}`,
      accountName: `Leader payable ${currency}`,
      accountType: 'LIABILITY',
      ownerUserId: leaderUserId,
    };
  }

  private async ensureAccount(
    client: Prisma.TransactionClient | PrismaService,
    input: {
      code: string;
      name: string;
      type: LedgerAccountType;
      currency: string;
      ownerUserId?: string;
    },
  ) {
    const existing = await client.ledgerAccount.findUnique({ where: { code: input.code } });
    if (existing) {
      if (existing.currency !== input.currency) {
        throw new ConflictException('Ledger account currency mismatch');
      }
      return existing;
    }

    return client.ledgerAccount.create({
      data: {
        code: input.code,
        name: input.name,
        type: input.type,
        currency: input.currency,
        ...(input.ownerUserId ? { ownerUserId: input.ownerUserId } : {}),
      },
    });
  }
}
