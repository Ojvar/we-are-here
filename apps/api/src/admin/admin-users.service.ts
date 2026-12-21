import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { PrismaService } from '../database/prisma.service.js';
import type { GlobalRole, Prisma, UserStatus } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { UsersService } from '../users/users.service.js';
import { AdminAccessService } from './admin-access.service.js';
import type { AdminReasonDto } from './dto/admin-reason.dto.js';
import type { ListAdminUsersQueryDto } from './dto/list-admin-users-query.dto.js';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AdminAccessService,
    private readonly users: UsersService,
  ) {}

  async list(actor: AuthenticatedUser, query: ListAdminUsersQueryDto) {
    this.access.requirePlatformAdmin(actor);
    const { page, pageSize, skip } = resolvePage(query);
    const where = this.buildWhere(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: { profile: true, roles: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serializeSummary(item)),
      total,
      page,
      pageSize,
    );
  }

  async getById(actor: AuthenticatedUser, userId: string) {
    this.access.requirePlatformAdmin(actor);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        preferences: true,
        roles: true,
        organizationMemberships: {
          include: { organization: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!user) {
      throw new NotFoundException('User was not found');
    }
    return {
      ...this.serializeSummary(user),
      phoneE164: user.phoneE164,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      phoneVerifiedAt: user.phoneVerifiedAt?.toISOString() ?? null,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      preferences: user.preferences
        ? {
            locale: user.preferences.locale,
            timezone: user.preferences.timezone,
            marketingOptIn: user.preferences.marketingOptIn,
            notifyEmail: user.preferences.notifyEmail,
            notifySms: user.preferences.notifySms,
          }
        : null,
      organizations: user.organizationMemberships.map((membership) => ({
        organizationId: membership.organizationId,
        name: membership.organization.name,
        slug: membership.organization.slug,
        role: membership.role,
        status: membership.status,
      })),
    };
  }

  async suspend(actor: AuthenticatedUser, userId: string, dto: AdminReasonDto) {
    this.access.requirePlatformAdmin(actor);
    const user = await this.requireUser(userId);
    if (user.status === 'SUSPENDED') {
      throw new ConflictException('User is already suspended');
    }
    await this.assertNotLastActivePlatformAdmin(userId);
    if (actor.id === userId) {
      throw new ForbiddenException('Platform admins cannot suspend themselves');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { status: 'SUSPENDED' },
      });
      const families = await tx.sessionFamily.findMany({
        where: { userId, status: 'ACTIVE' },
        select: { id: true },
      });
      for (const family of families) {
        await tx.sessionFamily.update({
          where: { id: family.id },
          data: { status: 'REVOKED', revokedAt: new Date() },
        });
        await tx.userSession.updateMany({
          where: { familyId: family.id, status: { in: ['ACTIVE', 'ROTATED'] } },
          data: { status: 'REVOKED', revokedAt: new Date() },
        });
      }
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'USER_SUSPENDED',
          resourceType: 'user',
          resourceId: userId,
          metadata: { reason: dto.reason, previousStatus: user.status },
        },
        tx,
      );
    });

    return this.getById(actor, userId);
  }

  async reactivate(actor: AuthenticatedUser, userId: string, dto: AdminReasonDto) {
    this.access.requirePlatformAdmin(actor);
    const user = await this.requireUser(userId);
    if (user.status !== 'SUSPENDED') {
      throw new ConflictException('Only suspended users can be reactivated');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'ACTIVE' },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'USER_REACTIVATED',
      resourceType: 'user',
      resourceId: userId,
      metadata: { reason: dto.reason },
    });
    return this.getById(actor, userId);
  }

  async assignRole(actor: AuthenticatedUser, userId: string, role: GlobalRole) {
    this.access.requirePlatformAdmin(actor);
    return this.users.assignRole(actor.id, userId, role);
  }

  async revokeRole(actor: AuthenticatedUser, userId: string, role: GlobalRole) {
    this.access.requirePlatformAdmin(actor);
    return this.users.revokeRole(actor.id, userId, role);
  }

  private buildWhere(query: ListAdminUsersQueryDto): Prisma.UserWhereInput {
    return {
      ...(query.status ? { status: query.status } : {}),
      ...(query.role ? { roles: { some: { role: query.role } } } : {}),
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' } },
              { phoneE164: { contains: query.q } },
              { profile: { displayName: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
  }

  private async requireUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User was not found');
    }
    return user;
  }

  private async assertNotLastActivePlatformAdmin(userId: string): Promise<void> {
    const targetIsAdmin = await this.prisma.userRole.findUnique({
      where: { userId_role: { userId, role: 'PLATFORM_ADMIN' } },
    });
    if (!targetIsAdmin) {
      return;
    }
    const remaining = await this.prisma.userRole.count({
      where: {
        role: 'PLATFORM_ADMIN',
        userId: { not: userId },
        user: { status: { notIn: ['SUSPENDED', 'DEACTIVATED'] } },
      },
    });
    if (remaining === 0) {
      throw new ConflictException('The last active platform admin cannot be suspended');
    }
  }

  private serializeSummary(user: {
    id: string;
    email: string | null;
    phoneE164: string | null;
    status: UserStatus;
    createdAt: Date;
    profile: { displayName: string } | null;
    roles: Array<{ role: GlobalRole }>;
  }) {
    return {
      id: user.id,
      email: user.email,
      phoneE164: user.phoneE164,
      status: user.status,
      displayName: user.profile?.displayName ?? null,
      roles: user.roles.map((entry) => entry.role),
      createdAt: user.createdAt.toISOString(),
    };
  }
}
