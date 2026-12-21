import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma, Tour } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { serializeMinorUnits } from '../money/money.js';
import { AdminAccessService } from './admin-access.service.js';
import type { AdminReasonDto } from './dto/admin-reason.dto.js';
import type { ListAdminToursQueryDto } from './dto/list-admin-tours-query.dto.js';

@Injectable()
export class AdminToursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AdminAccessService,
  ) {}

  async list(actor: AuthenticatedUser, query: ListAdminToursQueryDto) {
    this.access.requirePlatformAdmin(actor);
    return this.listWhere(
      query,
      query.organizationId ? { organizationId: query.organizationId } : {},
    );
  }

  async listForOrganization(
    actor: AuthenticatedUser,
    organizationId: string,
    query: ListAdminToursQueryDto,
  ) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.listWhere(query, { organizationId });
  }

  async getById(actor: AuthenticatedUser, tourId: string) {
    const tour = await this.requireTour(tourId);
    await this.assertTourAccess(actor, tour);
    return this.serialize(tour);
  }

  async forceArchive(
    actor: AuthenticatedUser,
    tourId: string,
    dto: AdminReasonDto,
    organizationId?: string,
  ) {
    const tour = await this.requireTour(tourId);
    this.assertTourOrganization(tour, organizationId);
    await this.assertTourMutationAccess(actor, tour);
    if (tour.status === 'ARCHIVED') {
      throw new ConflictException('Tour is already archived');
    }
    const updated = await this.prisma.tour.update({
      where: { id: tourId },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'TOUR_FORCE_ARCHIVED',
      resourceType: 'tour',
      resourceId: tourId,
      ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
      metadata: { reason: dto.reason, previousStatus: tour.status },
    });
    return this.serialize(updated);
  }

  async suspend(
    actor: AuthenticatedUser,
    tourId: string,
    dto: AdminReasonDto,
    organizationId?: string,
  ) {
    const tour = await this.requireTour(tourId);
    this.assertTourOrganization(tour, organizationId);
    await this.assertTourMutationAccess(actor, tour);
    if (tour.status === 'SUSPENDED') {
      throw new ConflictException('Tour is already suspended');
    }
    if (tour.status === 'ARCHIVED') {
      throw new ConflictException('Archived tours cannot be suspended');
    }
    const updated = await this.prisma.tour.update({
      where: { id: tourId },
      data: { status: 'SUSPENDED' },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'TOUR_SUSPENDED',
      resourceType: 'tour',
      resourceId: tourId,
      ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
      metadata: { reason: dto.reason, previousStatus: tour.status },
    });
    return this.serialize(updated);
  }

  async reactivate(actor: AuthenticatedUser, tourId: string, dto: AdminReasonDto) {
    const tour = await this.requireTour(tourId);
    await this.assertTourMutationAccess(actor, tour);
    if (tour.status !== 'SUSPENDED') {
      throw new ConflictException('Only suspended tours can be reactivated');
    }
    const nextStatus = tour.publishedAt ? 'PUBLISHED' : 'DRAFT';
    const updated = await this.prisma.tour.update({
      where: { id: tourId },
      data: { status: nextStatus },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'TOUR_REACTIVATED',
      resourceType: 'tour',
      resourceId: tourId,
      ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
      metadata: { reason: dto.reason, status: nextStatus },
    });
    return this.serialize(updated);
  }

  private async listWhere(query: ListAdminToursQueryDto, extra: Prisma.TourWhereInput) {
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.TourWhereInput = {
      ...extra,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { slug: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.tour.count({ where }),
      this.prisma.tour.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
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

  private async assertTourAccess(actor: AuthenticatedUser, tour: Tour): Promise<void> {
    if (this.access.isPlatformAdmin(actor) || this.access.isSupportAgent(actor)) {
      return;
    }
    if (!tour.organizationId) {
      throw new NotFoundException('Tour was not found');
    }
    await this.access.requireOrganizationAdmin(actor, tour.organizationId);
  }

  private async assertTourMutationAccess(actor: AuthenticatedUser, tour: Tour): Promise<void> {
    if (this.access.isPlatformAdmin(actor)) {
      return;
    }
    if (!tour.organizationId) {
      throw new NotFoundException('Tour was not found');
    }
    await this.access.requireOrganizationAdmin(actor, tour.organizationId);
  }

  private assertTourOrganization(tour: Tour, organizationId?: string): void {
    if (organizationId && tour.organizationId !== organizationId) {
      throw new NotFoundException('Tour was not found');
    }
  }

  private async requireTour(tourId: string): Promise<Tour> {
    const tour = await this.prisma.tour.findUnique({ where: { id: tourId } });
    if (!tour) {
      throw new NotFoundException('Tour was not found');
    }
    return tour;
  }

  serialize(tour: Tour) {
    return {
      id: tour.id,
      title: tour.title,
      slug: tour.slug,
      status: tour.status,
      ownerType: tour.ownerType,
      ownerUserId: tour.ownerUserId,
      organizationId: tour.organizationId,
      priceMinorUnits: serializeMinorUnits(tour.priceMinorUnits),
      currency: tour.currency,
      publishedAt: tour.publishedAt?.toISOString() ?? null,
      archivedAt: tour.archivedAt?.toISOString() ?? null,
      updatedAt: tour.updatedAt.toISOString(),
    };
  }
}
