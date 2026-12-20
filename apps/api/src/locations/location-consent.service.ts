import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { LocationAccessService } from './location-access.service.js';
import { isActiveConsent } from './tracking-window.js';

@Injectable()
export class LocationConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LocationAccessService,
    private readonly audit: AuditService,
  ) {}

  async getMine(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireActiveParticipant(user, group);
    const consent = await this.prisma.locationConsent.findUnique({
      where: { tourGroupId_userId: { tourGroupId: groupId, userId: user.id } },
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
    if (!consent) {
      return {
        tourGroupId: groupId,
        userId: user.id,
        status: 'REVOKED',
        sharingMode: 'PAUSED',
        grantedAt: null,
        pausedAt: null,
        resumedAt: null,
        revokedAt: null,
        active: false,
        events: [],
      };
    }
    return this.serialize(consent);
  }

  async grant(user: AuthenticatedUser, groupId: string) {
    return this.transition(user, groupId, 'GRANTED');
  }

  async pause(user: AuthenticatedUser, groupId: string) {
    return this.transition(user, groupId, 'PAUSED');
  }

  async resume(user: AuthenticatedUser, groupId: string) {
    return this.transition(user, groupId, 'RESUMED');
  }

  async revoke(user: AuthenticatedUser, groupId: string) {
    return this.transition(user, groupId, 'REVOKED');
  }

  async requireActiveConsent(userId: string, groupId: string): Promise<void> {
    const consent = await this.prisma.locationConsent.findUnique({
      where: { tourGroupId_userId: { tourGroupId: groupId, userId } },
    });
    if (!consent || !isActiveConsent(consent.status, consent.sharingMode, consent.revokedAt)) {
      throw new ForbiddenException('Active location consent is required for this tour group');
    }
  }

  async stopSharing(groupId: string, userId: string): Promise<void> {
    await this.prisma.memberCurrentLocation.deleteMany({
      where: { tourGroupId: groupId, userId },
    });
  }

  async stopGroupTracking(groupId: string): Promise<void> {
    await this.prisma.memberCurrentLocation.deleteMany({
      where: { tourGroupId: groupId },
    });
  }

  private async transition(
    user: AuthenticatedUser,
    groupId: string,
    action: 'GRANTED' | 'PAUSED' | 'RESUMED' | 'REVOKED',
  ) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireActiveParticipant(user, group);

    const existing = await this.prisma.locationConsent.findUnique({
      where: { tourGroupId_userId: { tourGroupId: groupId, userId: user.id } },
    });

    if (action === 'PAUSED' && (!existing || existing.status !== 'GRANTED')) {
      throw new ConflictException('Location sharing can be paused only after consent is granted');
    }
    if (action === 'RESUMED' && (!existing || existing.status !== 'PAUSED')) {
      throw new ConflictException('Location sharing can be resumed only while paused');
    }
    if (action === 'REVOKED' && (!existing || existing.status === 'REVOKED')) {
      throw new ConflictException('Location consent is already revoked or was never granted');
    }

    const now = new Date();
    const consent = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.locationConsent.upsert({
        where: { tourGroupId_userId: { tourGroupId: groupId, userId: user.id } },
        create: {
          tourGroupId: groupId,
          userId: user.id,
          status: action === 'GRANTED' ? 'GRANTED' : 'REVOKED',
          sharingMode: action === 'GRANTED' ? 'LIVE' : 'PAUSED',
          grantedAt: action === 'GRANTED' ? now : null,
          revokedAt: action === 'GRANTED' ? null : now,
        },
        update:
          action === 'GRANTED'
            ? {
                status: 'GRANTED' as const,
                sharingMode: 'LIVE' as const,
                grantedAt: now,
                pausedAt: null,
                revokedAt: null,
                ...(existing?.status === 'REVOKED' ? { resumedAt: now } : {}),
              }
            : action === 'PAUSED'
              ? { status: 'PAUSED' as const, sharingMode: 'PAUSED' as const, pausedAt: now }
              : action === 'RESUMED'
                ? {
                    status: 'GRANTED' as const,
                    sharingMode: 'LIVE' as const,
                    resumedAt: now,
                    pausedAt: null,
                  }
                : { status: 'REVOKED' as const, sharingMode: 'PAUSED' as const, revokedAt: now },
      });

      await tx.locationConsentEvent.create({
        data: {
          consentId: saved.id,
          tourGroupId: groupId,
          userId: user.id,
          actorUserId: user.id,
          action,
        },
      });

      const auditAction =
        action === 'GRANTED'
          ? 'LOCATION_CONSENT_GRANTED'
          : action === 'PAUSED'
            ? 'LOCATION_CONSENT_PAUSED'
            : action === 'RESUMED'
              ? 'LOCATION_CONSENT_RESUMED'
              : 'LOCATION_CONSENT_REVOKED';
      await this.audit.record(
        {
          actorUserId: user.id,
          action: auditAction,
          resourceType: 'location_consent',
          resourceId: saved.id,
          ...(group.tour.organizationId ? { organizationId: group.tour.organizationId } : {}),
        },
        tx,
      );
      return saved;
    });

    if (action === 'PAUSED' || action === 'REVOKED') {
      await this.stopSharing(groupId, user.id);
    }

    const withEvents = await this.prisma.locationConsent.findUniqueOrThrow({
      where: { id: consent.id },
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
    return this.serialize(withEvents);
  }

  private serialize(consent: {
    tourGroupId: string;
    userId: string;
    status: string;
    sharingMode: string;
    grantedAt: Date | null;
    pausedAt: Date | null;
    resumedAt: Date | null;
    revokedAt: Date | null;
    events: Array<{ id: string; action: string; createdAt: Date }>;
  }) {
    return {
      tourGroupId: consent.tourGroupId,
      userId: consent.userId,
      status: consent.status,
      sharingMode: consent.sharingMode,
      grantedAt: consent.grantedAt?.toISOString() ?? null,
      pausedAt: consent.pausedAt?.toISOString() ?? null,
      resumedAt: consent.resumedAt?.toISOString() ?? null,
      revokedAt: consent.revokedAt?.toISOString() ?? null,
      active: isActiveConsent(consent.status, consent.sharingMode, consent.revokedAt),
      events: consent.events.map((event) => ({
        id: event.id,
        action: event.action,
        createdAt: event.createdAt.toISOString(),
      })),
    };
  }
}
