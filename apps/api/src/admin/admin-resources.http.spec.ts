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

describe('Admin resource console API', () => {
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
    const adminTokens = await register(`res-admin-${suffix}@example.com`);
    const ownerTokens = await register(`res-owner-${suffix}@example.com`);
    const otherOwnerTokens = await register(`res-owner-b-${suffix}@example.com`);
    const travelerTokens = await register(`res-traveler-${suffix}@example.com`);
    await grantRole(`res-admin-${suffix}@example.com`, 'PLATFORM_ADMIN');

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
      where: { email: `res-owner-${suffix}@example.com` },
    });
    const otherOwner = await prisma.user.findUniqueOrThrow({
      where: { email: `res-owner-b-${suffix}@example.com` },
    });
    const category = await prisma.tourCategory.create({
      data: { slug: `hiking-${suffix}`, name: 'Hiking' },
    });
    const tourA = await prisma.tour.create({
      data: {
        categoryId: category.id,
        ownerType: 'ORGANIZATION',
        organizationId: orgA.body.id as string,
        createdByUserId: owner.id,
        title: 'Org A Ridge Walk',
        slug: `org-a-ridge-${suffix}`,
        summary: 'A managed organization tour',
        description: 'Used by admin resource tests.',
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
    const tourB = await prisma.tour.create({
      data: {
        categoryId: category.id,
        ownerType: 'ORGANIZATION',
        organizationId: orgB.body.id as string,
        createdByUserId: otherOwner.id,
        title: 'Org B Desert Walk',
        slug: `org-b-desert-${suffix}`,
        summary: 'A second organization tour',
        description: 'Used by admin resource isolation tests.',
        status: 'PUBLISHED',
        timezone: 'Asia/Tehran',
        durationMinutes: 120,
        priceMinorUnits: 0n,
        currency: 'IRR',
        defaultCapacity: 4,
        meetingLatitude: 32.6539,
        meetingLongitude: 51.666,
        meetingAddress: 'Isfahan',
        publishedAt: new Date(),
      },
    });

    return {
      suffix,
      adminTokens,
      ownerTokens,
      travelerTokens,
      orgAId: orgA.body.id as string,
      orgBId: orgB.body.id as string,
      tourAId: tourA.id,
      tourBId: tourB.id,
    };
  }

  it('denies non-admin callers on the resource catalog and lists', async () => {
    const actors = await seedActors();
    await request(app.getHttpServer())
      .get('/api/v1/admin/resources')
      .set('Authorization', `Bearer ${actors.travelerTokens.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/resources/users')
      .set('Authorization', `Bearer ${actors.travelerTokens.accessToken}`)
      .expect(403);
  });

  it('lets a platform admin list, search, and inspect users and writes an audit log on suspend', async () => {
    const actors = await seedActors();
    const catalog = await request(app.getHttpServer())
      .get('/api/v1/admin/resources')
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(catalog.body.items.length).toBeGreaterThan(40);
    expect(
      catalog.body.items.some((item: { key: string }) => item.key === 'financial-ledger'),
    ).toBe(true);

    const listed = await request(app.getHttpServer())
      .get('/api/v1/admin/resources/users')
      .query({ search: 'traveler', sort: 'createdAt:desc', page: 1, pageSize: 10 })
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(listed.body.total).toBeGreaterThan(0);
    const traveler = listed.body.items.find((item: { email: string }) =>
      item.email.includes('traveler'),
    ) as { id: string };

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/admin/resources/users/${traveler.id}`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(detail.body.record.email).toContain('traveler');
    expect(detail.body.related.roles).toEqual(expect.any(Array));

    await request(app.getHttpServer())
      .post(`/api/v1/admin/resources/users/${traveler.id}/actions/suspend`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ reason: 'Policy review' })
      .expect(201);

    expect(
      await prisma.auditLog.findFirst({
        where: { action: 'USER_SUSPENDED', resourceId: traveler.id },
      }),
    ).not.toBeNull();
  });

  it('isolates organization admins to their own tours and hides platform-only resources', async () => {
    const actors = await seedActors();
    const listed = await request(app.getHttpServer())
      .get('/api/v1/admin/resources/tours')
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(200);
    const ids = listed.body.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(actors.tourAId);
    expect(ids).not.toContain(actors.tourBId);

    await request(app.getHttpServer())
      .get(`/api/v1/admin/resources/tours/${actors.tourBId}`)
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get('/api/v1/admin/resources/financial-ledger')
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/resources/users')
      .query({ organizationId: actors.orgBId })
      .set('Authorization', `Bearer ${actors.ownerTokens.accessToken}`)
      .expect(403);
  });

  it('creates a tour category and records an admin resource audit event', async () => {
    const actors = await seedActors();
    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/resources/tour-categories')
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ data: { slug: 'food-walks', name: 'Food walks', sortOrder: 40 } })
      .expect(201);
    expect(created.body.slug).toBe('food-walks');
    expect(
      await prisma.auditLog.findFirst({
        where: { action: 'ADMIN_RESOURCE_CREATED', resourceId: created.body.id as string },
      }),
    ).not.toBeNull();
  });

  it('labels detail-only foreign keys and polymorphic targets', async () => {
    const actors = await seedActors();
    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: actors.orgAId },
    });
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: organization.createdByUserId },
      include: { profile: true },
    });
    const orgDetail = await request(app.getHttpServer())
      .get(`/api/v1/admin/resources/organizations/${actors.orgAId}`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(orgDetail.body.record.relations.createdByUserId.label).toBeTruthy();
    expect(orgDetail.body.record.relations.createdByUserId.label).not.toBe(
      String(orgDetail.body.record.createdByUserId).slice(0, 8),
    );

    const complaint = await prisma.complaint.create({
      data: {
        complainantUserId: owner.id,
        targetType: 'TOUR',
        targetId: actors.tourAId,
        tourId: actors.tourAId,
        organizationId: actors.orgAId,
        category: 'SAFETY',
        description: 'Label resolution complaint',
        evidenceMediaIds: [],
        status: 'OPEN',
      },
    });
    const complaintDetail = await request(app.getHttpServer())
      .get(`/api/v1/admin/resources/complaints/${complaint.id}`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(complaintDetail.body.record.relations.complainantUserId.label).toBeTruthy();
    expect(complaintDetail.body.record.relations.tourId.resource).toBe('tours');
    expect(complaintDetail.body.record.relations.organizationId.resource).toBe('organizations');
    expect(complaintDetail.body.record.relations.targetId.resource).toBe('tours');
    expect(complaintDetail.body.record.relations.targetId.label).toContain('Ridge');

    const note = await prisma.supportNote.create({
      data: {
        authorUserId: owner.id,
        organizationId: actors.orgAId,
        targetType: 'TOUR',
        targetId: actors.tourAId,
        body: 'Check the meeting point.',
      },
    });
    const noteDetail = await request(app.getHttpServer())
      .get(`/api/v1/admin/resources/support-notes/${note.id}`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(noteDetail.body.record.relations.targetId.resource).toBe('tours');
    expect(noteDetail.body.record.relations.targetId.label).toContain('Ridge');

    const moderation = await prisma.moderationAction.create({
      data: {
        moderatorUserId: owner.id,
        targetType: 'TOUR',
        targetId: actors.tourAId,
        action: 'HIDE',
        reason: 'Label check',
      },
    });
    const moderationDetail = await request(app.getHttpServer())
      .get(`/api/v1/admin/resources/moderation-actions/${moderation.id}`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(moderationDetail.body.record.relations.targetId.label).toContain('Ridge');

    const audit = await prisma.auditLog.create({
      data: {
        actorUserId: owner.id,
        action: 'ORGANIZATION_UPDATED',
        resourceType: 'organization',
        resourceId: actors.orgAId,
      },
    });
    const auditDetail = await request(app.getHttpServer())
      .get(`/api/v1/admin/resources/audit-logs/${audit.id}`)
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .expect(200);
    expect(auditDetail.body.record.relations.resourceId.resource).toBe('organizations');
    expect(auditDetail.body.record.relations.resourceId.label).toBeTruthy();
    expect(owner.profile?.displayName).toBeTruthy();
  });

  it('refuses ledger mutations so double-entry history stays immutable', async () => {
    const actors = await seedActors();
    await request(app.getHttpServer())
      .post('/api/v1/admin/resources/ledger-journals')
      .set('Authorization', `Bearer ${actors.adminTokens.accessToken}`)
      .send({ data: { description: 'manual edit' } })
      .expect(403);
  });
});
