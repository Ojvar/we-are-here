import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';
import { LocationRetentionService } from './location-retention.service.js';

interface AuthTokens {
  accessToken: string;
}

describe('Phase 5 live location and tour operations', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let outbox: MockVerificationDeliveryAdapter;
  let retention: LocationRetentionService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', {
      exclude: [
        { path: 'health', method: RequestMethod.GET },
        { path: 'ready', method: RequestMethod.GET },
      ],
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);
    outbox = app.get(MockVerificationDeliveryAdapter);
    retention = app.get(LocationRetentionService);
  });

  beforeEach(async () => {
    outbox.clear();
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        location_alerts,
        geofence_rules,
        checkpoint_checkins,
        tour_group_checkpoints,
        location_history,
        member_current_locations,
        location_consent_events,
        location_consents,
        booking_participants,
        tour_group_members,
        tour_group_leaders,
        bookings,
        tour_groups,
        tour_media,
        tour_stops,
        tour_schedules,
        tours,
        tour_categories,
        financial_ledger,
        ledger_journals,
        ledger_accounts,
        leader_earnings,
        payout_requests,
        leader_balances,
        commission_transactions,
        commission_rules,
        refunds,
        payment_transactions,
        subscription_payments,
        subscription_history,
        payments,
        subscriptions,
        plan_features,
        plans,
        payment_providers,
        audit_logs,
        organization_members,
        organizations,
        user_verifications,
        user_sessions,
        session_families,
        user_roles,
        user_preferences,
        user_profiles,
        users
      RESTART IDENTITY CASCADE
    `);
    await prisma.paymentProvider.createMany({
      data: [
        { id: '11111111-1111-4111-8111-111111111111', code: 'MOCK_IR', market: 'IR' },
        { id: '22222222-2222-4222-8222-222222222222', code: 'MOCK_INTL', market: 'INTL' },
      ],
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  async function register(email: string): Promise<AuthTokens> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'correct-horse-battery',
        displayName: 'Traveler',
      })
      .expect(201);
    return response.body as AuthTokens;
  }

  async function grantRole(email: string, role: 'PLATFORM_ADMIN' | 'TOUR_LEADER'): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.userRole.create({ data: { userId: user.id, role } });
  }

  async function createActivePlan(adminToken: string): Promise<{ id: string }> {
    const created = await request(app.getHttpServer())
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `plan-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        name: 'Leader Plan',
        audience: 'BOTH',
        billingInterval: 'MONTHLY',
        priceMinorUnits: '0',
        currency: 'IRR',
        status: 'ACTIVE',
      })
      .expect(201);
    for (const feature of [
      { featureKey: 'max_published_tours', integerValue: '8' },
      { featureKey: 'max_group_capacity', integerValue: '10' },
    ]) {
      await request(app.getHttpServer())
        .put(`/api/v1/plans/${created.body.id}/features`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          featureKey: feature.featureKey,
          valueType: 'INTEGER',
          integerValue: feature.integerValue,
        })
        .expect(200);
    }
    return created.body as { id: string };
  }

  function windowAroundNow() {
    const startsAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    return { startsAt, endsAt };
  }

  async function seedOperationalGroup(options?: {
    startsAt?: string;
    endsAt?: string;
    startOperations?: boolean;
  }) {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const admin = await register(`admin-${suffix}@example.com`);
    const leader = await register(`leader-${suffix}@example.com`);
    const traveler = await register(`traveler-${suffix}@example.com`);
    await grantRole(`admin-${suffix}@example.com`, 'PLATFORM_ADMIN');
    await grantRole(`leader-${suffix}@example.com`, 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken);
    await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ planId: plan.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);
    const category = await request(app.getHttpServer())
      .post('/api/v1/tour-categories')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ slug: `hike-${suffix}`, name: 'Hiking' })
      .expect(201);
    const window = windowAroundNow();
    const tour = await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({
        categoryId: category.body.id,
        title: 'Live ridge walk',
        summary: 'A guided ridge walk above Tehran',
        description: 'Meet at the trailhead and walk the ridge with a licensed leader.',
        timezone: 'Asia/Tehran',
        durationMinutes: 240,
        priceMinorUnits: '0',
        currency: 'IRR',
        defaultCapacity: 4,
        meetingLatitude: 35.6892,
        meetingLongitude: 51.389,
        meetingAddress: 'Darband trailhead, Tehran',
        stops: [{ sortOrder: 0, name: 'Trailhead', latitude: 35.6892, longitude: 51.389 }],
        schedules: [
          {
            startsAt: options?.startsAt ?? window.startsAt,
            endsAt: options?.endsAt ?? window.endsAt,
            timezone: 'Asia/Tehran',
            capacity: 4,
          },
        ],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tours/${tour.body.id}/publish`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .expect(201);
    const group = await request(app.getHttpServer())
      .post(`/api/v1/tours/${tour.body.id}/groups`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({
        title: 'Morning departure',
        scheduleId: tour.body.schedules[0].id,
        capacity: 4,
        timezone: 'Asia/Tehran',
        startsAt: options?.startsAt ?? window.startsAt,
        endsAt: options?.endsAt ?? window.endsAt,
      })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/api/v1/tour-groups/${group.body.id}`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ status: 'OPEN' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${group.body.id}/bookings`)
      .set('Authorization', `Bearer ${traveler.accessToken}`)
      .send({
        idempotencyKey: `booking-${suffix}`,
        participants: [{ displayName: 'Traveler One' }],
      })
      .expect(201);
    if (options?.startOperations !== false) {
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/operations/start`)
        .set('Authorization', `Bearer ${leader.accessToken}`)
        .expect(201);
    }
    return {
      admin,
      leader,
      traveler,
      groupId: group.body.id as string,
      tourId: tour.body.id as string,
      suffix,
    };
  }

  function locationPayload(overrides: Record<string, unknown> = {}) {
    return {
      latitude: 35.6892,
      longitude: 51.389,
      accuracyMeters: 6,
      headingDegrees: 90,
      speedMps: 1.2,
      recordedAt: new Date().toISOString(),
      clientEventId: `evt-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      sequence: 1,
      ...overrides,
    };
  }

  it('defaults consent off and supports grant, pause, resume, and revoke', async () => {
    const seeded = await seedOperationalGroup();
    const consent = await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupId}/location-consent`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(200);
    expect(consent.body.active).toBe(false);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload())
      .expect(403);

    const granted = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/location-consent/grant`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(201);
    expect(granted.body.active).toBe(true);
    expect(granted.body.events.map((event: { action: string }) => event.action)).toContain(
      'GRANTED',
    );

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload())
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/location-consent/pause`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload())
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/location-consent/resume`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/location-consent/revoke`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload())
      .expect(403);
  });

  it('rejects location writes outside the tour window and after the group ends', async () => {
    const futureStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const outside = await seedOperationalGroup({ startsAt: futureStart, endsAt: futureEnd });
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${outside.groupId}/location-consent/grant`)
      .set('Authorization', `Bearer ${outside.traveler.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${outside.groupId}/locations`)
      .set('Authorization', `Bearer ${outside.traveler.accessToken}`)
      .send(locationPayload())
      .expect(409);

    const live = await seedOperationalGroup();
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${live.groupId}/location-consent/grant`)
      .set('Authorization', `Bearer ${live.traveler.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${live.groupId}/locations`)
      .set('Authorization', `Bearer ${live.traveler.accessToken}`)
      .send(locationPayload())
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${live.groupId}/operations/end`)
      .set('Authorization', `Bearer ${live.leader.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${live.groupId}/locations`)
      .set('Authorization', `Bearer ${live.traveler.accessToken}`)
      .send(locationPayload())
      .expect(409);
  });

  it('denies cross-group and cross-organization location reads and writes', async () => {
    const groupA = await seedOperationalGroup();
    const groupB = await seedOperationalGroup();
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${groupA.groupId}/location-consent/grant`)
      .set('Authorization', `Bearer ${groupA.traveler.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.groupId}/map`)
      .set('Authorization', `Bearer ${groupB.traveler.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${groupA.groupId}/locations`)
      .set('Authorization', `Bearer ${groupB.traveler.accessToken}`)
      .send(locationPayload())
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.groupId}/location-alerts`)
      .set('Authorization', `Bearer ${groupB.leader.accessToken}`)
      .expect(403);

    const ownerA = await register(`owner-a-${groupA.suffix}@example.com`);
    const ownerB = await register(`owner-b-${groupA.suffix}@example.com`);
    const orgA = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ name: `Org A ${groupA.suffix}` })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .send({ name: `Org B ${groupA.suffix}` })
      .expect(201);
    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.groupId}/map`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .expect(403);
    expect(orgA.body.id).toEqual(expect.any(String));
  });

  it('keeps newer current locations when a stale update arrives and deduplicates events', async () => {
    const seeded = await seedOperationalGroup();
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/location-consent/grant`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(201);

    const newerAt = new Date().toISOString();
    const olderAt = new Date(Date.now() - 60_000).toISOString();
    const first = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload({ recordedAt: newerAt, clientEventId: 'evt-newer-1', latitude: 35.7 }))
      .expect(201);
    expect(first.body.currentUpdated).toBe(true);

    const stale = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload({ recordedAt: olderAt, clientEventId: 'evt-older-1', latitude: 35.6 }))
      .expect(201);
    expect(stale.body.stale).toBe(true);
    expect(stale.body.currentUpdated).toBe(false);

    const duplicate = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload({ recordedAt: newerAt, clientEventId: 'evt-newer-1', latitude: 35.7 }))
      .expect(201);
    expect(duplicate.body.duplicate).toBe(true);

    const current = await prisma.memberCurrentLocation.findFirstOrThrow({
      where: { tourGroupId: seeded.groupId },
    });
    expect(Number(current.latitude.toString())).toBe(35.7);
    const historyCount = await prisma.locationHistory.count({
      where: { tourGroupId: seeded.groupId },
    });
    expect(historyCount).toBe(2);
  });

  it('supports checkpoint check-in, geofence alerts, acknowledgement, and retention cleanup', async () => {
    const seeded = await seedOperationalGroup();
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/location-consent/grant`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(201);

    const checkpoint = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/checkpoints`)
      .set('Authorization', `Bearer ${seeded.leader.accessToken}`)
      .send({
        name: 'Trailhead gate',
        latitude: 35.6892,
        longitude: 51.389,
        radiusMeters: 80,
        sortOrder: 0,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(locationPayload({ clientEventId: 'evt-checkin-1' }))
      .expect(201);

    const checkin = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/checkpoints/${checkpoint.body.id}/checkins`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send({ method: 'PROXIMITY', latitude: 35.6892, longitude: 51.389 })
      .expect(201);
    expect(checkin.body.method).toBe('PROXIMITY');

    const attendance = await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupId}/attendance`)
      .set('Authorization', `Bearer ${seeded.leader.accessToken}`)
      .expect(200);
    expect(attendance.body.participants.length).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/geofence-rules`)
      .set('Authorization', `Bearer ${seeded.leader.accessToken}`)
      .send({
        kind: 'CIRCULAR',
        name: 'Trail corridor',
        centerLatitude: 35.6892,
        centerLongitude: 51.389,
        radiusMeters: 30,
        cooldownSeconds: 0,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/locations`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .send(
        locationPayload({
          clientEventId: 'evt-geofence-1',
          latitude: 35.8,
          longitude: 51.5,
          recordedAt: new Date(Date.now() + 1000).toISOString(),
        }),
      )
      .expect(201);

    const alerts = await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupId}/location-alerts`)
      .set('Authorization', `Bearer ${seeded.leader.accessToken}`)
      .expect(200);
    expect(alerts.body.items.some((item: { type: string }) => item.type === 'GEOFENCE_EXIT')).toBe(
      true,
    );
    const alertId = alerts.body.items[0].id as string;
    const acknowledged = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupId}/location-alerts/${alertId}/acknowledge`)
      .set('Authorization', `Bearer ${seeded.leader.accessToken}`)
      .expect(201);
    expect(acknowledged.body.status).toBe('ACKNOWLEDGED');

    const travelerUser = await prisma.user.findFirstOrThrow({
      where: { email: { startsWith: 'traveler-' } },
      orderBy: { createdAt: 'desc' },
    });
    await prisma.locationHistory.create({
      data: {
        tourGroupId: seeded.groupId,
        userId: travelerUser.id,
        latitude: 35.6892,
        longitude: 51.389,
        recordedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        serverReceivedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        clientEventId: 'evt-expired-1',
      },
    });
    const purged = await retention.purgeExpired();
    expect(purged.deletedCount).toBeGreaterThan(0);
    const remainingExpired = await prisma.locationHistory.count({
      where: { clientEventId: 'evt-expired-1' },
    });
    expect(remainingExpired).toBe(0);

    await request(app.getHttpServer())
      .delete(`/api/v1/tour-groups/${seeded.groupId}/locations/history`)
      .set('Authorization', `Bearer ${seeded.traveler.accessToken}`)
      .expect(200);
    const remainingOwn = await prisma.locationHistory.count({
      where: { tourGroupId: seeded.groupId, userId: travelerUser.id },
    });
    expect(remainingOwn).toBe(0);

    const map = await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupId}/map`)
      .set('Authorization', `Bearer ${seeded.leader.accessToken}`)
      .expect(200);
    expect(map.body.meetingPoint.latitude).toBe(35.6892);
    expect(map.body.checkpoints).toHaveLength(1);
  });
});
