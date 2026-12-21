import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { RedisService } from '../database/redis.service.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';
import { QA_TRUNCATE_SQL } from './qa-truncate.js';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

describe('Phase 9 security and authorization regression', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let outbox: MockVerificationDeliveryAdapter;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(helmet());
    app.enableCors({
      origin: ['http://localhost:5173'],
      credentials: true,
    });
    app.setGlobalPrefix('api/v1', {
      exclude: [
        { path: 'health', method: RequestMethod.GET },
        { path: 'ready', method: RequestMethod.GET },
        { path: 'api/v1/health', method: RequestMethod.GET },
        { path: 'api/v1/health/ready', method: RequestMethod.GET },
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
    redis = app.get(RedisService);
    outbox = app.get(MockVerificationDeliveryAdapter);
  });

  beforeEach(async () => {
    outbox.clear();
    await prisma.$executeRawUnsafe(QA_TRUNCATE_SQL);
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

  it('sets Helmet headers and rejects unauthenticated private reads', async () => {
    const health = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toEqual(expect.any(String));

    const cors = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(cors.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/dashboard').expect(401);
    await request(app.getHttpServer()).post('/api/v1/media/uploads').send({}).expect(401);
  });

  it('denies cross-tenant, cross-group, and non-admin access', async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const admin = await register(`p9s-admin-${suffix}@example.com`);
    await register(`p9s-leader-a-${suffix}@example.com`);
    await register(`p9s-leader-b-${suffix}@example.com`);
    const travelerA = await register(`p9s-traveler-a-${suffix}@example.com`);
    const travelerB = await register(`p9s-traveler-b-${suffix}@example.com`);
    const ownerA = await register(`p9s-owner-a-${suffix}@example.com`);
    const ownerB = await register(`p9s-owner-b-${suffix}@example.com`);
    await prisma.userRole.create({
      data: {
        userId: (
          await prisma.user.findUniqueOrThrow({
            where: { email: `p9s-admin-${suffix}@example.com` },
          })
        ).id,
        role: 'PLATFORM_ADMIN',
      },
    });
    await prisma.userRole.create({
      data: {
        userId: (
          await prisma.user.findUniqueOrThrow({
            where: { email: `p9s-leader-a-${suffix}@example.com` },
          })
        ).id,
        role: 'TOUR_LEADER',
      },
    });
    await prisma.userRole.create({
      data: {
        userId: (
          await prisma.user.findUniqueOrThrow({
            where: { email: `p9s-leader-b-${suffix}@example.com` },
          })
        ).id,
        role: 'TOUR_LEADER',
      },
    });

    const adminToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: `p9s-admin-${suffix}@example.com`, password: 'correct-horse-battery' })
        .expect(200)
    ).body.accessToken as string;
    const leaderAToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: `p9s-leader-a-${suffix}@example.com`, password: 'correct-horse-battery' })
        .expect(200)
    ).body.accessToken as string;
    const leaderBToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: `p9s-leader-b-${suffix}@example.com`, password: 'correct-horse-battery' })
        .expect(200)
    ).body.accessToken as string;

    const plan = await request(app.getHttpServer())
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `p9s-plan-${suffix}`,
        name: 'Security Plan',
        audience: 'BOTH',
        billingInterval: 'MONTHLY',
        priceMinorUnits: '0',
        currency: 'IRR',
        status: 'ACTIVE',
      })
      .expect(201);
    for (const feature of [
      { featureKey: 'max_published_tours', integerValue: '4' },
      { featureKey: 'max_group_capacity', integerValue: '6' },
    ]) {
      await request(app.getHttpServer())
        .put(`/api/v1/plans/${plan.body.id}/features`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          featureKey: feature.featureKey,
          valueType: 'INTEGER',
          integerValue: feature.integerValue,
        })
        .expect(200);
    }
    await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leaderAToken}`)
      .send({ planId: plan.body.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leaderBToken}`)
      .send({ planId: plan.body.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);

    const category = await request(app.getHttpServer())
      .post('/api/v1/tour-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ slug: `p9s-hike-${suffix}`, name: 'Hiking' })
      .expect(201);
    const startsAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    async function openBookedGroup(leaderToken: string, travelerToken: string, title: string) {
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
          title: 'Security departure',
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
          idempotencyKey: `p9s-${title}-${suffix}`,
          participants: [{ displayName: 'Traveler' }],
        })
        .expect(201);
      return { tourId: tour.body.id as string, groupId: group.body.id as string };
    }

    const groupA = await openBookedGroup(leaderAToken, travelerA.accessToken, 'Group A security');
    await openBookedGroup(leaderBToken, travelerB.accessToken, 'Group B security');

    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${groupA.groupId}`)
      .set('Authorization', `Bearer ${travelerB.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/managed-tours/${groupA.tourId}`)
      .set('Authorization', `Bearer ${leaderBToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${travelerA.accessToken}`)
      .expect(403);

    const orgA = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ name: `Org A ${suffix}` })
      .expect(201);
    const orgB = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .send({ name: `Org B ${suffix}` })
      .expect(201);
    await request(app.getHttpServer())
      .get(`/api/v1/organizations/${orgB.body.id}`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/admin/orgs/${orgB.body.id}/dashboard`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/admin/orgs/${orgA.body.id}/dashboard`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .expect(200);

    void admin;
  });

  it('rate-limits repeated failed logins and refresh attempts', { timeout: 60000 }, async () => {
    const email = `p9s-limit-${Date.now()}@example.com`;
    await register(email);
    const maxAttempts = Number(process.env.AUTH_RATE_LIMIT_MAX_ATTEMPTS ?? '100');
    let lastStatus = 0;
    for (let attempt = 0; attempt < maxAttempts + 1; attempt += 1) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'wrong-password-value' });
      lastStatus = response.status;
      if (response.status === 429) {
        break;
      }
    }
    expect(lastStatus).toBe(429);

    const refreshEmail = `p9s-refresh-${Date.now()}@example.com`;
    const tokens = await register(refreshEmail);
    let refreshStatus = 0;
    for (let attempt = 0; attempt < maxAttempts + 1; attempt += 1) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken });
      refreshStatus = response.status;
      if (response.status === 429) {
        break;
      }
      tokens.refreshToken = (response.body as AuthTokens).refreshToken ?? tokens.refreshToken;
    }
    expect(refreshStatus).toBe(429);

    for (const ip of ['127.0.0.1', '::ffff:127.0.0.1', 'unknown', '::1']) {
      await redis.deleteKey(`auth:rl:refresh:${ip}:refresh`);
    }
  });
});
