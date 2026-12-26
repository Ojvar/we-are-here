import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { hashIp } from '../common/crypto/hash.js';
import type { RequestMeta } from '../common/http/request-meta.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { GlobalRole, Prisma } from '../generated/prisma/client.js';
import { TokenService } from './token.service.js';

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  sessionFamilyId: string;
  mustChangePassword: boolean;
}

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  async issueForUser(
    userId: string,
    roles: GlobalRole[],
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
  ): Promise<IssuedSession> {
    const client = tx ?? this.prisma;
    const family = await client.sessionFamily.create({
      data: { userId },
    });
    return this.createSessionInFamily(client, family.id, userId, roles, meta);
  }

  async rotate(refreshToken: string, meta: RequestMeta): Promise<IssuedSession> {
    const refreshTokenHash = this.tokens.hashRefreshToken(refreshToken);

    const outcome = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM user_sessions WHERE refresh_token_hash = ${refreshTokenHash} FOR UPDATE
      `;
      const sessionId = locked[0]?.id;
      if (!sessionId) {
        return { kind: 'invalid' as const };
      }

      const session = await tx.userSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: {
          family: true,
          user: { include: { roles: true } },
        },
      });

      if (session.status === 'ROTATED' || session.family.status === 'COMPROMISED') {
        await this.compromiseFamily(tx, session.familyId, session.userId, meta);
        return { kind: 'reuse' as const };
      }

      if (
        session.status !== 'ACTIVE' ||
        session.family.status !== 'ACTIVE' ||
        session.expiresAt.getTime() <= Date.now()
      ) {
        if (session.status === 'ACTIVE' && session.expiresAt.getTime() <= Date.now()) {
          await tx.userSession.update({
            where: { id: session.id },
            data: { status: 'EXPIRED' },
          });
        }
        return { kind: 'invalid' as const };
      }

      if (session.user.status === 'SUSPENDED' || session.user.status === 'DEACTIVATED') {
        return { kind: 'blocked' as const };
      }

      const roles = session.user.roles.map((entry) => entry.role);
      const issued = await this.createSessionInFamily(
        tx,
        session.familyId,
        session.userId,
        roles,
        meta,
      );

      const replacement = await tx.userSession.findUniqueOrThrow({
        where: { refreshTokenHash: this.tokens.hashRefreshToken(issued.refreshToken) },
      });

      await tx.userSession.update({
        where: { id: session.id },
        data: {
          status: 'ROTATED',
          rotatedAt: new Date(),
          replacedById: replacement.id,
          lastUsedAt: new Date(),
        },
      });

      await this.audit.record(
        {
          actorUserId: session.userId,
          action: 'SESSION_REFRESHED',
          resourceType: 'session_family',
          resourceId: session.familyId,
          ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
        },
        tx,
      );

      return { kind: 'issued' as const, issued };
    });

    if (outcome.kind === 'reuse') {
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    if (outcome.kind === 'blocked') {
      throw new UnauthorizedException('Account is not allowed to authenticate');
    }
    if (outcome.kind === 'invalid') {
      throw new UnauthorizedException('Invalid refresh token');
    }
    return outcome.issued;
  }

  async revokeFamily(
    familyId: string,
    actorUserId: string,
    meta: RequestMeta,
    action: 'USER_LOGOUT' | 'SESSION_REVOKED' = 'USER_LOGOUT',
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const family = await tx.sessionFamily.findUnique({ where: { id: familyId } });
      if (!family || family.userId !== actorUserId) {
        throw new UnauthorizedException('Session was not found');
      }
      await this.markFamilyRevoked(tx, familyId);
      await this.audit.record(
        {
          actorUserId,
          action,
          resourceType: 'session_family',
          resourceId: familyId,
          ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
        },
        tx,
      );
    });
  }

  async revokeAllForUser(userId: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const families = await tx.sessionFamily.findMany({
        where: { userId, status: 'ACTIVE' },
        select: { id: true },
      });
      for (const family of families) {
        await this.markFamilyRevoked(tx, family.id);
      }
      await this.audit.record(
        {
          actorUserId: userId,
          action: 'USER_LOGOUT_ALL',
          resourceType: 'user',
          resourceId: userId,
          ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
        },
        tx,
      );
    });
  }

  async listActiveFamilies(userId: string): Promise<
    Array<{
      id: string;
      createdAt: Date;
      lastUsedAt: Date | null;
      userAgent: string | null;
    }>
  > {
    const families = await this.prisma.sessionFamily.findMany({
      where: { userId, status: 'ACTIVE' },
      include: {
        sessions: {
          where: { status: 'ACTIVE' },
          orderBy: { lastUsedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return families.map((family) => ({
      id: family.id,
      createdAt: family.createdAt,
      lastUsedAt: family.sessions[0]?.lastUsedAt ?? null,
      userAgent: family.sessions[0]?.userAgent ?? null,
    }));
  }

  async assertFamilyActive(familyId: string, userId: string): Promise<void> {
    const family = await this.prisma.sessionFamily.findUnique({
      where: { id: familyId },
    });
    if (!family || family.userId !== userId || family.status !== 'ACTIVE') {
      throw new UnauthorizedException('Session is no longer active');
    }
  }

  private async createSessionInFamily(
    client: Prisma.TransactionClient | PrismaService,
    familyId: string,
    userId: string,
    roles: GlobalRole[],
    meta: RequestMeta,
  ): Promise<IssuedSession> {
    const refreshToken = this.tokens.createRefreshToken();
    const expiresAt = new Date(Date.now() + this.config.jwtRefreshTtlSeconds * 1000);
    const ipHash = hashIp(this.config.jwtAccessSecret, meta.ip);
    await client.userSession.create({
      data: {
        familyId,
        userId,
        refreshTokenHash: this.tokens.hashRefreshToken(refreshToken),
        expiresAt,
        ...(meta.userAgent ? { userAgent: meta.userAgent } : {}),
        ...(ipHash ? { ipHash } : {}),
      },
    });

    const accessToken = await this.tokens.signAccessToken({
      sub: userId,
      sid: familyId,
      roles,
    });
    const user = await client.user.findUnique({
      where: { id: userId },
      select: { mustChangePassword: true },
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.jwtAccessTtlSeconds,
      sessionFamilyId: familyId,
      mustChangePassword: user?.mustChangePassword ?? false,
    };
  }

  private async compromiseFamily(
    tx: Prisma.TransactionClient,
    familyId: string,
    userId: string,
    meta: RequestMeta,
  ): Promise<void> {
    await tx.sessionFamily.update({
      where: { id: familyId },
      data: { status: 'COMPROMISED', revokedAt: new Date() },
    });
    await tx.userSession.updateMany({
      where: { familyId, status: { in: ['ACTIVE', 'ROTATED'] } },
      data: { status: 'COMPROMISED', revokedAt: new Date() },
    });
    await this.audit.record(
      {
        actorUserId: userId,
        action: 'SESSION_REUSE_DETECTED',
        resourceType: 'session_family',
        resourceId: familyId,
        ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
      },
      tx,
    );
  }

  private async markFamilyRevoked(tx: Prisma.TransactionClient, familyId: string): Promise<void> {
    await tx.sessionFamily.update({
      where: { id: familyId },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await tx.userSession.updateMany({
      where: { familyId, status: { in: ['ACTIVE', 'ROTATED'] } },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
  }
}
