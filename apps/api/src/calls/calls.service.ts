import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { ChatAccessService } from '../chat/chat-access.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { assertDriverModeInactive, DriverModeService } from '../driver-mode/driver-mode.service.js';
import type { CallSession, CallSessionKind, Tour, TourGroup } from '../generated/prisma/client.js';
import { GroupAuthzService } from '../groups/group-authz.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { REALTIME_MEDIA_PROVIDER } from '../integrations/adapter.tokens.js';
import type { RealtimeMediaProvider } from '../integrations/realtime-media-provider.js';
import { EntitlementsService } from '../plans/entitlements.service.js';

@Injectable()
export class CallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupAuthz: GroupAuthzService,
    private readonly access: ChatAccessService,
    private readonly driverMode: DriverModeService,
    private readonly entitlements: EntitlementsService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    @Inject(REALTIME_MEDIA_PROVIDER) private readonly rtc: RealtimeMediaProvider,
  ) {}

  async start(user: AuthenticatedUser, groupId: string, kind: CallSessionKind) {
    const group = await this.requireParticipant(user, groupId);
    await this.requireCallEntitlement(group, kind);
    if (kind === 'VIDEO') {
      assertDriverModeInactive(
        await this.driverMode.isActive(user.id, group.id),
        'video call publishing',
      );
    }

    const session = await this.prisma.callSession.create({
      data: {
        tourGroupId: group.id,
        createdByUserId: user.id,
        kind,
        roomName: `tg_${group.id}_${kind.toLowerCase()}_${Date.now()}`,
        participants: { create: { userId: user.id } },
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'CALL_SESSION_STARTED',
      resourceType: 'call_session',
      resourceId: session.id,
    });
    return this.serializeSession(session);
  }

  async list(user: AuthenticatedUser, groupId: string) {
    const group = await this.requireParticipant(user, groupId);
    const sessions = await this.prisma.callSession.findMany({
      where: { tourGroupId: group.id },
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
    return { items: sessions.map((session) => this.serializeSession(session)) };
  }

  async get(user: AuthenticatedUser, groupId: string, sessionId: string) {
    const session = await this.requireSession(user, groupId, sessionId);
    return this.serializeSession(session);
  }

  async end(user: AuthenticatedUser, groupId: string, sessionId: string) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    const session = await this.requireSessionRecord(group.id, sessionId);
    if (session.status === 'ENDED') {
      return this.serializeSession(session);
    }
    const ended = await this.prisma.callSession.update({
      where: { id: session.id },
      data: {
        status: 'ENDED',
        endedAt: new Date(),
        floorHolderUserId: null,
        floorAcquiredAt: null,
        floorExpiresAt: null,
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'CALL_SESSION_ENDED',
      resourceType: 'call_session',
      resourceId: ended.id,
    });
    return this.serializeSession(ended);
  }

  async issueToken(user: AuthenticatedUser, groupId: string, sessionId: string) {
    const session = await this.requireSession(user, groupId, sessionId);
    if (session.status !== 'ACTIVE') {
      throw new ConflictException('Call session is not active');
    }

    const driverModeActive = await this.driverMode.isActive(user.id, session.tourGroupId);
    if (session.kind === 'VIDEO') {
      assertDriverModeInactive(driverModeActive, 'video token publish');
    }

    const canPublishSources =
      session.kind === 'VIDEO' && !driverModeActive
        ? (['microphone', 'camera'] as const)
        : (['microphone'] as const);

    await this.prisma.callParticipant.upsert({
      where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
      create: { sessionId: session.id, userId: user.id },
      update: { leftAt: null },
    });

    const issued = await this.rtc.issueAccessToken({
      roomName: session.roomName,
      participantIdentity: user.id,
      canPublish: true,
      canSubscribe: true,
      canPublishSources: [...canPublishSources],
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'CALL_TOKEN_ISSUED',
      resourceType: 'call_session',
      resourceId: session.id,
      metadata: { kind: session.kind, provider: issued.provider },
    });

    return {
      sessionId: session.id,
      tourGroupId: session.tourGroupId,
      roomName: session.roomName,
      kind: session.kind,
      token: issued.token,
      url: issued.url,
      expiresAt: issued.expiresAt,
      provider: issued.provider,
      canPublishSources: [...canPublishSources],
      turnUrls: this.config.turnUrls,
      driverModeActive,
    };
  }

  async requireSession(
    user: AuthenticatedUser,
    groupId: string,
    sessionId: string,
  ): Promise<CallSession> {
    await this.requireParticipant(user, groupId);
    return this.requireSessionRecord(groupId, sessionId);
  }

  serializeSession(session: CallSession) {
    return {
      id: session.id,
      tourGroupId: session.tourGroupId,
      createdByUserId: session.createdByUserId,
      kind: session.kind,
      status: session.status,
      roomName: session.roomName,
      floorHolderUserId: session.floorHolderUserId,
      floorAcquiredAt: session.floorAcquiredAt?.toISOString() ?? null,
      floorExpiresAt: session.floorExpiresAt?.toISOString() ?? null,
      startedAt: session.startedAt.toISOString(),
      endedAt: session.endedAt?.toISOString() ?? null,
    };
  }

  private async requireParticipant(
    user: AuthenticatedUser,
    groupId: string,
  ): Promise<TourGroup & { tour: Tour }> {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.access.requireActiveParticipantOnGroup(user, group);
    return group;
  }

  private async requireSessionRecord(groupId: string, sessionId: string): Promise<CallSession> {
    const session = await this.prisma.callSession.findUnique({ where: { id: sessionId } });
    if (!session || session.tourGroupId !== groupId) {
      throw new NotFoundException('Call session was not found');
    }
    return session;
  }

  private async requireCallEntitlement(
    group: TourGroup & { tour: Tour },
    kind: CallSessionKind,
  ): Promise<void> {
    const snapshot =
      group.tour.ownerType === 'ORGANIZATION' && group.tour.organizationId
        ? await this.entitlements.forOrganization(group.tour.organizationId)
        : group.tour.ownerUserId
          ? await this.entitlements.forLeader(group.tour.ownerUserId)
          : null;
    if (!snapshot || !snapshot.planId) {
      return;
    }
    const featureKey =
      kind === 'VIDEO' ? 'video_calls' : kind === 'PTT' ? 'ptt_calls' : 'voice_calls';
    if (featureKey in snapshot.features && !this.entitlements.getBoolean(snapshot, featureKey)) {
      throw new ForbiddenException('The current plan does not include this call type');
    }
  }
}
