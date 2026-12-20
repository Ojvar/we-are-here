import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type {
  OrganizationMemberRole,
  OrganizationMemberStatus,
} from '../generated/prisma/client.js';

export interface OrganizationMembershipContext {
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  status: OrganizationMemberStatus;
}

@Injectable()
export class OrganizationAuthzService {
  constructor(private readonly prisma: PrismaService) {}

  async requireActiveMembership(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembershipContext> {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) {
      throw new NotFoundException('Organization was not found');
    }

    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId, userId },
      },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw new ForbiddenException('You do not have access to this organization');
    }

    return {
      organizationId,
      userId,
      role: membership.role,
      status: membership.status,
    };
  }

  requireManager(membership: OrganizationMembershipContext): void {
    if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
      throw new ForbiddenException('Organization manager role is required');
    }
  }

  requireOwner(membership: OrganizationMembershipContext): void {
    if (membership.role !== 'OWNER') {
      throw new ForbiddenException('Organization owner role is required');
    }
  }
}
