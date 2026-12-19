import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { VerificationChannel } from '@wearehere/contracts';
import { AppConfigService } from '../config/app-config.service.js';
import { randomNumericCode, safeEqualHex } from '../common/crypto/hash.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { VERIFICATION_DELIVERY_PROVIDER } from '../integrations/adapter.tokens.js';
import type { VerificationDeliveryProvider } from '../integrations/verification-delivery-provider.js';
import { TokenService } from './token.service.js';

const MAX_VERIFICATION_ATTEMPTS = 5;

@Injectable()
export class VerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    @Inject(VERIFICATION_DELIVERY_PROVIDER)
    private readonly delivery: VerificationDeliveryProvider,
  ) {}

  async request(userId: string, channel: VerificationChannel): Promise<{ expiresAt: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User was not found');
    }

    const destination = channel === 'EMAIL' ? user.email : user.phoneE164;
    if (!destination) {
      throw new BadRequestException(`No ${channel.toLowerCase()} is registered for this account`);
    }

    if (channel === 'EMAIL' && user.emailVerifiedAt) {
      throw new BadRequestException('Email is already verified');
    }
    if (channel === 'PHONE' && user.phoneVerifiedAt) {
      throw new BadRequestException('Phone is already verified');
    }

    const code = randomNumericCode(6);
    const expiresAt = new Date(Date.now() + this.config.verificationCodeTtlSeconds * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.userVerification.updateMany({
        where: { userId, channel, status: 'PENDING' },
        data: { status: 'REVOKED' },
      });
      await tx.userVerification.create({
        data: {
          userId,
          channel,
          destination,
          codeHash: this.tokens.hashVerificationCode(userId, channel, code),
          expiresAt,
        },
      });
      await this.audit.record(
        {
          actorUserId: userId,
          action: 'VERIFICATION_REQUESTED',
          resourceType: 'user',
          resourceId: userId,
          metadata: { channel },
        },
        tx,
      );
    });

    await this.delivery.send({ channel, destination, code, expiresAt });
    return { expiresAt: expiresAt.toISOString() };
  }

  async confirm(userId: string, channel: VerificationChannel, code: string): Promise<void> {
    const verification = await this.prisma.userVerification.findFirst({
      where: { userId, channel, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });

    if (!verification) {
      throw new BadRequestException('No pending verification was found');
    }

    if (verification.expiresAt.getTime() <= Date.now()) {
      await this.prisma.userVerification.update({
        where: { id: verification.id },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException('Verification code has expired');
    }

    const expected = this.tokens.hashVerificationCode(userId, channel, code);
    const matches = safeEqualHex(verification.codeHash, expected);

    if (!matches) {
      const attempts = verification.attempts + 1;
      await this.prisma.userVerification.update({
        where: { id: verification.id },
        data: {
          attempts,
          ...(attempts >= MAX_VERIFICATION_ATTEMPTS ? { status: 'REVOKED' } : {}),
        },
      });
      await this.audit.record({
        actorUserId: userId,
        action: 'VERIFICATION_FAILED',
        resourceType: 'user',
        resourceId: userId,
        metadata: { channel },
      });
      throw new BadRequestException('Verification code is invalid');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userVerification.update({
        where: { id: verification.id },
        data: { status: 'CONSUMED', consumedAt: new Date() },
      });

      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(channel === 'EMAIL'
            ? { emailVerifiedAt: new Date() }
            : { phoneVerifiedAt: new Date() }),
          status: 'ACTIVE',
        },
      });

      await this.audit.record(
        {
          actorUserId: userId,
          action: 'VERIFICATION_SUCCEEDED',
          resourceType: 'user',
          resourceId: user.id,
          metadata: { channel },
        },
        tx,
      );
    });
  }
}
