import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  sessionFamilyId: string;
}

describe('Phase 2 identity, accounts, and organizations', () => {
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

  async function register(email: string, displayName = 'Traveler'): Promise<AuthTokens> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'correct-horse-battery',
        displayName,
      })
      .expect(201);

    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.refreshToken).toEqual(expect.any(String));
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash/i);
    return response.body as AuthTokens;
  }

  it('registers, reads /users/me, and assigns the default TOURIST role', async () => {
    const tokens = await register('sara@example.com', 'Sara');
    const me = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);

    expect(me.body.email).toBe('sara@example.com');
    expect(me.body.roles).toEqual(['TOURIST']);
    expect(me.body.profile.displayName).toBe('Sara');
    expect(me.body).not.toHaveProperty('passwordHash');

    const audit = await prisma.auditLog.findFirst({ where: { action: 'USER_REGISTERED' } });
    expect(audit).not.toBeNull();
  });

  it('rejects invalid registration payloads', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'short', displayName: '' })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('logs in, rotates refresh tokens, detects reuse, and logs out', async () => {
    await register('login@example.com');

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'correct-horse-battery' })
      .expect(200);

    const firstRefresh = login.body.refreshToken as string;
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh })
      .expect(200);

    expect(rotated.body.refreshToken).not.toBe(firstRefresh);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh })
      .expect(401);

    const reuseAudit = await prisma.auditLog.findFirst({
      where: { action: 'SESSION_REUSE_DETECTED' },
    });
    expect(reuseAudit).not.toBeNull();

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotated.body.refreshToken })
      .expect(401);

    const secondLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'correct-horse-battery' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${secondLogin.body.accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${secondLogin.body.accessToken}`)
      .expect(401);
  });

  it('verifies email through the mock delivery adapter', async () => {
    const tokens = await register('verify@example.com');

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify/request')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ channel: 'EMAIL' })
      .expect(200);

    const delivered = outbox.findLatest('verify@example.com');
    expect(delivered?.code).toMatch(/^\d{6}$/);

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify/confirm')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ channel: 'EMAIL', code: delivered?.code })
      .expect(204);

    const me = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);

    expect(me.body.status).toBe('ACTIVE');
    expect(me.body.emailVerifiedAt).toEqual(expect.any(String));
  });

  it('updates profile and preferences', async () => {
    const tokens = await register('prefs@example.com');

    const profile = await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ displayName: 'Updated Name', bio: 'Guide in training' })
      .expect(200);
    expect(profile.body.profile.displayName).toBe('Updated Name');

    const preferences = await request(app.getHttpServer())
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ locale: 'fa', timezone: 'Asia/Tehran', notifySms: true })
      .expect(200);
    expect(preferences.body.preferences.locale).toBe('fa');
    expect(preferences.body.preferences.notifySms).toBe(true);
  });

  it('lets a platform admin assign an additional global role', async () => {
    const adminTokens = await register('admin@example.com', 'Admin');
    const userTokens = await register('leader@example.com', 'Leader');
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@example.com' } });
    const leader = await prisma.user.findUniqueOrThrow({ where: { email: 'leader@example.com' } });

    await prisma.userRole.create({
      data: { userId: admin.id, role: 'PLATFORM_ADMIN' },
    });

    await request(app.getHttpServer())
      .post(`/api/v1/users/${leader.id}/roles`)
      .set('Authorization', `Bearer ${userTokens.accessToken}`)
      .send({ role: 'TOUR_LEADER' })
      .expect(403);

    const assigned = await request(app.getHttpServer())
      .post(`/api/v1/users/${leader.id}/roles`)
      .set('Authorization', `Bearer ${adminTokens.accessToken}`)
      .send({ role: 'TOUR_LEADER' })
      .expect(201);

    expect(assigned.body.roles).toEqual(expect.arrayContaining(['TOURIST', 'TOUR_LEADER']));

    const audit = await prisma.auditLog.findFirst({ where: { action: 'ROLE_ASSIGNED' } });
    expect(audit).not.toBeNull();
  });

  it('creates organizations, manages membership, and denies cross-organization access', async () => {
    const ownerA = await register('ownera@example.com', 'Owner A');
    const ownerB = await register('ownerb@example.com', 'Owner B');
    const member = await register('member@example.com', 'Member');

    const orgA = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ name: 'Org A' })
      .expect(201);

    const orgB = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
      .send({ name: 'Org B' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/organizations/${orgB.body.id}`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${orgB.body.id}`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ name: 'Hijacked' })
      .expect(403);

    const invited = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgA.body.id}/members`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ email: 'member@example.com', role: 'MEMBER' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/organizations/${orgA.body.id}`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgA.body.id}/invitations/accept`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .expect(201);

    const memberView = await request(app.getHttpServer())
      .get(`/api/v1/organizations/${orgA.body.id}`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .expect(200);
    expect(memberView.body.membershipRole).toBe('MEMBER');

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${orgA.body.id}`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ name: 'Member Rename' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${orgA.body.id}/members/${invited.body.id}`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(200);

    const listed = await request(app.getHttpServer())
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0].id).toBe(orgA.body.id);

    const membershipAudit = await prisma.auditLog.findFirst({
      where: { action: 'ORGANIZATION_MEMBER_INVITED' },
    });
    expect(membershipAudit).not.toBeNull();
  });

  it('does not grant organization access from a global ORGANIZATION_ADMIN role alone', async () => {
    const owner = await register('org-owner@example.com');
    const outsider = await register('global-admin@example.com');
    const outsiderUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'global-admin@example.com' },
    });
    await prisma.userRole.create({
      data: { userId: outsiderUser.id, role: 'ORGANIZATION_ADMIN' },
    });

    const org = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Isolated Org' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/organizations/${org.body.id}`)
      .set('Authorization', `Bearer ${outsider.accessToken}`)
      .expect(403);
  });
});
