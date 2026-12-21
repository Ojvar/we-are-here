import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { AdminAccessService } from './admin-access.service.js';

function user(roles: AuthenticatedUser['roles']): AuthenticatedUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    sessionFamilyId: '22222222-2222-4222-8222-222222222222',
    roles,
    status: 'ACTIVE',
  };
}

describe('AdminAccessService', () => {
  const service = new AdminAccessService({} as never);

  it('allows platform admins and support agents to read platform queues', () => {
    expect(() => service.requirePlatformReader(user(['PLATFORM_ADMIN']))).not.toThrow();
    expect(() => service.requirePlatformReader(user(['SUPPORT_AGENT']))).not.toThrow();
  });

  it('denies regular users and organization-only operators from platform mutations', () => {
    expect(() => service.requirePlatformAdmin(user(['TOURIST']))).toThrow(ForbiddenException);
    expect(() => service.requirePlatformReader(user(['TOURIST']))).toThrow(ForbiddenException);
    expect(() => service.requirePlatformAdmin(user(['SUPPORT_AGENT']))).toThrow(ForbiddenException);
  });
});
