import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma, SupportNote } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { AdminAccessService } from './admin-access.service.js';
import type { CreateSupportNoteDto } from './dto/create-support-note.dto.js';
import type { ListSupportNotesQueryDto } from './dto/list-support-notes-query.dto.js';

@Injectable()
export class AdminSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AdminAccessService,
  ) {}

  async overview(actor: AuthenticatedUser) {
    this.access.requirePlatformReader(actor);
    return this.buildOverview();
  }

  async organizationOverview(actor: AuthenticatedUser, organizationId: string) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.buildOverview(organizationId);
  }

  async listNotes(actor: AuthenticatedUser, query: ListSupportNotesQueryDto) {
    this.access.requirePlatformReader(actor);
    return this.queryNotes(query);
  }

  async listOrganizationNotes(
    actor: AuthenticatedUser,
    organizationId: string,
    query: ListSupportNotesQueryDto,
  ) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.queryNotes({ ...query, organizationId });
  }

  async createNote(actor: AuthenticatedUser, dto: CreateSupportNoteDto) {
    this.access.requirePlatformReader(actor);
    return this.writeNote(actor, dto);
  }

  async createOrganizationNote(
    actor: AuthenticatedUser,
    organizationId: string,
    dto: CreateSupportNoteDto,
  ) {
    await this.access.requireOrganizationAdmin(actor, organizationId);
    return this.writeNote(actor, { ...dto, organizationId });
  }

  private async buildOverview(organizationId?: string) {
    const complaintWhere: Prisma.ComplaintWhereInput = {
      status: { in: ['OPEN', 'UNDER_REVIEW'] },
      ...(organizationId ? { organizationId } : {}),
    };
    const bookingWhere: Prisma.BookingWhereInput = organizationId
      ? { tour: { organizationId } }
      : {};
    const [openComplaints, recentBookings, suspendedUsers] = await Promise.all([
      this.prisma.complaint.findMany({
        where: complaintWhere,
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.booking.findMany({
        where: bookingWhere,
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      organizationId
        ? this.prisma.organizationMember.findMany({
            where: { organizationId, user: { status: 'SUSPENDED' } },
            include: { user: { include: { profile: true } } },
            take: 10,
          })
        : this.prisma.user.findMany({
            where: { status: 'SUSPENDED' },
            include: { profile: true },
            take: 10,
          }),
    ]);

    return {
      scope: organizationId ? 'organization' : 'platform',
      organizationId: organizationId ?? null,
      openComplaints: openComplaints.map((item) => ({
        id: item.id,
        status: item.status,
        targetType: item.targetType,
        category: item.category,
        createdAt: item.createdAt.toISOString(),
      })),
      recentBookings: recentBookings.map((item) => ({
        id: item.id,
        status: item.status,
        tourId: item.tourId,
        createdAt: item.createdAt.toISOString(),
      })),
      suspendedUsers: organizationId
        ? (
            suspendedUsers as Array<{
              userId: string;
              user: { email: string | null; profile: { displayName: string } | null };
            }>
          ).map((item) => ({
            id: item.userId,
            email: item.user.email,
            displayName: item.user.profile?.displayName ?? null,
          }))
        : (
            suspendedUsers as Array<{
              id: string;
              email: string | null;
              profile: { displayName: string } | null;
            }>
          ).map((item) => ({
            id: item.id,
            email: item.email,
            displayName: item.profile?.displayName ?? null,
          })),
    };
  }

  private async queryNotes(query: ListSupportNotesQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.SupportNoteWhereInput = {
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.supportNote.count({ where }),
      this.prisma.supportNote.findMany({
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

  private async writeNote(actor: AuthenticatedUser, dto: CreateSupportNoteDto) {
    await this.assertTargetExists(dto);
    const created = await this.prisma.supportNote.create({
      data: {
        authorUserId: actor.id,
        targetType: dto.targetType,
        targetId: dto.targetId,
        body: dto.body.trim(),
        ...(dto.organizationId ? { organizationId: dto.organizationId } : {}),
      },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'SUPPORT_NOTE_CREATED',
      resourceType: 'support_note',
      resourceId: created.id,
      ...(dto.organizationId ? { organizationId: dto.organizationId } : {}),
      metadata: { targetType: dto.targetType, targetId: dto.targetId },
    });
    return this.serialize(created);
  }

  private async assertTargetExists(dto: CreateSupportNoteDto): Promise<void> {
    if (dto.targetType === 'USER') {
      const user = await this.prisma.user.findUnique({ where: { id: dto.targetId } });
      if (!user) {
        throw new NotFoundException('Support note target was not found');
      }
      return;
    }
    if (dto.targetType === 'ORGANIZATION') {
      const organization = await this.prisma.organization.findUnique({
        where: { id: dto.targetId },
      });
      if (!organization) {
        throw new NotFoundException('Support note target was not found');
      }
      return;
    }
    if (dto.targetType === 'BOOKING') {
      const booking = await this.prisma.booking.findUnique({ where: { id: dto.targetId } });
      if (!booking) {
        throw new NotFoundException('Support note target was not found');
      }
      return;
    }
    if (dto.targetType === 'COMPLAINT') {
      const complaint = await this.prisma.complaint.findUnique({ where: { id: dto.targetId } });
      if (!complaint) {
        throw new NotFoundException('Support note target was not found');
      }
      return;
    }
    const tour = await this.prisma.tour.findUnique({ where: { id: dto.targetId } });
    if (!tour) {
      throw new NotFoundException('Support note target was not found');
    }
  }

  private serialize(note: SupportNote) {
    return {
      id: note.id,
      authorUserId: note.authorUserId,
      organizationId: note.organizationId,
      targetType: note.targetType,
      targetId: note.targetId,
      body: note.body,
      createdAt: note.createdAt.toISOString(),
    };
  }
}
