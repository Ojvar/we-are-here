import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Tour, TourGroup } from '../generated/prisma/client.js';
import { GroupAuthzService } from '../groups/group-authz.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';

@Injectable()
export class LocationAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupAuthz: GroupAuthzService,
  ) {}

  async requireGroup(groupId: string): Promise<TourGroup & { tour: Tour }> {
    return this.groupAuthz.requireGroup(groupId);
  }

  async requirePrivateRead(
    user: AuthenticatedUser,
    group: TourGroup & { tour: Tour },
  ): Promise<void> {
    await this.groupAuthz.requirePrivateRead(user, group);
  }

  async requireManage(user: AuthenticatedUser, group: TourGroup & { tour: Tour }): Promise<void> {
    await this.groupAuthz.requireManage(user, group);
  }

  async requireActiveParticipant(
    user: AuthenticatedUser,
    group: TourGroup & { tour: Tour },
  ): Promise<void> {
    const leadership = await this.prisma.tourGroupLeader.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    if (leadership) {
      return;
    }
    const membership = await this.prisma.tourGroupMember.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    if (membership && membership.status === 'ACTIVE') {
      return;
    }
    throw new ForbiddenException('You do not have access to this tour group');
  }

  async isActiveParticipant(userId: string, groupId: string): Promise<boolean> {
    const leadership = await this.prisma.tourGroupLeader.findUnique({
      where: { tourGroupId_userId: { tourGroupId: groupId, userId } },
    });
    if (leadership) {
      return true;
    }
    const membership = await this.prisma.tourGroupMember.findUnique({
      where: { tourGroupId_userId: { tourGroupId: groupId, userId } },
    });
    return membership?.status === 'ACTIVE';
  }
}
