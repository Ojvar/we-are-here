import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { LocationAccessService } from './location-access.service.js';

@Injectable()
export class LocationRetentionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LocationAccessService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async deleteOwnHistory(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireActiveParticipant(user, group);
    const deleted = await this.prisma.locationHistory.deleteMany({
      where: { tourGroupId: groupId, userId: user.id },
    });
    await this.prisma.memberCurrentLocation.deleteMany({
      where: { tourGroupId: groupId, userId: user.id },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'LOCATION_HISTORY_DELETED',
      resourceType: 'location_history',
      resourceId: groupId,
      metadata: { deletedCount: deleted.count },
    });
    return { deletedCount: deleted.count };
  }

  async listOwnHistory(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireActiveParticipant(user, group);
    const items = await this.prisma.locationHistory.findMany({
      where: { tourGroupId: groupId, userId: user.id },
      orderBy: { recordedAt: 'asc' },
    });
    return {
      items: items.map((item) => ({
        id: item.id,
        latitude: Number(item.latitude.toString()),
        longitude: Number(item.longitude.toString()),
        recordedAt: item.recordedAt.toISOString(),
        serverReceivedAt: item.serverReceivedAt.toISOString(),
        clientEventId: item.clientEventId,
        sequence: item.sequence,
      })),
    };
  }

  async purgeExpired(actor?: AuthenticatedUser) {
    if (actor && !actor.roles.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException('Only platform admins can purge expired location history');
    }
    const cutoff = new Date(Date.now() - this.config.locationHistoryRetentionMs);
    const deleted = await this.prisma.locationHistory.deleteMany({
      where: { recordedAt: { lt: cutoff } },
    });
    await this.audit.record({
      ...(actor ? { actorUserId: actor.id } : {}),
      action: 'LOCATION_HISTORY_PURGED',
      resourceType: 'location_history',
      metadata: { deletedCount: deleted.count, cutoff: cutoff.toISOString() },
    });
    return { deletedCount: deleted.count, cutoff: cutoff.toISOString() };
  }
}
