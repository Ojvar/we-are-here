import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';
import { decodeJwtPayload } from '../integrations/livekit-token.js';

interface AuthTokens {
  accessToken: string;
}

describe('Phase 6 chat, calls, PTT, and Driver Mode', () => {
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

  async function grantRole(email: string, role: 'PLATFORM_ADMIN' | 'TOUR_LEADER'): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.userRole.create({ data: { userId: user.id, role } });
  }

  async function userId(email: string): Promise<string> {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    return user.id;
  }

  async function seedTwoGroups() {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const admin = await register(`p6-admin-${suffix}@example.com`);
    const leaderA = await register(`p6-leader-a-${suffix}@example.com`);
    const leaderB = await register(`p6-leader-b-${suffix}@example.com`);
    const travelerA = await register(`p6-traveler-a-${suffix}@example.com`);
    const travelerB = await register(`p6-traveler-b-${suffix}@example.com`);
    await grantRole(`p6-admin-${suffix}@example.com`, 'PLATFORM_ADMIN');
    await grantRole(`p6-leader-a-${suffix}@example.com`, 'TOUR_LEADER');
    await grantRole(`p6-leader-b-${suffix}@example.com`, 'TOUR_LEADER');
    const plan = await request(app.getHttpServer())
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        code: `p6-plan-${suffix}`,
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
      .send({ slug: `p6-hike-${suffix}`, name: 'Hiking' })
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
          title: 'Phase 6 departure',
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
          idempotencyKey: `p6-booking-${title}-${suffix}`,
          participants: [{ displayName: 'Traveler' }],
        })
        .expect(201);
      return group.body.id as string;
    }

    return {
      suffix,
      leaderA,
      leaderB,
      travelerA,
      travelerB,
      leaderAEmail: `p6-leader-a-${suffix}@example.com`,
      travelerAEmail: `p6-traveler-a-${suffix}@example.com`,
      travelerBEmail: `p6-traveler-b-${suffix}@example.com`,
      groupA: await openGroup(leaderA.accessToken, travelerA.accessToken, 'Group A chat'),
      groupB: await openGroup(leaderB.accessToken, travelerB.accessToken, 'Group B chat'),
    };
  }

  it('creates group and direct chat, sends messages, receipts, and idempotent retries', async () => {
    const seeded = await seedTwoGroups();
    const conversation = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/chat`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);
    expect(conversation.body.type).toBe('GROUP');

    const sent = await request(app.getHttpServer())
      .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({
        clientMessageId: 'client-msg-0001',
        body: 'Meet at the trailhead',
        attachment: {
          url: 'https://cdn.example.test/photo.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 2048,
          checksum: 'a'.repeat(64),
        },
      })
      .expect(201);
    expect(sent.body.duplicate).toBe(false);
    expect(sent.body.message.attachment.mimeType).toBe('image/jpeg');

    const retry = await request(app.getHttpServer())
      .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({
        clientMessageId: 'client-msg-0001',
        body: 'Meet at the trailhead',
      })
      .expect(201);
    expect(retry.body.duplicate).toBe(true);
    expect(retry.body.message.id).toBe(sent.body.message.id);

    await request(app.getHttpServer())
      .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({
        clientMessageId: 'client-msg-bad-attach',
        body: 'bad file',
        attachment: {
          url: 'http://cdn.example.test/photo.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 2048,
          checksum: 'a'.repeat(64),
        },
      })
      .expect(400);

    const receipt = await request(app.getHttpServer())
      .post(`/api/v1/chat/conversations/${conversation.body.id}/receipts`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .send({ messageIds: [sent.body.message.id], status: 'READ' })
      .expect(201);
    expect(receipt.body.items[0].status).toBe('READ');

    const history = await request(app.getHttpServer())
      .get(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
      .query({ limit: 10 })
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(200);
    expect(history.body.items).toHaveLength(1);

    const peerId = await userId(seeded.leaderAEmail);
    const direct = await request(app.getHttpServer())
      .post('/api/v1/chat/direct')
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ peerUserId: peerId, tourGroupId: seeded.groupA })
      .expect(201);
    expect(direct.body.type).toBe('DIRECT');
  });

  it('denies cross-group and cross-organization chat access with 403', async () => {
    const seeded = await seedTwoGroups();
    const conversation = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/chat`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/chat`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .expect(403);

    const outsiderPeer = await userId(seeded.travelerBEmail);
    await request(app.getHttpServer())
      .post('/api/v1/chat/direct')
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ peerUserId: outsiderPeer })
      .expect(403);

    const owner = await register(`p6-org-owner-${seeded.suffix}@example.com`);
    const member = await register(`p6-org-member-${seeded.suffix}@example.com`);
    const stranger = await register(`p6-org-stranger-${seeded.suffix}@example.com`);
    const org = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Phase 6 Org' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${org.body.id}/members`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ email: `p6-org-member-${seeded.suffix}@example.com`, role: 'MEMBER' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${org.body.id}/invitations/accept`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .expect(201);

    const memberId = await userId(`p6-org-member-${seeded.suffix}@example.com`);
    await request(app.getHttpServer())
      .post('/api/v1/chat/direct')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ peerUserId: memberId, organizationId: org.body.id })
      .expect(201);

    const strangerId = await userId(`p6-org-stranger-${seeded.suffix}@example.com`);
    await request(app.getHttpServer())
      .post('/api/v1/chat/direct')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ peerUserId: strangerId, organizationId: org.body.id })
      .expect(403);
    void stranger;
  });

  it('issues authorized LiveKit tokens and enforces PTT floor control', async () => {
    const seeded = await seedTwoGroups();
    const session = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .send({ kind: 'PTT' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${session.body.id}/token`)
      .set('Authorization', `Bearer ${seeded.travelerB.accessToken}`)
      .expect(403);

    const token = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${session.body.id}/token`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);
    expect(token.body.provider).toBe('livekit');
    const claims = decodeJwtPayload(token.body.token as string);
    expect(claims.sub).toBe(await userId(seeded.travelerAEmail));
    expect(claims.video).toMatchObject({
      room: session.body.roomName,
      roomJoin: true,
      canPublishSources: ['microphone'],
    });

    const acquired = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${session.body.id}/ptt/acquire`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);
    expect(acquired.body.holderUserId).toBe(await userId(seeded.travelerAEmail));

    const conflict = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${session.body.id}/ptt/acquire`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(409);
    expect(conflict.body.code).toBe('PTT_FLOOR_HELD');

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${session.body.id}/ptt/release`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${session.body.id}/ptt/acquire`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(201);

    const forced = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${session.body.id}/ptt/force-release`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(201);
    expect(forced.body.holderUserId).toBeNull();
  });

  it('enforces Driver Mode restrictions and records call quality events', async () => {
    const seeded = await seedTwoGroups();
    const conversation = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/chat`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/driver-mode/enable`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);

    const blocked = await request(app.getHttpServer())
      .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({ clientMessageId: 'driver-text-0001', body: 'Please type this' })
      .expect(403);
    expect(blocked.body.code).toBe('DRIVER_MODE_RESTRICTED');

    await request(app.getHttpServer())
      .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .send({
        clientMessageId: 'driver-preset-0001',
        kind: 'PRESET',
        presetCode: 'ARRIVING_SOON',
      })
      .expect(201);

    const video = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .send({ kind: 'VIDEO' })
      .expect(201);
    const videoBlocked = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${video.body.id}/token`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(403);
    expect(videoBlocked.body.code).toBe('DRIVER_MODE_RESTRICTED');

    const ptt = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .send({ kind: 'PTT' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${ptt.body.id}/token`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupA}/driver-mode/members`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(403);
    const members = await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupA}/driver-mode/members`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .expect(200);
    expect(members.body.items).toHaveLength(1);

    await request(app.getHttpServer())
      .get(`/api/v1/tour-groups/${seeded.groupB}/driver-mode`)
      .set('Authorization', `Bearer ${seeded.travelerA.accessToken}`)
      .expect(403);

    const quality = await request(app.getHttpServer())
      .post(`/api/v1/tour-groups/${seeded.groupA}/calls/${video.body.id}/quality`)
      .set('Authorization', `Bearer ${seeded.leaderA.accessToken}`)
      .send({ type: 'QUALITY_DEGRADED', packetLossPct: 12.5, rttMs: 240 })
      .expect(201);
    expect(quality.body.fallbackHint).toMatch(/audio-only/);
  });
});
