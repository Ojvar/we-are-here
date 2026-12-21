import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { serializeMinorUnits } from '../money/money.js';
import { HealthService } from '../health/health.service.js';
import { AdminAccessService } from './admin-access.service.js';

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AdminAccessService,
    private readonly health: HealthService,
  ) {}

  async platformSummary(actor: AuthenticatedUser) {
    this.access.requirePlatformReader(actor);
    return this.buildSummary();
  }

  async organizationSummary(actor: AuthenticatedUser, organizationId: string) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.buildSummary(organizationId);
  }

  private async buildSummary(organizationId?: string) {
    const orgTourFilter = organizationId ? { organizationId } : {};
    const orgPaymentFilter = organizationId ? { organizationId } : {};
    const orgComplaintFilter = organizationId ? { organizationId } : {};
    const orgSubscriptionFilter = organizationId ? { organizationId } : {};

    const [
      activeUsers,
      organizations,
      publishedTours,
      activeGroups,
      bookings,
      openComplaints,
      pendingMemories,
      subscriptions,
      succeededPayments,
      refunds,
      readiness,
    ] = await Promise.all([
      organizationId
        ? this.prisma.organizationMember.count({
            where: { organizationId, status: 'ACTIVE', user: { status: 'ACTIVE' } },
          })
        : this.prisma.user.count({ where: { status: 'ACTIVE' } }),
      organizationId ? 1 : this.prisma.organization.count(),
      this.prisma.tour.count({ where: { status: 'PUBLISHED', ...orgTourFilter } }),
      this.prisma.tourGroup.count({
        where: {
          status: { in: ['OPEN', 'FULL', 'IN_PROGRESS'] },
          ...(organizationId ? { tour: { organizationId } } : {}),
        },
      }),
      this.prisma.booking.groupBy({
        by: ['status'],
        _count: { _all: true },
        where: organizationId ? { tour: { organizationId } } : {},
      }),
      this.prisma.complaint.count({
        where: { status: { in: ['OPEN', 'UNDER_REVIEW'] }, ...orgComplaintFilter },
      }),
      this.prisma.memory.count({
        where: {
          moderationStatus: 'PENDING',
          ...(organizationId ? { tourGroup: { tour: { organizationId } } } : {}),
        },
      }),
      this.prisma.subscription.groupBy({
        by: ['status'],
        _count: { _all: true },
        where: orgSubscriptionFilter,
      }),
      this.prisma.payment.groupBy({
        by: ['currency'],
        _sum: { amountMinorUnits: true },
        where: { status: 'SUCCEEDED', ...orgPaymentFilter },
      }),
      this.prisma.refund.groupBy({
        by: ['currency'],
        _sum: { amountMinorUnits: true },
        where: {
          status: 'SUCCEEDED',
          ...(organizationId ? { payment: { organizationId } } : {}),
        },
      }),
      this.health.getReadiness(),
    ]);

    const ledgerRevenue = organizationId
      ? []
      : await this.prisma.financialLedger.groupBy({
          by: ['currency'],
          _sum: { amountMinorUnits: true },
          where: { direction: 'CREDIT', account: { type: 'REVENUE' }, status: 'FINALIZED' },
        });

    return {
      scope: organizationId ? 'organization' : 'platform',
      organizationId: organizationId ?? null,
      generatedAt: new Date().toISOString(),
      health: readiness,
      counts: {
        activeUsers,
        organizations,
        publishedTours,
        activeOrInProgressGroups: activeGroups,
        openComplaints,
        pendingMemoryApprovals: pendingMemories,
        bookingsByStatus: Object.fromEntries(
          bookings.map((entry: { status: string; _count: { _all: number } }) => [
            entry.status,
            entry._count._all,
          ]),
        ),
        subscriptionsByStatus: Object.fromEntries(
          subscriptions.map((entry: { status: string; _count: { _all: number } }) => [
            entry.status,
            entry._count._all,
          ]),
        ),
      },
      finance: {
        succeededPaymentsMinorUnits: succeededPayments.map(
          (entry: { currency: string; _sum: { amountMinorUnits: bigint | null } }) => ({
            currency: entry.currency,
            amountMinorUnits: serializeMinorUnits(entry._sum.amountMinorUnits ?? 0n),
          }),
        ),
        succeededRefundsMinorUnits: refunds.map(
          (entry: { currency: string; _sum: { amountMinorUnits: bigint | null } }) => ({
            currency: entry.currency,
            amountMinorUnits: serializeMinorUnits(entry._sum.amountMinorUnits ?? 0n),
          }),
        ),
        ledgerRevenueMinorUnits: ledgerRevenue.map(
          (entry: { currency: string; _sum: { amountMinorUnits: bigint | null } }) => ({
            currency: entry.currency,
            amountMinorUnits: serializeMinorUnits(entry._sum.amountMinorUnits ?? 0n),
          }),
        ),
      },
    };
  }
}
