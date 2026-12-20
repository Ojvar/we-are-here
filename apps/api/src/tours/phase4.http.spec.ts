import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { MockIranPaymentAdapter } from '../integrations/mock-iran-payment.adapter.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';

interface AuthTokens {
  accessToken: string;
}

describe('Phase 4 tours, bookings, and groups', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let outbox: MockVerificationDeliveryAdapter;
  let iranAdapter: MockIranPaymentAdapter;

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
    iranAdapter = app.get(MockIranPaymentAdapter);
  });

  beforeEach(async () => {
    outbox.clear();
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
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

  async function register(email: string, displayName = 'Traveler'): Promise<AuthTokens> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'correct-horse-battery',
        displayName,
      })
      .expect(201);
    return response.body as AuthTokens;
  }

  async function grantRole(email: string, role: 'PLATFORM_ADMIN' | 'TOUR_LEADER'): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.userRole.create({ data: { userId: user.id, role } });
  }

  async function createActivePlan(
    adminToken: string,
    features: Array<{ featureKey: string; integerValue: string }>,
    overrides: Record<string, unknown> = {},
  ): Promise<{ id: string }> {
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
        ...overrides,
      })
      .expect(201);

    for (const feature of features) {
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

  async function activateLeaderPlan(leaderToken: string, planId: string): Promise<void> {
    await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({ planId, subscriberType: 'TOUR_LEADER' })
      .expect(201);
  }

  async function createCategory(adminToken: string, slug = 'hiking'): Promise<{ id: string }> {
    const created = await request(app.getHttpServer())
      .post('/api/v1/tour-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ slug, name: slug, description: `${slug} tours` })
      .expect(201);
    return created.body as { id: string };
  }

  function tourPayload(categoryId: string, overrides: Record<string, unknown> = {}) {
    return {
      categoryId,
      title: 'Alborz Ridge Walk',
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
      stops: [
        {
          sortOrder: 0,
          name: 'Trailhead',
          latitude: 35.6892,
          longitude: 51.389,
        },
      ],
      schedules: [
        {
          startsAt: '2026-12-25T05:30:00.000Z',
          endsAt: '2026-12-25T09:30:00.000Z',
          timezone: 'Asia/Tehran',
          capacity: 4,
        },
      ],
      ...overrides,
    };
  }

  async function createPublishedTour(
    leaderToken: string,
    categoryId: string,
    overrides: Record<string, unknown> = {},
  ): Promise<{ id: string; scheduleId: string }> {
    const created = await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leaderToken}`)
      .send(tourPayload(categoryId, overrides))
      .expect(201);
    const published = await request(app.getHttpServer())
      .post(`/api/v1/tours/${created.body.id}/publish`)
      .set('Authorization', `Bearer ${leaderToken}`)
      .expect(201);
    return {
      id: published.body.id as string,
      scheduleId: published.body.schedules[0].id as string,
    };
  }

  async function openGroup(
    leaderToken: string,
    tourId: string,
    scheduleId: string,
    capacity: number,
  ): Promise<{ id: string }> {
    const created = await request(app.getHttpServer())
      .post(`/api/v1/tours/${tourId}/groups`)
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({
        title: 'Morning departure',
        scheduleId,
        capacity,
        timezone: 'Asia/Tehran',
        startsAt: '2026-12-25T05:30:00.000Z',
        endsAt: '2026-12-25T09:30:00.000Z',
      })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/api/v1/tour-groups/${created.body.id}`)
      .set('Authorization', `Bearer ${leaderToken}`)
      .send({ status: 'OPEN' })
      .expect(200);
    return created.body as { id: string };
  }

  it('creates, publishes, discovers, and archives tours while hiding drafts', async () => {
    const admin = await register('admin-tours@example.com');
    const leader = await register('leader-tours@example.com');
    await grantRole('admin-tours@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-tours@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, [
      { featureKey: 'max_published_tours', integerValue: '3' },
      { featureKey: 'max_group_capacity', integerValue: '8' },
    ]);
    await activateLeaderPlan(leader.accessToken, plan.id);
    const category = await createCategory(admin.accessToken);

    const draft = await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send(tourPayload(category.id))
      .expect(201);
    expect(draft.body.status).toBe('DRAFT');

    await request(app.getHttpServer()).get(`/api/v1/tours/${draft.body.id}`).expect(404);
    const publicList = await request(app.getHttpServer()).get('/api/v1/tours').expect(200);
    expect(publicList.body.items).toHaveLength(0);

    const published = await request(app.getHttpServer())
      .post(`/api/v1/tours/${draft.body.id}/publish`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .expect(201);
    expect(published.body.status).toBe('PUBLISHED');

    const discovered = await request(app.getHttpServer())
      .get('/api/v1/tours')
      .query({
        categorySlug: 'hiking',
        q: 'Ridge',
        timezone: 'Asia/Tehran',
        minPriceMinorUnits: '0',
        maxPriceMinorUnits: '0',
      })
      .expect(200);
    expect(discovered.body.items).toHaveLength(1);
    expect(discovered.body.items[0].priceMinorUnits).toBe('0');

    await request(app.getHttpServer())
      .patch(`/api/v1/tours/${draft.body.id}`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ summary: 'Updated ridge walk summary' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/tours/${draft.body.id}/archive`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .expect(201);
    await request(app.getHttpServer()).get(`/api/v1/tours/${draft.body.id}`).expect(404);
  });

  it('denies cross-user and cross-organization tour mutations and private reads', async () => {
    const admin = await register('admin-authz@example.com');
    const leaderA = await register('leader-authz-a@example.com');
    const leaderB = await register('leader-authz-b@example.com');
    const ownerA = await register('owner-authz-a@example.com');
    const ownerB = await register('owner-authz-b@example.com');
    await grantRole('admin-authz@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-authz-a@example.com', 'TOUR_LEADER');
    await grantRole('leader-authz-b@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, [
      { featureKey: 'max_published_tours', integerValue: '5' },
      { featureKey: 'max_group_capacity', integerValue: '10' },
    ]);
    await activateLeaderPlan(leaderA.accessToken, plan.id);
    const category = await createCategory(admin.accessToken, 'cultural');

    const tour = await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leaderA.accessToken}`)
      .send(tourPayload(category.id, { title: 'Leader A tour' }))
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/managed-tours/${tour.body.id}`)
      .set('Authorization', `Bearer ${leaderB.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/tours/${tour.body.id}`)
      .set('Authorization', `Bearer ${leaderB.accessToken}`)
      .send({ summary: 'Hijacked summary text' })
      .expect(403);

    const orgA = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ name: 'Org Tours A' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .send({ name: 'Org Tours B' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({
        planId: plan.id,
        subscriberType: 'ORGANIZATION',
        organizationId: orgA.body.id,
      })
      .expect(201);

    const orgTour = await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send(tourPayload(category.id, { title: 'Org A tour', organizationId: orgA.body.id }))
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/managed-tours/${orgTour.body.id}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/tours/${orgTour.body.id}/publish`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .expect(403);
  });

  it('manages group leaders and members and denies cross-group access', async () => {
    const admin = await register('admin-groups@example.com');
    const leaderA = await register('leader-groups-a@example.com');
    const leaderB = await register('leader-groups-b@example.com');
    const traveler = await register('traveler-groups@example.com');
    await grantRole('admin-groups@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-groups-a@example.com', 'TOUR_LEADER');
    await grantRole('leader-groups-b@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, [
      { featureKey: 'max_published_tours', integerValue: '4' },
      { featureKey: 'max_group_capacity', integerValue: '6' },
    ]);
    await activateLeaderPlan(leaderA.accessToken, plan.id);
    await activateLeaderPlan(leaderB.accessToken, plan.id);
    const category = await createCategory(admin.accessToken, 'adventure');

    const tourA = await createPublishedTour(leaderA.accessToken, category.id, {
      title: 'Group tour A',
    });
    const tourB = await createPublishedTour(leaderB.accessToken, category.id, {
      title: 'Group tour B',
    });
    const groupA = await openGroup(leaderA.accessToken, tourA.id, tourA.scheduleId, 3);
    const groupB = await openGroup(leaderB.accessToken, tourB.id, tourB.scheduleId, 3);

    const leaderBUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'leader-groups-b@example.com' },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${groupA.id}/leaders`)
      .set('Authorization', `Bearer ${leaderA.accessToken}`)
      .send({ userId: leaderBUser.id, role: 'CO_LEADER' })
      .expect(201);

    const booking = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${groupA.id}/bookings`)
      .set('Authorization', `Bearer ${traveler.accessToken}`)
      .send({
        idempotencyKey: 'free-booking-group-a',
        participants: [{ displayName: 'Traveler One' }],
      })
      .expect(201);
    expect(booking.body.status).toBe('CONFIRMED');

    const members = await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.id}/members`)
      .set('Authorization', `Bearer ${leaderA.accessToken}`)
      .expect(200);
    expect(members.body.items).toHaveLength(1);

    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.id}`)
      .set('Authorization', `Bearer ${leaderB.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupB.id}`)
      .set('Authorization', `Bearer ${leaderA.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.id}/members`)
      .set('Authorization', `Bearer ${leaderB.accessToken}`)
      .expect(200);

    const outsider = await register('outsider-groups@example.com');
    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.id}/members`)
      .set('Authorization', `Bearer ${outsider.accessToken}`)
      .expect(403);
  });

  it('never overbooks the last remaining seats under concurrent reservations', async () => {
    const admin = await register('admin-race@example.com');
    const leader = await register('leader-race@example.com');
    await grantRole('admin-race@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-race@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, [
      { featureKey: 'max_published_tours', integerValue: '2' },
      { featureKey: 'max_group_capacity', integerValue: '4' },
    ]);
    await activateLeaderPlan(leader.accessToken, plan.id);
    const category = await createCategory(admin.accessToken, 'race-hike');
    const tour = await createPublishedTour(leader.accessToken, category.id, {
      title: 'Last seat race',
      defaultCapacity: 2,
    });
    const group = await openGroup(leader.accessToken, tour.id, tour.scheduleId, 2);

    const travelers = await Promise.all(
      Array.from({ length: 8 }, (_, index) => register(`racer-${index}@example.com`)),
    );
    const responses = await Promise.all(
      travelers.map((traveler, index) =>
        request(app.getHttpServer())
          .post(`/api/v1/tour-groups/${group.id}/bookings`)
          .set('Authorization', `Bearer ${traveler.accessToken}`)
          .send({
            idempotencyKey: `race-booking-${index}`,
            participants: [{ displayName: `Racer ${index}` }],
          }),
      ),
    );

    const successes = responses.filter((response) => response.status === 201);
    const conflicts = responses.filter((response) => response.status === 409);
    expect(successes).toHaveLength(2);
    expect(conflicts).toHaveLength(6);

    const stored = await prisma.tourGroup.findUniqueOrThrow({ where: { id: group.id } });
    expect(stored.reservedSeats + stored.confirmedSeats).toBe(2);
    expect(stored.confirmedSeats).toBe(2);
    const confirmed = await prisma.booking.count({
      where: { tourGroupId: group.id, status: 'CONFIRMED' },
    });
    expect(confirmed).toBe(2);
  });

  it('releases seats on cancel and posts a balanced ledger for paid bookings', async () => {
    const admin = await register('admin-paid@example.com');
    const leader = await register('leader-paid@example.com');
    const traveler = await register('traveler-paid@example.com');
    await grantRole('admin-paid@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-paid@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, [
      { featureKey: 'max_published_tours', integerValue: '2' },
      { featureKey: 'max_group_capacity', integerValue: '4' },
    ]);
    await activateLeaderPlan(leader.accessToken, plan.id);
    await request(app.getHttpServer())
      .post('/api/v1/admin/commission-rules')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        code: 'booking-rule',
        percentBps: 1000,
        fixedFeeMinorUnits: '0',
        currency: 'IRR',
      })
      .expect(201);

    const category = await createCategory(admin.accessToken, 'paid-hike');
    const tour = await createPublishedTour(leader.accessToken, category.id, {
      title: 'Paid ridge walk',
      priceMinorUnits: '100000',
    });
    const group = await openGroup(leader.accessToken, tour.id, tour.scheduleId, 2);

    const booking = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${group.id}/bookings`)
      .set('Authorization', `Bearer ${traveler.accessToken}`)
      .send({
        idempotencyKey: 'paid-booking-1',
        participants: [{ displayName: 'Paid Traveler' }],
      })
      .expect(201);
    expect(booking.body.status).toBe('RESERVED');

    const checkout = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${booking.body.id}/checkout`)
      .set('Authorization', `Bearer ${traveler.accessToken}`)
      .send({ providerCode: 'MOCK_IR', idempotencyKey: 'checkout-paid-booking-1' })
      .expect(201);

    const unsigned = {
      providerReference: checkout.body.providerCheckoutId as string,
      providerTransactionId: 'txn-paid-booking-1',
      amountMinorUnits: checkout.body.amountMinorUnits as string,
      currency: 'IRR',
      status: 'SUCCEEDED' as const,
    };
    await request(app.getHttpServer())
      .post('/api/v1/payments/callbacks/iran')
      .send({ ...unsigned, signature: iranAdapter.signCallback(unsigned) })
      .expect(201);

    const confirmed = await request(app.getHttpServer())
      .get(`/api/v1/bookings/${booking.body.id}`)
      .set('Authorization', `Bearer ${traveler.accessToken}`)
      .expect(200);
    expect(confirmed.body.status).toBe('CONFIRMED');

    const commission = await prisma.commissionTransaction.findFirstOrThrow({
      where: { paymentId: checkout.body.id },
    });
    expect(commission.ruleSnapshot).toEqual(expect.objectContaining({ percentBps: 1000 }));
    const journals = await prisma.ledgerJournal.findMany({
      where: { paymentId: checkout.body.id },
      include: { entries: true },
    });
    expect(journals).toHaveLength(1);
    const debit = journals[0]?.entries
      .filter((entry) => entry.direction === 'DEBIT')
      .reduce((sum, entry) => sum + entry.amountMinorUnits, 0n);
    const credit = journals[0]?.entries
      .filter((entry) => entry.direction === 'CREDIT')
      .reduce((sum, entry) => sum + entry.amountMinorUnits, 0n);
    expect(debit).toBe(credit);
    expect(debit).toBe(100000n);

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${booking.body.id}/cancel`)
      .set('Authorization', `Bearer ${traveler.accessToken}`)
      .send({ idempotencyKey: 'cancel-paid-booking-1', reason: 'changed plans' })
      .expect(201);

    const released = await prisma.tourGroup.findUniqueOrThrow({ where: { id: group.id } });
    expect(released.reservedSeats + released.confirmedSeats).toBe(0);
    const canceled = await prisma.booking.findUniqueOrThrow({ where: { id: booking.body.id } });
    expect(canceled.status).toBe('CANCELED');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.body.id } });
    expect(payment.status).toBe('REFUNDED');
  });

  it('enforces stored plan entitlements without hardcoding plan names', async () => {
    const admin = await register('admin-entitle@example.com');
    const leader = await register('leader-entitle@example.com');
    await grantRole('admin-entitle@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-entitle@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(
      admin.accessToken,
      [
        { featureKey: 'max_published_tours', integerValue: '1' },
        { featureKey: 'max_group_capacity', integerValue: '2' },
      ],
      { code: 'custom-limit-plan', name: 'Custom Limit Plan' },
    );
    await activateLeaderPlan(leader.accessToken, plan.id);
    const category = await createCategory(admin.accessToken, 'limit-hike');

    await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send(tourPayload(category.id, { title: 'Over capacity draft', defaultCapacity: 5 }))
      .expect(403);

    const first = await createPublishedTour(leader.accessToken, category.id, {
      title: 'Allowed published tour',
      defaultCapacity: 2,
    });
    const second = await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send(tourPayload(category.id, { title: 'Second published tour', defaultCapacity: 2 }))
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tours/${second.body.id}/publish`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/tours/${first.id}/groups`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({
        title: 'Too large group',
        scheduleId: first.scheduleId,
        capacity: 3,
        timezone: 'Asia/Tehran',
        startsAt: '2026-12-25T05:30:00.000Z',
        endsAt: '2026-12-25T09:30:00.000Z',
      })
      .expect(400);

    const unpublishedLeader = await register('leader-no-plan@example.com');
    await grantRole('leader-no-plan@example.com', 'TOUR_LEADER');
    const unpaid = await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${unpublishedLeader.accessToken}`)
      .send(tourPayload(category.id, { title: 'No plan tour', defaultCapacity: 2 }))
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tours/${unpaid.body.id}/publish`)
      .set('Authorization', `Bearer ${unpublishedLeader.accessToken}`)
      .expect(402);
  });

  it('validates coordinates, timezones, and sandbox map adapters', async () => {
    const admin = await register('admin-geo@example.com');
    const leader = await register('leader-geo@example.com');
    await grantRole('admin-geo@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-geo@example.com', 'TOUR_LEADER');
    const category = await createCategory(admin.accessToken, 'geo-hike');

    await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send(tourPayload(category.id, { meetingLatitude: 120 }))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/tours')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send(tourPayload(category.id, { timezone: 'Not/A_Zone' }))
      .expect(400);

    const iran = await request(app.getHttpServer())
      .get('/api/v1/maps/geocode')
      .query({ query: 'Azadi', market: 'IR' })
      .expect(200);
    expect(iran.body.providerCode).toBe('MOCK_NESHAN');
    expect(iran.body.results[0].label).toMatch(/Azadi/);

    const intl = await request(app.getHttpServer())
      .get('/api/v1/maps/reverse-geocode')
      .query({ latitude: 48.8584, longitude: 2.2945, market: 'INTL' })
      .expect(200);
    expect(intl.body.providerCode).toBe('MOCK_OSM');

    await request(app.getHttpServer())
      .get('/api/v1/maps/reverse-geocode')
      .query({ latitude: 120, longitude: 2 })
      .expect(400);
  });
});
