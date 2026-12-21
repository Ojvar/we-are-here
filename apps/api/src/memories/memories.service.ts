import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Memory } from '../generated/prisma/client.js';
import { GroupAuthzService } from '../groups/group-authz.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { MediaAccessService } from '../media/media-access.service.js';
import { isPubliclyVisibleMemory } from '../media/media-policy.js';
import type { CreateMemoryCommentDto } from './dto/create-memory-comment.dto.js';
import type { CreateMemoryDto } from './dto/create-memory.dto.js';

@Injectable()
export class MemoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mediaAccess: MediaAccessService,
    private readonly groupAuthz: GroupAuthzService,
  ) {}

  async create(user: AuthenticatedUser, groupId: string, dto: CreateMemoryDto) {
    await this.mediaAccess.requireAlbumParticipant(user, groupId);
    const asset = await this.mediaAccess.requireAsset(dto.mediaAssetId);
    if (asset.ownerUserId !== user.id) {
      throw new ForbiddenException('You can only attach media that you own');
    }
    if (asset.status !== 'READY') {
      throw new ConflictException('Media asset must be ready before creating a memory');
    }
    if (asset.tourGroupId && asset.tourGroupId !== groupId) {
      throw new ForbiddenException('Media asset belongs to a different tour group');
    }

    const album = await this.ensureAlbum(groupId);
    const visibility = dto.visibility ?? 'GROUP';
    const created = await this.prisma.memory.create({
      data: {
        albumId: album.id,
        tourGroupId: groupId,
        ownerUserId: user.id,
        mediaAssetId: asset.id,
        visibility,
        moderationStatus: visibility === 'PRIVATE' ? 'APPROVED' : 'PENDING',
        ...(dto.caption ? { caption: dto.caption } : {}),
      },
    });
    await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: {
        tourGroupId: groupId,
        visibility: visibility === 'PRIVATE' ? 'PRIVATE' : 'GROUP',
        scope: 'GROUP',
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEMORY_CREATED',
      resourceType: 'memory',
      resourceId: created.id,
    });
    return this.serialize(created);
  }

  async listAlbum(user: AuthenticatedUser, groupId: string, query: PageQueryDto) {
    await this.mediaAccess.requireAlbumParticipant(user, groupId);
    const album = await this.ensureAlbum(groupId);
    const { page, pageSize, skip } = resolvePage(query);
    const where = {
      albumId: album.id,
      OR: [
        { ownerUserId: user.id },
        {
          visibility: { in: ['GROUP', 'PUBLIC_APPROVED'] as Array<'GROUP' | 'PUBLIC_APPROVED'> },
          moderationStatus: { notIn: ['REJECTED', 'HIDDEN'] as Array<'REJECTED' | 'HIDDEN'> },
        },
      ],
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.memory.count({ where }),
      this.prisma.memory.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return {
      album: { id: album.id, tourGroupId: album.tourGroupId, title: album.title },
      ...paginated(
        items.map((item) => this.serialize(item)),
        total,
        page,
        pageSize,
      ),
    };
  }

  async getById(user: AuthenticatedUser, memoryId: string) {
    const memory = await this.requireMemory(memoryId);
    await this.requireMemoryRead(user, memory);
    return this.serialize(memory);
  }

  async listPublic(query: PageQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where = {
      visibility: 'PUBLIC_APPROVED' as const,
      moderationStatus: 'APPROVED' as const,
      ownerPublicConsent: true,
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.memory.count({ where }),
      this.prisma.memory.findMany({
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

  async getPublic(memoryId: string) {
    const memory = await this.requireMemory(memoryId);
    if (!isPubliclyVisibleMemory(memory)) {
      throw new NotFoundException('Memory was not found');
    }
    return this.serialize(memory);
  }

  async grantPublicConsent(user: AuthenticatedUser, memoryId: string) {
    const memory = await this.requireOwned(user, memoryId);
    const updated = await this.prisma.memory.update({
      where: { id: memory.id },
      data: {
        ownerPublicConsent: true,
        ownerPublicConsentAt: new Date(),
        visibility: memory.moderationStatus === 'APPROVED' ? 'PUBLIC_APPROVED' : memory.visibility,
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEMORY_PUBLIC_CONSENT_GRANTED',
      resourceType: 'memory',
      resourceId: memory.id,
    });
    return this.serialize(updated);
  }

  async revokePublicConsent(user: AuthenticatedUser, memoryId: string) {
    const memory = await this.requireOwned(user, memoryId);
    const updated = await this.prisma.memory.update({
      where: { id: memory.id },
      data: {
        ownerPublicConsent: false,
        ownerPublicConsentAt: null,
        visibility: memory.visibility === 'PUBLIC_APPROVED' ? 'GROUP' : memory.visibility,
      },
    });
    await this.prisma.mediaAsset.update({
      where: { id: memory.mediaAssetId },
      data: { visibility: updated.visibility === 'PRIVATE' ? 'PRIVATE' : 'GROUP' },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEMORY_PUBLIC_CONSENT_REVOKED',
      resourceType: 'memory',
      resourceId: memory.id,
    });
    return this.serialize(updated);
  }

  async moderate(
    user: AuthenticatedUser,
    groupId: string,
    memoryId: string,
    action: 'APPROVE' | 'REJECT' | 'HIDE',
    reason: string,
  ) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    const memory = await this.requireMemory(memoryId);
    if (memory.tourGroupId !== groupId) {
      throw new ForbiddenException('You do not have access to this memory');
    }

    const nextStatus =
      action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'HIDDEN';
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.memory.update({
        where: { id: memory.id },
        data: {
          moderationStatus: nextStatus,
          moderatedByUserId: user.id,
          moderatedAt: new Date(),
          visibility:
            action === 'APPROVE' && memory.ownerPublicConsent
              ? 'PUBLIC_APPROVED'
              : memory.visibility,
        },
      });
      await tx.moderationAction.create({
        data: {
          moderatorUserId: user.id,
          targetType: 'MEMORY',
          targetId: memory.id,
          action,
          reason,
        },
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          action:
            action === 'APPROVE'
              ? 'MEMORY_APPROVED'
              : action === 'REJECT'
                ? 'MEMORY_REJECTED'
                : 'MEMORY_HIDDEN',
          resourceType: 'memory',
          resourceId: memory.id,
          metadata: { reason },
        },
        tx,
      );
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'MODERATION_ACTION_RECORDED',
          resourceType: 'moderation_action',
          resourceId: memory.id,
          metadata: { action, targetType: 'MEMORY' },
        },
        tx,
      );
      return saved;
    });

    if (isPubliclyVisibleMemory(updated)) {
      await this.prisma.mediaAsset.update({
        where: { id: updated.mediaAssetId },
        data: { visibility: 'PUBLIC' },
      });
    }

    return this.serialize(updated);
  }

  async addComment(user: AuthenticatedUser, memoryId: string, dto: CreateMemoryCommentDto) {
    const memory = await this.requireMemory(memoryId);
    await this.requireMemoryInteract(user, memory);
    const created = await this.prisma.memoryComment.create({
      data: {
        memoryId,
        authorUserId: user.id,
        body: dto.body,
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEMORY_COMMENT_CREATED',
      resourceType: 'memory_comment',
      resourceId: created.id,
    });
    return this.serializeComment(created);
  }

  async listComments(user: AuthenticatedUser, memoryId: string, query: PageQueryDto) {
    const memory = await this.requireMemory(memoryId);
    await this.requireMemoryInteract(user, memory);
    const { page, pageSize, skip } = resolvePage(query);
    const where = { memoryId, hidden: false };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.memoryComment.count({ where }),
      this.prisma.memoryComment.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serializeComment(item)),
      total,
      page,
      pageSize,
    );
  }

  async like(user: AuthenticatedUser, memoryId: string) {
    const memory = await this.requireMemory(memoryId);
    await this.requireMemoryInteract(user, memory);
    const existing = await this.prisma.memoryLike.findUnique({
      where: { memoryId_userId: { memoryId, userId: user.id } },
    });
    if (existing) {
      return { liked: true, duplicate: true };
    }
    await this.prisma.memoryLike.create({
      data: { memoryId, userId: user.id },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEMORY_LIKED',
      resourceType: 'memory',
      resourceId: memoryId,
    });
    return { liked: true, duplicate: false };
  }

  async unlike(user: AuthenticatedUser, memoryId: string) {
    const memory = await this.requireMemory(memoryId);
    await this.requireMemoryInteract(user, memory);
    await this.prisma.memoryLike.deleteMany({
      where: { memoryId, userId: user.id },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEMORY_UNLIKED',
      resourceType: 'memory',
      resourceId: memoryId,
    });
    return { liked: false };
  }

  async requireMemory(memoryId: string): Promise<Memory> {
    const memory = await this.prisma.memory.findUnique({ where: { id: memoryId } });
    if (!memory) {
      throw new NotFoundException('Memory was not found');
    }
    return memory;
  }

  async requireMemoryRead(user: AuthenticatedUser, memory: Memory): Promise<void> {
    if (memory.ownerUserId === user.id) {
      return;
    }
    if (isPubliclyVisibleMemory(memory)) {
      return;
    }
    if (memory.visibility === 'PRIVATE' || memory.moderationStatus === 'HIDDEN') {
      throw new ForbiddenException('You do not have access to this memory');
    }
    await this.mediaAccess.requireAlbumParticipant(user, memory.tourGroupId);
  }

  async requireMemoryInteract(user: AuthenticatedUser, memory: Memory): Promise<void> {
    if (isPubliclyVisibleMemory(memory)) {
      return;
    }
    await this.requireMemoryRead(user, memory);
  }

  private async requireOwned(user: AuthenticatedUser, memoryId: string): Promise<Memory> {
    const memory = await this.requireMemory(memoryId);
    if (memory.ownerUserId !== user.id) {
      throw new ForbiddenException('Only the memory owner can change public-sharing consent');
    }
    return memory;
  }

  private async ensureAlbum(groupId: string) {
    const existing = await this.prisma.memoryAlbum.findUnique({ where: { tourGroupId: groupId } });
    if (existing) {
      return existing;
    }
    const group = await this.groupAuthz.requireGroup(groupId);
    return this.prisma.memoryAlbum.create({
      data: {
        tourGroupId: groupId,
        title: `${group.title} album`,
      },
    });
  }

  serialize(memory: Memory) {
    return {
      id: memory.id,
      albumId: memory.albumId,
      tourGroupId: memory.tourGroupId,
      ownerUserId: memory.ownerUserId,
      mediaAssetId: memory.mediaAssetId,
      caption: memory.caption,
      visibility: memory.visibility,
      ownerPublicConsent: memory.ownerPublicConsent,
      ownerPublicConsentAt: memory.ownerPublicConsentAt?.toISOString() ?? null,
      moderationStatus: memory.moderationStatus,
      publiclyVisible: isPubliclyVisibleMemory(memory),
      createdAt: memory.createdAt.toISOString(),
    };
  }

  private serializeComment(comment: {
    id: string;
    memoryId: string;
    authorUserId: string;
    body: string;
    createdAt: Date;
  }) {
    return {
      id: comment.id,
      memoryId: comment.memoryId,
      authorUserId: comment.authorUserId,
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
    };
  }
}
