import { ConflictException, Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { assertCoordinates, decimalToNumber } from '../geo/coordinates.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import type { IngestLocationDto } from './dto/ingest-location.dto.js';
import { GeofenceService } from './geofence.service.js';
import { LocationAccessService } from './location-access.service.js';
import { LocationConsentService } from './location-consent.service.js';
import { evaluateTrackingWindow } from './tracking-window.js';

export interface LocationIngestResult {
  accepted: boolean;
  duplicate: boolean;
  stale: boolean;
  currentUpdated: boolean;
  point: {
    userId: string;
    tourGroupId: string;
    latitude: number;
    longitude: number;
    accuracyMeters: number | null;
    headingDegrees: number | null;
    speedMps: number | null;
    recordedAt: string;
    serverReceivedAt: string;
    clientEventId: string;
    sequence: number | null;
  };
}

@Injectable()
export class LocationIngestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LocationAccessService,
    private readonly consents: LocationConsentService,
    private readonly geofence: GeofenceService,
    private readonly config: AppConfigService,
  ) {}

  async ingest(
    user: AuthenticatedUser,
    groupId: string,
    dto: IngestLocationDto,
  ): Promise<LocationIngestResult> {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireActiveParticipant(user, group);
    await this.consents.requireActiveConsent(user.id, groupId);

    const window = evaluateTrackingWindow({
      status: group.status,
      startsAt: group.startsAt,
      endsAt: group.endsAt,
      preStartGraceSeconds: this.config.locationTrackingPreStartGraceSeconds,
      postEndGraceSeconds: this.config.locationTrackingPostEndGraceSeconds,
    });
    if (!window.allowed) {
      await this.consents.stopSharing(groupId, user.id);
      throw new ConflictException(`Location tracking is not permitted: ${window.reason}`);
    }

    assertCoordinates(dto.latitude, dto.longitude);
    const recordedAt = new Date(dto.recordedAt);
    const serverReceivedAt = new Date();

    const existingEvent = await this.prisma.locationHistory.findUnique({
      where: {
        tourGroupId_userId_clientEventId: {
          tourGroupId: groupId,
          userId: user.id,
          clientEventId: dto.clientEventId,
        },
      },
    });
    if (existingEvent) {
      return {
        accepted: true,
        duplicate: true,
        stale: false,
        currentUpdated: false,
        point: this.serializePoint(existingEvent),
      };
    }

    const sameTimestamp = await this.prisma.locationHistory.findFirst({
      where: { tourGroupId: groupId, userId: user.id, recordedAt },
    });
    if (sameTimestamp) {
      return {
        accepted: true,
        duplicate: true,
        stale: false,
        currentUpdated: false,
        point: this.serializePoint(sameTimestamp),
      };
    }

    const history = await this.prisma.locationHistory.create({
      data: {
        tourGroupId: groupId,
        userId: user.id,
        latitude: dto.latitude,
        longitude: dto.longitude,
        recordedAt,
        serverReceivedAt,
        clientEventId: dto.clientEventId,
        ...(dto.accuracyMeters !== undefined ? { accuracyMeters: dto.accuracyMeters } : {}),
        ...(dto.headingDegrees !== undefined ? { headingDegrees: dto.headingDegrees } : {}),
        ...(dto.speedMps !== undefined ? { speedMps: dto.speedMps } : {}),
        ...(dto.sequence !== undefined ? { sequence: dto.sequence } : {}),
      },
    });
    await this.syncGeography('location_history', history.id, dto.longitude, dto.latitude);

    const current = await this.prisma.memberCurrentLocation.findUnique({
      where: { tourGroupId_userId: { tourGroupId: groupId, userId: user.id } },
    });
    const stale = current !== null && recordedAt.getTime() < current.recordedAt.getTime();
    let currentUpdated = false;
    if (!stale) {
      const saved = await this.prisma.memberCurrentLocation.upsert({
        where: { tourGroupId_userId: { tourGroupId: groupId, userId: user.id } },
        create: {
          tourGroupId: groupId,
          userId: user.id,
          latitude: dto.latitude,
          longitude: dto.longitude,
          recordedAt,
          serverReceivedAt,
          clientEventId: dto.clientEventId,
          ...(dto.accuracyMeters !== undefined ? { accuracyMeters: dto.accuracyMeters } : {}),
          ...(dto.headingDegrees !== undefined ? { headingDegrees: dto.headingDegrees } : {}),
          ...(dto.speedMps !== undefined ? { speedMps: dto.speedMps } : {}),
          ...(dto.sequence !== undefined ? { sequence: dto.sequence } : {}),
        },
        update: {
          latitude: dto.latitude,
          longitude: dto.longitude,
          recordedAt,
          serverReceivedAt,
          clientEventId: dto.clientEventId,
          accuracyMeters: dto.accuracyMeters ?? null,
          headingDegrees: dto.headingDegrees ?? null,
          speedMps: dto.speedMps ?? null,
          sequence: dto.sequence ?? null,
        },
      });
      await this.syncGeography('member_current_locations', saved.id, dto.longitude, dto.latitude);
      currentUpdated = true;
      await this.geofence.evaluateOnIngest(groupId, user.id, dto.latitude, dto.longitude);
    }

    return {
      accepted: true,
      duplicate: false,
      stale,
      currentUpdated,
      point: this.serializePoint(history),
    };
  }

  async getMapSnapshot(user: AuthenticatedUser, groupId: string) {
    const resolved = await this.access.requireGroup(groupId);
    await this.access.requirePrivateRead(user, resolved);
    await this.geofence.evaluateStaleSignals(groupId);
    const tour = await this.prisma.tour.findUnique({
      where: { id: resolved.tourId },
      include: { stops: { orderBy: { sortOrder: 'asc' } } },
    });

    const consents = await this.prisma.locationConsent.findMany({
      where: { tourGroupId: groupId, status: 'GRANTED', sharingMode: 'LIVE', revokedAt: null },
    });
    const consentingUserIds = consents.map((consent) => consent.userId);
    const locations =
      consentingUserIds.length === 0
        ? []
        : await this.prisma.memberCurrentLocation.findMany({
            where: { tourGroupId: groupId, userId: { in: consentingUserIds } },
          });
    const checkpoints = await this.prisma.tourGroupCheckpoint.findMany({
      where: { tourGroupId: groupId },
      orderBy: { sortOrder: 'asc' },
    });

    return {
      tourGroupId: groupId,
      status: resolved.status,
      startsAt: resolved.startsAt.toISOString(),
      endsAt: resolved.endsAt.toISOString(),
      meetingPoint: tour
        ? {
            latitude: decimalToNumber(tour.meetingLatitude),
            longitude: decimalToNumber(tour.meetingLongitude),
            address: tour.meetingAddress,
            label: tour.meetingLabel,
          }
        : null,
      stops:
        tour?.stops.map((stop) => ({
          id: stop.id,
          sortOrder: stop.sortOrder,
          name: stop.name,
          latitude: decimalToNumber(stop.latitude),
          longitude: decimalToNumber(stop.longitude),
        })) ?? [],
      checkpoints: checkpoints.map((checkpoint) => ({
        id: checkpoint.id,
        name: checkpoint.name,
        latitude: decimalToNumber(checkpoint.latitude),
        longitude: decimalToNumber(checkpoint.longitude),
        radiusMeters: checkpoint.radiusMeters,
        sortOrder: checkpoint.sortOrder,
      })),
      members: locations.map((location) => this.serializePoint(location)),
    };
  }

  private async syncGeography(
    table: 'location_history' | 'member_current_locations',
    id: string,
    longitude: number,
    latitude: number,
  ): Promise<void> {
    if (table === 'location_history') {
      await this.prisma.$executeRaw`
        UPDATE location_history
        SET location = ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
        WHERE id = ${id}::uuid
      `;
      return;
    }
    await this.prisma.$executeRaw`
      UPDATE member_current_locations
      SET location = ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
      WHERE id = ${id}::uuid
    `;
  }

  serializePoint(point: {
    userId: string;
    tourGroupId: string;
    latitude: Prisma.Decimal | number;
    longitude: Prisma.Decimal | number;
    accuracyMeters: Prisma.Decimal | number | null;
    headingDegrees: Prisma.Decimal | number | null;
    speedMps: Prisma.Decimal | number | null;
    recordedAt: Date;
    serverReceivedAt: Date;
    clientEventId: string;
    sequence: number | null;
  }) {
    return {
      userId: point.userId,
      tourGroupId: point.tourGroupId,
      latitude: decimalToNumber(point.latitude),
      longitude: decimalToNumber(point.longitude),
      accuracyMeters: point.accuracyMeters === null ? null : decimalToNumber(point.accuracyMeters),
      headingDegrees: point.headingDegrees === null ? null : decimalToNumber(point.headingDegrees),
      speedMps: point.speedMps === null ? null : decimalToNumber(point.speedMps),
      recordedAt: point.recordedAt.toISOString(),
      serverReceivedAt: point.serverReceivedAt.toISOString(),
      clientEventId: point.clientEventId,
      sequence: point.sequence,
    };
  }
}
