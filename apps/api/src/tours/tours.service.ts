import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { PrismaService } from '../database/prisma.service.js';
import { assertCoordinates, assertIanaTimezone, decimalToNumber } from '../geo/coordinates.js';
import type { Prisma, Tour, TourCategory } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { parseMinorUnits, serializeMinorUnits } from '../money/money.js';
import { OrganizationAuthzService } from '../organizations/organization-authz.service.js';
import { EntitlementsService } from '../plans/entitlements.service.js';
import type { CreateTourCategoryDto } from './dto/create-tour-category.dto.js';
import type { CreateTourDto } from './dto/create-tour.dto.js';
import type { ListToursQueryDto } from './dto/list-tours-query.dto.js';
import type { UpdateTourDto } from './dto/update-tour.dto.js';
import { TourAuthzService } from './tour-authz.service.js';

const PUBLISHED_TOUR_FEATURE_KEYS = ['max_published_tours', 'max_active_tours'] as const;
const GROUP_CAPACITY_FEATURE_KEYS = ['max_group_capacity', 'max_group_members'] as const;

@Injectable()
export class ToursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: TourAuthzService,
    private readonly orgAuthz: OrganizationAuthzService,
    private readonly entitlements: EntitlementsService,
    private readonly audit: AuditService,
  ) {}

  async listCategories() {
    const items = await this.prisma.tourCategory.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return { items: items.map((item) => this.serializeCategory(item)) };
  }

  async createCategory(actorUserId: string, dto: CreateTourCategoryDto) {
    const created = await this.prisma.tourCategory.create({
      data: {
        slug: dto.slug,
        name: dto.name,
        sortOrder: dto.sortOrder ?? 0,
        ...(dto.description ? { description: dto.description } : {}),
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'TOUR_CATEGORY_CREATED',
      resourceType: 'tour_category',
      resourceId: created.id,
    });
    return this.serializeCategory(created);
  }

  async create(user: AuthenticatedUser, dto: CreateTourDto) {
    this.validateTourInput(dto);
    const category = await this.requireActiveCategory(dto.categoryId);
    const ownership = await this.resolveOwnership(user, dto.organizationId);
    await this.assertCapacityEntitlement(ownership, dto.defaultCapacity);

    const slug = await this.allocateSlug(dto.slug ?? dto.title);
    const created = await this.prisma.$transaction(async (tx) => {
      const tour = await tx.tour.create({
        data: {
          categoryId: category.id,
          ownerType: ownership.ownerType,
          createdByUserId: user.id,
          title: dto.title,
          slug,
          summary: dto.summary,
          description: dto.description,
          timezone: dto.timezone,
          difficulty: dto.difficulty ?? 'MODERATE',
          durationMinutes: dto.durationMinutes,
          priceMinorUnits: parseMinorUnits(dto.priceMinorUnits),
          currency: dto.currency,
          defaultCapacity: dto.defaultCapacity,
          minParticipants: dto.minParticipants ?? 1,
          meetingLatitude: dto.meetingLatitude,
          meetingLongitude: dto.meetingLongitude,
          meetingAddress: dto.meetingAddress,
          ...(ownership.ownerUserId ? { ownerUserId: ownership.ownerUserId } : {}),
          ...(ownership.organizationId ? { organizationId: ownership.organizationId } : {}),
          ...(dto.equipment ? { equipment: dto.equipment } : {}),
          ...(dto.rules ? { rules: dto.rules } : {}),
          ...(dto.meetingLabel ? { meetingLabel: dto.meetingLabel } : {}),
        },
      });

      await this.replaceStops(tx, tour.id, dto.stops ?? []);
      await this.replaceMedia(tx, tour.id, dto.media ?? []);
      await this.replaceSchedules(tx, tour.id, dto.schedules ?? [], dto.defaultCapacity);
      await this.syncMeetingPoint(tx, tour.id, dto.meetingLatitude, dto.meetingLongitude);
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'TOUR_CREATED',
          resourceType: 'tour',
          resourceId: tour.id,
          ...(ownership.organizationId ? { organizationId: ownership.organizationId } : {}),
        },
        tx,
      );
      return tour;
    });

    return this.getManaged(user, created.id);
  }

  async listPublic(query: ListToursQueryDto) {
    if (query.timezone) {
      assertIanaTimezone(query.timezone);
    }
    const { page, pageSize, skip } = resolvePage(query);
    const where: Prisma.TourWhereInput = {
      status: 'PUBLISHED',
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.categorySlug ? { category: { slug: query.categorySlug } } : {}),
      ...(query.timezone ? { timezone: query.timezone } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { summary: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.minPriceMinorUnits || query.maxPriceMinorUnits
        ? {
            priceMinorUnits: {
              ...(query.minPriceMinorUnits
                ? { gte: parseMinorUnits(query.minPriceMinorUnits) }
                : {}),
              ...(query.maxPriceMinorUnits
                ? { lte: parseMinorUnits(query.maxPriceMinorUnits) }
                : {}),
            },
          }
        : {}),
      ...(query.from || query.to
        ? {
            schedules: {
              some: {
                status: 'SCHEDULED',
                ...(query.from ? { startsAt: { gte: new Date(query.from) } } : {}),
                ...(query.to ? { startsAt: { lte: new Date(query.to) } } : {}),
              },
            },
          }
        : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.tour.count({ where }),
      this.prisma.tour.findMany({
        where,
        include: this.publicInclude(),
        orderBy: { publishedAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);

    return paginated(
      items.map((item) => this.serializeTour(item, false)),
      total,
      page,
      pageSize,
    );
  }

  async getPublic(tourId: string) {
    const tour = await this.prisma.tour.findUnique({
      where: { id: tourId },
      include: this.publicInclude(),
    });
    if (!tour || tour.status !== 'PUBLISHED') {
      throw new NotFoundException('Tour was not found');
    }
    return this.serializeTour(tour, false);
  }

  async listManaged(user: AuthenticatedUser, query: ListToursQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: user.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
      select: { organizationId: true },
    });
    const where: Prisma.TourWhereInput = {
      OR: [
        { ownerUserId: user.id },
        { organizationId: { in: memberships.map((item) => item.organizationId) } },
      ],
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.tour.count({ where }),
      this.prisma.tour.findMany({
        where,
        include: this.publicInclude(),
        orderBy: { updatedAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serializeTour(item, true)),
      total,
      page,
      pageSize,
    );
  }

  async getManaged(user: AuthenticatedUser, tourId: string) {
    const tour = await this.prisma.tour.findUnique({
      where: { id: tourId },
      include: this.publicInclude(),
    });
    if (!tour) {
      throw new NotFoundException('Tour was not found');
    }
    await this.authz.requirePrivateRead(user, tour);
    return this.serializeTour(tour, true);
  }

  async update(user: AuthenticatedUser, tourId: string, dto: UpdateTourDto) {
    const tour = await this.authz.requireTour(tourId);
    await this.authz.requireManage(user, tour);
    if (tour.status === 'ARCHIVED') {
      throw new ConflictException('Archived tours cannot be edited');
    }
    if (tour.status === 'SUSPENDED') {
      throw new ConflictException('Suspended tours cannot be edited');
    }

    if (dto.timezone) {
      assertIanaTimezone(dto.timezone);
    }
    if (dto.meetingLatitude !== undefined || dto.meetingLongitude !== undefined) {
      assertCoordinates(
        dto.meetingLatitude ?? decimalToNumber(tour.meetingLatitude),
        dto.meetingLongitude ?? decimalToNumber(tour.meetingLongitude),
      );
    }
    if (dto.categoryId) {
      await this.requireActiveCategory(dto.categoryId);
    }

    const activeBookings = await this.prisma.booking.count({
      where: { tourId, status: { in: ['RESERVED', 'CONFIRMED', 'PENDING'] } },
    });

    if (tour.status === 'PUBLISHED' && activeBookings > 0) {
      if (dto.priceMinorUnits !== undefined || dto.currency !== undefined) {
        throw new ConflictException('Published tours with active bookings cannot change price');
      }
      if (dto.timezone !== undefined && dto.timezone !== tour.timezone) {
        throw new ConflictException('Published tours with active bookings cannot change timezone');
      }
      if (dto.defaultCapacity !== undefined) {
        const occupied = await this.maxOccupiedSeats(tourId);
        if (dto.defaultCapacity < occupied) {
          throw new ConflictException(
            'Tour capacity cannot drop below seats held by active bookings',
          );
        }
      }
    }

    if (dto.defaultCapacity !== undefined) {
      await this.assertCapacityEntitlement(
        {
          ownerType: tour.ownerType,
          ownerUserId: tour.ownerUserId,
          organizationId: tour.organizationId,
        },
        dto.defaultCapacity,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.tour.update({
        where: { id: tourId },
        data: {
          ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
          ...(dto.title ? { title: dto.title } : {}),
          ...(dto.summary ? { summary: dto.summary } : {}),
          ...(dto.description ? { description: dto.description } : {}),
          ...(dto.timezone ? { timezone: dto.timezone } : {}),
          ...(dto.difficulty ? { difficulty: dto.difficulty } : {}),
          ...(dto.durationMinutes ? { durationMinutes: dto.durationMinutes } : {}),
          ...(dto.priceMinorUnits ? { priceMinorUnits: parseMinorUnits(dto.priceMinorUnits) } : {}),
          ...(dto.currency ? { currency: dto.currency } : {}),
          ...(dto.defaultCapacity ? { defaultCapacity: dto.defaultCapacity } : {}),
          ...(dto.minParticipants ? { minParticipants: dto.minParticipants } : {}),
          ...(dto.equipment ? { equipment: dto.equipment } : {}),
          ...(dto.rules !== undefined ? { rules: dto.rules } : {}),
          ...(dto.meetingLatitude !== undefined ? { meetingLatitude: dto.meetingLatitude } : {}),
          ...(dto.meetingLongitude !== undefined ? { meetingLongitude: dto.meetingLongitude } : {}),
          ...(dto.meetingAddress ? { meetingAddress: dto.meetingAddress } : {}),
          ...(dto.meetingLabel !== undefined ? { meetingLabel: dto.meetingLabel } : {}),
        },
      });

      if (dto.stops) {
        await this.replaceStops(tx, tourId, dto.stops);
      }
      if (dto.media) {
        await this.replaceMedia(tx, tourId, dto.media);
      }
      if (dto.schedules) {
        if (activeBookings > 0) {
          throw new ConflictException('Schedules cannot be replaced while bookings are active');
        }
        await this.replaceSchedules(
          tx,
          tourId,
          dto.schedules,
          dto.defaultCapacity ?? tour.defaultCapacity,
        );
      }
      if (dto.meetingLatitude !== undefined || dto.meetingLongitude !== undefined) {
        await this.syncMeetingPoint(
          tx,
          tourId,
          dto.meetingLatitude ?? decimalToNumber(tour.meetingLatitude),
          dto.meetingLongitude ?? decimalToNumber(tour.meetingLongitude),
        );
      }
      await this.audit.record(
        {
          actorUserId: user.id,
          action: 'TOUR_UPDATED',
          resourceType: 'tour',
          resourceId: tourId,
          ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
        },
        tx,
      );
    });

    return this.getManaged(user, tourId);
  }

  async publish(user: AuthenticatedUser, tourId: string) {
    const tour = await this.authz.requireTour(tourId);
    await this.authz.requireManage(user, tour);
    if (tour.status === 'ARCHIVED') {
      throw new ConflictException('Archived tours cannot be published');
    }
    if (tour.status === 'SUSPENDED') {
      throw new ConflictException('Suspended tours cannot be published');
    }
    if (tour.status === 'PUBLISHED') {
      return this.getManaged(user, tourId);
    }

    await this.assertPublishedTourEntitlement(tour);
    const scheduleCount = await this.prisma.tourSchedule.count({
      where: { tourId, status: 'SCHEDULED' },
    });
    if (scheduleCount === 0) {
      throw new BadRequestException(
        'A tour needs at least one scheduled occurrence before publish',
      );
    }

    await this.prisma.tour.update({
      where: { id: tourId },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'TOUR_PUBLISHED',
      resourceType: 'tour',
      resourceId: tourId,
      ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
    });
    return this.getManaged(user, tourId);
  }

  async archive(user: AuthenticatedUser, tourId: string) {
    const tour = await this.authz.requireTour(tourId);
    await this.authz.requireManage(user, tour);
    if (tour.status === 'ARCHIVED') {
      return this.getManaged(user, tourId);
    }

    const activeBookings = await this.prisma.booking.count({
      where: { tourId, status: { in: ['RESERVED', 'CONFIRMED', 'PENDING'] } },
    });
    if (activeBookings > 0) {
      throw new ConflictException('Tours with active bookings cannot be archived');
    }

    await this.prisma.tour.update({
      where: { id: tourId },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'TOUR_ARCHIVED',
      resourceType: 'tour',
      resourceId: tourId,
      ...(tour.organizationId ? { organizationId: tour.organizationId } : {}),
    });
    return this.getManaged(user, tourId);
  }

  async assertGroupCapacityEntitlement(tour: Tour, capacity: number): Promise<void> {
    await this.assertCapacityEntitlement(
      {
        ownerType: tour.ownerType,
        ownerUserId: tour.ownerUserId,
        organizationId: tour.organizationId,
      },
      capacity,
    );
  }

  private async resolveOwnership(user: AuthenticatedUser, organizationId?: string) {
    if (organizationId) {
      const membership = await this.orgAuthz.requireActiveMembership(organizationId, user.id);
      this.orgAuthz.requireManager(membership);
      return {
        ownerType: 'ORGANIZATION' as const,
        ownerUserId: user.id,
        organizationId,
      };
    }

    if (!user.roles.includes('TOUR_LEADER')) {
      throw new ForbiddenException('Tour leader role is required to create a leader-owned tour');
    }

    return {
      ownerType: 'USER' as const,
      ownerUserId: user.id,
      organizationId: null,
    };
  }

  private validateTourInput(dto: CreateTourDto): void {
    assertIanaTimezone(dto.timezone);
    assertCoordinates(dto.meetingLatitude, dto.meetingLongitude);
    if ((dto.minParticipants ?? 1) > dto.defaultCapacity) {
      throw new BadRequestException('minParticipants cannot exceed defaultCapacity');
    }
    for (const stop of dto.stops ?? []) {
      assertCoordinates(stop.latitude, stop.longitude);
    }
    for (const schedule of dto.schedules ?? []) {
      assertIanaTimezone(schedule.timezone);
      if (new Date(schedule.endsAt) <= new Date(schedule.startsAt)) {
        throw new BadRequestException('Schedule end must be after start');
      }
    }
  }

  private async requireActiveCategory(categoryId: string) {
    const category = await this.prisma.tourCategory.findUnique({ where: { id: categoryId } });
    if (!category || category.status !== 'ACTIVE') {
      throw new NotFoundException('Tour category was not found');
    }
    return category;
  }

  private async allocateSlug(source: string): Promise<string> {
    const base =
      source
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'tour';
    let slug = base;
    let suffix = 1;
    while (await this.prisma.tour.findUnique({ where: { slug } })) {
      suffix += 1;
      slug = `${base}-${suffix}`;
    }
    return slug;
  }

  private async assertPublishedTourEntitlement(tour: Tour): Promise<void> {
    const snapshot =
      tour.ownerType === 'ORGANIZATION' && tour.organizationId
        ? await this.entitlements.forOrganization(tour.organizationId)
        : tour.ownerUserId
          ? await this.entitlements.forLeader(tour.ownerUserId)
          : await this.entitlements.forLeader(tour.createdByUserId);

    if (!snapshot.subscriptionId) {
      throw new HttpException(
        'An active subscription is required to publish tours',
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    const limit = this.readIntegerFeature(snapshot, PUBLISHED_TOUR_FEATURE_KEYS);
    if (limit === null) {
      throw new HttpException(
        'The active plan does not include a published tour entitlement',
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    const publishedCount = await this.prisma.tour.count({
      where: {
        status: 'PUBLISHED',
        ...(tour.ownerType === 'ORGANIZATION' && tour.organizationId
          ? { organizationId: tour.organizationId }
          : { ownerUserId: tour.ownerUserId }),
      },
    });
    if (BigInt(publishedCount) >= limit) {
      throw new ForbiddenException('Published tour entitlement limit has been reached');
    }
  }

  private async assertCapacityEntitlement(
    ownership: {
      ownerType: 'USER' | 'ORGANIZATION';
      ownerUserId: string | null;
      organizationId: string | null;
    },
    capacity: number,
  ): Promise<void> {
    const snapshot =
      ownership.ownerType === 'ORGANIZATION' && ownership.organizationId
        ? await this.entitlements.forOrganization(ownership.organizationId)
        : ownership.ownerUserId
          ? await this.entitlements.forLeader(ownership.ownerUserId)
          : null;

    if (!snapshot?.subscriptionId) {
      return;
    }

    const limit = this.readIntegerFeature(snapshot, GROUP_CAPACITY_FEATURE_KEYS);
    if (limit !== null && BigInt(capacity) > limit) {
      throw new ForbiddenException('Group capacity exceeds the active plan entitlement');
    }
  }

  private readIntegerFeature(
    snapshot: Awaited<ReturnType<EntitlementsService['forLeader']>>,
    keys: readonly string[],
  ): bigint | null {
    for (const key of keys) {
      const value = this.entitlements.getInteger(snapshot, key);
      if (value !== null) {
        return value;
      }
    }
    return null;
  }

  private async maxOccupiedSeats(tourId: string): Promise<number> {
    const groups = await this.prisma.tourGroup.findMany({
      where: { tourId },
      select: { reservedSeats: true, confirmedSeats: true },
    });
    return groups.reduce(
      (max, group) => Math.max(max, group.reservedSeats + group.confirmedSeats),
      0,
    );
  }

  private async replaceStops(
    tx: Prisma.TransactionClient,
    tourId: string,
    stops: CreateTourDto['stops'],
  ): Promise<void> {
    await tx.tourStop.deleteMany({ where: { tourId } });
    for (const stop of stops ?? []) {
      const created = await tx.tourStop.create({
        data: {
          tourId,
          sortOrder: stop.sortOrder,
          name: stop.name,
          latitude: stop.latitude,
          longitude: stop.longitude,
          ...(stop.description ? { description: stop.description } : {}),
          ...(stop.metadata ? { metadata: stop.metadata as Prisma.InputJsonValue } : {}),
        },
      });
      await tx.$executeRaw`
        UPDATE tour_stops
        SET location = ST_SetSRID(ST_MakePoint(${stop.longitude}, ${stop.latitude}), 4326)::geography
        WHERE id = ${created.id}::uuid
      `;
    }
  }

  private async replaceMedia(
    tx: Prisma.TransactionClient,
    tourId: string,
    media: CreateTourDto['media'],
  ): Promise<void> {
    await tx.tourMedia.deleteMany({ where: { tourId } });
    for (const item of media ?? []) {
      await tx.tourMedia.create({
        data: {
          tourId,
          kind: item.kind,
          url: item.url,
          sortOrder: item.sortOrder ?? 0,
          ...(item.contentType ? { contentType: item.contentType } : {}),
          ...(item.metadata ? { metadata: item.metadata as Prisma.InputJsonValue } : {}),
        },
      });
    }
  }

  private async replaceSchedules(
    tx: Prisma.TransactionClient,
    tourId: string,
    schedules: CreateTourDto['schedules'],
    defaultCapacity: number,
  ): Promise<void> {
    await tx.tourSchedule.deleteMany({ where: { tourId } });
    for (const schedule of schedules ?? []) {
      await tx.tourSchedule.create({
        data: {
          tourId,
          startsAt: new Date(schedule.startsAt),
          endsAt: new Date(schedule.endsAt),
          timezone: schedule.timezone,
          capacity: schedule.capacity || defaultCapacity,
        },
      });
    }
  }

  private async syncMeetingPoint(
    tx: Prisma.TransactionClient,
    tourId: string,
    latitude: number,
    longitude: number,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE tours
      SET meeting_point = ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
      WHERE id = ${tourId}::uuid
    `;
  }

  private publicInclude() {
    return {
      category: true,
      stops: { orderBy: { sortOrder: 'asc' as const } },
      media: { orderBy: { sortOrder: 'asc' as const } },
      schedules: { orderBy: { startsAt: 'asc' as const } },
      groups: {
        where: { status: { in: ['OPEN', 'FULL'] as Array<'OPEN' | 'FULL'> } },
        orderBy: { startsAt: 'asc' as const },
      },
    };
  }

  serializeCategory(category: TourCategory) {
    return {
      id: category.id,
      slug: category.slug,
      name: category.name,
      description: category.description,
      status: category.status,
      sortOrder: category.sortOrder,
    };
  }

  serializeTour(
    tour: Tour & {
      category: TourCategory;
      stops: Array<{
        id: string;
        sortOrder: number;
        name: string;
        description: string | null;
        latitude: { toString(): string };
        longitude: { toString(): string };
        metadata: Prisma.JsonValue;
      }>;
      media: Array<{
        id: string;
        kind: string;
        url: string;
        contentType: string | null;
        sortOrder: number;
        metadata: Prisma.JsonValue;
      }>;
      schedules: Array<{
        id: string;
        startsAt: Date;
        endsAt: Date;
        timezone: string;
        capacity: number;
        status: string;
      }>;
      groups: Array<{
        id: string;
        title: string;
        status: string;
        capacity: number;
        reservedSeats: number;
        confirmedSeats: number;
        timezone: string;
        startsAt: Date;
        endsAt: Date;
      }>;
    },
    includePrivate: boolean,
  ) {
    return {
      id: tour.id,
      category: this.serializeCategory(tour.category),
      ownerType: tour.ownerType,
      ownerUserId: includePrivate ? tour.ownerUserId : undefined,
      organizationId: tour.organizationId,
      title: tour.title,
      slug: tour.slug,
      summary: tour.summary,
      description: tour.description,
      status: tour.status,
      timezone: tour.timezone,
      difficulty: tour.difficulty,
      durationMinutes: tour.durationMinutes,
      priceMinorUnits: serializeMinorUnits(tour.priceMinorUnits),
      currency: tour.currency,
      defaultCapacity: tour.defaultCapacity,
      minParticipants: tour.minParticipants,
      equipment: tour.equipment,
      rules: tour.rules,
      meetingPoint: {
        latitude: decimalToNumber(tour.meetingLatitude),
        longitude: decimalToNumber(tour.meetingLongitude),
        address: tour.meetingAddress,
        label: tour.meetingLabel,
      },
      stops: tour.stops.map((stop) => ({
        id: stop.id,
        sortOrder: stop.sortOrder,
        name: stop.name,
        description: stop.description,
        latitude: decimalToNumber(stop.latitude),
        longitude: decimalToNumber(stop.longitude),
        metadata: stop.metadata,
      })),
      media: tour.media.map((item) => ({
        id: item.id,
        kind: item.kind,
        url: item.url,
        contentType: item.contentType,
        sortOrder: item.sortOrder,
        metadata: item.metadata,
      })),
      schedules: tour.schedules.map((schedule) => ({
        id: schedule.id,
        startsAt: schedule.startsAt.toISOString(),
        endsAt: schedule.endsAt.toISOString(),
        timezone: schedule.timezone,
        capacity: schedule.capacity,
        status: schedule.status,
      })),
      groups: tour.groups.map((group) => ({
        id: group.id,
        title: group.title,
        status: group.status,
        capacity: group.capacity,
        remainingSeats: group.capacity - group.reservedSeats - group.confirmedSeats,
        timezone: group.timezone,
        startsAt: group.startsAt.toISOString(),
        endsAt: group.endsAt.toISOString(),
      })),
      publishedAt: tour.publishedAt?.toISOString() ?? null,
      archivedAt: tour.archivedAt?.toISOString() ?? null,
      createdAt: tour.createdAt.toISOString(),
      updatedAt: tour.updatedAt.toISOString(),
    };
  }
}
