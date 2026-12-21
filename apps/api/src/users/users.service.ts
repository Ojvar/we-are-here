import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { GlobalRole } from '../generated/prisma/client.js';
import type { UpdatePreferencesDto } from './dto/update-preferences.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import { serializeUserMe, type UserMeResponse } from './user.serializer.js';

const PRIVILEGED_ROLES: GlobalRole[] = [
  'TOUR_LEADER',
  'ORGANIZATION_ADMIN',
  'ORGANIZATION_MEMBER',
  'PLATFORM_ADMIN',
  'SUPPORT_AGENT',
];

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getMe(userId: string): Promise<UserMeResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, preferences: true, roles: true },
    });
    if (!user) {
      throw new NotFoundException('User was not found');
    }
    return serializeUserMe(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<UserMeResponse> {
    await this.prisma.userProfile.update({
      where: { userId },
      data: {
        ...(dto.displayName !== undefined ? { displayName: dto.displayName.trim() } : {}),
        ...(dto.givenName !== undefined ? { givenName: dto.givenName } : {}),
        ...(dto.familyName !== undefined ? { familyName: dto.familyName } : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
      },
    });
    await this.audit.record({
      actorUserId: userId,
      action: 'PROFILE_UPDATED',
      resourceType: 'user',
      resourceId: userId,
    });
    return this.getMe(userId);
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto): Promise<UserMeResponse> {
    await this.prisma.userPreference.update({
      where: { userId },
      data: {
        ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        ...(dto.marketingOptIn !== undefined ? { marketingOptIn: dto.marketingOptIn } : {}),
        ...(dto.notifyEmail !== undefined ? { notifyEmail: dto.notifyEmail } : {}),
        ...(dto.notifySms !== undefined ? { notifySms: dto.notifySms } : {}),
      },
    });
    await this.audit.record({
      actorUserId: userId,
      action: 'PREFERENCES_UPDATED',
      resourceType: 'user',
      resourceId: userId,
    });
    return this.getMe(userId);
  }

  async assignRole(
    actorUserId: string,
    targetUserId: string,
    role: GlobalRole,
  ): Promise<UserMeResponse> {
    if (!PRIVILEGED_ROLES.includes(role) && role !== 'TOURIST') {
      throw new ForbiddenException('Role cannot be assigned');
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundException('User was not found');
    }

    try {
      await this.prisma.userRole.create({
        data: {
          userId: targetUserId,
          role,
          assignedByUserId: actorUserId,
        },
      });
    } catch {
      throw new ConflictException('User already has this role');
    }

    await this.audit.record({
      actorUserId,
      action: 'ROLE_ASSIGNED',
      resourceType: 'user',
      resourceId: targetUserId,
      metadata: { role },
    });

    return this.getMe(targetUserId);
  }

  async revokeRole(
    actorUserId: string,
    targetUserId: string,
    role: GlobalRole,
  ): Promise<UserMeResponse> {
    if (role === 'TOURIST') {
      throw new ForbiddenException('The default TOURIST role cannot be revoked');
    }

    if (role === 'PLATFORM_ADMIN') {
      await this.assertPlatformAdminRoleChangeAllowed(actorUserId, targetUserId);
    }

    const existing = await this.prisma.userRole.findUnique({
      where: { userId_role: { userId: targetUserId, role } },
    });
    if (!existing) {
      throw new NotFoundException('Role assignment was not found');
    }

    await this.prisma.userRole.delete({ where: { id: existing.id } });
    await this.audit.record({
      actorUserId,
      action: 'ROLE_REVOKED',
      resourceType: 'user',
      resourceId: targetUserId,
      metadata: { role },
    });
    return this.getMe(targetUserId);
  }

  async assertPlatformAdminRoleChangeAllowed(
    actorUserId: string,
    targetUserId: string,
  ): Promise<void> {
    if (actorUserId === targetUserId) {
      throw new ForbiddenException('Platform admins cannot demote themselves');
    }

    const remaining = await this.prisma.userRole.count({
      where: {
        role: 'PLATFORM_ADMIN',
        userId: { not: targetUserId },
        user: { status: { notIn: ['SUSPENDED', 'DEACTIVATED'] } },
      },
    });
    if (remaining === 0) {
      throw new ConflictException('The last active platform admin cannot be removed');
    }
  }
}
