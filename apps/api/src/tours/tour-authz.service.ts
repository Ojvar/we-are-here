import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Tour } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { OrganizationAuthzService } from '../organizations/organization-authz.service.js';

@Injectable()
export class TourAuthzService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orgAuthz: OrganizationAuthzService,
  ) {}

  async requireTour(tourId: string): Promise<Tour> {
    const tour = await this.prisma.tour.findUnique({ where: { id: tourId } });
    if (!tour) {
      throw new NotFoundException('Tour was not found');
    }
    return tour;
  }

  async requireManage(user: AuthenticatedUser, tour: Tour): Promise<void> {
    if (tour.ownerType === 'USER') {
      if (tour.ownerUserId !== user.id) {
        throw new ForbiddenException('You do not have access to this tour');
      }
      return;
    }

    if (!tour.organizationId) {
      throw new ForbiddenException('You do not have access to this tour');
    }

    const membership = await this.orgAuthz.requireActiveMembership(tour.organizationId, user.id);
    this.orgAuthz.requireManager(membership);
  }

  async canManage(user: AuthenticatedUser, tour: Tour): Promise<boolean> {
    try {
      await this.requireManage(user, tour);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) {
        return false;
      }
      throw error;
    }
  }

  async requirePrivateRead(user: AuthenticatedUser, tour: Tour): Promise<void> {
    if (tour.status === 'PUBLISHED') {
      return;
    }
    const allowed = await this.canManage(user, tour);
    if (!allowed) {
      throw new ForbiddenException('You do not have access to this tour');
    }
  }
}
