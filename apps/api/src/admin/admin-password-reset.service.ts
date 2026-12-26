import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { PasswordService } from '../identity/password.service.js';
import { RateLimitService } from '../identity/rate-limit.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AdminAccessService } from './admin-access.service.js';

const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;

export interface AdminPasswordResetResult {
  userId: string;
  mustChangePassword: true;
  temporaryPassword?: string;
}

@Injectable()
export class AdminPasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AdminAccessService,
    private readonly passwords: PasswordService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  async reset(
    actor: AuthenticatedUser,
    userId: string,
    input: { reason: string; password?: string },
  ): Promise<AdminPasswordResetResult> {
    await this.rateLimit.consume('admin-password-reset', undefined, actor.id);

    if (actor.id === userId) {
      throw new ForbiddenException('Use the change-password flow for your own account');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: true, organizationMemberships: true },
    });
    if (!target) {
      throw new NotFoundException('Record was not found');
    }

    await this.assertCanReset(actor, target);

    const generated = !input.password;
    const nextPassword = input.password ?? this.generateTemporaryPassword();
    this.assertPasswordStrength(nextPassword);
    const passwordHash = await this.passwords.hash(nextPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, mustChangePassword: true },
      });
      await tx.sessionFamily.updateMany({
        where: { userId, status: 'ACTIVE' },
        data: { status: 'REVOKED', revokedAt: new Date() },
      });
      await tx.userSession.updateMany({
        where: { userId, status: { in: ['ACTIVE', 'ROTATED'] } },
        data: { status: 'REVOKED', revokedAt: new Date() },
      });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'ADMIN_PASSWORD_RESET',
          resourceType: 'user',
          resourceId: userId,
          metadata: { reason: input.reason, generated },
        },
        tx,
      );
    });

    return {
      userId,
      mustChangePassword: true,
      ...(generated ? { temporaryPassword: nextPassword } : {}),
    };
  }

  private async assertCanReset(
    actor: AuthenticatedUser,
    target: {
      id: string;
      roles: Array<{ role: string }>;
      organizationMemberships: Array<{ organizationId: string; status: string }>;
    },
  ): Promise<void> {
    if (this.access.isPlatformAdmin(actor)) {
      return;
    }
    if (this.access.isSupportAgent(actor)) {
      throw new ForbiddenException('Password reset is not available to support agents');
    }
    if (target.roles.some((entry) => entry.role === 'PLATFORM_ADMIN')) {
      throw new ForbiddenException('Organization admins cannot reset a platform admin password');
    }

    const managed = await this.access.listManagedOrganizations(actor);
    const managedIds = new Set(managed.map((entry) => entry.id));
    const sharesOrg = target.organizationMemberships.some(
      (membership) => membership.status === 'ACTIVE' && managedIds.has(membership.organizationId),
    );
    if (!sharesOrg) {
      throw new ForbiddenException('You do not have access to this user');
    }
  }

  private generateTemporaryPassword(): string {
    return randomBytes(18).toString('base64url');
  }

  private assertPasswordStrength(password: string): void {
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      throw new BadRequestException('Password does not meet the required length');
    }
  }
}
