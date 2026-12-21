import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { assertDriverModeInactive, DriverModeService } from '../driver-mode/driver-mode.service.js';
import type {
  ChatConversation,
  ChatMessage,
  ChatPresetCode,
  ChatReceiptStatus,
} from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { parseAttachment, type ChatAttachmentInput } from './attachment.js';
import { ChatAccessService } from './chat-access.service.js';

export interface SendChatMessageInput {
  clientMessageId: string;
  kind?: 'TEXT' | 'PRESET';
  body?: string;
  presetCode?: ChatPresetCode;
  attachment?: ChatAttachmentInput;
}

export interface ListMessagesQuery {
  cursor?: string;
  limit?: number;
}

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ChatAccessService,
    private readonly driverMode: DriverModeService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  async ensureGroupConversation(user: AuthenticatedUser, groupId: string) {
    await this.access.requireActiveGroupParticipant(user, groupId);
    const existing = await this.prisma.chatConversation.findUnique({
      where: { groupConversationKey: groupId },
    });
    if (existing) {
      await this.ensureParticipant(existing.id, user.id);
      return this.serializeConversation(existing);
    }

    const created = await this.prisma.chatConversation.create({
      data: {
        type: 'GROUP',
        tourGroupId: groupId,
        groupConversationKey: groupId,
        participants: { create: { userId: user.id } },
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'CHAT_CONVERSATION_CREATED',
      resourceType: 'chat_conversation',
      resourceId: created.id,
    });
    return this.serializeConversation(created);
  }

  async ensureDirectConversation(
    user: AuthenticatedUser,
    peerUserId: string,
    context?: { tourGroupId?: string; organizationId?: string },
  ) {
    if (peerUserId === user.id) {
      throw new BadRequestException('Direct chat requires a different participant');
    }
    const peer = await this.prisma.user.findUnique({ where: { id: peerUserId } });
    if (!peer) {
      throw new NotFoundException('User was not found');
    }

    if (context?.tourGroupId) {
      await this.access.requireActiveGroupParticipant(user, context.tourGroupId);
      await this.access.requireActiveGroupParticipant(
        { ...user, id: peerUserId },
        context.tourGroupId,
      );
    } else if (context?.organizationId) {
      await this.requireSharedOrganization(user.id, peerUserId, context.organizationId);
    } else {
      const shared = await this.access.findSharedAuthorization(user.id, peerUserId);
      if (!shared) {
        throw new ForbiddenException('Direct chat requires a shared tour group or organization');
      }
      context = shared;
    }

    const pairKey = this.access.directPairKey(user.id, peerUserId);
    const existing = await this.prisma.chatConversation.findUnique({
      where: { directPairKey: pairKey },
    });
    if (existing) {
      await this.access.requireConversationAccess(user, existing);
      return this.serializeConversation(existing);
    }

    const created = await this.prisma.chatConversation.create({
      data: {
        type: 'DIRECT',
        directPairKey: pairKey,
        participants: {
          create: [{ userId: user.id }, { userId: peerUserId }],
        },
        ...(context?.tourGroupId ? { tourGroupId: context.tourGroupId } : {}),
        ...(context?.organizationId ? { organizationId: context.organizationId } : {}),
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'CHAT_CONVERSATION_CREATED',
      resourceType: 'chat_conversation',
      resourceId: created.id,
    });
    return this.serializeConversation(created);
  }

  async listMine(user: AuthenticatedUser) {
    const participations = await this.prisma.chatParticipant.findMany({
      where: { userId: user.id },
      include: { conversation: true },
      orderBy: { conversation: { updatedAt: 'desc' } },
    });
    const items = [];
    for (const participation of participations) {
      try {
        await this.access.requireConversationAccess(user, participation.conversation);
        items.push(this.serializeConversation(participation.conversation));
      } catch {
        // Drop conversations the user can no longer access.
      }
    }
    return { items };
  }

  async getConversation(user: AuthenticatedUser, conversationId: string) {
    const conversation = await this.access.requireConversation(conversationId);
    await this.access.requireConversationAccess(user, conversation);
    return this.serializeConversation(conversation);
  }

  async listMessages(user: AuthenticatedUser, conversationId: string, query: ListMessagesQuery) {
    const conversation = await this.access.requireConversation(conversationId);
    await this.access.requireConversationAccess(user, conversation);
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);

    const cursorMessage = query.cursor
      ? await this.prisma.chatMessage.findUnique({ where: { id: query.cursor } })
      : null;
    if (query.cursor && (!cursorMessage || cursorMessage.conversationId !== conversation.id)) {
      throw new BadRequestException('cursor is invalid for this conversation');
    }

    const messages = await this.prisma.chatMessage.findMany({
      where: {
        conversationId: conversation.id,
        ...(cursorMessage
          ? {
              OR: [
                { createdAt: { lt: cursorMessage.createdAt } },
                { createdAt: cursorMessage.createdAt, id: { lt: cursorMessage.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    const hasMore = messages.length > limit;
    const page = hasMore ? messages.slice(0, limit) : messages;
    return {
      items: page.map((message) => this.serializeMessage(message)),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async catchUp(
    user: AuthenticatedUser,
    conversationId: string,
    query: { afterMessageId?: string; after?: string; limit?: number },
  ) {
    const conversation = await this.access.requireConversation(conversationId);
    await this.access.requireConversationAccess(user, conversation);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);

    let afterDate: Date | undefined;
    let afterId: string | undefined;
    if (query.afterMessageId) {
      const anchor = await this.prisma.chatMessage.findUnique({
        where: { id: query.afterMessageId },
      });
      if (!anchor || anchor.conversationId !== conversation.id) {
        throw new BadRequestException('afterMessageId is invalid for this conversation');
      }
      afterDate = anchor.createdAt;
      afterId = anchor.id;
    } else if (query.after) {
      afterDate = new Date(query.after);
      if (Number.isNaN(afterDate.getTime())) {
        throw new BadRequestException('after must be an ISO-8601 timestamp');
      }
    }

    const messages = await this.prisma.chatMessage.findMany({
      where: {
        conversationId: conversation.id,
        ...(afterDate && afterId
          ? {
              OR: [{ createdAt: { gt: afterDate } }, { createdAt: afterDate, id: { gt: afterId } }],
            }
          : afterDate
            ? { createdAt: { gt: afterDate } }
            : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit,
    });

    return { items: messages.map((message) => this.serializeMessage(message)) };
  }

  async sendMessage(user: AuthenticatedUser, conversationId: string, input: SendChatMessageInput) {
    const conversation = await this.access.requireConversation(conversationId);
    await this.access.requireConversationAccess(user, conversation);
    await this.ensureParticipant(conversation.id, user.id);

    const kind = input.kind ?? (input.presetCode ? 'PRESET' : 'TEXT');
    const driverModeActive = await this.driverMode.isActiveForConversation(
      user.id,
      conversation.tourGroupId,
    );
    if (kind === 'TEXT') {
      assertDriverModeInactive(driverModeActive, 'manual text message composition');
    }

    const existing = await this.prisma.chatMessage.findUnique({
      where: {
        conversationId_senderId_clientMessageId: {
          conversationId: conversation.id,
          senderId: user.id,
          clientMessageId: input.clientMessageId,
        },
      },
    });
    if (existing) {
      return { message: this.serializeMessage(existing), duplicate: true };
    }

    const attachment = parseAttachment(input.attachment, this.config.chatAttachmentMaxBytes);
    const body = this.normalizeBody(kind, input, attachment !== undefined);

    try {
      const created = await this.prisma.chatMessage.create({
        data: {
          conversationId: conversation.id,
          senderId: user.id,
          clientMessageId: input.clientMessageId,
          kind,
          body,
          presetCode: kind === 'PRESET' ? (input.presetCode ?? null) : null,
          ...(attachment
            ? {
                attachmentUrl: attachment.url,
                attachmentMimeType: attachment.mimeType,
                attachmentSizeBytes: attachment.sizeBytes,
                attachmentChecksum: attachment.checksum,
              }
            : {}),
        },
      });
      await this.prisma.chatConversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() },
      });
      await this.audit.record({
        actorUserId: user.id,
        action: 'CHAT_MESSAGE_SENT',
        resourceType: 'chat_message',
        resourceId: created.id,
      });
      return { message: this.serializeMessage(created), duplicate: false };
    } catch (error) {
      if (this.isUniqueConflict(error)) {
        const duplicate = await this.prisma.chatMessage.findUniqueOrThrow({
          where: {
            conversationId_senderId_clientMessageId: {
              conversationId: conversation.id,
              senderId: user.id,
              clientMessageId: input.clientMessageId,
            },
          },
        });
        return { message: this.serializeMessage(duplicate), duplicate: true };
      }
      throw error;
    }
  }

  async updateReceipts(
    user: AuthenticatedUser,
    conversationId: string,
    input: { messageIds: string[]; status: ChatReceiptStatus },
  ) {
    const conversation = await this.access.requireConversation(conversationId);
    await this.access.requireConversationAccess(user, conversation);
    if (input.messageIds.length === 0) {
      throw new BadRequestException('messageIds is required');
    }

    const messages = await this.prisma.chatMessage.findMany({
      where: { conversationId: conversation.id, id: { in: input.messageIds } },
    });
    if (messages.length !== input.messageIds.length) {
      throw new BadRequestException('One or more messages were not found in this conversation');
    }

    const now = new Date();
    const items = [];
    for (const message of messages) {
      const receipt = await this.prisma.chatMessageReceipt.upsert({
        where: { messageId_userId: { messageId: message.id, userId: user.id } },
        create: {
          conversationId: conversation.id,
          messageId: message.id,
          userId: user.id,
          status: input.status,
          deliveredAt: now,
          readAt: input.status === 'READ' ? now : null,
        },
        update: {
          deliveredAt: now,
          ...(input.status === 'READ' ? { status: 'READ' as const, readAt: now } : {}),
        },
      });
      items.push(this.serializeReceipt(receipt));
    }

    if (input.status === 'READ') {
      await this.prisma.chatParticipant.updateMany({
        where: { conversationId: conversation.id, userId: user.id },
        data: { lastReadAt: now },
      });
    }

    return { items };
  }

  async listReceipts(
    user: AuthenticatedUser,
    conversationId: string,
    query: { cursor?: string; limit?: number },
  ) {
    const conversation = await this.access.requireConversation(conversationId);
    await this.access.requireConversationAccess(user, conversation);
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);
    const cursorReceipt = query.cursor
      ? await this.prisma.chatMessageReceipt.findUnique({ where: { id: query.cursor } })
      : null;
    if (query.cursor && (!cursorReceipt || cursorReceipt.conversationId !== conversation.id)) {
      throw new BadRequestException('cursor is invalid for this conversation');
    }

    const receipts = await this.prisma.chatMessageReceipt.findMany({
      where: {
        conversationId: conversation.id,
        ...(cursorReceipt
          ? {
              OR: [
                { updatedAt: { lt: cursorReceipt.updatedAt } },
                { updatedAt: cursorReceipt.updatedAt, id: { lt: cursorReceipt.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const hasMore = receipts.length > limit;
    const page = hasMore ? receipts.slice(0, limit) : receipts;
    return {
      items: page.map((receipt) => this.serializeReceipt(receipt)),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  serializeMessage(message: ChatMessage) {
    return {
      id: message.id,
      conversationId: message.conversationId,
      senderId: message.senderId,
      clientMessageId: message.clientMessageId,
      kind: message.kind,
      body: message.body,
      presetCode: message.presetCode,
      attachment:
        message.attachmentUrl &&
        message.attachmentMimeType &&
        message.attachmentSizeBytes &&
        message.attachmentChecksum
          ? {
              url: message.attachmentUrl,
              mimeType: message.attachmentMimeType,
              sizeBytes: message.attachmentSizeBytes,
              checksum: message.attachmentChecksum,
            }
          : null,
      createdAt: message.createdAt.toISOString(),
    };
  }

  private serializeConversation(conversation: ChatConversation) {
    return {
      id: conversation.id,
      type: conversation.type,
      tourGroupId: conversation.tourGroupId,
      organizationId: conversation.organizationId,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
    };
  }

  private serializeReceipt(receipt: {
    id: string;
    conversationId: string;
    messageId: string;
    userId: string;
    status: ChatReceiptStatus;
    deliveredAt: Date | null;
    readAt: Date | null;
    updatedAt: Date;
  }) {
    return {
      id: receipt.id,
      conversationId: receipt.conversationId,
      messageId: receipt.messageId,
      userId: receipt.userId,
      status: receipt.status,
      deliveredAt: receipt.deliveredAt?.toISOString() ?? null,
      readAt: receipt.readAt?.toISOString() ?? null,
      updatedAt: receipt.updatedAt.toISOString(),
    };
  }

  private normalizeBody(
    kind: 'TEXT' | 'PRESET',
    input: SendChatMessageInput,
    hasAttachment: boolean,
  ): string | null {
    if (kind === 'PRESET') {
      if (!input.presetCode) {
        throw new BadRequestException('presetCode is required for preset messages');
      }
      return input.presetCode;
    }
    const body = input.body?.trim() ?? '';
    if (!body && !hasAttachment) {
      throw new BadRequestException('Text messages require a body or attachment metadata');
    }
    if (body.length > this.config.chatMessageMaxLength) {
      throw new BadRequestException('Message body exceeds the maximum length');
    }
    return body.length > 0 ? body : null;
  }

  private async ensureParticipant(conversationId: string, userId: string): Promise<void> {
    await this.prisma.chatParticipant.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: { conversationId, userId },
      update: {},
    });
  }

  private async requireSharedOrganization(
    userId: string,
    peerUserId: string,
    organizationId: string,
  ): Promise<void> {
    const [mine, peer] = await Promise.all([
      this.prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
      }),
      this.prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: peerUserId } },
      }),
    ]);
    if (!mine || mine.status !== 'ACTIVE' || !peer || peer.status !== 'ACTIVE') {
      throw new ForbiddenException('Direct chat requires a shared tour group or organization');
    }
  }

  private isUniqueConflict(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    );
  }
}
