import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../../audit/audit.service.js';
import { CommissionsService } from '../../commissions/commissions.service.js';
import { ComplaintsService } from '../../complaints/complaints.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../identity/auth-user.js';
import { PasswordService } from '../../identity/password.service.js';
import { LocationRetentionService } from '../../locations/location-retention.service.js';
import { parseMinorUnits } from '../../money/money.js';
import { OrganizationsService } from '../../organizations/organizations.service.js';
import { PayoutsService } from '../../payouts/payouts.service.js';
import { PlansService } from '../../plans/plans.service.js';
import { UsersService } from '../../users/users.service.js';
import { AdminAccessService } from '../admin-access.service.js';
import { AdminAuditService } from '../admin-audit.service.js';
import { AdminOrganizationsService } from '../admin-organizations.service.js';
import { AdminToursService } from '../admin-tours.service.js';
import { AdminPasswordResetService } from '../admin-password-reset.service.js';
import { AdminUsersService } from '../admin-users.service.js';
import type { AdminResourceActionDto } from '../dto/admin-resource-action.dto.js';
import type { AdminResourceBulkDto } from '../dto/admin-resource-bulk.dto.js';
import type { AdminResourceWriteDto } from '../dto/admin-resource-write.dto.js';
import { serializeAdminRecord } from './admin-json.js';
import { AdminResourceService } from './admin-resource.service.js';
import type { AdminResourceDefinition } from './admin-resource.types.js';
import { prismaDelegate } from './prisma-delegate.js';

