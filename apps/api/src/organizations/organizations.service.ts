import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { OrganizationMemberRole } from '../generated/prisma/client.js';
import type { CreateOrganizationDto } from './dto/create-organization.dto.js';
import type { InviteMemberDto } from './dto/invite-member.dto.js';
import type { ListQueryDto } from './dto/list-query.dto.js';
import type { UpdateMemberDto } from './dto/update-member.dto.js';
import type { UpdateOrganizationDto } from './dto/update-organization.dto.js';
import { OrganizationAuthzService } from './organization-authz.service.js';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: OrganizationAuthzService,
    private readonly audit: AuditService,
  ) {}

  async create(userId: string, dto: CreateOrganizationDto) {
    const slug = await this.allocateSlug(dto.slug ?? dto.name);

    const organization = await this.prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: dto.name.trim(),
          slug,
          createdByUserId: userId,
          members: {
            create: {
              userId,
              role: 'OWNER',
              status: 'ACTIVE',
              joinedAt: new Date(),
            },
          },
        },
      });

      await this.audit.record(
        {
          actorUserId: userId,
          action: 'ORGANIZATION_CREATED',
          resourceType: 'organization',
          resourceId: created.id,
          organizationId: created.id,
        },
        tx,
      );

      return created;
    });

    return this.serializeOrganization(organization, 'OWNER', 'ACTIVE');
  }

  async listForUser(userId: string, query: ListQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = {
      userId,
      status: { in: ['ACTIVE', 'INVITED'] as Array<'ACTIVE' | 'INVITED'> },
    };

    const [total, memberships] = await this.prisma.$transaction([
      this.prisma.organizationMember.count({ where }),
      this.prisma.organizationMember.findMany({
        where,
        include: { organization: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      page,
      pageSize,
      total,
      items: memberships.map((membership) =>
        this.serializeOrganization(membership.organization, membership.role, membership.status),
      ),
    };
  }

  async getById(userId: string, organizationId: string) {
    const membership = await this.authz.requireActiveMembership(organizationId, userId);
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    return this.serializeOrganization(organization, membership.role, membership.status);
  }

  async update(userId: string, organizationId: string, dto: UpdateOrganizationDto) {
    const membership = await this.authz.requireActiveMembership(organizationId, userId);
    this.authz.requireManager(membership);

    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      },
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'ORGANIZATION_UPDATED',
      resourceType: 'organization',
      resourceId: organizationId,
      organizationId,
    });

    return this.serializeOrganization(organization, membership.role, membership.status);
  }

  async listMembers(userId: string, organizationId: string, query: ListQueryDto) {
    await this.authz.requireActiveMembership(organizationId, userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = {
      organizationId,
      status: { in: ['ACTIVE', 'INVITED'] as Array<'ACTIVE' | 'INVITED'> },
    };

    const [total, members] = await this.prisma.$transaction([
      this.prisma.organizationMember.count({ where }),
      this.prisma.organizationMember.findMany({
        where,
        include: {
          user: { include: { profile: true } },
        },
        orderBy: { createdAt: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      page,
      pageSize,
      total,
      items: members.map((member) => this.serializeMember(member)),
    };
  }

  async inviteMember(actorUserId: string, organizationId: string, dto: InviteMemberDto) {
    const actor = await this.authz.requireActiveMembership(organizationId, actorUserId);
    this.authz.requireManager(actor);

    if (dto.role === 'OWNER') {
      throw new ForbiddenException('OWNER cannot be assigned through invitation');
    }
    if (dto.role === 'ADMIN') {
      this.authz.requireOwner(actor);
    }

    const target = await this.findInvitee(dto);
    if (target.id === actorUserId) {
      throw new BadRequestException('You cannot invite yourself');
    }

    const existing = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: target.id } },
    });

    if (existing && existing.status !== 'REMOVED') {
      throw new ConflictException('User is already a member or has a pending invitation');
    }

    const membership = existing
      ? await this.prisma.organizationMember.update({
          where: { id: existing.id },
          data: {
            role: dto.role,
            status: 'INVITED',
            invitedByUserId: actorUserId,
            invitedAt: new Date(),
            joinedAt: null,
            removedAt: null,
          },
          include: { user: { include: { profile: true } } },
        })
      : await this.prisma.organizationMember.create({
          data: {
            organizationId,
            userId: target.id,
            role: dto.role,
            status: 'INVITED',
            invitedByUserId: actorUserId,
          },
          include: { user: { include: { profile: true } } },
        });

    await this.audit.record({
      actorUserId,
      action: 'ORGANIZATION_MEMBER_INVITED',
      resourceType: 'organization_member',
      resourceId: membership.id,
      organizationId,
      metadata: { userId: target.id, role: dto.role },
    });

    return this.serializeMember(membership);
  }

  async acceptInvitation(userId: string, organizationId: string) {
    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: { user: { include: { profile: true } } },
    });
    if (!membership || membership.status !== 'INVITED') {
      throw new NotFoundException('Invitation was not found');
    }

    const updated = await this.prisma.organizationMember.update({
      where: { id: membership.id },
      data: { status: 'ACTIVE', joinedAt: new Date() },
      include: { user: { include: { profile: true } } },
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'ORGANIZATION_MEMBER_ACCEPTED',
      resourceType: 'organization_member',
      resourceId: updated.id,
      organizationId,
    });

    return this.serializeMember(updated);
  }

  async updateMemberRole(
    actorUserId: string,
    organizationId: string,
    memberId: string,
    dto: UpdateMemberDto,
  ) {
    const actor = await this.authz.requireActiveMembership(organizationId, actorUserId);
    this.authz.requireManager(actor);

    const member = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId },
      include: { user: { include: { profile: true } } },
    });
    if (!member || member.status === 'REMOVED') {
      throw new NotFoundException('Organization member was not found');
    }

    if (member.role === 'OWNER' || dto.role === 'OWNER') {
      this.authz.requireOwner(actor);
    }
    if (dto.role === 'ADMIN' || member.role === 'ADMIN') {
      this.authz.requireOwner(actor);
    }

    if (member.role === 'OWNER' && dto.role !== 'OWNER') {
      await this.assertAnotherOwnerExists(organizationId, member.id);
    }

    const updated = await this.prisma.organizationMember.update({
      where: { id: member.id },
      data: { role: dto.role },
      include: { user: { include: { profile: true } } },
    });

    await this.audit.record({
      actorUserId,
      action: 'ORGANIZATION_MEMBER_ROLE_UPDATED',
      resourceType: 'organization_member',
      resourceId: member.id,
      organizationId,
      metadata: { from: member.role, to: dto.role },
    });

    return this.serializeMember(updated);
  }

  async removeMember(actorUserId: string, organizationId: string, memberId: string) {
    const actor = await this.authz.requireActiveMembership(organizationId, actorUserId);
    const member = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId },
    });
    if (!member || member.status === 'REMOVED') {
      throw new NotFoundException('Organization member was not found');
    }

    const removingSelf = member.userId === actorUserId;
    if (!removingSelf) {
      this.authz.requireManager(actor);
      if (member.role === 'OWNER' || member.role === 'ADMIN') {
        this.authz.requireOwner(actor);
      }
    }

    if (member.role === 'OWNER' && member.status === 'ACTIVE') {
      await this.assertAnotherOwnerExists(organizationId, member.id);
    }

    await this.prisma.organizationMember.update({
      where: { id: member.id },
      data: { status: 'REMOVED', removedAt: new Date() },
    });

    await this.audit.record({
      actorUserId,
      action: 'ORGANIZATION_MEMBER_REMOVED',
      resourceType: 'organization_member',
      resourceId: member.id,
      organizationId,
      metadata: { userId: member.userId },
    });
  }

  private async findInvitee(dto: InviteMemberDto) {
    if (!dto.userId && !dto.email && !dto.phoneE164) {
      throw new BadRequestException('userId, email, or phoneE164 is required');
    }

    const user = await this.prisma.user.findFirst({
      where: dto.userId
        ? { id: dto.userId }
        : dto.email
          ? { email: dto.email.trim().toLowerCase() }
          : { phoneE164: dto.phoneE164 ?? '' },
    });
    if (!user) {
      throw new NotFoundException('Invited user was not found');
    }
    return user;
  }

  private async assertAnotherOwnerExists(organizationId: string, memberId: string): Promise<void> {
    const owners = await this.prisma.organizationMember.count({
      where: {
        organizationId,
        role: 'OWNER',
        status: 'ACTIVE',
        id: { not: memberId },
      },
    });
    if (owners === 0) {
      throw new ConflictException('An organization must retain at least one owner');
    }
  }

  private async allocateSlug(source: string): Promise<string> {
    const base =
      source
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'organization';

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const existing = await this.prisma.organization.findUnique({ where: { slug } });
      if (!existing) {
        return slug;
      }
    }

    throw new ConflictException('Unable to allocate a unique organization slug');
  }

  private serializeOrganization(
    organization: {
      id: string;
      name: string;
      slug: string;
      status: string;
      createdAt: Date;
      updatedAt: Date;
    },
    membershipRole: OrganizationMemberRole,
    membershipStatus: string,
  ) {
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      status: organization.status,
      membershipRole,
      membershipStatus,
      createdAt: organization.createdAt.toISOString(),
      updatedAt: organization.updatedAt.toISOString(),
    };
  }

  private serializeMember(member: {
    id: string;
    userId: string;
    role: OrganizationMemberRole;
    status: string;
    invitedAt: Date;
    joinedAt: Date | null;
    user: {
      email: string | null;
      phoneE164: string | null;
      profile: { displayName: string } | null;
    };
  }) {
    return {
      id: member.id,
      userId: member.userId,
      role: member.role,
      status: member.status,
      displayName: member.user.profile?.displayName ?? null,
      email: member.user.email,
      phoneE164: member.user.phoneE164,
      invitedAt: member.invitedAt.toISOString(),
      joinedAt: member.joinedAt ? member.joinedAt.toISOString() : null,
    };
  }
}
