import { RequestMethod, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { PrismaService } from '../database/prisma.service.js';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  mustChangePassword?: boolean;
}

describe('Admin password reset', () => {
  let app: INestApplication;
  let prisma: PrismaService;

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
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        audit_logs,
        organization_members,
        organizations,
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

  async function register(email: string, password = 'correct-horse-battery'): Promise<AuthTokens> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, displayName: 'Operator' })
      .expect(201);
    await prisma.user.update({
      where: { email },
      data: { status: 'ACTIVE', emailVerifiedAt: new Date() },
    });
    return response.body as AuthTokens;
  }

  function login(email: string, password: string) {
    return request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password });
  }

  it('lets a platform admin reset a user, revokes sessions, and forces a password change', async () => {
    const suffix = `${Date.now()}`;
    const adminEmail = `reset-admin-${suffix}@example.com`;
    const userEmail = `reset-user-${suffix}@example.com`;
    const adminTokens = await register(adminEmail);
    const userTokens = await register(userEmail);
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: userEmail } });
    await prisma.userRole.create({ data: { userId: admin.id, role: 'PLATFORM_ADMIN' } });

    await request(app.getHttpServer())
      .post(`/api/v1/admin/resources/users/${user.id}/actions/reset-password`)
      .set('Authorization', `Bearer ${userTokens.accessToken}`)
      .send({ reason: 'Not allowed' })
      .expect(403);

    const reset = await request(app.getHttpServer())
      .post(`/api/v1/admin/resources/users/${user.id}/actions/reset-password`)
      .set('Authorization', `Bearer ${adminTokens.accessToken}`)
      .send({ reason: 'Account recovery' })
      .expect(201);

    expect(reset.body.mustChangePassword).toBe(true);
    expect(typeof reset.body.temporaryPassword).toBe('string');
    expect(reset.body.temporaryPassword.length).toBeGreaterThanOrEqual(10);
    expect(JSON.stringify(reset.body)).not.toContain('correct-horse-battery');

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: userTokens.refreshToken })
      .expect(401);

    await login(userEmail, 'correct-horse-battery').expect(401);
    const nextLogin = await login(userEmail, reset.body.temporaryPassword as string).expect(200);
    expect(nextLogin.body.mustChangePassword).toBe(true);

    const me = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${nextLogin.body.accessToken as string}`)
      .expect(200);
    expect(me.body.mustChangePassword).toBe(true);
    expect(me.body.passwordHash).toBeUndefined();

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${nextLogin.body.accessToken as string}`)
      .send({
        currentPassword: reset.body.temporaryPassword,
        newPassword: 'new-horse-battery',
      })
      .expect(200);

    const changed = await login(userEmail, 'new-horse-battery').expect(200);
    expect(changed.body.mustChangePassword).toBe(false);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ADMIN_PASSWORD_RESET', resourceId: user.id },
    });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit?.metadata ?? {})).not.toContain(reset.body.temporaryPassword);
  });

  it('blocks self-reset and lets an org admin reset only members of their organization', async () => {
    const suffix = `${Date.now()}-org`;
    const adminEmail = `reset-platform-${suffix}@example.com`;
    const ownerEmail = `reset-owner-${suffix}@example.com`;
    const memberEmail = `reset-member-${suffix}@example.com`;
    const outsiderEmail = `reset-outsider-${suffix}@example.com`;
    const adminTokens = await register(adminEmail);
    const ownerTokens = await register(ownerEmail);
    await register(memberEmail);
    await register(outsiderEmail);
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: ownerEmail } });
    const member = await prisma.user.findUniqueOrThrow({ where: { email: memberEmail } });
    const outsider = await prisma.user.findUniqueOrThrow({ where: { email: outsiderEmail } });
    await prisma.userRole.create({ data: { userId: admin.id, role: 'PLATFORM_ADMIN' } });

    const org = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerTokens.accessToken}`)
      .send({ name: `Reset Org ${suffix}` })
      .expect(201);

    await prisma.organizationMember.create({
      data: {
        organizationId: org.body.id as string,
        userId: member.id,
        role: 'MEMBER',
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
    });

    await request(app.getHttpServer())
      .post(`/api/v1/admin/resources/users/${admin.id}/actions/reset-password`)
      .set('Authorization', `Bearer ${adminTokens.accessToken}`)
      .send({ reason: 'Self reset' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/resources/users/${admin.id}/actions/reset-password`)
      .set('Authorization', `Bearer ${ownerTokens.accessToken}`)
      .send({ reason: 'Org reset platform admin' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/resources/users/${outsider.id}/actions/reset-password`)
      .set('Authorization', `Bearer ${ownerTokens.accessToken}`)
      .send({ reason: 'Org reset outsider' })
      .expect(403);

    const memberReset = await request(app.getHttpServer())
      .post(`/api/v1/admin/resources/users/${member.id}/actions/reset-password`)
      .set('Authorization', `Bearer ${ownerTokens.accessToken}`)
      .send({ reason: 'Org member recovery', payload: { password: 'member-horse-battery' } })
      .expect(201);
    expect(memberReset.body.temporaryPassword).toBeUndefined();
    await login(memberEmail, 'member-horse-battery').expect(200);
    expect(owner.id).toBeTruthy();
  });
});
