import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { ChatConversation, Tour, TourGroup } from '../generated/prisma/client.js';
import { GroupAuthzService } from '../groups/group-authz.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';

@Injectable()
export class ChatAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupAuthz: GroupAuthzService,
  ) {}

  async requireConversation(conversationId: string): Promise<ChatConversation> {
    const conversation = await this.prisma.chatConversation.findUnique({
      where: { id: conversationId },
    });
    if (!conversation) {
      throw new NotFoundException('Conversation was not found');
    }
    return conversation;
  }

  async requireConversationAccess(
    user: AuthenticatedUser,
    conversation: ChatConversation,
  ): Promise<void> {
    if (conversation.type === 'GROUP') {
      if (!conversation.tourGroupId) {
        throw new ForbiddenException('You do not have access to this conversation');
      }
      await this.requireActiveGroupParticipant(user, conversation.tourGroupId);
      return;
    }

    const participant = await this.prisma.chatParticipant.findUnique({
      where: {
        conversationId_userId: { conversationId: conversation.id, userId: user.id },
      },
    });
    if (!participant) {
      throw new ForbiddenException('You do not have access to this conversation');
    }

    const peers = await this.prisma.chatParticipant.findMany({
      where: { conversationId: conversation.id, userId: { not: user.id } },
    });
    const peer = peers[0];
    if (!peer) {
      throw new ForbiddenException('You do not have access to this conversation');
    }
    const shared = await this.findSharedAuthorization(user.id, peer.userId);
    if (!shared) {
      throw new ForbiddenException('You do not have access to this conversation');
    }
  }

  async requireActiveGroupParticipant(user: AuthenticatedUser, groupId: string): Promise<void> {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.requireActiveParticipantOnGroup(user, group);
  }

  async requireActiveParticipantOnGroup(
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

  async findSharedAuthorization(
    userId: string,
    peerUserId: string,
  ): Promise<{ tourGroupId?: string; organizationId?: string } | null> {
    const myGroups = await this.activeGroupIds(userId);
    const peerGroups = await this.activeGroupIds(peerUserId);
    const sharedGroup = myGroups.find((groupId) => peerGroups.includes(groupId));
    if (sharedGroup) {
      return { tourGroupId: sharedGroup };
    }

    const myOrgs = await this.activeOrganizationIds(userId);
    const peerOrgs = await this.activeOrganizationIds(peerUserId);
    const sharedOrg = myOrgs.find((organizationId) => peerOrgs.includes(organizationId));
    if (sharedOrg) {
      return { organizationId: sharedOrg };
    }
    return null;
  }

  directPairKey(userId: string, peerUserId: string): string {
    return [userId, peerUserId].sort().join(':');
  }

  private async activeGroupIds(userId: string): Promise<string[]> {
    const [memberships, leaderships] = await Promise.all([
      this.prisma.tourGroupMember.findMany({
        where: { userId, status: 'ACTIVE' },
        select: { tourGroupId: true },
      }),
      this.prisma.tourGroupLeader.findMany({
        where: { userId },
        select: { tourGroupId: true },
      }),
    ]);
    return [
      ...new Set([
        ...memberships.map((row) => row.tourGroupId),
        ...leaderships.map((row) => row.tourGroupId),
      ]),
    ];
  }

  private async activeOrganizationIds(userId: string): Promise<string[]> {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { organizationId: true },
    });
    return memberships.map((row) => row.organizationId);
  }
}
