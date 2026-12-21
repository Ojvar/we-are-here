import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { OrganizationMemberRole } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';

export interface AdminOrganizationScope {
  organizationId: string;
  membershipRole: OrganizationMemberRole | 'PLATFORM';
}

@Injectable()
export class AdminAccessService {
  constructor(private readonly prisma: PrismaService) {}

  isPlatformAdmin(user: AuthenticatedUser): boolean {
    return user.roles.includes('PLATFORM_ADMIN');
  }

  isSupportAgent(user: AuthenticatedUser): boolean {
    return user.roles.includes('SUPPORT_AGENT');
  }

  isPlatformReader(user: AuthenticatedUser): boolean {
    return this.isPlatformAdmin(user) || this.isSupportAgent(user);
  }

  requirePlatformAdmin(user: AuthenticatedUser): void {
    if (!this.isPlatformAdmin(user)) {
      throw new ForbiddenException('Platform admin role is required');
    }
  }

  requirePlatformReader(user: AuthenticatedUser): void {
    if (!this.isPlatformReader(user)) {
      throw new ForbiddenException('Platform admin or support role is required');
    }
  }

  async requireOrganizationAdmin(
    user: AuthenticatedUser,
    organizationId: string,
  ): Promise<AdminOrganizationScope> {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) {
      throw new NotFoundException('Organization was not found');
    }

    if (this.isPlatformAdmin(user)) {
      return { organizationId, membershipRole: 'PLATFORM' };
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
    });
    if (
      !membership ||
      membership.status !== 'ACTIVE' ||
      (membership.role !== 'OWNER' && membership.role !== 'ADMIN')
    ) {
      throw new ForbiddenException('You do not have access to this organization');
    }

    return { organizationId, membershipRole: membership.role };
  }

  async listManagedOrganizations(user: AuthenticatedUser): Promise<
    Array<{
      id: string;
      name: string;
      slug: string;
      status: string;
      role: OrganizationMemberRole;
    }>
  > {
    const memberships = await this.prisma.organizationMember.findMany({
      where: {
        userId: user.id,
        status: 'ACTIVE',
        role: { in: ['OWNER', 'ADMIN'] },
      },
      include: { organization: true },
      orderBy: { createdAt: 'desc' },
    });

    return memberships.map((membership) => ({
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
      status: membership.organization.status,
      role: membership.role,
    }));
  }

  async requireAdminConsoleAccess(user: AuthenticatedUser): Promise<void> {
    if (this.isPlatformReader(user)) {
      return;
    }
    const managed = await this.listManagedOrganizations(user);
    if (managed.length === 0) {
      throw new ForbiddenException('Admin console access is required');
    }
  }
}
