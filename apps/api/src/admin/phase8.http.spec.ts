import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';

interface AuthTokens {
  accessToken: string;
}

describe('Phase 8 admin and operational readiness', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let outbox: MockVerificationDeliveryAdapter;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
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
    outbox = app.get(MockVerificationDeliveryAdapter);
  });

  beforeEach(async () => {
    outbox.clear();
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        support_notes,
        moderation_actions,
        complaints,
        tour_reviews,
        memory_likes,
        memory_comments,
        memories,
        memory_albums,
        media_assets,
        call_quality_events,
        ptt_floor_events,
        call_participants,
        call_sessions,
        driver_mode_sessions,
        chat_message_receipts,
        chat_messages,
        chat_participants,
        chat_conversations,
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
        displayName: 'Operator',
      })
      .expect(201);
    const tokens = response.body as AuthTokens;
    await prisma.user.update({
      where: { email },
      data: { status: 'ACTIVE', emailVerifiedAt: new Date() },
    });
    return tokens;
  }

  async function grantRole(
    email: string,
    role: 'PLATFORM_ADMIN' | 'TOUR_LEADER' | 'SUPPORT_AGENT',
  ): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.userRole.create({ data: { userId: user.id, role } });
  }

  async function seedActors() {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const adminTokens = await register(`p8-admin-${suffix}@example.com`);
    const secondAdminTokens = await register(`p8-admin-b-${suffix}@example.com`);
    const ownerTokens = await register(`p8-owner-${suffix}@example.com`);
    const otherOwnerTokens = await register(`p8-owner-b-${suffix}@example.com`);
    const travelerTokens = await register(`p8-traveler-${suffix}@example.com`);
    await grantRole(`p8-admin-${suffix}@example.com`, 'PLATFORM_ADMIN');
    await grantRole(`p8-admin-b-${suffix}@example.com`, 'PLATFORM_ADMIN');

    const orgA = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerTokens.accessToken}`)
      .send({ name: `Org A ${suffix}` })
      .expect(201);
    const orgB = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${otherOwnerTokens.accessToken}`)
      .send({ name: `Org B ${suffix}` })
      .expect(201);

    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: `p8-owner-${suffix}@example.com` },
    });
    const category = await prisma.tourCategory.create({
      data: { slug: `hiking-${suffix}`, name: 'Hiking' },
    });
    const tour = await prisma.tour.create({
      data: {
        categoryId: category.id,
        ownerType: 'ORGANIZATION',
        organizationId: orgA.body.id as string,
        createdByUserId: owner.id,
        title: 'Org Ridge Walk',
        slug: `org-ridge-${suffix}`,
        summary: 'A managed organization tour',
        description: 'Used by Phase 8 admin tests.',
        status: 'PUBLISHED',
        timezone: 'Asia/Tehran',
        durationMinutes: 180,
        priceMinorUnits: 0n,
        currency: 'IRR',
        defaultCapacity: 6,
        meetingLatitude: 35.6892,
        meetingLongitude: 51.389,
        meetingAddress: 'Darband trailhead, Tehran',
        publishedAt: new Date(),
      },
    });

    return {
      suffix,
      adminTokens,
      secondAdminTokens,
      ownerTokens,
      otherOwnerTokens,
      travelerTokens,
      orgAId: orgA.body.id as string,
      orgBId: orgB.body.id as string,
      tourId: tour.id,
      travelerEmail: `p8-traveler-${suffix}@example.com`,
      adminEmail: `p8-admin-${suffix}@example.com`,
      secondAdminEmail: `p8-admin-b-${suffix}@example.com`,
    };
  }

  it('lets a platform admin suspend, reactivate, and audit users', async () => {
    const actors = await seedActors();
    const traveler = await prisma.user.findUniqueOrThrow({
      where: { email: actors.travelerEmail },
    });

    const listed = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .query({ q: 'traveler', status: 'ACTIVE' })
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(listed.body.total).toBeGreaterThan(0);

    const suspended = await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${traveler.id}/suspend`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Policy review' })
      .expect(201);
    expect(suspended.body.status).toBe('SUSPENDED');

    const suspendAudit = await prisma.auditLog.findFirst({
      where: { action: 'USER_SUSPENDED', resourceId: traveler.id },
    });
    expect(suspendAudit).not.toBeNull();

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${actors.travelerTokens.accessToken}`)
      .expect(401);

    const reactivated = await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${traveler.id}/reactivate`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Review complete' })
      .expect(201);
    expect(reactivated.body.status).toBe('ACTIVE');
    expect(
      await prisma.auditLog.findFirst({
        where: { action: 'USER_REACTIVATED', resourceId: traveler.id },
      }),
    ).not.toBeNull();
  });

  it('enforces last-admin and self-demotion guards', async () => {
    const actors = await seedActors();
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: actors.adminEmail } });
    const secondAdmin = await prisma.user.findUniqueOrThrow({
      where: { email: actors.secondAdminEmail },
    });

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/users/${admin.id}/roles/PLATFORM_ADMIN`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/users/${secondAdmin.id}/roles/PLATFORM_ADMIN`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/users/${admin.id}/roles/PLATFORM_ADMIN`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(403);
  });

  it('manages organizations, tours, dashboard metrics, and audit filters', async () => {
    const actors = await seedActors();

    const verified = await request(app.getHttpServer())
      .post(`/api/v1/admin/organizations/${actors.orgAId}/verify`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Documents checked' })
      .expect(201);
    expect(verified.body.verifiedAt).toEqual(expect.any(String));

    await request(app.getHttpServer())
      .post(`/api/v1/admin/organizations/${actors.orgAId}/suspend`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Compliance hold' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/organizations/${actors.orgAId}/reactivate`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Hold lifted' })
      .expect(201);

    const suspendedTour = await request(app.getHttpServer())
      .post(`/api/v1/admin/tours/${actors.tourId}/suspend`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Safety review' })
      .expect(201);
    expect(suspendedTour.body.status).toBe('SUSPENDED');

    await request(app.getHttpServer())
      .post(`/api/v1/admin/tours/${actors.tourId}/force-archive`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Removed from catalog' })
      .expect(201);

    const dashboard = await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(dashboard.body.counts.activeUsers).toBeGreaterThan(0);
    expect(typeof dashboard.body.finance.succeededPaymentsMinorUnits).toBe('object');
    expect(dashboard.body.counts.organizations).toBeGreaterThan(0);
    expect(dashboard.body.finance.succeededPaymentsMinorUnits).toEqual(expect.any(Array));
    expect(dashboard.body.health.status).toBe('ok');

    const audit = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .query({ action: 'TOUR_FORCE_ARCHIVED', organizationId: actors.orgAId })
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(audit.body.total).toBeGreaterThan(0);

    expect(
      await prisma.auditLog.findFirst({ where: { action: 'ORGANIZATION_VERIFIED' } }),
    ).not.toBeNull();
    expect(
      await prisma.auditLog.findFirst({ where: { action: 'ORGANIZATION_SUSPENDED' } }),
    ).not.toBeNull();
    expect(await prisma.auditLog.findFirst({ where: { action: 'TOUR_SUSPENDED' } })).not.toBeNull();
    expect(
      await prisma.auditLog.findFirst({ where: { action: 'TOUR_FORCE_ARCHIVED' } }),
    ).not.toBeNull();
  });

  it('scopes organization admins to their own organization', async () => {
    const actors = await seedActors();

    await request(app.getHttpServer())
      .get(`/api/v1/admin/orgs/${actors.orgAId}/dashboard`)
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/admin/organizations/${actors.orgAId}/members`)
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/admin/orgs/${actors.orgBId}/dashboard`)
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/organizations/${actors.orgAId}/verify`)
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .send({ reason: 'Self verify' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(403);
  });

  it('denies regular users on admin endpoints', async () => {
    const actors = await seedActors();
    const traveler = await prisma.user.findUniqueOrThrow({
      where: { email: actors.travelerEmail },
    });
    const token = actors.travelerTokens.accessToken;

    const paths = [
      '/api/v1/admin/me',
      '/api/v1/admin/dashboard',
      '/api/v1/admin/users',
      `/api/v1/admin/users/${traveler.id}`,
      '/api/v1/admin/organizations',
      `/api/v1/admin/organizations/${actors.orgAId}`,
      '/api/v1/admin/tours',
      '/api/v1/admin/audit-logs',
      '/api/v1/admin/moderation-actions',
      '/api/v1/admin/complaints/queue',
      '/api/v1/admin/support',
      `/api/v1/admin/orgs/${actors.orgAId}/dashboard`,
    ];

    for (const path of paths) {
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }

    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${traveler.id}/suspend`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Nope' })
      .expect(403);
  });
});
