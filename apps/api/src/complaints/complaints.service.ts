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
import type { Complaint } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { canTransitionComplaint } from './complaint-transitions.js';
import type { CreateComplaintDto } from './dto/create-complaint.dto.js';
import type { CreateModerationActionDto } from './dto/moderation-action.dto.js';
import type { ResolveComplaintDto } from './dto/resolve-complaint.dto.js';

@Injectable()
export class ComplaintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(user: AuthenticatedUser, dto: CreateComplaintDto) {
    const links = await this.resolveTarget(dto.targetType, dto.targetId);
    const evidenceMediaIds = dto.evidenceMediaIds ?? [];
    for (const mediaId of evidenceMediaIds) {
      const asset = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
      if (!asset || asset.ownerUserId !== user.id || asset.status !== 'READY') {
        throw new ForbiddenException(
          'Complaint evidence must be ready media owned by the complainant',
        );
      }
    }

    const created = await this.prisma.complaint.create({
      data: {
        complainantUserId: user.id,
        targetType: dto.targetType,
        targetId: dto.targetId,
        category: dto.category,
        description: dto.description,
        evidenceMediaIds,
        ...links,
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'COMPLAINT_FILED',
      resourceType: 'complaint',
      resourceId: created.id,
      ...(links.organizationId ? { organizationId: links.organizationId } : {}),
    });
    return this.serialize(created);
  }

