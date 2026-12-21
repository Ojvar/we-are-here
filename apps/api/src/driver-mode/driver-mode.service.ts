import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Tour, TourGroup } from '../generated/prisma/client.js';
import { GroupAuthzService } from '../groups/group-authz.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';

@Injectable()
export class DriverModeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupAuthz: GroupAuthzService,
    private readonly audit: AuditService,
  ) {}

  async getMine(user: AuthenticatedUser, groupId: string) {
    const group = await this.requireParticipant(user, groupId);
    const session = await this.prisma.driverModeSession.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    return this.serialize(group.id, user.id, session);
  }

  async listForLeaders(user: AuthenticatedUser, groupId: string) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    const sessions = await this.prisma.driverModeSession.findMany({
      where: { tourGroupId: group.id, status: 'ACTIVE' },
      orderBy: { enabledAt: 'desc' },
    });
    return {
      tourGroupId: group.id,
      items: sessions.map((session) => this.serialize(group.id, session.userId, session)),
    };
  }

  async enable(user: AuthenticatedUser, groupId: string) {
    const group = await this.requireParticipant(user, groupId);
    const now = new Date();
    const session = await this.prisma.driverModeSession.upsert({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
      create: {
        tourGroupId: group.id,
        userId: user.id,
        status: 'ACTIVE',
        enabledAt: now,
      },
      update: {
        status: 'ACTIVE',
        enabledAt: now,
        disabledAt: null,
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'DRIVER_MODE_ENABLED',
      resourceType: 'driver_mode_session',
      resourceId: session.id,
    });
    return this.serialize(group.id, user.id, session);
  }

  async disable(user: AuthenticatedUser, groupId: string) {
    const group = await this.requireParticipant(user, groupId);
    const now = new Date();
    const session = await this.prisma.driverModeSession.upsert({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
      create: {
        tourGroupId: group.id,
        userId: user.id,
        status: 'INACTIVE',
        disabledAt: now,
      },
      update: {
        status: 'INACTIVE',
        disabledAt: now,
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'DRIVER_MODE_DISABLED',
      resourceType: 'driver_mode_session',
      resourceId: session.id,
    });
    return this.serialize(group.id, user.id, session);
  }

  async isActive(userId: string, groupId: string): Promise<boolean> {
    const session = await this.prisma.driverModeSession.findUnique({
      where: { tourGroupId_userId: { tourGroupId: groupId, userId } },
    });
    return session?.status === 'ACTIVE';
  }

  async isActiveForConversation(userId: string, tourGroupId: string | null): Promise<boolean> {
    if (!tourGroupId) {
      const active = await this.prisma.driverModeSession.findFirst({
        where: { userId, status: 'ACTIVE' },
      });
      return Boolean(active);
    }
    return this.isActive(userId, tourGroupId);
  }

  async requireActiveParticipant(user: AuthenticatedUser, groupId: string): Promise<void> {
    await this.requireParticipant(user, groupId);
  }

  private async requireParticipant(
    user: AuthenticatedUser,
    groupId: string,
  ): Promise<TourGroup & { tour: Tour }> {
    const group = await this.groupAuthz.requireGroup(groupId);
    const leadership = await this.prisma.tourGroupLeader.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    if (leadership) {
      return group;
    }
    const membership = await this.prisma.tourGroupMember.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    if (membership && membership.status === 'ACTIVE') {
      return group;
    }
    throw new ForbiddenException('You do not have access to this tour group');
  }

  private serialize(
    tourGroupId: string,
    userId: string,
    session: { status: string; enabledAt: Date | null; disabledAt: Date | null } | null,
  ) {
    return {
      tourGroupId,
      userId,
      status: session?.status ?? 'INACTIVE',
      enabledAt: session?.enabledAt?.toISOString() ?? null,
      disabledAt: session?.disabledAt?.toISOString() ?? null,
    };
  }
}

export function assertDriverModeInactive(active: boolean, action: string): void {
  if (active) {
    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      message: `Driver Mode is active and blocks ${action}`,
      code: 'DRIVER_MODE_RESTRICTED',
    });
  }
}
