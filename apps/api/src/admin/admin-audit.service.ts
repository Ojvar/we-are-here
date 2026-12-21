import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import { ComplaintsService } from '../complaints/complaints.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuditAction, Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { AdminAccessService } from './admin-access.service.js';
import type { ListAdminAuditQueryDto } from './dto/list-admin-audit-query.dto.js';
import type { ListAdminComplaintsQueryDto } from './dto/list-admin-complaints-query.dto.js';
import type { ListAdminMemoriesQueryDto } from './dto/list-admin-memories-query.dto.js';
import type { ModerateAdminMemoryDto } from './dto/moderate-admin-memory.dto.js';

@Injectable()
export class AdminAuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AdminAccessService,
    private readonly complaints: ComplaintsService,
    private readonly audit: AuditService,
  ) {}

  async listAuditLogs(actor: AuthenticatedUser, query: ListAdminAuditQueryDto) {
    this.access.requirePlatformReader(actor);
    return this.queryAuditLogs(query);
  }

  async listOrganizationAuditLogs(
    actor: AuthenticatedUser,
    organizationId: string,
    query: ListAdminAuditQueryDto,
  ) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.queryAuditLogs({ ...query, organizationId });
  }

  async listModerationActions(actor: AuthenticatedUser, query: PageQueryDto) {
    this.access.requirePlatformReader(actor);
    const { page, pageSize, skip } = resolvePage(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.moderationAction.count(),
      this.prisma.moderationAction.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => ({
        id: item.id,
        moderatorUserId: item.moderatorUserId,
        targetType: item.targetType,
        targetId: item.targetId,
        action: item.action,
        reason: item.reason,
        createdAt: item.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    );
  }

  async listComplaints(actor: AuthenticatedUser, query: ListAdminComplaintsQueryDto) {
    this.access.requirePlatformReader(actor);
    return this.queryComplaints(query);
  }

  async listOrganizationComplaints(
    actor: AuthenticatedUser,
    organizationId: string,
    query: ListAdminComplaintsQueryDto,
  ) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.queryComplaints({ ...query, organizationId });
  }

  async listMemories(actor: AuthenticatedUser, query: ListAdminMemoriesQueryDto) {
    this.access.requirePlatformReader(actor);
    return this.queryMemories(query);
  }

  async listOrganizationMemories(
    actor: AuthenticatedUser,
    organizationId: string,
    query: ListAdminMemoriesQueryDto,
  ) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.queryMemories({ ...query, organizationId });
  }

  async moderateMemory(actor: AuthenticatedUser, memoryId: string, dto: ModerateAdminMemoryDto) {
    this.access.requirePlatformReader(actor);
    const memory = await this.prisma.memory.findUnique({ where: { id: memoryId } });
    if (!memory) {
      throw new NotFoundException('Memory was not found');
    }

    const nextStatus =
      dto.action === 'APPROVE' ? 'APPROVED' : dto.action === 'REJECT' ? 'REJECTED' : 'HIDDEN';
    const auditAction =
      dto.action === 'APPROVE'
        ? 'MEMORY_APPROVED'
        : dto.action === 'REJECT'
          ? 'MEMORY_REJECTED'
          : 'MEMORY_HIDDEN';

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.memory.update({
        where: { id: memory.id },
        data: {
          moderationStatus: nextStatus,
          moderatedByUserId: actor.id,
          moderatedAt: new Date(),
          visibility:
            dto.action === 'APPROVE' && memory.ownerPublicConsent
              ? 'PUBLIC_APPROVED'
              : memory.visibility,
        },
      });
      const action = await tx.moderationAction.create({
        data: {
          moderatorUserId: actor.id,
          targetType: 'MEMORY',
          targetId: memory.id,
          action: dto.action,
          reason: dto.reason,
        },
      });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: auditAction,
          resourceType: 'memory',
          resourceId: memory.id,
        },
        tx,
      );
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'MODERATION_ACTION_RECORDED',
          resourceType: 'moderation_action',
          resourceId: action.id,
          metadata: { action: dto.action, targetType: 'MEMORY', targetId: memory.id },
        },
        tx,
      );
      return saved;
    });

    return {
      id: updated.id,
      moderationStatus: updated.moderationStatus,
      visibility: updated.visibility,
    };
  }

  private async queryAuditLogs(query: ListAdminAuditQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: query.action as AuditAction } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.resourceType ? { resourceType: query.resourceType } : {}),
      ...(query.resourceId ? { resourceId: query.resourceId } : {}),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => ({
        id: item.id,
        actorUserId: item.actorUserId,
        action: item.action,
        resourceType: item.resourceType,
        resourceId: item.resourceId,
        organizationId: item.organizationId,
        metadata: item.metadata,
        createdAt: item.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    );
  }

  private async queryComplaints(query: ListAdminComplaintsQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.ComplaintWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.complaint.count({ where }),
      this.prisma.complaint.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.complaints.serialize(item)),
      total,
      page,
      pageSize,
    );
  }

  private async queryMemories(query: ListAdminMemoriesQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.MemoryWhereInput = {
      ...(query.status ? { moderationStatus: query.status } : {}),
      ...(query.organizationId
        ? { tourGroup: { tour: { organizationId: query.organizationId } } }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.memory.count({ where }),
      this.prisma.memory.findMany({
        where,
        include: { tourGroup: { include: { tour: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => ({
        id: item.id,
        tourGroupId: item.tourGroupId,
        organizationId: item.tourGroup.tour.organizationId,
        ownerUserId: item.ownerUserId,
        caption: item.caption,
        visibility: item.visibility,
        moderationStatus: item.moderationStatus,
        createdAt: item.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    );
  }
}
