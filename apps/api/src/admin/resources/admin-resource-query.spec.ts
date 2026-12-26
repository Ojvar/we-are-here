import { describe, expect, it } from 'vitest';
import { requireAdminResource } from './admin-resource.catalog.js';
import { buildResourceOrder, buildResourceWhere, parseFilters } from './admin-resource-query.js';

describe('admin resource query helpers', () => {
  it('parses JSON filters and builds a scoped search where clause', () => {
    expect(parseFilters('{"status":"ACTIVE"}')).toEqual({ status: 'ACTIVE' });
    const users = requireAdminResource('users');
    const where = buildResourceWhere(
      users,
      { search: 'ada', filters: '{"status":"ACTIVE"}' },
      { organizationMemberships: { some: { organizationId: { in: ['org-1'] } } } },
    );
    expect(where).toEqual({
      AND: [
        { organizationMemberships: { some: { organizationId: { in: ['org-1'] } } } },
        { status: 'ACTIVE' },
        {
          OR: [
            { email: { contains: 'ada', mode: 'insensitive' } },
            { phoneE164: { contains: 'ada', mode: 'insensitive' } },
            { profile: { displayName: { contains: 'ada', mode: 'insensitive' } } },
            { profile: { givenName: { contains: 'ada', mode: 'insensitive' } } },
            { profile: { familyName: { contains: 'ada', mode: 'insensitive' } } },
          ],
        },
      ],
    });
  });

  it('rejects unknown sort fields', () => {
    const users = requireAdminResource('users');
    expect(() => buildResourceOrder(users, 'passwordHash:asc')).toThrow(
      'sort field is not allowed for this resource',
    );
  });
});
