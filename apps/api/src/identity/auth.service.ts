import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hashIp } from '../common/crypto/hash.js';
import type { RequestMeta } from '../common/http/request-meta.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { SessionService, type IssuedSession } from './session.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async register(dto: RegisterDto, meta: RequestMeta): Promise<IssuedSession> {
    const email = dto.email?.trim().toLowerCase();
    const phoneE164 = dto.phoneE164?.trim();
    const identifier = email ?? phoneE164 ?? 'unknown';
    await this.rateLimit.consume('register', meta.ip, identifier);

    if (!email && !phoneE164) {
      throw new ConflictException('Email or phone is required');
    }

    const passwordHash = await this.passwords.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            ...(email ? { email } : {}),
            ...(phoneE164 ? { phoneE164 } : {}),
            passwordHash,
            profile: {
              create: {
                displayName: dto.displayName.trim(),
                locale: dto.locale ?? 'en',
                timezone: dto.timezone ?? 'UTC',
              },
            },
            preferences: {
              create: {
                locale: dto.locale ?? 'en',
                timezone: dto.timezone ?? 'UTC',
              },
            },
            roles: {
              create: { role: 'TOURIST' },
            },
          },
          include: { roles: true },
        });

        await this.audit.record(
          {
            actorUserId: user.id,
            action: 'USER_REGISTERED',
            resourceType: 'user',
            resourceId: user.id,
            ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
          },
          tx,
        );

        return this.sessions.issueForUser(
          user.id,
          user.roles.map((entry) => entry.role),
          meta,
          tx,
        );
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email or phone already exists');
      }
      throw error;
    }
  }

  async login(dto: LoginDto, meta: RequestMeta): Promise<IssuedSession> {
    const email = dto.email?.trim().toLowerCase();
    const phoneE164 = dto.phoneE164?.trim();
    const identifier = email ?? phoneE164 ?? 'unknown';
    await this.rateLimit.consume('login', meta.ip, identifier);

    const user = await this.prisma.user.findFirst({
      where: email ? { email } : { phoneE164: phoneE164 ?? '' },
      include: { roles: true },
    });

    if (!user) {
      await this.passwords.verifyAgainstDummy(dto.password);
      await this.audit.record({
        action: 'USER_LOGIN_FAILED',
        resourceType: 'user',
        metadata: { reason: 'unknown_identifier' },
        ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatches = await this.passwords.verify(user.passwordHash, dto.password);
    if (!passwordMatches) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'USER_LOGIN_FAILED',
        resourceType: 'user',
        resourceId: user.id,
        metadata: { reason: 'invalid_password' },
        ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      throw new UnauthorizedException('Account is not allowed to authenticate');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.rateLimit.reset('login', meta.ip, identifier);
    await this.audit.record({
      actorUserId: user.id,
      action: 'USER_LOGIN_SUCCEEDED',
      resourceType: 'user',
      resourceId: user.id,
      ipHash: hashIp(this.config.jwtAccessSecret, meta.ip),
    });

    return this.sessions.issueForUser(
      user.id,
      user.roles.map((entry) => entry.role),
      meta,
    );
  }
}
