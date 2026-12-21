import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Organization, Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { serializeMinorUnits } from '../money/money.js';
import { AdminAccessService } from './admin-access.service.js';
import type { AdminReasonDto } from './dto/admin-reason.dto.js';
import type { ListAdminOrganizationsQueryDto } from './dto/list-admin-organizations-query.dto.js';

@Injectable()
export class AdminOrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AdminAccessService,
  ) {}

  async list(actor: AuthenticatedUser, query: ListAdminOrganizationsQueryDto) {
    this.access.requirePlatformAdmin(actor);
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.OrganizationWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.verified === true ? { verifiedAt: { not: null } } : {}),
      ...(query.verified === false ? { verifiedAt: null } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { slug: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.organization.count({ where }),
      this.prisma.organization.findMany({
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

  async getById(actor: AuthenticatedUser, organizationId: string) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    const organization = await this.requireOrganization(organizationId);
    const [memberCount, tourCount] = await this.prisma.$transaction([
      this.prisma.organizationMember.count({
        where: { organizationId, status: 'ACTIVE' },
      }),
      this.prisma.tour.count({ where: { organizationId } }),
    ]);
    return {
      ...this.serialize(organization),
      memberCount,
      tourCount,
    };
  }

  async listMembers(actor: AuthenticatedUser, organizationId: string, query: PageQueryDto) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    const { page, pageSize, skip } = resolvePage(query);
    const where = { organizationId };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.organizationMember.count({ where }),
      this.prisma.organizationMember.findMany({
        where,
        include: { user: { include: { profile: true, roles: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((member) => ({
        id: member.id,
        userId: member.userId,
        role: member.role,
        status: member.status,
        displayName: member.user.profile?.displayName ?? null,
        email: member.user.email,
        userStatus: member.user.status,
        roles: member.user.roles.map((entry) => entry.role),
        joinedAt: member.joinedAt?.toISOString() ?? null,
      })),
      total,
      page,
      pageSize,
    );
  }

  async listTours(actor: AuthenticatedUser, organizationId: string, query: PageQueryDto) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    const { page, pageSize, skip } = resolvePage(query);
    const where = { organizationId };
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
      items.map((tour) => ({
        id: tour.id,
        title: tour.title,
        slug: tour.slug,
        status: tour.status,
        priceMinorUnits: serializeMinorUnits(tour.priceMinorUnits),
        currency: tour.currency,
        publishedAt: tour.publishedAt?.toISOString() ?? null,
      })),
      total,
      page,
      pageSize,
    );
  }

  async verify(actor: AuthenticatedUser, organizationId: string, dto: AdminReasonDto) {
    this.access.requirePlatformAdmin(actor);
    const organization = await this.requireOrganization(organizationId);
    if (organization.verifiedAt) {
      throw new ConflictException('Organization is already verified');
    }
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: { verifiedAt: new Date(), verifiedByUserId: actor.id },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ORGANIZATION_VERIFIED',
      resourceType: 'organization',
      resourceId: organizationId,
      organizationId,
      metadata: { reason: dto.reason },
    });
    return this.serialize(updated);
  }

  async suspend(actor: AuthenticatedUser, organizationId: string, dto: AdminReasonDto) {
    this.access.requirePlatformAdmin(actor);
    const organization = await this.requireOrganization(organizationId);
    if (organization.status === 'SUSPENDED') {
      throw new ConflictException('Organization is already suspended');
    }
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: { status: 'SUSPENDED' },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ORGANIZATION_SUSPENDED',
      resourceType: 'organization',
      resourceId: organizationId,
      organizationId,
      metadata: { reason: dto.reason, previousStatus: organization.status },
    });
    return this.serialize(updated);
  }

  async reactivate(actor: AuthenticatedUser, organizationId: string, dto: AdminReasonDto) {
    this.access.requirePlatformAdmin(actor);
    const organization = await this.requireOrganization(organizationId);
    if (organization.status !== 'SUSPENDED') {
      throw new ConflictException('Only suspended organizations can be reactivated');
    }
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: { status: 'ACTIVE' },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ORGANIZATION_REACTIVATED',
      resourceType: 'organization',
      resourceId: organizationId,
      organizationId,
      metadata: { reason: dto.reason },
    });
    return this.serialize(updated);
  }

  private async requireOrganization(organizationId: string): Promise<Organization> {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) {
      throw new NotFoundException('Organization was not found');
    }
    return organization;
  }

  serialize(organization: Organization) {
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      status: organization.status,
      verifiedAt: organization.verifiedAt?.toISOString() ?? null,
      verifiedByUserId: organization.verifiedByUserId,
      createdAt: organization.createdAt.toISOString(),
      updatedAt: organization.updatedAt.toISOString(),
    };
  }
}
