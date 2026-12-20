import { evaluateTrackingWindow, isActiveConsent } from './tracking-window.js';

describe('evaluateTrackingWindow', () => {
  const startsAt = new Date('2026-12-25T05:30:00.000Z');
  const endsAt = new Date('2026-12-25T09:30:00.000Z');

  it('allows tracking only while the group is in progress and inside the strict window', () => {
    expect(
      evaluateTrackingWindow({
        status: 'IN_PROGRESS',
        startsAt,
        endsAt,
        now: new Date('2026-12-25T06:00:00.000Z'),
        preStartGraceSeconds: 0,
        postEndGraceSeconds: 0,
      }),
    ).toEqual({ allowed: true, reason: 'ALLOWED' });
  });

  it('rejects tracking outside the window, before operations start, and after the group ends', () => {
    expect(
      evaluateTrackingWindow({
        status: 'IN_PROGRESS',
        startsAt,
        endsAt,
        now: new Date('2026-12-25T05:00:00.000Z'),
        preStartGraceSeconds: 0,
        postEndGraceSeconds: 0,
      }).reason,
    ).toBe('OUTSIDE_TOUR_WINDOW');
    expect(
      evaluateTrackingWindow({
        status: 'OPEN',
        startsAt,
        endsAt,
        now: new Date('2026-12-25T06:00:00.000Z'),
        preStartGraceSeconds: 0,
        postEndGraceSeconds: 0,
      }).reason,
    ).toBe('GROUP_NOT_OPERATIONAL');
    expect(
      evaluateTrackingWindow({
        status: 'COMPLETED',
        startsAt,
        endsAt,
        now: new Date('2026-12-25T06:00:00.000Z'),
        preStartGraceSeconds: 0,
        postEndGraceSeconds: 0,
      }).reason,
    ).toBe('GROUP_ENDED');
  });

  it('honors a configured grace buffer', () => {
    expect(
      evaluateTrackingWindow({
        status: 'IN_PROGRESS',
        startsAt,
        endsAt,
        now: new Date('2026-12-25T05:20:00.000Z'),
        preStartGraceSeconds: 900,
        postEndGraceSeconds: 0,
      }).allowed,
    ).toBe(true);
  });
});

describe('isActiveConsent', () => {
  it('requires granted live consent that has not been revoked', () => {
    expect(isActiveConsent('GRANTED', 'LIVE', null)).toBe(true);
    expect(isActiveConsent('PAUSED', 'PAUSED', null)).toBe(false);
    expect(isActiveConsent('REVOKED', 'PAUSED', new Date())).toBe(false);
    expect(isActiveConsent('GRANTED', 'LIVE', new Date())).toBe(false);
  });
});
