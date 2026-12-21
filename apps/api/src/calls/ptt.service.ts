import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { conflictWithCode } from '../common/http/domain-exception.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { CallSession } from '../generated/prisma/client.js';
import { GroupAuthzService } from '../groups/group-authz.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CallsService } from './calls.service.js';

@Injectable()
export class PttService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calls: CallsService,
    private readonly groupAuthz: GroupAuthzService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  async status(user: AuthenticatedUser, groupId: string, sessionId: string) {
    const session = await this.calls.requireSession(user, groupId, sessionId);
    const current = await this.expireIfNeeded(session);
    return this.serializeFloor(current);
  }

  async acquire(user: AuthenticatedUser, groupId: string, sessionId: string) {
    const session = await this.calls.requireSession(user, groupId, sessionId);
    this.requirePttSession(session);

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM call_sessions WHERE id = ${session.id}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new ConflictException('Call session was not found');
      }
      const current = await tx.callSession.findUniqueOrThrow({ where: { id: session.id } });
      this.requireActive(current);
      const now = new Date();
      if (
        current.floorHolderUserId &&
        current.floorExpiresAt &&
        current.floorExpiresAt.getTime() <= now.getTime()
      ) {
        await tx.pttFloorEvent.create({
          data: {
            sessionId: current.id,
            userId: current.floorHolderUserId,
            actorUserId: current.floorHolderUserId,
            action: 'EXPIRED',
          },
        });
      } else if (current.floorHolderUserId && current.floorHolderUserId !== user.id) {
        throw conflictWithCode(
          'Another participant currently holds the PTT floor',
          'PTT_FLOOR_HELD',
        );
      }

      const expiresAt = new Date(now.getTime() + this.config.pttFloorTtlSeconds * 1000);
      const next = await tx.callSession.update({
        where: { id: current.id },
        data: {
          floorHolderUserId: user.id,
          floorAcquiredAt: now,
          floorExpiresAt: expiresAt,
        },
      });
      await tx.pttFloorEvent.create({
        data: {
          sessionId: current.id,
          userId: user.id,
          actorUserId: user.id,
          action: 'ACQUIRED',
        },
      });
      return next;
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'PTT_FLOOR_ACQUIRED',
      resourceType: 'call_session',
      resourceId: session.id,
    });
    return this.serializeFloor(updated);
  }

  async release(user: AuthenticatedUser, groupId: string, sessionId: string) {
    const session = await this.calls.requireSession(user, groupId, sessionId);
    this.requirePttSession(session);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM call_sessions WHERE id = ${session.id}::uuid FOR UPDATE`;
      const current = await tx.callSession.findUniqueOrThrow({ where: { id: session.id } });
      this.requireActive(current);
      if (!current.floorHolderUserId) {
        return current;
      }
      if (current.floorHolderUserId !== user.id) {
        throw new ForbiddenException('Only the current floor holder can release the PTT floor');
      }
      const next = await tx.callSession.update({
        where: { id: current.id },
        data: {
          floorHolderUserId: null,
          floorAcquiredAt: null,
          floorExpiresAt: null,
        },
      });
      await tx.pttFloorEvent.create({
        data: {
          sessionId: current.id,
          userId: user.id,
          actorUserId: user.id,
          action: 'RELEASED',
        },
      });
      return next;
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'PTT_FLOOR_RELEASED',
      resourceType: 'call_session',
      resourceId: session.id,
    });
    return this.serializeFloor(updated);
  }

  async forceRelease(user: AuthenticatedUser, groupId: string, sessionId: string) {
    const group = await this.groupAuthz.requireGroup(groupId);
    await this.groupAuthz.requireManage(user, group);
    const session = await this.calls.requireSession(user, groupId, sessionId);
    this.requirePttSession(session);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM call_sessions WHERE id = ${session.id}::uuid FOR UPDATE`;
      const current = await tx.callSession.findUniqueOrThrow({ where: { id: session.id } });
      this.requireActive(current);
      if (!current.floorHolderUserId) {
        return current;
      }
      const holderId = current.floorHolderUserId;
      const next = await tx.callSession.update({
        where: { id: current.id },
        data: {
          floorHolderUserId: null,
          floorAcquiredAt: null,
          floorExpiresAt: null,
        },
      });
      await tx.pttFloorEvent.create({
        data: {
          sessionId: current.id,
          userId: holderId,
          actorUserId: user.id,
          action: 'FORCE_RELEASED',
        },
      });
      return next;
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'PTT_FLOOR_FORCE_RELEASED',
      resourceType: 'call_session',
      resourceId: session.id,
    });
    return this.serializeFloor(updated);
  }

  serializeFloor(session: CallSession) {
    const expired =
      session.floorExpiresAt !== null && session.floorExpiresAt.getTime() <= Date.now();
    return {
      sessionId: session.id,
      tourGroupId: session.tourGroupId,
      holderUserId: expired ? null : session.floorHolderUserId,
      acquiredAt: expired ? null : (session.floorAcquiredAt?.toISOString() ?? null),
      expiresAt: expired ? null : (session.floorExpiresAt?.toISOString() ?? null),
    };
  }

  private async expireIfNeeded(session: CallSession): Promise<CallSession> {
    if (
      !session.floorHolderUserId ||
      !session.floorExpiresAt ||
      session.floorExpiresAt.getTime() > Date.now()
    ) {
      return session;
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM call_sessions WHERE id = ${session.id}::uuid FOR UPDATE`;
      const current = await tx.callSession.findUniqueOrThrow({ where: { id: session.id } });
      if (
        !current.floorHolderUserId ||
        !current.floorExpiresAt ||
        current.floorExpiresAt.getTime() > Date.now()
      ) {
        return current;
      }
      await tx.pttFloorEvent.create({
        data: {
          sessionId: current.id,
          userId: current.floorHolderUserId,
          actorUserId: current.floorHolderUserId,
          action: 'EXPIRED',
        },
      });
      return tx.callSession.update({
        where: { id: current.id },
        data: { floorHolderUserId: null, floorAcquiredAt: null, floorExpiresAt: null },
      });
    });
  }

  private requirePttSession(session: CallSession): void {
    if (session.kind !== 'PTT') {
      throw new ConflictException('PTT floor control is only available on PTT sessions');
    }
  }

  private requireActive(session: CallSession): void {
    if (session.status !== 'ACTIVE') {
      throw new ConflictException('Call session is not active');
    }
  }
}
