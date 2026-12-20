import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import { PrismaService } from '../database/prisma.service.js';
import { assertIanaTimezone } from '../geo/coordinates.js';
import type { TourGroup } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { TourAuthzService } from '../tours/tour-authz.service.js';
import { ToursService } from '../tours/tours.service.js';
import type { AssignGroupLeaderDto } from './dto/assign-group-leader.dto.js';
import type { CreateTourGroupDto } from './dto/create-tour-group.dto.js';
import type { UpdateGroupMemberDto } from './dto/update-group-member.dto.js';
import type { UpdateTourGroupDto } from './dto/update-tour-group.dto.js';
import { GroupAuthzService } from './group-authz.service.js';

@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupAuthz: GroupAuthzService,
    private readonly tourAuthz: TourAuthzService,
    private readonly tours: ToursService,
    private readonly audit: AuditService,
  ) {}

  async create(user: AuthenticatedUser, tourId: string, dto: CreateTourGroupDto) {
    const tour = await this.tourAuthz.requireTour(tourId);
    await this.tourAuthz.requireManage(user, tour);
    if (tour.status === 'ARCHIVED') {
      throw new ConflictException('Groups cannot be created for archived tours');
    }

    assertIanaTimezone(dto.timezone);
    if (new Date(dto.endsAt) <= new Date(dto.startsAt)) {
      throw new BadRequestException('Group end must be after start');
    }
    if (dto.capacity > tour.defaultCapacity) {
      throw new BadRequestException('Group capacity cannot exceed the tour default capacity');
    }
    await this.tours.assertGroupCapacityEntitlement(tour, dto.capacity);

    if (dto.scheduleId) {
      const schedule = await this.prisma.tourSchedule.findUnique({ where: { id: dto.scheduleId } });
      if (!schedule || schedule.tourId !== tourId) {
        throw new NotFoundException('Tour schedule was not found');
      }
    }

    const primaryLeaderUserId = dto.primaryLeaderUserId ?? user.id;
    const leader = await this.prisma.user.findUnique({
      where: { id: primaryLeaderUserId },
      include: { roles: true },
    });
    if (!leader) {
      throw new NotFoundException('Primary leader was not found');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const group = await tx.tourGroup.create({
        data: {
          tourId,
          title: dto.title,
          capacity: dto.capacity,
          timezone: dto.timezone,
          startsAt: new Date(dto.startsAt),
          endsAt: new Date(dto.endsAt),
          status: 'DRAFT',
          ...(dto.scheduleId ? { scheduleId: dto.scheduleId } : {}),
        },
      });
      await tx.tourGroupLeader.create({
        data: {
          tourGroupId: group.id,
          userId: primaryLeaderUserId,
          role: 'PRIMARY',
        },
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'TOUR_GROUP_CREATED',
          resourceType: 'tour_group',
          resourceId: group.id,
          ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
        },
        tx,
      );
      return group;
    });

    return this.getById(user, created.id);
  }

  async listForTour(user: AuthenticatedUser, tourId: string, query: PageQueryDto) {
    const tour = await this.tourAuthz.requireTour(tourId);
    await this.tourAuthz.requireManage(user, tour);
    const { page, pageSize, skip } = resolvePage(query);
    const where = { tourId };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.tourGroup.count({ where }),
      this.prisma.tourGroup.findMany({
        where,
        include: { leaders: true },
        orderBy: { startsAt: 'asc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serialize(item, true)),
      total,
      page,
      pageSize,
    );
  }

  async getById(user: AuthenticatedUser, groupId: string) {
    const group = await this.prisma.tourGroup.findUnique({
      where: { id: groupId },
      include: { tour: true, leaders: true },
    });
    if (!group) {
      throw new NotFoundException('Tour group was not found');
    }
    await this.groupAuthz.requirePrivateRead(user, group);
    return this.serialize(group, true);
  }

  async update(user: AuthenticatedUser, groupId: string, dto: UpdateTourGroupDto) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    if (dto.timezone) {
      assertIanaTimezone(dto.timezone);
    }
    if (dto.capacity !== undefined) {
      const occupied = group.reservedSeats + group.confirmedSeats;
      if (dto.capacity < occupied) {
        throw new ConflictException('Group capacity cannot drop below occupied seats');
      }
      await this.tours.assertGroupCapacityEntitlement(group.tour, dto.capacity);
    }

    const updated = await this.prisma.tourGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.title ? { title: dto.title } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.capacity ? { capacity: dto.capacity } : {}),
        ...(dto.timezone ? { timezone: dto.timezone } : {}),
        ...(dto.startsAt ? { startsAt: new Date(dto.startsAt) } : {}),
        ...(dto.endsAt ? { endsAt: new Date(dto.endsAt) } : {}),
      },
      include: { leaders: true },
    });
    if (updated.status === 'COMPLETED' || updated.status === 'CANCELED') {
      await this.prisma.memberCurrentLocation.deleteMany({ where: { tourGroupId: groupId } });
    }
    await this.audit.record({
      actorUserId: user.id,
      action: 'TOUR_GROUP_UPDATED',
      resourceType: 'tour_group',
      resourceId: groupId,
      ...(group.tour.organizationId ? { organizationId: group.tour.organizationId } : {}),
    });
    return this.serialize(updated, true);
  }

  async assignLeader(user: AuthenticatedUser, groupId: string, dto: AssignGroupLeaderDto) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    const target = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!target) {
      throw new NotFoundException('Leader user was not found');
    }

    const role = dto.role ?? 'CO_LEADER';
    await this.prisma.$transaction(async (tx) => {
      if (role === 'PRIMARY') {
        await tx.tourGroupLeader.updateMany({
          where: { tourGroupId: groupId, role: 'PRIMARY' },
          data: { role: 'CO_LEADER' },
        });
      }
      await tx.tourGroupLeader.upsert({
        where: { tourGroupId_userId: { tourGroupId: groupId, userId: dto.userId } },
        create: { tourGroupId: groupId, userId: dto.userId, role },
        update: { role },
      });
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'TOUR_GROUP_LEADER_ASSIGNED',
          resourceType: 'tour_group',
          resourceId: groupId,
          metadata: { userId: dto.userId, role },
        },
        tx,
      );
    });

    return this.getById(user, groupId);
  }

  async listMembers(user: AuthenticatedUser, groupId: string, query: PageQueryDto) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requirePrivateRead(user, group);
    const { page, pageSize, skip } = resolvePage(query);
    const where = { tourGroupId: groupId };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.tourGroupMember.count({ where }),
      this.prisma.tourGroupMember.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => ({
        id: item.id,
        userId: item.userId,
        bookingId: item.bookingId,
        status: item.status,
        createdAt: item.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    );
  }

  async updateMember(
    user: AuthenticatedUser,
    groupId: string,
    memberId: string,
    dto: UpdateGroupMemberDto,
  ) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    const member = await this.prisma.tourGroupMember.findUnique({ where: { id: memberId } });
    if (!member || member.tourGroupId !== groupId) {
      throw new NotFoundException('Tour group member was not found');
    }
    const updated = await this.prisma.tourGroupMember.update({
      where: { id: memberId },
      data: { status: dto.status },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'TOUR_GROUP_MEMBER_UPDATED',
      resourceType: 'tour_group_member',
      resourceId: memberId,
      metadata: { status: dto.status },
    });
    return {
      id: updated.id,
      userId: updated.userId,
      bookingId: updated.bookingId,
      status: updated.status,
    };
  }

  async startOperations(user: AuthenticatedUser, groupId: string) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    if (group.status !== 'OPEN' && group.status !== 'FULL') {
      throw new ConflictException('Tour group operations can start only from OPEN or FULL');
    }
    await this.prisma.tourGroup.update({
      where: { id: groupId },
      data: { status: 'IN_PROGRESS' },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'TOUR_GROUP_STARTED',
      resourceType: 'tour_group',
      resourceId: groupId,
      ...(group.tour.organizationId ? { organizationId: group.tour.organizationId } : {}),
    });
    return this.getById(user, groupId);
  }

  async endOperations(user: AuthenticatedUser, groupId: string) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    if (group.status !== 'IN_PROGRESS') {
      throw new ConflictException('Tour group operations can end only while IN_PROGRESS');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.tourGroup.update({
        where: { id: groupId },
        data: { status: 'COMPLETED' },
      });
      await tx.memberCurrentLocation.deleteMany({ where: { tourGroupId: groupId } });
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'TOUR_GROUP_ENDED',
      resourceType: 'tour_group',
      resourceId: groupId,
      ...(group.tour.organizationId ? { organizationId: group.tour.organizationId } : {}),
    });
    return this.getById(user, groupId);
  }

  serialize(
    group: TourGroup & {
      leaders?: Array<{ id: string; userId: string; role: string }>;
    },
    includeSeats: boolean,
  ) {
    return {
      id: group.id,
      tourId: group.tourId,
      scheduleId: group.scheduleId,
      title: group.title,
      status: group.status,
      capacity: group.capacity,
      reservedSeats: includeSeats ? group.reservedSeats : undefined,
      confirmedSeats: includeSeats ? group.confirmedSeats : undefined,
      remainingSeats: group.capacity - group.reservedSeats - group.confirmedSeats,
      timezone: group.timezone,
      startsAt: group.startsAt.toISOString(),
      endsAt: group.endsAt.toISOString(),
      leaders: group.leaders?.map((leader) => ({
        id: leader.id,
        userId: leader.userId,
        role: leader.role,
      })),
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
    };
  }
}
