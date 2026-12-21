import { createHash } from 'node:crypto';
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

describe('Phase 7 memories, reviews, complaints, and moderation', () => {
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

  async function grantRole(
    email: string,
    role: 'PLATFORM_ADMIN' | 'TOUR_LEADER' | 'SUPPORT_AGENT',
  ): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.userRole.create({ data: { userId: user.id, role } });
  }

  async function seedTwoGroups() {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const admin = await register(`p7-admin-${suffix}@example.com`);
    const leaderA = await register(`p7-leader-a-${suffix}@example.com`);
    const leaderB = await register(`p7-leader-b-${suffix}@example.com`);
    const travelerA = await register(`p7-traveler-a-${suffix}@example.com`);
    const travelerB = await register(`p7-traveler-b-${suffix}@example.com`);
    await grantRole(`p7-admin-${suffix}@example.com`, 'PLATFORM_ADMIN');
    await grantRole(`p7-leader-a-${suffix}@example.com`, 'TOUR_LEADER');
    await grantRole(`p7-leader-b-${suffix}@example.com`, 'TOUR_LEADER');
    const plan = await request(app.getHttpServer())
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        code: `p7-plan-${suffix}`,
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
      .send({ slug: `p7-hike-${suffix}`, name: 'Hiking' })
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
          title: 'Phase 7 departure',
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
      const booking = await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/bookings`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({
          idempotencyKey: `p7-booking-${title}-${suffix}`,
          participants: [{ displayName: 'Traveler' }],
        })
        .expect(201);
      return {
        tourId: tour.body.id as string,
        groupId: group.body.id as string,
        bookingId: booking.body.id as string,
      };
    }

    const groupA = await openGroup(leaderA.accessToken, travelerA.accessToken, 'Group A memories');
    const groupB = await openGroup(leaderB.accessToken, travelerB.accessToken, 'Group B memories');
    return {
      suffix,
      admin,
      leaderA,
      leaderB,
      travelerA,
      travelerB,
      groupA: groupA.groupId,
      groupB: groupB.groupId,
      tourA: groupA.tourId,
      bookingA: groupA.bookingId,
      bookingB: groupB.bookingId,
    };
  }

  async function uploadReadyAsset(
    token: string,
    groupId: string,
    contents = 'phase7-photo-bytes',
  ): Promise<string> {
    const bytes = Buffer.from(contents);
    const checksumSha256 = createHash('sha256').update(bytes).digest('hex');
    const initiated = await request(app.getHttpServer())
      .post('/api/v1/media/uploads')
      .set('Authorization', `Bearer ${token}`)
      .send({
        mimeType: 'image/jpeg',
        sizeBytes: bytes.length,
        checksumSha256,
        scope: 'GROUP',
        tourGroupId: groupId,
        visibility: 'GROUP',
      })
      .expect(201);
    const uploadToken = String(initiated.body.uploadUrl).split('/mock-upload/')[1];
    await request(app.getHttpServer())
      .post(`/api/v1/media/mock-upload/${uploadToken}`)
      .send({ contentBase64: bytes.toString('base64') })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/media/${initiated.body.asset.id}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    return initiated.body.asset.id as string;
  }

  it('authorizes private media upload, completion, and download and denies outsiders', async () => {
    const seeded = await seedTwoGroups();
    await request(app.getHttpServer()).post('/api/v1/media/uploads').send({}).expect(401);

    const assetId = await uploadReadyAsset(seeded.travelerA.accessToken, seeded.groupA);
    const download = await request(app.getHttpServer())
      .post(`/api/v1/media/${assetId}/download-url`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);
    expect(download.body.downloadUrl).toContain('/api/v1/media/mock-download/');
    expect(download.body.expiresAt).toEqual(expect.any(String));

    await request(app.getHttpServer()).post(`/api/v1/media/${assetId}/download-url`).expect(401);
    await request(app.getHttpServer())
      .post(`/api/v1/media/${assetId}/download-url`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/media/${assetId}`)
      .set('Authorization', `Bearer ${seeded.leaderB.accessToken}`)
      .expect(403);
  });

  it('creates group memories, enforces consent plus approval, and drops public visibility on revoke', async () => {
    const seeded = await seedTwoGroups();
    const assetId = await uploadReadyAsset(seeded.travelerA.accessToken, seeded.groupA);
    const memory = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/memories`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ mediaAssetId: assetId, caption: 'Ridge at sunrise', visibility: 'GROUP' })
      .expect(201);
    expect(memory.body.ownerPublicConsent).toBe(false);

    const album = await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupA}/memories`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(200);
    expect(album.body.items).toHaveLength(1);

    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupA}/memories`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/memories/${memory.body.id}/public-consent`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);

    await request(app.getHttpServer()).get(`/api/v1/public/memories/${memory.body.id}`).expect(404);

    const approved = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/memories/${memory.body.id}/approve`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .send({ reason: 'Safe for public gallery' })
      .expect(201);
    expect(approved.body.publiclyVisible).toBe(true);

    await request(app.getHttpServer()).get(`/api/v1/public/memories/${memory.body.id}`).expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/memories/${memory.body.id}/approve`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .send({ reason: 'Not a leader' })
      .expect(403);

    const revoked = await request(app.getHttpServer())
      .post(`/api/v1/memories/${memory.body.id}/revoke-public-consent`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);
    expect(revoked.body.publiclyVisible).toBe(false);
    await request(app.getHttpServer()).get(`/api/v1/public/memories/${memory.body.id}`).expect(404);
  });

  it('supports comments and idempotent likes and denies cross-group interaction', async () => {
    const seeded = await seedTwoGroups();
    const assetId = await uploadReadyAsset(seeded.travelerA.accessToken, seeded.groupA);
    const memory = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/memories`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ mediaAssetId: assetId, caption: 'Camp kettle' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/memories/${memory.body.id}/comments`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .send({ body: 'Great light on the ridge' })
      .expect(201);

    const firstLike = await request(app.getHttpServer())
      .post(`/api/v1/memories/${memory.body.id}/likes`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(201);
    expect(firstLike.body.duplicate).toBe(false);
    const secondLike = await request(app.getHttpServer())
      .post(`/api/v1/memories/${memory.body.id}/likes`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(201);
    expect(secondLike.body.duplicate).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/v1/memories/${memory.body.id}/likes`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/api/v1/memories/${memory.body.id}/likes`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/memories/${memory.body.id}/comments`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .send({ body: 'Should not see this album' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/memories/${memory.body.id}/likes`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .expect(403);
  });

  it('accepts verified reviews only for completed confirmed bookings and updates the rating summary', async () => {
    const seeded = await seedTwoGroups();

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${seeded.bookingA}/review`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ rating: 5, body: 'The ridge walk was excellent.' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/operations/start`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/operations/end`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${seeded.bookingA}/review`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .send({ rating: 4, body: 'I was not on this booking.' })
      .expect(403);

    const created = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${seeded.bookingA}/review`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ rating: 5, title: 'Clear trail', body: 'The ridge walk was excellent.' })
      .expect(201);
    expect(created.body.rating).toBe(5);

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${seeded.bookingA}/review`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ rating: 3, body: 'Trying to review twice now.' })
      .expect(409);

    const summary = await request(app.getHttpServer())
      .get(`/api/v1/tours/${seeded.tourA}/rating-summary`)
      .expect(200);
    expect(summary.body.reviewCount).toBe(1);
    expect(summary.body.averageRating).toBe(5);

    const listed = await request(app.getHttpServer())
      .get(`/api/v1/tours/${seeded.tourA}/reviews`)
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
  });

  it('rejects reviews for canceled bookings', async () => {
    const seeded = await seedTwoGroups();
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${seeded.bookingB}/cancel`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .send({ reason: 'changed plans' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupB}/operations/start`)
      .set('Authorization', `Bearer ${seeded.leaderB.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupB}/operations/end`)
      .set('Authorization', `Bearer ${seeded.leaderB.accessToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${seeded.bookingB}/review`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .send({ rating: 2, body: 'Canceled booking should fail.' })
      .expect(403);
  });

  it('runs the complaint lifecycle, writes audit rows, and rejects unauthorized or invalid transitions', async () => {
    const seeded = await seedTwoGroups();
    const complaint = await request(app.getHttpServer())
      .post('/api/v1/complaints')
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({
        targetType: 'TOUR',
        targetId: seeded.tourA,
        category: 'SAFETY',
        description: 'The meeting point briefing skipped a hazard.',
      })
      .expect(201);
    expect(complaint.body.status).toBe('OPEN');

    await request(app.getHttpServer())
      .get(`/api/v1/complaints/${complaint.body.id}`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/complaints/${complaint.body.id}/review`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ reason: 'I am not a moderator' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/complaints/${complaint.body.id}/resolve`)
      .set('Authorization', `Bearer ${seeded.admin.accessToken}`)
      .send({ reason: 'Skipping review is invalid' })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/complaints/${complaint.body.id}/review`)
      .set('Authorization', `Bearer ${seeded.admin.accessToken}`)
      .send({ reason: 'Opened for platform review' })
      .expect(201);

    const resolved = await request(app.getHttpServer())
      .post(`/api/v1/admin/complaints/${complaint.body.id}/resolve`)
      .set('Authorization', `Bearer ${seeded.admin.accessToken}`)
      .send({ reason: 'Leader confirmed the briefing gap', resolutionNote: 'Briefing updated' })
      .expect(201);
    expect(resolved.body.status).toBe('RESOLVED');

    const actions = await prisma.moderationAction.findMany({
      where: { targetId: complaint.body.id },
    });
    expect(actions.length).toBeGreaterThanOrEqual(2);
    const audits = await prisma.auditLog.findMany({
      where: { resourceId: complaint.body.id },
    });
    expect(audits.some((row) => row.action === 'COMPLAINT_FILED')).toBe(true);
    expect(audits.some((row) => row.action === 'COMPLAINT_STATUS_CHANGED')).toBe(true);
    expect(audits.some((row) => row.action === 'MODERATION_ACTION_RECORDED')).toBe(true);
  });
});
