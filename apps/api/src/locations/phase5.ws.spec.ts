import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';

interface AuthTokens {
  accessToken: string;
}

describe('Phase 5 live location websockets', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let outbox: MockVerificationDeliveryAdapter;
  let baseUrl: string;
  const sockets: Socket[] = [];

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
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    prisma = app.get(PrismaService);
    outbox = app.get(MockVerificationDeliveryAdapter);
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

  afterEach(() => {
    while (sockets.length > 0) {
      sockets.pop()?.disconnect();
    }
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

  async function seedTwoGroups() {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const admin = await register(`ws-admin-${suffix}@example.com`);
    const leaderA = await register(`ws-leader-a-${suffix}@example.com`);
    const leaderB = await register(`ws-leader-b-${suffix}@example.com`);
    const travelerA = await register(`ws-traveler-a-${suffix}@example.com`);
    const travelerB = await register(`ws-traveler-b-${suffix}@example.com`);
    await grantRole(`ws-admin-${suffix}@example.com`, 'PLATFORM_ADMIN');
    await grantRole(`ws-leader-a-${suffix}@example.com`, 'TOUR_LEADER');
    await grantRole(`ws-leader-b-${suffix}@example.com`, 'TOUR_LEADER');
    const plan = await request(app.getHttpServer())
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        code: `ws-plan-${suffix}`,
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
        .put(`/api/v1/plans/${plan.body.id}/features`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({
          featureKey: feature.featureKey,
          valueType: 'INTEGER',
          integerValue: feature.integerValue,
        })
        .expect(200);
    }
    await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leaderA.accessToken}`)
      .send({ planId: plan.body.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leaderB.accessToken}`)
      .send({ planId: plan.body.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);
    const category = await request(app.getHttpServer())
      .post('/api/v1/tour-categories')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ slug: `ws-hike-${suffix}`, name: 'Hiking' })
      .expect(201);

    const startsAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    async function openGroup(leaderToken: string, travelerToken: string, title: string) {
      const tour = await request(app.getHttpServer())
        .post('/api/v1/tours')
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({
          categoryId: category.body.id,
          title,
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
          schedules: [{ startsAt, endsAt, timezone: 'Asia/Tehran', capacity: 4 }],
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tours/${tour.body.id}/publish`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .expect(201);
      const group = await request(app.getHttpServer())
        .post(`/api/v1/tours/${tour.body.id}/groups`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({
          title: 'WS departure',
          scheduleId: tour.body.schedules[0].id,
          capacity: 4,
          timezone: 'Asia/Tehran',
          startsAt,
          endsAt,
        })
        .expect(201);
      await request(app.getHttpServer())
        .patch(`/api/v1/tour-groups/${group.body.id}`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({ status: 'OPEN' })
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/bookings`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({
          idempotencyKey: `ws-booking-${title}-${suffix}`,
          participants: [{ displayName: 'Traveler' }],
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/operations/start`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/location-consent/grant`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);
      return group.body.id as string;
    }

    return {
      leaderA,
      leaderB,
      travelerA,
      travelerB,
      groupA: await openGroup(leaderA.accessToken, travelerA.accessToken, 'Group A live'),
      groupB: await openGroup(leaderB.accessToken, travelerB.accessToken, 'Group B live'),
    };
  }

  function connect(token?: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = io(`${baseUrl}/location`, {
        transports: ['websocket'],
        forceNew: true,
        auth: token ? { token } : {},
      });
      sockets.push(socket);
      const timer = setTimeout(() => reject(new Error('socket connect timeout')), 8000);
      socket.on('connect', () => {
        if (!token) {
          return;
        }
        clearTimeout(timer);
        resolve(socket);
      });
      socket.on('connect_error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      socket.on('disconnect', () => {
        if (!token) {
          clearTimeout(timer);
          resolve(socket);
        }
      });
    });
  }

  function emitAck<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 5000);
      socket.emit(event, payload, (response: T) => {
        clearTimeout(timer);
        resolve(response);
      });
    });
  }

  it(
    'rejects unauthenticated sockets and unauthorized room joins',
    { timeout: 20000 },
    async () => {
      const seeded = await seedTwoGroups();
      const anonymous = await connect();
      expect(anonymous.connected).toBe(false);

      const outsider = await connect(seeded.travelerB.accessToken);
      expect(outsider.connected).toBe(true);
      const join = await emitAck<{ ok: boolean; code?: string }>(outsider, 'group:join', {
        groupId: seeded.groupA,
      });
      expect(join.ok).toBe(false);
      expect(join.code).toBe('FORBIDDEN');
    },
  );

  it(
    'fans out only inside the authorized group room and supports reconnect',
    { timeout: 20000 },
    async () => {
      const seeded = await seedTwoGroups();
      const traveler = await connect(seeded.travelerA.accessToken);
      const leader = await connect(seeded.leaderA.accessToken);
      const otherGroup = await connect(seeded.travelerB.accessToken);

      expect(
        (await emitAck<{ ok: boolean }>(traveler, 'group:join', { groupId: seeded.groupA })).ok,
      ).toBe(true);
      expect(
        (await emitAck<{ ok: boolean }>(leader, 'group:join', { groupId: seeded.groupA })).ok,
      ).toBe(true);
      expect(
        (await emitAck<{ ok: boolean }>(otherGroup, 'group:join', { groupId: seeded.groupB })).ok,
      ).toBe(true);

      const received = new Promise<Record<string, unknown>>((resolve) => {
        leader.on('location:updated', (payload: Record<string, unknown>) => resolve(payload));
      });
      let leaked = false;
      otherGroup.on('location:updated', () => {
        leaked = true;
      });

      const update = await emitAck<{ ok: boolean; currentUpdated: boolean }>(
        traveler,
        'location:update',
        {
          groupId: seeded.groupA,
          latitude: 35.6892,
          longitude: 51.389,
          recordedAt: new Date().toISOString(),
          clientEventId: 'ws-evt-1',
          sequence: 1,
        },
      );
      expect(update.ok).toBe(true);
      const payload = await received;
      expect(payload.tourGroupId).toBe(seeded.groupA);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(leaked).toBe(false);

      traveler.disconnect();
      const reconnected = await connect(seeded.travelerA.accessToken);
      expect(
        (await emitAck<{ ok: boolean }>(reconnected, 'group:join', { groupId: seeded.groupA })).ok,
      ).toBe(true);
      const second = await emitAck<{ ok: boolean }>(reconnected, 'location:update', {
        groupId: seeded.groupA,
        latitude: 35.6893,
        longitude: 51.3891,
        recordedAt: new Date(Date.now() + 1000).toISOString(),
        clientEventId: 'ws-evt-2',
        sequence: 2,
      });
      expect(second.ok).toBe(true);
    },
  );
});
