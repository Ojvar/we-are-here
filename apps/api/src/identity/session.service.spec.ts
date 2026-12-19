import { describe, expect, it } from 'vitest';

function isReuse(presentedStatus: string, familyStatus: string): boolean {
  return presentedStatus === 'ROTATED' || familyStatus === 'COMPROMISED';
}

function canRotate(sessionStatus: string, familyStatus: string, expired: boolean): boolean {
  return sessionStatus === 'ACTIVE' && familyStatus === 'ACTIVE' && !expired;
}

describe('refresh token reuse policy', () => {
  it('treats presentation of a rotated token as reuse', () => {
    expect(isReuse('ROTATED', 'ACTIVE')).toBe(true);
    expect(isReuse('ACTIVE', 'COMPROMISED')).toBe(true);
    expect(isReuse('ACTIVE', 'ACTIVE')).toBe(false);
  });

  it('allows rotation only for an active session in an active family', () => {
    expect(canRotate('ACTIVE', 'ACTIVE', false)).toBe(true);
    expect(canRotate('ROTATED', 'ACTIVE', false)).toBe(false);
    expect(canRotate('ACTIVE', 'ACTIVE', true)).toBe(false);
  });
});
