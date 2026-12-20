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

describe('Phase 3 plans, subscriptions, and financial foundation', () => {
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

  async function verifyEmail(email: string, tokens: AuthTokens): Promise<void> {
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify/request')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ channel: 'EMAIL' })
      .expect(200);
    const delivered = outbox.findLatest(email);
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify/confirm')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ channel: 'EMAIL', code: delivered?.code })
      .expect(204);
  }

  async function grantRole(email: string, role: 'PLATFORM_ADMIN' | 'TOUR_LEADER'): Promise<void> {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.userRole.create({ data: { userId: user.id, role } });
  }

  async function createActivePlan(
    adminToken: string,
    overrides: Record<string, unknown> = {},
  ): Promise<{ id: string; priceMinorUnits: string }> {
    const created = await request(app.getHttpServer())
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `plan-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        name: 'Leader Plan',
        audience: 'BOTH',
        billingInterval: 'MONTHLY',
        priceMinorUnits: '250000',
        currency: 'IRR',
        status: 'ACTIVE',
        ...overrides,
      })
      .expect(201);
    return created.body as { id: string; priceMinorUnits: string };
  }

  it('lists dynamic plan features without hardcoded plan limits', async () => {
    const admin = await register('admin-plans@example.com');
    await grantRole('admin-plans@example.com', 'PLATFORM_ADMIN');
    const plan = await createActivePlan(admin.accessToken, { code: 'dynamic-leader' });

    await request(app.getHttpServer())
      .put(`/api/v1/plans/${plan.id}/features`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        featureKey: 'max_active_tours',
        valueType: 'INTEGER',
        integerValue: '9',
      })
      .expect(200);

    const listed = await request(app.getHttpServer()).get('/api/v1/plans').expect(200);
    expect(listed.body.items[0].features).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ featureKey: 'max_active_tours', integerValue: '9' }),
      ]),
    );
    expect(listed.body.items[0].priceMinorUnits).toBe('250000');
  });

  it('denies plan management to non-admins', async () => {
    const user = await register('tourist-plans@example.com');
    await request(app.getHttpServer())
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({
        code: 'nope',
        name: 'Nope',
        audience: 'BOTH',
        billingInterval: 'MONTHLY',
        priceMinorUnits: '1',
        currency: 'IRR',
      })
      .expect(403);
  });

  it('runs a paid subscription checkout, rejects tampered callbacks, and stays idempotent', async () => {
    const admin = await register('admin-pay@example.com');
    const leader = await register('leader-pay@example.com');
    await grantRole('admin-pay@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-pay@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken);

    const subscription = await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ planId: plan.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);
    expect(subscription.body.status).toBe('PENDING');

    const checkout = await request(app.getHttpServer())
      .post('/api/v1/payments/checkout')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({
        subscriptionId: subscription.body.id,
        providerCode: 'MOCK_IR',
        idempotencyKey: 'checkout-leader-pay-1',
      })
      .expect(201);

    const unsigned = {
      providerReference: checkout.body.providerCheckoutId as string,
      providerTransactionId: 'txn-leader-pay-1',
      amountMinorUnits: checkout.body.amountMinorUnits as string,
      currency: 'IRR',
      status: 'SUCCEEDED' as const,
    };
    const signature = iranAdapter.signCallback(unsigned);

    await request(app.getHttpServer())
      .post('/api/v1/payments/callbacks/iran')
      .send({ ...unsigned, amountMinorUnits: '1', signature })
      .expect(401);

    const first = await request(app.getHttpServer())
      .post('/api/v1/payments/callbacks/iran')
      .send({ ...unsigned, signature })
      .expect(201);
    expect(first.body.status).toBe('SUCCEEDED');

    const [second, third] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/payments/callbacks/iran')
        .send({ ...unsigned, signature }),
      request(app.getHttpServer())
        .post('/api/v1/payments/callbacks/iran')
        .send({ ...unsigned, signature }),
    ]);
    expect(second.status).toBe(201);
    expect(third.status).toBe(201);

    const activated = await request(app.getHttpServer())
      .get(`/api/v1/subscriptions/${subscription.body.id}`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .expect(200);
    expect(activated.body.status).toBe('ACTIVE');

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
    expect(debit).toBe(250000n);

    const payments = await prisma.payment.count({ where: { status: 'SUCCEEDED' } });
    expect(payments).toBe(1);
  });

  it('denies cross-user and cross-organization subscription access', async () => {
    const admin = await register('admin-sub@example.com');
    const leaderA = await register('leader-a@example.com');
    const leaderB = await register('leader-b@example.com');
    const ownerA = await register('owner-a@example.com');
    const ownerB = await register('owner-b@example.com');
    await grantRole('admin-sub@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-a@example.com', 'TOUR_LEADER');
    await grantRole('leader-b@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, {
      code: 'free-both',
      priceMinorUnits: '0',
    });

    const leaderSub = await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leaderA.accessToken}`)
      .send({ planId: plan.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/subscriptions/${leaderSub.body.id}`)
      .set('Authorization', `Bearer ${leaderB.accessToken}`)
      .expect(403);

    const orgA = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ name: 'Org Pay A' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .send({ name: 'Org Pay B' })
      .expect(201);

    const orgSub = await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({
        planId: plan.id,
        subscriberType: 'ORGANIZATION',
        organizationId: orgA.body.id,
      })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/subscriptions/${orgSub.body.id}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .expect(403);
  });

  it('evaluates entitlements from stored features after activation', async () => {
    const admin = await register('admin-ent@example.com');
    const leader = await register('leader-ent@example.com');
    await grantRole('admin-ent@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-ent@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, {
      code: 'entitle-free',
      priceMinorUnits: '0',
    });
    await request(app.getHttpServer())
      .put(`/api/v1/plans/${plan.id}/features`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ featureKey: 'max_group_members', valueType: 'INTEGER', integerValue: '24' })
      .expect(200);

    const subscription = await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ planId: plan.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);
    expect(subscription.body.status).toBe('ACTIVE');

    const entitlements = await request(app.getHttpServer())
      .get(`/api/v1/subscriptions/${subscription.body.id}/entitlements`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .expect(200);
    expect(entitlements.body.features.max_group_members.value).toBe('24');
  });

  it('posts compensating ledger reversals on refund and keeps finalized entries immutable', async () => {
    const admin = await register('admin-refund@example.com');
    const leader = await register('leader-refund@example.com');
    await grantRole('admin-refund@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-refund@example.com', 'TOUR_LEADER');
    const plan = await createActivePlan(admin.accessToken, { code: 'refund-plan' });

    const subscription = await request(app.getHttpServer())
      .post('/api/v1/subscriptions')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ planId: plan.id, subscriberType: 'TOUR_LEADER' })
      .expect(201);
    const checkout = await request(app.getHttpServer())
      .post('/api/v1/payments/checkout')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({
        subscriptionId: subscription.body.id,
        providerCode: 'MOCK_IR',
        idempotencyKey: 'checkout-refund-1',
      })
      .expect(201);

    const unsigned = {
      providerReference: checkout.body.providerCheckoutId as string,
      providerTransactionId: 'txn-refund-1',
      amountMinorUnits: checkout.body.amountMinorUnits as string,
      currency: 'IRR',
      status: 'SUCCEEDED' as const,
    };
    await request(app.getHttpServer())
      .post('/api/v1/payments/callbacks/iran')
      .send({ ...unsigned, signature: iranAdapter.signCallback(unsigned) })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payments/${checkout.body.id}/refunds`)
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ amountMinorUnits: '250000', idempotencyKey: 'refund-1' })
      .expect(201);

    const journals = await prisma.ledgerJournal.findMany({
      where: { paymentId: checkout.body.id },
      include: { entries: true },
    });
    expect(journals.length).toBeGreaterThanOrEqual(2);
    const reversal = journals.find((journal) => journal.reversesJournalId);
    expect(reversal).toBeDefined();

    const entry = journals[0]?.entries[0];
    expect(entry).toBeDefined();
    await expect(
      prisma.financialLedger.update({
        where: { id: entry!.id },
        data: { amountMinorUnits: 1n },
      }),
    ).rejects.toThrow(/immutable/);
  });

  it('preserves commission snapshots when a new rule version is created', async () => {
    const admin = await register('admin-comm@example.com');
    await register('leader-comm@example.com');
    await grantRole('admin-comm@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-comm@example.com', 'TOUR_LEADER');
    const leaderUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'leader-comm@example.com' },
    });

    await request(app.getHttpServer())
      .post('/api/v1/admin/commission-rules')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        code: 'default-tour',
        percentBps: 1000,
        fixedFeeMinorUnits: '0',
        currency: 'IRR',
      })
      .expect(201);

    const earning = await request(app.getHttpServer())
      .post('/api/v1/admin/finance/earnings')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        leaderUserId: leaderUser.id,
        amountMinorUnits: '100000',
        currency: 'IRR',
        idempotencyKey: 'earning-comm-1',
      })
      .expect(201);
    expect(earning.body.commission.ruleSnapshot.percentBps).toBe(1000);
    expect(earning.body.commission.commissionAmountMinorUnits).toBe('10000');
    expect(earning.body.commission.netAmountMinorUnits).toBe('90000');

    await request(app.getHttpServer())
      .post('/api/v1/admin/commission-rules')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        code: 'default-tour',
        percentBps: 2000,
        fixedFeeMinorUnits: '0',
        currency: 'IRR',
      })
      .expect(201);

    const stored = await prisma.commissionTransaction.findFirstOrThrow();
    expect(stored.ruleSnapshot).toEqual(expect.objectContaining({ percentBps: 1000, version: 1 }));
    expect(stored.commissionAmountMinorUnits).toBe(10000n);
  });

  it('blocks ineligible and over-balance payout requests', async () => {
    const admin = await register('admin-payout@example.com');
    const leader = await register('leader-payout@example.com');
    await grantRole('admin-payout@example.com', 'PLATFORM_ADMIN');
    await grantRole('leader-payout@example.com', 'TOUR_LEADER');
    const leaderUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'leader-payout@example.com' },
    });

    await request(app.getHttpServer())
      .post('/api/v1/admin/commission-rules')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        code: 'payout-rule',
        percentBps: 0,
        fixedFeeMinorUnits: '0',
        currency: 'IRR',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/payouts')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ amountMinorUnits: '1000', currency: 'IRR', idempotencyKey: 'payout-unverified' })
      .expect(403);

    await verifyEmail('leader-payout@example.com', leader);

    await request(app.getHttpServer())
      .post('/api/v1/admin/finance/earnings')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        leaderUserId: leaderUser.id,
        amountMinorUnits: '5000',
        currency: 'IRR',
        idempotencyKey: 'earning-hold-1',
        holdSeconds: 3600,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/payouts')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ amountMinorUnits: '1000', currency: 'IRR', idempotencyKey: 'payout-held' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/admin/finance/earnings')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        leaderUserId: leaderUser.id,
        amountMinorUnits: '8000',
        currency: 'IRR',
        idempotencyKey: 'earning-available-1',
        holdSeconds: 0,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/payouts')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ amountMinorUnits: '9000', currency: 'IRR', idempotencyKey: 'payout-over' })
      .expect(400);

    const payout = await request(app.getHttpServer())
      .post('/api/v1/payouts')
      .set('Authorization', `Bearer ${leader.accessToken}`)
      .send({ amountMinorUnits: '3000', currency: 'IRR', idempotencyKey: 'payout-ok' })
      .expect(201);
    expect(payout.body.status).toBe('REQUESTED');

    await request(app.getHttpServer())
      .post(`/api/v1/admin/payouts/${payout.body.id}/review`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'APPROVED' })
      .expect(201);

    const paid = await request(app.getHttpServer())
      .post(`/api/v1/admin/payouts/${payout.body.id}/review`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'PAID' })
      .expect(201);
    expect(paid.body.status).toBe('PAID');

    const audit = await prisma.auditLog.findFirst({ where: { action: 'PAYOUT_STATUS_CHANGED' } });
    expect(audit).not.toBeNull();
  });

  it('restricts financial admin visibility to PLATFORM_ADMIN', async () => {
    const user = await register('tourist-admin@example.com');
    await request(app.getHttpServer())
      .get('/api/v1/admin/subscriptions')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/payments')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/ledger')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/commission-rules')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/payouts')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(403);
  });
});