  async listMine(user: AuthenticatedUser, query: PageQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where = { complainantUserId: user.id };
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
      items.map((item) => this.serialize(item)),
      total,
      page,
      pageSize,
    );
  }

  async getById(user: AuthenticatedUser, complaintId: string) {
    const complaint = await this.requireComplaint(complaintId);
    if (complaint.complainantUserId !== user.id && !this.isPlatformModerator(user)) {
      throw new ForbiddenException('You do not have access to this complaint');
    }
    return this.serialize(complaint);
  }

  async listAdmin(user: AuthenticatedUser, query: PageQueryDto) {
    this.requirePlatformModerator(user);
    const { page, pageSize, skip } = resolvePage(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.complaint.count(),
      this.prisma.complaint.findMany({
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

  async startReview(user: AuthenticatedUser, complaintId: string, dto: ResolveComplaintDto) {
    return this.transition(user, complaintId, 'UNDER_REVIEW', dto, 'WARN');
  }

  async resolve(user: AuthenticatedUser, complaintId: string, dto: ResolveComplaintDto) {
    return this.transition(user, complaintId, 'RESOLVED', dto, 'RESOLVE_COMPLAINT');
  }

  async dismiss(user: AuthenticatedUser, complaintId: string, dto: ResolveComplaintDto) {
    return this.transition(user, complaintId, 'DISMISSED', dto, 'DISMISS_COMPLAINT');
  }

  async recordAction(user: AuthenticatedUser, dto: CreateModerationActionDto) {
    this.requirePlatformModerator(user);
    const created = await this.prisma.$transaction(async (tx) => {
      const action = await tx.moderationAction.create({
        data: {
          moderatorUserId: user.id,
          targetType: dto.targetType,
          targetId: dto.targetId,
          action: dto.action,
          reason: dto.reason,
        },
      });
      if (dto.action === 'HIDE' && dto.targetType === 'REVIEW') {
        await tx.tourReview.update({
          where: { id: dto.targetId },
          data: { status: 'HIDDEN' },
        });
        await this.audit.record(
          {
            actorUserId: user.id,
            action: 'TOUR_REVIEW_HIDDEN',
            resourceType: 'tour_review',
            resourceId: dto.targetId,
          },
          tx,
        );
      }
      if (dto.action === 'HIDE' && dto.targetType === 'MEMORY') {
        await tx.memory.update({
          where: { id: dto.targetId },
          data: { moderationStatus: 'HIDDEN' },
        });
      }
      if (dto.action === 'HIDE' && dto.targetType === 'COMMENT') {
        await tx.memoryComment.update({
          where: { id: dto.targetId },
          data: { hidden: true },
        });
      }
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'MODERATION_ACTION_RECORDED',
          resourceType: 'moderation_action',
          resourceId: action.id,
          metadata: { action: dto.action, targetType: dto.targetType, targetId: dto.targetId },
        },
        tx,
      );
      return action;
    });
    return this.serializeAction(created);
  }

  async listActions(user: AuthenticatedUser, query: PageQueryDto) {
    this.requirePlatformModerator(user);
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
      items.map((item) => this.serializeAction(item)),
      total,
      page,
      pageSize,
    );
  }

  private async transition(
    user: AuthenticatedUser,
    complaintId: string,
    toStatus: 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED',
    dto: ResolveComplaintDto,
    action: 'WARN' | 'RESOLVE_COMPLAINT' | 'DISMISS_COMPLAINT',
  ) {
    this.requirePlatformModerator(user);
    const complaint = await this.requireComplaint(complaintId);
    if (!canTransitionComplaint(complaint.status, toStatus)) {
      throw new ConflictException('Invalid complaint status transition');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.complaint.update({
        where: { id: complaint.id },
        data: {
          status: toStatus,
          reviewedByUserId: user.id,
          reviewedAt: new Date(),
          ...(toStatus === 'RESOLVED' || toStatus === 'DISMISSED'
            ? { resolvedAt: new Date() }
            : {}),
          ...(dto.resolutionNote ? { resolutionNote: dto.resolutionNote } : {}),
        },
      });
      await tx.moderationAction.create({
        data: {
          moderatorUserId: user.id,
          targetType: 'COMPLAINT',
          targetId: complaint.id,
          action,
          reason: dto.reason,
        },
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'COMPLAINT_STATUS_CHANGED',
          resourceType: 'complaint',
          resourceId: complaint.id,
          metadata: { from: complaint.status, to: toStatus, reason: dto.reason },
        },
        tx,
      );
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'MODERATION_ACTION_RECORDED',
          resourceType: 'moderation_action',
          resourceId: complaint.id,
          metadata: { action, targetType: 'COMPLAINT' },
        },
        tx,
      );
      return saved;
    });
    return this.serialize(updated);
  }

  private async resolveTarget(
    targetType: CreateComplaintDto['targetType'],
    targetId: string,
  ): Promise<{
    tourId?: string;
    tourGroupId?: string;
    leaderUserId?: string;
    organizationId?: string;
    memoryId?: string;
    commentId?: string;
    reviewId?: string;
  }> {
    if (targetType === 'TOUR') {
      const tour = await this.prisma.tour.findUnique({ where: { id: targetId } });
      if (!tour) {
        throw new NotFoundException('Complaint target was not found');
      }
      return {
        tourId: tour.id,
        ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
      };
    }
    if (targetType === 'TOUR_GROUP') {
      const group = await this.prisma.tourGroup.findUnique({
        where: { id: targetId },
        include: { tour: true },
      });
      if (!group) {
        throw new NotFoundException('Complaint target was not found');
      }
      return {
        tourId: group.tourId,
        tourGroupId: group.id,
        ...(group.tour.organizationId ? { organizationId: group.tour.organizationId } : {}),
      };
    }
    if (targetType === 'LEADER') {
      const user = await this.prisma.user.findUnique({ where: { id: targetId } });
      if (!user) {
        throw new NotFoundException('Complaint target was not found');
      }
      return { leaderUserId: user.id };
    }
    if (targetType === 'ORGANIZATION') {
      const organization = await this.prisma.organization.findUnique({ where: { id: targetId } });
      if (!organization) {
        throw new NotFoundException('Complaint target was not found');
      }
      return { organizationId: organization.id };
    }
    if (targetType === 'MEMORY') {
      const memory = await this.prisma.memory.findUnique({ where: { id: targetId } });
      if (!memory) {
        throw new NotFoundException('Complaint target was not found');
      }
      return { memoryId: memory.id, tourGroupId: memory.tourGroupId };
    }
    if (targetType === 'COMMENT') {
      const comment = await this.prisma.memoryComment.findUnique({ where: { id: targetId } });
      if (!comment) {
        throw new NotFoundException('Complaint target was not found');
      }
      return { commentId: comment.id, memoryId: comment.memoryId };
    }
    const review = await this.prisma.tourReview.findUnique({ where: { id: targetId } });
    if (!review) {
      throw new NotFoundException('Complaint target was not found');
    }
    return { reviewId: review.id, tourId: review.tourId, tourGroupId: review.tourGroupId };
  }

  private async requireComplaint(complaintId: string): Promise<Complaint> {
    const complaint = await this.prisma.complaint.findUnique({ where: { id: complaintId } });
    if (!complaint) {
      throw new NotFoundException('Complaint was not found');
    }
    return complaint;
  }

  private isPlatformModerator(user: AuthenticatedUser): boolean {
    return user.roles.includes('PLATFORM_ADMIN') || user.roles.includes('SUPPORT_AGENT');
  }

  private requirePlatformModerator(user: AuthenticatedUser): void {
    if (!this.isPlatformModerator(user)) {
      throw new ForbiddenException('Platform moderator role is required');
    }
  }

  serialize(complaint: Complaint) {
    return {
      id: complaint.id,
      complainantUserId: complaint.complainantUserId,
      targetType: complaint.targetType,
      targetId: complaint.targetId,
      category: complaint.category,
      description: complaint.description,
      evidenceMediaIds: complaint.evidenceMediaIds,
      status: complaint.status,
      resolutionNote: complaint.resolutionNote,
      createdAt: complaint.createdAt.toISOString(),
      resolvedAt: complaint.resolvedAt?.toISOString() ?? null,
    };
  }

  private serializeAction(action: {
    id: string;
    moderatorUserId: string;
    targetType: string;
    targetId: string;
    action: string;
    reason: string;
    createdAt: Date;
  }) {
    return {
      id: action.id,
      moderatorUserId: action.moderatorUserId,
      targetType: action.targetType,
      targetId: action.targetId,
      action: action.action,
      reason: action.reason,
      createdAt: action.createdAt.toISOString(),
    };
  }
}
