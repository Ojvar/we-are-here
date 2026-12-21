import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { CallQualityEventType } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CallsService } from './calls.service.js';

export interface ReportCallQualityInput {
  type: CallQualityEventType;
  packetLossPct?: number;
  rttMs?: number;
  jitterMs?: number;
}

@Injectable()
export class CallQualityService {
  private readonly logger = new Logger(CallQualityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly calls: CallsService,
    private readonly audit: AuditService,
  ) {}

  async report(
    user: AuthenticatedUser,
    groupId: string,
    sessionId: string,
    input: ReportCallQualityInput,
  ) {
    const session = await this.calls.requireSession(user, groupId, sessionId);
    const fallbackHint = this.fallbackHint(session.kind, input.type);
    const event = await this.prisma.callQualityEvent.create({
      data: {
        sessionId: session.id,
        tourGroupId: session.tourGroupId,
        userId: user.id,
        type: input.type,
        fallbackHint,
        ...(input.packetLossPct !== undefined ? { packetLossPct: input.packetLossPct } : {}),
        ...(input.rttMs !== undefined ? { rttMs: input.rttMs } : {}),
        ...(input.jitterMs !== undefined ? { jitterMs: input.jitterMs } : {}),
      },
    });

    this.logger.warn({
      event: 'call_quality',
      type: input.type,
      sessionId: session.id,
      tourGroupId: session.tourGroupId,
      userId: user.id,
      fallbackHint,
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'CALL_QUALITY_REPORTED',
      resourceType: 'call_session',
      resourceId: session.id,
      metadata: { type: input.type, fallbackHint },
    });

    return {
      id: event.id,
      sessionId: event.sessionId,
      tourGroupId: event.tourGroupId,
      userId: event.userId,
      type: event.type,
      fallbackHint: event.fallbackHint,
      createdAt: event.createdAt.toISOString(),
    };
  }

  fallbackHint(kind: string, type: CallQualityEventType): string {
    if (type === 'QUALITY_DEGRADED' && kind === 'VIDEO') {
      return 'Downgrade to audio-only if video quality remains degraded.';
    }
    if (type === 'ICE_FAILED') {
      return 'Retry with TURN/TLS relay. If ICE still fails, switch to audio-only or PTT.';
    }
    if (type === 'RECONNECTING') {
      return 'Stay on the call while ICE restarts. Prefer audio-only if reconnect loops continue.';
    }
    return 'Reconnect to the call session. Use PTT or audio-only if the network remains unstable.';
  }
}
