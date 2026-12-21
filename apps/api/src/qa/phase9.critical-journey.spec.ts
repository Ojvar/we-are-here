import { createHash } from 'node:crypto';
import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { decodeJwtPayload } from '../integrations/livekit-token.js';
import { MockIranPaymentAdapter } from '../integrations/mock-iran-payment.adapter.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';
import { QA_TRUNCATE_SQL } from './qa-truncate.js';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

describe('Phase 9 MVP critical journey', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let outbox: MockVerificationDeliveryAdapter;
  let iranAdapter: MockIranPaymentAdapter;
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
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    prisma = app.get(PrismaService);
    outbox = app.get(MockVerificationDeliveryAdapter);
    iranAdapter = app.get(MockIranPaymentAdapter);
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

  async function register(email: string, displayName: string): Promise<AuthTokens> {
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

  function connect(namespace: '/chat' | '/location', token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = io(`${baseUrl}${namespace}`, {
        transports: ['websocket'],
        forceNew: true,
        auth: { token },
      });
      sockets.push(socket);
      const timer = setTimeout(() => reject(new Error('socket connect timeout')), 8000);
      socket.on('connect', () => {
        clearTimeout(timer);
        resolve(socket);
      });
      socket.on('connect_error', (error) => {
        clearTimeout(timer);
        reject(error);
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

  async function uploadReadyAsset(token: string, groupId: string): Promise<string> {
    const bytes = Buffer.from('phase9-memory-photo');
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

  it(
    'runs the MVP lifecycle from identity through live operations, media, reviews, and admin audit',
    { timeout: 120000 },
    async () => {
      const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const adminEmail = `p9-admin-${suffix}@example.com`;
      const leaderEmail = `p9-leader-${suffix}@example.com`;
      const travelerEmail = `p9-traveler-${suffix}@example.com`;
      const racerEmail = `p9-racer-${suffix}@example.com`;
      const outsiderEmail = `p9-outsider-${suffix}@example.com`;
      const ownerEmail = `p9-owner-${suffix}@example.com`;

      const adminRegister = await register(adminEmail, 'Admin');
      const leaderRegister = await register(leaderEmail, 'Leader');
      const travelerRegister = await register(travelerEmail, 'Traveler');
      await register(racerEmail, 'Racer');
      const outsider = await register(outsiderEmail, 'Outsider');
      const owner = await register(ownerEmail, 'Owner');

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: adminEmail, password: 'correct-horse-battery' })
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: leaderEmail, password: 'correct-horse-battery' })
        .expect(200);
      const travelerLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: travelerEmail, password: 'correct-horse-battery' })
        .expect(200);
      const racerLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: racerEmail, password: 'correct-horse-battery' })
        .expect(200);

      const refreshed = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: travelerLogin.body.refreshToken })
        .expect(200);
      expect(refreshed.body.accessToken).toEqual(expect.any(String));
      expect(refreshed.body.refreshToken).not.toBe(travelerLogin.body.refreshToken);

      await grantRole(adminEmail, 'PLATFORM_ADMIN');
      await grantRole(leaderEmail, 'TOUR_LEADER');
      await prisma.user.updateMany({
        where: {
          email: {
            in: [adminEmail, leaderEmail, travelerEmail, racerEmail, outsiderEmail, ownerEmail],
          },
        },
        data: { status: 'ACTIVE', emailVerifiedAt: new Date() },
      });

      const adminToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: adminEmail, password: 'correct-horse-battery' })
          .expect(200)
      ).body.accessToken as string;
      const leaderToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: leaderEmail, password: 'correct-horse-battery' })
          .expect(200)
      ).body.accessToken as string;
      const travelerToken = refreshed.body.accessToken as string;
      const racerToken = racerLogin.body.accessToken as string;

      const org = await request(app.getHttpServer())
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ name: `Phase 9 Org ${suffix}` })
        .expect(201);

      const plan = await request(app.getHttpServer())
        .post('/api/v1/plans')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: `p9-plan-${suffix}`,
          name: 'Phase 9 Leader Plan',
          audience: 'BOTH',
          billingInterval: 'MONTHLY',
          priceMinorUnits: '0',
          currency: 'IRR',
          status: 'ACTIVE',
        })
        .expect(201);
      for (const feature of [
        { featureKey: 'max_published_tours', valueType: 'INTEGER', integerValue: '8' },
        { featureKey: 'max_group_capacity', valueType: 'INTEGER', integerValue: '8' },
        { featureKey: 'voice_calls', valueType: 'BOOLEAN', booleanValue: true },
        { featureKey: 'video_calls', valueType: 'BOOLEAN', booleanValue: true },
        { featureKey: 'ptt_calls', valueType: 'BOOLEAN', booleanValue: true },
      ]) {
        await request(app.getHttpServer())
          .put(`/api/v1/plans/${plan.body.id}/features`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send(feature)
          .expect(200);
      }

      const subscription = await request(app.getHttpServer())
        .post('/api/v1/subscriptions')
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({ planId: plan.body.id, subscriberType: 'TOUR_LEADER' })
        .expect(201);
      expect(subscription.body.status).toBe('ACTIVE');
      const entitlements = await request(app.getHttpServer())
        .get(`/api/v1/subscriptions/${subscription.body.id}/entitlements`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .expect(200);
      expect(entitlements.body.features.max_group_capacity.value).toBe('8');
      expect(entitlements.body.features.ptt_calls.value).toBe(true);

      await request(app.getHttpServer())
        .post('/api/v1/admin/commission-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: `p9-rule-${suffix}`,
          percentBps: 1000,
          fixedFeeMinorUnits: '0',
          currency: 'IRR',
        })
        .expect(201);

      const category = await request(app.getHttpServer())
        .post('/api/v1/tour-categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ slug: `p9-hike-${suffix}`, name: 'Hiking' })
        .expect(201);

      const startsAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const endsAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const tour = await request(app.getHttpServer())
        .post('/api/v1/tours')
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({
          categoryId: category.body.id,
          title: 'Phase 9 Ridge Walk',
          summary: 'A guided ridge walk above Tehran',
          description: 'Meet at the trailhead and walk the ridge with a licensed leader.',
          timezone: 'Asia/Tehran',
          durationMinutes: 240,
          priceMinorUnits: '100000',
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
          title: 'Phase 9 departure',
          scheduleId: tour.body.schedules[0].id,
          capacity: 3,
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

      const concurrent = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/tour-groups/${group.body.id}/bookings`)
          .set('Authorization', `Bearer ${travelerToken}`)
          .send({
            idempotencyKey: `p9-paid-${suffix}`,
            participants: [{ displayName: 'Paid Traveler' }],
          }),
        request(app.getHttpServer())
          .post(`/api/v1/tour-groups/${group.body.id}/bookings`)
          .set('Authorization', `Bearer ${racerToken}`)
          .send({
            idempotencyKey: `p9-racer-${suffix}`,
            participants: [{ displayName: 'Racer Traveler' }],
          }),
      ]);
      expect(concurrent.every((response) => response.status === 201)).toBe(true);
      const paidBooking = concurrent[0];
      expect(paidBooking?.body.status).toBe('RESERVED');

      const checkout = await request(app.getHttpServer())
        .post(`/api/v1/bookings/${paidBooking?.body.id}/checkout`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({ providerCode: 'MOCK_IR', idempotencyKey: `p9-checkout-${suffix}` })
        .expect(201);
      const unsigned = {
        providerReference: checkout.body.providerCheckoutId as string,
        providerTransactionId: `txn-p9-${suffix}`,
        amountMinorUnits: checkout.body.amountMinorUnits as string,
        currency: 'IRR',
        status: 'SUCCEEDED' as const,
      };
      await request(app.getHttpServer())
        .post('/api/v1/payments/callbacks/iran')
        .send({ ...unsigned, signature: iranAdapter.signCallback(unsigned) })
        .expect(201);
      const confirmed = await request(app.getHttpServer())
        .get(`/api/v1/bookings/${paidBooking?.body.id}`)
        .set('Authorization', `Bearer ${travelerToken}`)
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
        .post(`/api/v1/tour-groups/${group.body.id}/operations/start`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/location-consent/grant`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);

      const locationSocket = await connect('/location', travelerToken);
      const leaderLocationSocket = await connect('/location', leaderToken);
      expect(
        (
          await emitAck<{ ok: boolean }>(locationSocket, 'group:join', {
            groupId: group.body.id,
          })
        ).ok,
      ).toBe(true);
      expect(
        (
          await emitAck<{ ok: boolean }>(leaderLocationSocket, 'group:join', {
            groupId: group.body.id,
          })
        ).ok,
      ).toBe(true);
      const locationFanout = new Promise<Record<string, unknown>>((resolve) => {
        leaderLocationSocket.on('location:updated', (payload: Record<string, unknown>) =>
          resolve(payload),
        );
      });
      const locationUpdate = await emitAck<{ ok: boolean }>(locationSocket, 'location:update', {
        groupId: group.body.id,
        latitude: 35.6892,
        longitude: 51.389,
        recordedAt: new Date().toISOString(),
        clientEventId: `p9-loc-${suffix}`,
        sequence: 1,
      });
      expect(locationUpdate.ok).toBe(true);
      expect((await locationFanout).tourGroupId).toBe(group.body.id);

      const checkpoint = await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/checkpoints`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({
          name: 'Trailhead gate',
          latitude: 35.6892,
          longitude: 51.389,
          radiusMeters: 80,
          sortOrder: 0,
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/checkpoints/${checkpoint.body.id}/checkins`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({ method: 'PROXIMITY', latitude: 35.6892, longitude: 51.389 })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/geofence-rules`)
        .set('Authorization', `Bearer ${leaderToken}`)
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
        .post(`/api/v1/tour-groups/${group.body.id}/locations`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({
          latitude: 35.8,
          longitude: 51.5,
          recordedAt: new Date(Date.now() + 1000).toISOString(),
          clientEventId: `p9-geo-${suffix}`,
          sequence: 2,
        })
        .expect(201);
      const alerts = await request(app.getHttpServer())
        .get(`/api/v1/tour-groups/${group.body.id}/location-alerts`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .expect(200);
      expect(
        alerts.body.items.some((item: { type: string }) => item.type === 'GEOFENCE_EXIT'),
      ).toBe(true);

      const conversation = await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/chat`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);
      const httpMessage = await request(app.getHttpServer())
        .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({ clientMessageId: `p9-http-${suffix}`, body: 'Meet at the trailhead' })
        .expect(201);
      const httpRetry = await request(app.getHttpServer())
        .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({ clientMessageId: `p9-http-${suffix}`, body: 'Meet at the trailhead' })
        .expect(201);
      expect(httpRetry.body.duplicate).toBe(true);
      expect(httpRetry.body.message.id).toBe(httpMessage.body.message.id);

      const travelerChat = await connect('/chat', travelerToken);
      const leaderChat = await connect('/chat', leaderToken);
      expect(
        (
          await emitAck<{ ok: boolean }>(travelerChat, 'conversation:join', {
            conversationId: conversation.body.id,
          })
        ).ok,
      ).toBe(true);
      expect(
        (
          await emitAck<{ ok: boolean }>(leaderChat, 'conversation:join', {
            conversationId: conversation.body.id,
          })
        ).ok,
      ).toBe(true);
      const chatFanout = new Promise<Record<string, unknown>>((resolve) => {
        leaderChat.on('message:created', (payload: Record<string, unknown>) => resolve(payload));
      });
      const socketMessage = await emitAck<{
        ok: boolean;
        duplicate: boolean;
        message: { id: string };
      }>(travelerChat, 'message:send', {
        conversationId: conversation.body.id,
        clientMessageId: `p9-ws-${suffix}`,
        body: 'On my way',
      });
      expect(socketMessage.ok).toBe(true);
      expect((await chatFanout).id).toBe(socketMessage.message.id);
      travelerChat.disconnect();
      const missed = await request(app.getHttpServer())
        .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({ clientMessageId: `p9-missed-${suffix}`, body: 'See you at the gate' })
        .expect(201);
      const reconnected = await connect('/chat', travelerToken);
      expect(
        (
          await emitAck<{ ok: boolean }>(reconnected, 'conversation:join', {
            conversationId: conversation.body.id,
          })
        ).ok,
      ).toBe(true);
      const catchUp = await emitAck<{ ok: boolean; items: Array<{ id: string }> }>(
        reconnected,
        'conversation:catchup',
        {
          conversationId: conversation.body.id,
          afterMessageId: socketMessage.message.id,
        },
      );
      expect(catchUp.items.map((item) => item.id)).toContain(missed.body.message.id);

      const ptt = await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/calls`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({ kind: 'PTT' })
        .expect(201);
      const token = await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/calls/${ptt.body.id}/token`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);
      expect(token.body.provider).toBe('livekit');
      expect(decodeJwtPayload(token.body.token as string).video).toMatchObject({
        roomJoin: true,
        canPublishSources: ['microphone'],
      });
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/calls/${ptt.body.id}/ptt/acquire`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/calls/${ptt.body.id}/ptt/acquire`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .expect(409);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/calls/${ptt.body.id}/ptt/release`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/driver-mode/enable`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);
      const driverBlocked = await request(app.getHttpServer())
        .post(`/api/v1/chat/conversations/${conversation.body.id}/messages`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({ clientMessageId: `p9-driver-${suffix}`, body: 'Please type this' })
        .expect(403);
      expect(driverBlocked.body.code).toBe('DRIVER_MODE_RESTRICTED');
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/driver-mode/disable`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);

      const assetId = await uploadReadyAsset(travelerToken, group.body.id as string);
      await request(app.getHttpServer())
        .post(`/api/v1/media/${assetId}/download-url`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/media/${assetId}/download-url`)
        .set('Authorization', `Bearer ${outsider.accessToken}`)
        .expect(403);

      const memory = await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/memories`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({ mediaAssetId: assetId, caption: 'Ridge at sunrise', visibility: 'GROUP' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/memories/${memory.body.id}/public-consent`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .expect(201);
      await request(app.getHttpServer())
        .get(`/api/v1/public/memories/${memory.body.id}`)
        .expect(404);
      const approved = await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/memories/${memory.body.id}/approve`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .send({ reason: 'Safe for public gallery' })
        .expect(201);
      expect(approved.body.publiclyVisible).toBe(true);

      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/operations/end`)
        .set('Authorization', `Bearer ${leaderToken}`)
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/tour-groups/${group.body.id}/locations`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({
          latitude: 35.6892,
          longitude: 51.389,
          recordedAt: new Date(Date.now() + 2000).toISOString(),
          clientEventId: `p9-after-end-${suffix}`,
          sequence: 3,
        })
        .expect(409);

      const review = await request(app.getHttpServer())
        .post(`/api/v1/bookings/${paidBooking?.body.id}/review`)
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({ rating: 5, title: 'Clear trail', body: 'The ridge walk was excellent.' })
        .expect(201);
      expect(review.body.rating).toBe(5);

      const complaint = await request(app.getHttpServer())
        .post('/api/v1/complaints')
        .set('Authorization', `Bearer ${travelerToken}`)
        .send({
          targetType: 'TOUR',
          targetId: tour.body.id,
          category: 'SAFETY',
          description: 'The meeting point briefing skipped a hazard.',
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/admin/complaints/${complaint.body.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Opened for platform review' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/admin/complaints/${complaint.body.id}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Leader confirmed the briefing gap', resolutionNote: 'Briefing updated' })
        .expect(201);

      const dashboard = await request(app.getHttpServer())
        .get('/api/v1/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(dashboard.body.counts.activeUsers).toBeGreaterThan(0);
      expect(dashboard.body.counts.publishedTours).toBeGreaterThan(0);
      expect(dashboard.body.counts.organizations).toBeGreaterThan(0);
      const orgDashboard = await request(app.getHttpServer())
        .get(`/api/v1/admin/orgs/${org.body.id}/dashboard`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .expect(200);
      expect(orgDashboard.body).toBeTruthy();

      const travelerUser = await prisma.user.findUniqueOrThrow({ where: { email: travelerEmail } });
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${travelerUser.id}/suspend`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Phase 9 audit check' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${travelerUser.id}/reactivate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Phase 9 audit restore' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/admin/organizations/${org.body.id}/verify`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Documents checked' })
        .expect(201);

      const audit = await request(app.getHttpServer())
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(audit.body.total).toBeGreaterThan(0);
      expect(
        await prisma.auditLog.findFirst({ where: { action: 'USER_SUSPENDED' } }),
      ).not.toBeNull();
      expect(
        await prisma.auditLog.findFirst({ where: { action: 'ORGANIZATION_VERIFIED' } }),
      ).not.toBeNull();
      expect(
        await prisma.moderationAction.findFirst({ where: { targetId: complaint.body.id } }),
      ).not.toBeNull();

      void adminRegister;
      void leaderRegister;
      void travelerRegister;
    },
  );
});
