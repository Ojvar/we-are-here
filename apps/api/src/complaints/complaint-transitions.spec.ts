import { canTransitionComplaint } from './complaint-transitions.js';

describe('canTransitionComplaint', () => {
  it('allows OPEN to UNDER_REVIEW and then RESOLVED or DISMISSED', () => {
    expect(canTransitionComplaint('OPEN', 'UNDER_REVIEW')).toBe(true);
    expect(canTransitionComplaint('UNDER_REVIEW', 'RESOLVED')).toBe(true);
    expect(canTransitionComplaint('UNDER_REVIEW', 'DISMISSED')).toBe(true);
  });

  it('rejects skipped or reverse transitions', () => {
    expect(canTransitionComplaint('OPEN', 'RESOLVED')).toBe(false);
    expect(canTransitionComplaint('OPEN', 'DISMISSED')).toBe(false);
    expect(canTransitionComplaint('RESOLVED', 'UNDER_REVIEW')).toBe(false);
    expect(canTransitionComplaint('DISMISSED', 'OPEN')).toBe(false);
  });
});
