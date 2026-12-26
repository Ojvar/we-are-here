import { describe, expect, it } from 'vitest';
import { csvEscape, serializeAdminRecord } from './admin-json.js';

describe('admin JSON serialization', () => {
  it('stringifies bigint money, dates, and omits secrets', () => {
    const serialized = serializeAdminRecord({
      id: 'plan-1',
      priceMinorUnits: 1990000n,
      createdAt: new Date('2026-12-21T00:00:00.000Z'),
      passwordHash: 'secret',
      refreshTokenHash: 'secret',
    });
    expect(serialized.priceMinorUnits).toBe('1990000');
    expect(serialized.createdAt).toBe('2026-12-21T00:00:00.000Z');
    expect(serialized.passwordHash).toBeUndefined();
    expect(serialized.refreshTokenHash).toBeUndefined();
  });

  it('escapes CSV values that contain commas or quotes', () => {
    expect(csvEscape('plain')).toBe('plain');
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hello"')).toBe('"say ""hello"""');
  });
});
