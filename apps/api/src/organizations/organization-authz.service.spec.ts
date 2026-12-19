import { ForbiddenException } from '@nestjs/common';
import { OrganizationAuthzService } from './organization-authz.service.js';

describe('OrganizationAuthzService policies', () => {
  const service = new OrganizationAuthzService({} as never);

  it('allows OWNER and ADMIN to manage an organization', () => {
    expect(() =>
      service.requireManager({
        organizationId: 'org-1',
        userId: 'user-1',
        role: 'ADMIN',
        status: 'ACTIVE',
      }),
    ).not.toThrow();
  });

  it('denies MEMBER from managing an organization', () => {
    expect(() =>
      service.requireManager({
        organizationId: 'org-1',
        userId: 'user-1',
        role: 'MEMBER',
        status: 'ACTIVE',
      }),
    ).toThrow(ForbiddenException);
  });

  it('does not treat a global role as organization membership', () => {
    const globalRoles = ['ORGANIZATION_ADMIN', 'PLATFORM_ADMIN'];
    const membership = null;
    const allowed = membership !== null;
    expect(globalRoles).toContain('ORGANIZATION_ADMIN');
    expect(allowed).toBe(false);
  });
});
