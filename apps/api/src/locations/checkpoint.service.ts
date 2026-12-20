import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { assertCoordinates, decimalToNumber, haversineDistanceMeters } from '../geo/coordinates.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import type { CheckinCheckpointDto } from './dto/checkin-checkpoint.dto.js';
import type { CreateCheckpointDto } from './dto/create-checkpoint.dto.js';
import { LocationAccessService } from './location-access.service.js';

@Injectable()
export class CheckpointService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LocationAccessService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async create(user: AuthenticatedUser, groupId: string, dto: CreateCheckpointDto) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireManage(user, group);
    assertCoordinates(dto.latitude, dto.longitude);
    if (dto.tourStopId) {
      const stop = await this.prisma.tourStop.findUnique({ where: { id: dto.tourStopId } });
      if (!stop || stop.tourId !== group.tourId) {
        throw new NotFoundException('Tour stop was not found');
      }
    }
    const created = await this.prisma.tourGroupCheckpoint.create({
      data: {
        tourGroupId: groupId,
        createdByUserId: user.id,
        name: dto.name,
        latitude: dto.latitude,
        longitude: dto.longitude,
        radiusMeters: dto.radiusMeters ?? this.config.locationDefaultCheckpointRadiusMeters,
        sortOrder: dto.sortOrder,
        ...(dto.tourStopId ? { tourStopId: dto.tourStopId } : {}),
      },
    });
    await this.syncGeography(created.id, dto.longitude, dto.latitude);
    await this.audit.record({
      actorUserId: user.id,
      action: 'CHECKPOINT_CREATED',
      resourceType: 'tour_group_checkpoint',
      resourceId: created.id,
    });
    return this.serialize(created);
  }

  async deriveFromStops(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireManage(user, group);
    const stops = await this.prisma.tourStop.findMany({
      where: { tourId: group.tourId },
      orderBy: { sortOrder: 'asc' },
    });
    const created = [];
    for (const stop of stops) {
      const existing = await this.prisma.tourGroupCheckpoint.findUnique({
        where: { tourGroupId_sortOrder: { tourGroupId: groupId, sortOrder: stop.sortOrder } },
      });
      if (existing) {
        created.push(existing);
        continue;
      }
      const checkpoint = await this.prisma.tourGroupCheckpoint.create({
        data: {
          tourGroupId: groupId,
          tourStopId: stop.id,
          createdByUserId: user.id,
          name: stop.name,
          latitude: stop.latitude,
          longitude: stop.longitude,
          radiusMeters: this.config.locationDefaultCheckpointRadiusMeters,
          sortOrder: stop.sortOrder,
        },
      });
      await this.syncGeography(
        checkpoint.id,
        decimalToNumber(stop.longitude),
        decimalToNumber(stop.latitude),
      );
      created.push(checkpoint);
    }
    return { items: created.map((item) => this.serialize(item)) };
  }

  async list(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requirePrivateRead(user, group);
    const items = await this.prisma.tourGroupCheckpoint.findMany({
      where: { tourGroupId: groupId },
      orderBy: { sortOrder: 'asc' },
    });
    return { items: items.map((item) => this.serialize(item)) };
  }

  async checkIn(
    user: AuthenticatedUser,
    groupId: string,
    checkpointId: string,
    dto: CheckinCheckpointDto,
  ) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireActiveParticipant(user, group);
    const checkpoint = await this.prisma.tourGroupCheckpoint.findUnique({
      where: { id: checkpointId },
    });
    if (!checkpoint || checkpoint.tourGroupId !== groupId) {
      throw new NotFoundException('Checkpoint was not found');
    }

    let latitude = dto.latitude;
    let longitude = dto.longitude;
    if (latitude === undefined || longitude === undefined) {
      const current = await this.prisma.memberCurrentLocation.findUnique({
        where: { tourGroupId_userId: { tourGroupId: groupId, userId: user.id } },
      });
      if (current) {
        latitude = decimalToNumber(current.latitude);
        longitude = decimalToNumber(current.longitude);
      }
    }

    let distanceMeters: number | null = null;
    if (dto.method === 'PROXIMITY') {
      if (latitude === undefined || longitude === undefined) {
        throw new BadRequestException(
          'Proximity check-in requires a current or submitted location',
        );
      }
      assertCoordinates(latitude, longitude);
      distanceMeters = haversineDistanceMeters(
        latitude,
        longitude,
        decimalToNumber(checkpoint.latitude),
        decimalToNumber(checkpoint.longitude),
      );
      if (distanceMeters > checkpoint.radiusMeters) {
        throw new ConflictException('Check-in location is outside the checkpoint radius');
      }
    }

    const existing = await this.prisma.checkpointCheckin.findUnique({
      where: { checkpointId_userId: { checkpointId, userId: user.id } },
    });
    if (existing) {
      return this.serializeCheckin(existing);
    }

    const created = await this.prisma.checkpointCheckin.create({
      data: {
        checkpointId,
        tourGroupId: groupId,
        userId: user.id,
        method: dto.method,
        ...(latitude !== undefined ? { latitude } : {}),
        ...(longitude !== undefined ? { longitude } : {}),
        ...(distanceMeters !== null ? { distanceMeters } : {}),
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'CHECKPOINT_CHECKED_IN',
      resourceType: 'checkpoint_checkin',
      resourceId: created.id,
    });
    return this.serializeCheckin(created);
  }

  async attendance(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireManage(user, group);
    const [members, leaders, checkpoints, checkins] = await Promise.all([
      this.prisma.tourGroupMember.findMany({
        where: { tourGroupId: groupId, status: 'ACTIVE' },
      }),
      this.prisma.tourGroupLeader.findMany({ where: { tourGroupId: groupId } }),
      this.prisma.tourGroupCheckpoint.findMany({
        where: { tourGroupId: groupId },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.checkpointCheckin.findMany({ where: { tourGroupId: groupId } }),
    ]);
    const participantIds = [
      ...new Set([
        ...members.map((member) => member.userId),
        ...leaders.map((leader) => leader.userId),
      ]),
    ];
    return {
      tourGroupId: groupId,
      checkpoints: checkpoints.map((checkpoint) => this.serialize(checkpoint)),
      participants: participantIds.map((userId) => ({
        userId,
        checkins: checkins
          .filter((checkin) => checkin.userId === userId)
          .map((checkin) => this.serializeCheckin(checkin)),
      })),
    };
  }

  private async syncGeography(id: string, longitude: number, latitude: number): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE tour_group_checkpoints
      SET location = ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
      WHERE id = ${id}::uuid
    `;
  }

  private serialize(checkpoint: {
    id: string;
    tourGroupId: string;
    tourStopId: string | null;
    name: string;
    latitude: { toString(): string } | number;
    longitude: { toString(): string } | number;
    radiusMeters: number;
    sortOrder: number;
  }) {
    return {
      id: checkpoint.id,
      tourGroupId: checkpoint.tourGroupId,
      tourStopId: checkpoint.tourStopId,
      name: checkpoint.name,
      latitude: decimalToNumber(checkpoint.latitude),
      longitude: decimalToNumber(checkpoint.longitude),
      radiusMeters: checkpoint.radiusMeters,
      sortOrder: checkpoint.sortOrder,
    };
  }

  private serializeCheckin(checkin: {
    id: string;
    checkpointId: string;
    tourGroupId: string;
    userId: string;
    method: string;
    checkedInAt: Date;
    distanceMeters: { toString(): string } | number | null;
  }) {
    return {
      id: checkin.id,
      checkpointId: checkin.checkpointId,
      tourGroupId: checkin.tourGroupId,
      userId: checkin.userId,
      method: checkin.method,
      distanceMeters:
        checkin.distanceMeters === null ? null : decimalToNumber(checkin.distanceMeters),
      checkedInAt: checkin.checkedInAt.toISOString(),
    };
  }
}
