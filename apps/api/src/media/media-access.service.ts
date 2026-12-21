import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { MediaAsset, Memory } from '../generated/prisma/client.js';
import { GroupAuthzService } from '../groups/group-authz.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { isPubliclyVisibleMemory } from './media-policy.js';

@Injectable()
export class MediaAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupAuthz: GroupAuthzService,
  ) {}

  async requireAsset(assetId: string): Promise<MediaAsset> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.status === 'DELETED') {
      throw new NotFoundException('Media asset was not found');
    }
    return asset;
  }

  async requireDownloadAccess(user: AuthenticatedUser, asset: MediaAsset): Promise<void> {
    if (asset.ownerUserId === user.id) {
      return;
    }
    if (user.roles.includes('PLATFORM_ADMIN') || user.roles.includes('SUPPORT_AGENT')) {
      return;
    }

    const memories = await this.prisma.memory.findMany({
      where: { mediaAssetId: asset.id },
    });
    for (const memory of memories) {
      if (await this.canAccessMemoryMedia(user, memory)) {
        return;
      }
    }

    if (asset.tourGroupId) {
      const group = await this.groupAuthz.requireGroup(asset.tourGroupId);
      if (await this.isAlbumParticipant(user, group.id)) {
        return;
      }
    }

    throw new ForbiddenException('You do not have access to this media asset');
  }

  async isAlbumParticipant(user: AuthenticatedUser, groupId: string): Promise<boolean> {
    const group = await this.groupAuthz.requireGroup(groupId);
    if (await this.groupAuthzCanManage(user, groupId)) {
      return true;
    }
    const leadership = await this.prisma.tourGroupLeader.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    if (leadership) {
      return true;
    }
    const membership = await this.prisma.tourGroupMember.findUnique({
      where: { tourGroupId_userId: { tourGroupId: group.id, userId: user.id } },
    });
    return membership?.status === 'ACTIVE' || membership?.status === 'LEFT';
  }

  async requireAlbumParticipant(user: AuthenticatedUser, groupId: string): Promise<void> {
    const allowed = await this.isAlbumParticipant(user, groupId);
    if (!allowed) {
      throw new ForbiddenException('You do not have access to this tour group');
    }
  }

  private async canAccessMemoryMedia(user: AuthenticatedUser, memory: Memory): Promise<boolean> {
    if (memory.ownerUserId === user.id) {
      return true;
    }
    if (isPubliclyVisibleMemory(memory)) {
      return true;
    }
    if (memory.visibility === 'PRIVATE') {
      return false;
    }
    return this.isAlbumParticipant(user, memory.tourGroupId);
  }

  private async groupAuthzCanManage(user: AuthenticatedUser, groupId: string): Promise<boolean> {
    const group = await this.groupAuthz.requireGroup(groupId);
    try {
      await this.groupAuthz.requireManage(user, group);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        return false;
      }
      throw error;
    }
  }
}
