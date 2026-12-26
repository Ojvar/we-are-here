import { describe, expect, it } from 'vitest';
import { buildResourceLabel, userLabel } from './admin-resource-labels.js';
import { defaultColumns, fieldKind } from './admin-resource-meta.js';
import { requireAdminResource } from './admin-resource.catalog.js';

describe('admin resource labels', () => {
  it('builds human-readable user and organization labels', () => {
    expect(
      userLabel({
        id: 'user-1',
        email: 'ada@example.com',
        profile: { displayName: 'Ada Lovelace' },
      }),
    ).toEqual({ label: 'Ada Lovelace', subtitle: 'ada@example.com' });

    expect(
      buildResourceLabel('organizations', {
        id: 'org-1',
        name: 'Caspian Trails',
        slug: 'caspian-trails',
        verifiedAt: '2026-12-21T00:00:00.000Z',
      }),
    ).toEqual({
      label: 'Caspian Trails',
      subtitle: 'caspian-trails',
      verified: true,
    });
  });

  it('classifies money, relations, and hides ids from default columns', () => {
    expect(fieldKind('priceMinorUnits')).toBe('money');
    expect(fieldKind('organizationId')).toBe('relation');
    const members = requireAdminResource('organization-members');
    expect(defaultColumns(members)).toEqual(
      expect.arrayContaining(['userId', 'organizationId', 'role', 'status']),
    );
    expect(defaultColumns(members)).not.toContain('id');
  });
});