@Injectable()
export class AdminResourceMutationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AdminAccessService,
    private readonly resources: AdminResourceService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly users: UsersService,
    private readonly adminUsers: AdminUsersService,
    private readonly passwordResets: AdminPasswordResetService,
    private readonly organizations: OrganizationsService,
    private readonly adminOrganizations: AdminOrganizationsService,
    private readonly adminTours: AdminToursService,
    private readonly plans: PlansService,
    private readonly commissions: CommissionsService,
    private readonly payouts: PayoutsService,
    private readonly complaints: ComplaintsService,
    private readonly adminAudit: AdminAuditService,
    private readonly retention: LocationRetentionService,
  ) {}

  async create(actor: AuthenticatedUser, resourceKey: string, dto: AdminResourceWriteDto) {
    const resource = this.resources.requireResource(resourceKey);
    this.requireWrite(actor, resource);
    const data = this.pickFields(dto.data, resource.createFields ?? []);

    if (resource.key === 'users') {
      return this.createUser(actor, data);
    }
    if (resource.key === 'organizations') {
      this.access.requirePlatformAdmin(actor);
      const slug = optionalString(data, 'slug');
      const created = await this.organizations.create(actor.id, {
        name: stringField(data, 'name'),
        ...(slug ? { slug } : {}),
      });
      return serializeAdminRecord(created);
    }
    if (resource.key === 'plans') {
      this.access.requirePlatformAdmin(actor);
      const description = optionalString(data, 'description');
      const status = optionalString(data, 'status');
      return serializeAdminRecord(
        await this.plans.create(actor.id, {
          code: stringField(data, 'code'),
          name: stringField(data, 'name'),
          audience: enumField(data, 'audience', ['TOUR_LEADER', 'ORGANIZATION', 'BOTH']),
          billingInterval: enumField(data, 'billingInterval', ['MONTHLY', 'YEARLY']),
          priceMinorUnits: stringField(data, 'priceMinorUnits'),
          currency: stringField(data, 'currency'),
          ...(description ? { description } : {}),
          ...(status ? { status: enumField(data, 'status', ['DRAFT', 'ACTIVE', 'ARCHIVED']) } : {}),
          ...(typeof data.sortOrder === 'number' ? { sortOrder: data.sortOrder } : {}),
        }),
      );
    }
    if (resource.key === 'plan-features') {
      this.access.requirePlatformAdmin(actor);
      const integerValue = optionalString(data, 'integerValue');
      const stringValue = optionalString(data, 'stringValue');
      return serializeAdminRecord(
        await this.plans.upsertFeature(actor.id, stringField(data, 'planId'), {
          featureKey: stringField(data, 'featureKey'),
          valueType: enumField(data, 'valueType', ['BOOLEAN', 'INTEGER', 'STRING']),
          ...(typeof data.booleanValue === 'boolean' ? { booleanValue: data.booleanValue } : {}),
          ...(integerValue ? { integerValue } : {}),
          ...(stringValue ? { stringValue } : {}),
        }),
      );
    }
    if (resource.key === 'commission-rules') {
      this.access.requirePlatformAdmin(actor);
      const effectiveFrom = optionalString(data, 'effectiveFrom');
      return serializeAdminRecord(
        await this.commissions.createRule(actor.id, {
          code: stringField(data, 'code'),
          percentBps: numberField(data, 'percentBps'),
          fixedFeeMinorUnits: stringField(data, 'fixedFeeMinorUnits'),
          currency: stringField(data, 'currency'),
          ...(effectiveFrom ? { effectiveFrom } : {}),
        }),
      );
    }
    if (resource.key === 'tour-categories') {
      this.access.requirePlatformAdmin(actor);
      const description = optionalString(data, 'description');
      const created = await this.prisma.tourCategory.create({
        data: {
          slug: stringField(data, 'slug'),
          name: stringField(data, 'name'),
          sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
          ...(description ? { description } : {}),
        },
      });
      await this.recordMutation(actor, 'ADMIN_RESOURCE_CREATED', resource, created.id);
      return serializeAdminRecord(created);
    }
    if (resource.key === 'user-roles') {
      this.access.requirePlatformAdmin(actor);
      await this.users.assignRole(
        actor.id,
        stringField(data, 'userId'),
        enumField(data, 'role', [
          'TOURIST',
          'TOUR_LEADER',
          'ORGANIZATION_ADMIN',
          'ORGANIZATION_MEMBER',
          'PLATFORM_ADMIN',
          'SUPPORT_AGENT',
        ]),
      );
      return { userId: stringField(data, 'userId'), role: stringField(data, 'role') };
    }
    if (resource.key === 'organization-members') {
      const organizationId = stringField(data, 'organizationId');
      await this.access.requireOrganizationAdmin(actor, organizationId);
      const created = await this.prisma.organizationMember.create({
        data: {
          organizationId,
          userId: stringField(data, 'userId'),
          role: enumField(data, 'role', ['OWNER', 'ADMIN', 'MEMBER']),
          status: 'ACTIVE',
          joinedAt: new Date(),
          invitedByUserId: actor.id,
        },
      });
      await this.audit.record({
        actorUserId: actor.id,
        action: 'ORGANIZATION_MEMBER_INVITED',
        resourceType: 'organization_member',
        resourceId: created.id,
        organizationId,
      });
      return serializeAdminRecord(created);
    }
    if (resource.key === 'support-notes') {
      const organizationId = optionalString(data, 'organizationId');
      const created = await this.prisma.supportNote.create({
        data: {
          authorUserId: actor.id,
          targetType: enumField(data, 'targetType', [
            'USER',
            'ORGANIZATION',
            'BOOKING',
            'COMPLAINT',
            'TOUR',
          ]),
          targetId: stringField(data, 'targetId'),
          body: stringField(data, 'body'),
          ...(organizationId ? { organizationId } : {}),
        },
      });
      await this.audit.record({
        actorUserId: actor.id,
        action: 'SUPPORT_NOTE_CREATED',
        resourceType: 'support_note',
        resourceId: created.id,
        ...(created.organizationId ? { organizationId: created.organizationId } : {}),
      });
      return serializeAdminRecord(created);
    }

    throw new BadRequestException('This resource cannot be created from the admin console');
  }

  async update(
    actor: AuthenticatedUser,
    resourceKey: string,
    id: string,
    dto: AdminResourceWriteDto,
  ) {
    const resource = this.resources.requireResource(resourceKey);
    this.requireWrite(actor, resource);
    const scopeWhere = await this.resources.resolveScope(actor, resource);
    await this.resources.findScoped(resource, id, scopeWhere);
    const data = this.pickFields(dto.data, resource.updateFields ?? []);

    if (resource.key === 'users') {
      return this.updateUser(actor, id, data);
    }
    if (resource.key === 'plans') {
      const name = optionalString(data, 'name');
      const audience = optionalString(data, 'audience');
      const priceMinorUnits = optionalString(data, 'priceMinorUnits');
      const status = optionalString(data, 'status');
      return serializeAdminRecord(
        await this.plans.update(actor.id, id, {
          ...(name ? { name } : {}),
          ...(data.description !== undefined
            ? { description: optionalString(data, 'description') ?? '' }
            : {}),
          ...(audience
            ? { audience: enumField(data, 'audience', ['TOUR_LEADER', 'ORGANIZATION', 'BOTH']) }
            : {}),
          ...(priceMinorUnits ? { priceMinorUnits } : {}),
          ...(status ? { status: enumField(data, 'status', ['DRAFT', 'ACTIVE', 'ARCHIVED']) } : {}),
          ...(typeof data.sortOrder === 'number' ? { sortOrder: data.sortOrder } : {}),
        }),
      );
    }

    const writable = this.toPrismaData(data);
    if (Object.keys(writable).length === 0) {
      throw new BadRequestException('No writable fields were provided');
    }
    const delegate = prismaDelegate(this.prisma, resource.model);
    const updated = await delegate.update({
      where: { [resource.idField]: id },
      data: writable,
    });
    await this.recordMutation(actor, 'ADMIN_RESOURCE_UPDATED', resource, id, {
      fields: Object.keys(writable),
      reason: dto.reason ?? null,
    });
    return serializeAdminRecord(updated);
  }

  async remove(actor: AuthenticatedUser, resourceKey: string, id: string, reason: string) {
    return this.runAction(actor, resourceKey, id, 'delete', { reason });
  }

  async runAction(
    actor: AuthenticatedUser,
    resourceKey: string,
    id: string,
    action: string,
    dto: AdminResourceActionDto,
  ) {
    const resource = this.resources.requireResource(resourceKey);
    if (resource.key === 'users' && action === 'reset-password') {
      const password = typeof dto.payload?.password === 'string' ? dto.payload.password : undefined;
      return this.passwordResets.reset(actor, id, {
        reason: dto.reason ?? 'Admin password reset',
        ...(password ? { password } : {}),
      });
    }
    this.requireWrite(actor, resource);
    const scopeWhere = await this.resources.resolveScope(actor, resource);
    if (resource.key !== 'location-history' || action !== 'purge-expired') {
      await this.resources.findScoped(resource, id, scopeWhere);
    }
    const reason = dto.reason ?? 'Admin console action';

    if (resource.key === 'users' && action === 'suspend') {
      return serializeAdminRecord(await this.adminUsers.suspend(actor, id, { reason }));
    }
    if (resource.key === 'users' && action === 'reactivate') {
      return serializeAdminRecord(await this.adminUsers.reactivate(actor, id, { reason }));
    }
    if (resource.key === 'users' && action === 'revoke-sessions') {
      return this.revokeUserSessions(actor, id, reason);
    }
    if (resource.key === 'user-sessions' && action === 'revoke') {
      return this.revokeSession(actor, id, reason);
    }
    if (resource.key === 'session-families' && action === 'revoke') {
      return this.revokeFamily(actor, id, reason);
    }
    if (resource.key === 'organizations' && action === 'verify') {
      return serializeAdminRecord(await this.adminOrganizations.verify(actor, id, { reason }));
    }
    if (resource.key === 'organizations' && action === 'suspend') {
      return serializeAdminRecord(await this.adminOrganizations.suspend(actor, id, { reason }));
    }
    if (resource.key === 'organizations' && action === 'reactivate') {
      return serializeAdminRecord(await this.adminOrganizations.reactivate(actor, id, { reason }));
    }
    if (resource.key === 'tours' && action === 'suspend') {
      return serializeAdminRecord(await this.adminTours.suspend(actor, id, { reason }));
    }
    if (resource.key === 'tours' && action === 'reactivate') {
      return serializeAdminRecord(await this.adminTours.reactivate(actor, id, { reason }));
    }
    if (resource.key === 'tours' && action === 'force-archive') {
      return serializeAdminRecord(await this.adminTours.forceArchive(actor, id, { reason }));
    }
    if (resource.key === 'payout-requests' && action === 'approve') {
      this.access.requirePlatformAdmin(actor);
      return serializeAdminRecord(await this.payouts.review(actor.id, id, { status: 'APPROVED' }));
    }
    if (resource.key === 'payout-requests' && action === 'reject') {
      this.access.requirePlatformAdmin(actor);
      return serializeAdminRecord(
        await this.payouts.review(actor.id, id, { status: 'REJECTED', rejectionReason: reason }),
      );
    }
    if (resource.key === 'payout-requests' && action === 'mark-paid') {
      this.access.requirePlatformAdmin(actor);
      return serializeAdminRecord(await this.payouts.review(actor.id, id, { status: 'PAID' }));
    }
    if (
      resource.key === 'memories' &&
      (action === 'approve' || action === 'reject' || action === 'hide')
    ) {
      const mapped = action === 'approve' ? 'APPROVE' : action === 'reject' ? 'REJECT' : 'HIDE';
      return serializeAdminRecord(
        await this.adminAudit.moderateMemory(actor, id, { action: mapped, reason }),
      );
    }
    if (resource.key === 'complaints' && action === 'start-review') {
      return serializeAdminRecord(await this.complaints.startReview(actor, id, { reason }));
    }
    if (resource.key === 'complaints' && action === 'resolve') {
      return serializeAdminRecord(await this.complaints.resolve(actor, id, { reason }));
    }
    if (resource.key === 'complaints' && action === 'dismiss') {
      return serializeAdminRecord(await this.complaints.dismiss(actor, id, { reason }));
    }
    if (resource.key === 'memory-comments' && action === 'hide') {
      return this.hideComment(actor, id, reason);
    }
    if (resource.key === 'tour-reviews' && action === 'hide') {
      return this.hideReview(actor, id, reason);
    }
    if (resource.key === 'chat-messages' && action === 'delete') {
      return this.deleteChatMessage(actor, id, reason);
    }
    if (resource.key === 'location-history' && action === 'delete') {
      return this.deleteLocationHistory(actor, id, reason);
    }
    if (resource.key === 'location-history' && action === 'purge-expired') {
      this.access.requirePlatformAdmin(actor);
      return this.retention.purgeExpired(actor);
    }
    if (resource.key === 'payment-providers' && (action === 'enable' || action === 'disable')) {
      return this.setProviderStatus(actor, id, action === 'enable' ? 'ACTIVE' : 'DISABLED', reason);
    }
    if (resource.key === 'location-alerts' && action === 'acknowledge') {
      return this.acknowledgeAlert(actor, id, reason);
    }
    if (resource.key === 'call-sessions' && action === 'end') {
      return this.endCall(actor, id, reason);
    }
    if (resource.key === 'media-assets' && (action === 'reject' || action === 'delete')) {
      return this.setMediaStatus(actor, id, action === 'reject' ? 'REJECTED' : 'DELETED', reason);
    }
    if (resource.key === 'bookings' && action === 'cancel') {
      return this.cancelBooking(actor, id, reason);
    }
    if (resource.key === 'tour-groups' && action === 'cancel') {
      return this.updateStatus(actor, resource, id, 'CANCELED', reason);
    }
    if (resource.key === 'tour-schedules' && action === 'cancel') {
      return this.updateStatus(actor, resource, id, 'CANCELED', reason);
    }
    if (resource.key === 'tour-categories' && action === 'archive') {
      return this.updateStatus(actor, resource, id, 'ARCHIVED', reason);
    }
    if (resource.key === 'plans' && action === 'archive') {
      return serializeAdminRecord(await this.plans.update(actor.id, id, { status: 'ARCHIVED' }));
    }
    if (resource.key === 'subscriptions' && action === 'cancel') {
      return this.updateStatus(actor, resource, id, 'CANCELED', reason);
    }
    if (resource.key === 'geofence-rules' && (action === 'enable' || action === 'disable')) {
      return this.setBoolean(actor, resource, id, 'enabled', action === 'enable', reason);
    }
    if (resource.key === 'organization-members' && action === 'remove') {
      return this.removeMember(actor, id, reason);
    }
    if (resource.key === 'tour-group-members' && action === 'remove') {
      return this.updateStatus(actor, resource, id, 'REMOVED', reason);
    }
    if (resource.key === 'support-notes' && action === 'delete') {
      return this.deleteSupportNote(actor, id, reason);
    }
    if (resource.key === 'tour-media' && action === 'delete') {
      return this.deleteRecord(actor, resource, id, reason);
    }
    if (resource.key === 'user-roles' && action === 'delete') {
      const role = await this.prisma.userRole.findUnique({ where: { id } });
      if (!role) {
        throw new NotFoundException('Role assignment was not found');
      }
      await this.users.revokeRole(actor.id, role.userId, role.role);
      return { id, revoked: true };
    }

    throw new BadRequestException(`Action ${action} is not supported for ${resource.key}`);
  }

  async bulk(actor: AuthenticatedUser, resourceKey: string, dto: AdminResourceBulkDto) {
    const resource = this.resources.requireResource(resourceKey);
    this.requireWrite(actor, resource);
    const results = [];
    for (const id of dto.ids) {
      results.push(
        await this.runAction(actor, resourceKey, id, dto.action, {
          reason: dto.reason ?? 'Bulk admin action',
        }),
      );
    }
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ADMIN_BULK_ACTION',
      resourceType: resource.key,
      metadata: { action: dto.action, count: dto.ids.length, ids: dto.ids },
    });
    return { count: results.length, items: results };
  }

  private async createUser(actor: AuthenticatedUser, data: Record<string, unknown>) {
    this.access.requirePlatformAdmin(actor);
    const email = optionalString(data, 'email')?.toLowerCase();
    const phoneE164 = optionalString(data, 'phoneE164');
    if (!email && !phoneE164) {
      throw new BadRequestException('email or phoneE164 is required');
    }
    const password = stringField(data, 'password');
    if (password.length < 12) {
      throw new BadRequestException('password must be at least 12 characters');
    }
    const passwordHash = await this.passwords.hash(password);
    const created = await this.prisma.user.create({
      data: {
        ...(email ? { email } : {}),
        ...(phoneE164 ? { phoneE164 } : {}),
        passwordHash,
        status: optionalString(data, 'status')
          ? enumField(data, 'status', [
              'PENDING_VERIFICATION',
              'ACTIVE',
              'SUSPENDED',
              'DEACTIVATED',
            ])
          : 'ACTIVE',
        emailVerifiedAt: email ? new Date() : null,
        profile: {
          create: {
            displayName: optionalString(data, 'displayName') ?? email ?? phoneE164 ?? 'User',
          },
        },
        preferences: { create: {} },
        roles: { create: [{ role: 'TOURIST' }] },
      },
      include: { profile: true, roles: true },
    });
    await this.recordMutation(
      actor,
      'ADMIN_RESOURCE_CREATED',
      this.resources.requireResource('users'),
      created.id,
    );
    return serializeAdminRecord(created);
  }

  private async updateUser(
    actor: AuthenticatedUser,
    userId: string,
    data: Record<string, unknown>,
  ) {
    this.access.requirePlatformAdmin(actor);
    if (optionalString(data, 'status') === 'SUSPENDED') {
      await this.adminUsers.suspend(actor, userId, { reason: 'Updated from admin console' });
    } else if (optionalString(data, 'status') === 'ACTIVE') {
      const current = await this.prisma.user.findUnique({ where: { id: userId } });
      if (current?.status === 'SUSPENDED') {
        await this.adminUsers.reactivate(actor, userId, { reason: 'Updated from admin console' });
      }
    }
    const email = optionalString(data, 'email');
    const phoneE164 = optionalString(data, 'phoneE164');
    const status = optionalString(data, 'status');
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.email !== undefined ? { email: email ?? null } : {}),
        ...(data.phoneE164 !== undefined ? { phoneE164: phoneE164 ?? null } : {}),
        ...(status === 'PENDING_VERIFICATION' || status === 'DEACTIVATED' ? { status } : {}),
      },
    });
    if (
      data.displayName !== undefined ||
      data.givenName !== undefined ||
      data.familyName !== undefined ||
      data.bio !== undefined
    ) {
      const displayName = optionalString(data, 'displayName');
      const givenName = optionalString(data, 'givenName');
      const familyName = optionalString(data, 'familyName');
      const bio = optionalString(data, 'bio');
      await this.prisma.userProfile.update({
        where: { userId },
        data: {
          ...(displayName ? { displayName } : {}),
          ...(data.givenName !== undefined ? { givenName: givenName ?? null } : {}),
          ...(data.familyName !== undefined ? { familyName: familyName ?? null } : {}),
          ...(data.bio !== undefined ? { bio: bio ?? null } : {}),
        },
      });
    }
    await this.recordMutation(
      actor,
      'ADMIN_RESOURCE_UPDATED',
      this.resources.requireResource('users'),
      userId,
    );
    return this.resources.getById(actor, 'users', userId);
  }

  private async revokeUserSessions(actor: AuthenticatedUser, userId: string, reason: string) {
    this.access.requirePlatformAdmin(actor);
    await this.prisma.sessionFamily.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.prisma.userSession.updateMany({
      where: { userId, status: { in: ['ACTIVE', 'ROTATED'] } },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ADMIN_SESSION_REVOKED',
      resourceType: 'user',
      resourceId: userId,
      metadata: { reason },
    });
    return { userId, revoked: true };
  }

  private async revokeSession(actor: AuthenticatedUser, sessionId: string, reason: string) {
    this.access.requirePlatformAdmin(actor);
    const session = await this.prisma.userSession.update({
      where: { id: sessionId },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ADMIN_SESSION_REVOKED',
      resourceType: 'user_session',
      resourceId: sessionId,
      metadata: { reason, userId: session.userId },
    });
    return serializeAdminRecord(session);
  }

  private async revokeFamily(actor: AuthenticatedUser, familyId: string, reason: string) {
    this.access.requirePlatformAdmin(actor);
    await this.prisma.sessionFamily.update({
      where: { id: familyId },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.prisma.userSession.updateMany({
      where: { familyId, status: { in: ['ACTIVE', 'ROTATED'] } },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ADMIN_SESSION_REVOKED',
      resourceType: 'session_family',
      resourceId: familyId,
      metadata: { reason },
    });
    return { id: familyId, status: 'REVOKED' };
  }

  private async hideComment(actor: AuthenticatedUser, commentId: string, reason: string) {
    const updated = await this.prisma.memoryComment.update({
      where: { id: commentId },
      data: { hidden: true },
    });
    const action = await this.prisma.moderationAction.create({
      data: {
        moderatorUserId: actor.id,
        targetType: 'COMMENT',
        targetId: commentId,
        action: 'HIDE',
        reason,
      },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'MODERATION_ACTION_RECORDED',
      resourceType: 'moderation_action',
      resourceId: action.id,
    });
    return serializeAdminRecord(updated);
  }

  private async hideReview(actor: AuthenticatedUser, reviewId: string, reason: string) {
    const updated = await this.prisma.tourReview.update({
      where: { id: reviewId },
      data: { status: 'HIDDEN' },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'TOUR_REVIEW_HIDDEN',
      resourceType: 'tour_review',
      resourceId: reviewId,
      metadata: { reason },
    });
    return serializeAdminRecord(updated);
  }

  private async deleteChatMessage(actor: AuthenticatedUser, messageId: string, reason: string) {
    this.access.requirePlatformAdmin(actor);
    await this.prisma.chatMessage.delete({ where: { id: messageId } });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ADMIN_CHAT_MODERATED',
      resourceType: 'chat_message',
      resourceId: messageId,
      metadata: { reason },
    });
    return { id: messageId, deleted: true };
  }

  private async deleteLocationHistory(actor: AuthenticatedUser, historyId: string, reason: string) {
    this.access.requirePlatformAdmin(actor);
    await this.prisma.locationHistory.delete({ where: { id: historyId } });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'LOCATION_HISTORY_DELETED',
      resourceType: 'location_history',
      resourceId: historyId,
      metadata: { reason },
    });
    return { id: historyId, deleted: true };
  }

  private async setProviderStatus(
    actor: AuthenticatedUser,
    providerId: string,
    status: 'ACTIVE' | 'DISABLED',
    reason: string,
  ) {
    this.access.requirePlatformAdmin(actor);
    const updated = await this.prisma.paymentProvider.update({
      where: { id: providerId },
      data: { status },
    });
    await this.recordMutation(
      actor,
      'ADMIN_RESOURCE_UPDATED',
      this.resources.requireResource('payment-providers'),
      providerId,
      { status, reason },
    );
    return serializeAdminRecord(updated);
  }

  private async acknowledgeAlert(actor: AuthenticatedUser, alertId: string, reason: string) {
    const updated = await this.prisma.locationAlert.update({
      where: { id: alertId },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedByUserId: actor.id,
        acknowledgedAt: new Date(),
      },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'LOCATION_ALERT_ACKNOWLEDGED',
      resourceType: 'location_alert',
      resourceId: alertId,
      metadata: { reason },
    });
    return serializeAdminRecord(updated);
  }

  private async endCall(actor: AuthenticatedUser, sessionId: string, reason: string) {
    const updated = await this.prisma.callSession.update({
      where: { id: sessionId },
      data: { status: 'ENDED', endedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'CALL_SESSION_ENDED',
      resourceType: 'call_session',
      resourceId: sessionId,
      metadata: { reason },
    });
    return serializeAdminRecord(updated);
  }

  private async setMediaStatus(
    actor: AuthenticatedUser,
    mediaId: string,
    status: 'REJECTED' | 'DELETED',
    reason: string,
  ) {
    const updated = await this.prisma.mediaAsset.update({
      where: { id: mediaId },
      data: { status },
    });
    await this.recordMutation(
      actor,
      'ADMIN_RESOURCE_UPDATED',
      this.resources.requireResource('media-assets'),
      mediaId,
      { status, reason },
    );
    return serializeAdminRecord(updated);
  }

  private async cancelBooking(actor: AuthenticatedUser, bookingId: string, reason: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) {
      throw new NotFoundException('Booking was not found');
    }
    if (booking.status === 'CANCELED') {
      throw new ConflictException('Booking is already canceled');
    }
    const updated = await this.prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'CANCELED', canceledAt: new Date() },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'BOOKING_CANCELED',
      resourceType: 'booking',
      resourceId: bookingId,
      metadata: { reason },
    });
    return serializeAdminRecord(updated);
  }

  private async updateStatus(
    actor: AuthenticatedUser,
    resource: AdminResourceDefinition,
    id: string,
    status: string,
    reason: string,
  ) {
    const delegate = prismaDelegate(this.prisma, resource.model);
    const updated = await delegate.update({
      where: { [resource.idField]: id },
      data: { status },
    });
    await this.recordMutation(actor, 'ADMIN_RESOURCE_UPDATED', resource, id, { status, reason });
    return serializeAdminRecord(updated);
  }

  private async setBoolean(
    actor: AuthenticatedUser,
    resource: AdminResourceDefinition,
    id: string,
    field: string,
    value: boolean,
    reason: string,
  ) {
    const delegate = prismaDelegate(this.prisma, resource.model);
    const updated = await delegate.update({
      where: { [resource.idField]: id },
      data: { [field]: value },
    });
    await this.recordMutation(actor, 'ADMIN_RESOURCE_UPDATED', resource, id, {
      [field]: value,
      reason,
    });
    return serializeAdminRecord(updated);
  }

  private async removeMember(actor: AuthenticatedUser, memberId: string, reason: string) {
    const member = await this.prisma.organizationMember.findUnique({ where: { id: memberId } });
    if (!member) {
      throw new NotFoundException('Organization member was not found');
    }
    await this.access.requireOrganizationAdmin(actor, member.organizationId);
    const updated = await this.prisma.organizationMember.update({
      where: { id: memberId },
      data: { status: 'REMOVED', removedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ORGANIZATION_MEMBER_REMOVED',
      resourceType: 'organization_member',
      resourceId: memberId,
      organizationId: member.organizationId,
      metadata: { reason },
    });
    return serializeAdminRecord(updated);
  }

  private async deleteSupportNote(actor: AuthenticatedUser, noteId: string, reason: string) {
    const note = await this.prisma.supportNote.findUnique({ where: { id: noteId } });
    if (!note) {
      throw new NotFoundException('Support note was not found');
    }
    await this.prisma.supportNote.delete({ where: { id: noteId } });
    await this.recordMutation(
      actor,
      'ADMIN_RESOURCE_DELETED',
      this.resources.requireResource('support-notes'),
      noteId,
      { reason },
    );
    return { id: noteId, deleted: true };
  }

  private async deleteRecord(
    actor: AuthenticatedUser,
    resource: AdminResourceDefinition,
    id: string,
    reason: string,
  ) {
    const delegate = prismaDelegate(this.prisma, resource.model);
    await delegate.delete({ where: { [resource.idField]: id } });
    await this.recordMutation(actor, 'ADMIN_RESOURCE_DELETED', resource, id, { reason });
    return { id, deleted: true };
  }

  private requireWrite(actor: AuthenticatedUser, resource: AdminResourceDefinition): void {
    if (!this.resources.canWrite(actor, resource) && resource.writeAccess !== 'platform-reader') {
      throw new ForbiddenException('You cannot mutate this resource');
    }
    if (resource.writeAccess === 'platform-reader' && !this.access.isPlatformReader(actor)) {
      throw new ForbiddenException('Platform operator role is required');
    }
    if (resource.writeAccess === 'platform-admin') {
      this.access.requirePlatformAdmin(actor);
    }
    if (resource.writeAccess === 'none') {
      throw new ForbiddenException('This resource is read-only');
    }
  }

  private pickFields(data: Record<string, unknown>, allowed: string[]): Record<string, unknown> {
    const output: Record<string, unknown> = {};
    for (const field of allowed) {
      if (data[field] !== undefined) {
        output[field] = data[field];
      }
    }
    return output;
  }

  private toPrismaData(data: Record<string, unknown>): Record<string, unknown> {
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      if (key.endsWith('MinorUnits') && typeof value === 'string') {
        output[key] = parseMinorUnits(value);
        continue;
      }
      output[key] = value;
    }
    return output;
  }

  private async recordMutation(
    actor: AuthenticatedUser,
    action: 'ADMIN_RESOURCE_CREATED' | 'ADMIN_RESOURCE_UPDATED' | 'ADMIN_RESOURCE_DELETED',
    resource: AdminResourceDefinition,
    resourceId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await this.audit.record({
      actorUserId: actor.id,
      action,
      resourceType: resource.key,
      resourceId,
      ...(metadata ? { metadata: metadata as Prisma.InputJsonValue } : {}),
    });
  }
}

function stringField(data: Record<string, unknown>, field: string): string {
  const value = data[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BadRequestException(`${field} is required`);
  }
  return value.trim();
}

function optionalString(data: Record<string, unknown>, field: string): string | undefined {
  const value = data[field];
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} must be a string`);
  }
  return value.trim();
}

function numberField(data: Record<string, unknown>, field: string): number {
  const value = data[field];
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  throw new BadRequestException(`${field} must be a number`);
}

function enumField<T extends string>(
  data: Record<string, unknown>,
  field: string,
  allowed: readonly T[],
): T {
  const value = stringField(data, field);
  if (!allowed.includes(value as T)) {
    throw new BadRequestException(`${field} has an invalid value`);
  }
  return value as T;
}
