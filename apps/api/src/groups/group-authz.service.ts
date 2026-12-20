import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Tour, TourGroup } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { TourAuthzService } from '../tours/tour-authz.service.js';

@Injectable()
export class GroupAuthzService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tourAuthz: TourAuthzService,
  ) {}

  async requireGroup(groupId: string): Promise<TourGroup & { tour: Tour }> {
    const group = await this.prisma.tourGroup.findUnique({
      where: { id: groupId },
      include: { tour: true },
    });
    if (!group) {
      throw new NotFoundException('Tour group was not found');
    }
    return group;
  }

  async requireManage(user: AuthenticatedUser, group: TourGroup & { tour: Tour }): Promise<void> {
    if (await this.tourAuthz.canManage(user, group.tour)) {
      return;
    }
    const leadership = await this.prisma.tourGroupLeader.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    if (!leadership) {
      throw new ForbiddenException('You do not have access to this tour group');
    }
  }

  async requirePrivateRead(
    user: AuthenticatedUser,
    group: TourGroup & { tour: Tour },
  ): Promise<void> {
    if (await this.tourAuthz.canManage(user, group.tour)) {
      return;
    }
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
}
