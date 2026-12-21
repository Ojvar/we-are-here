import { isPubliclyVisibleMemory } from './media-policy.js';

describe('isPubliclyVisibleMemory', () => {
  it('requires owner consent, approval, and PUBLIC_APPROVED visibility together', () => {
    expect(
      isPubliclyVisibleMemory({
        visibility: 'PUBLIC_APPROVED',
        moderationStatus: 'APPROVED',
        ownerPublicConsent: true,
      }),
    ).toBe(true);
    expect(
      isPubliclyVisibleMemory({
        visibility: 'PUBLIC_APPROVED',
        moderationStatus: 'APPROVED',
        ownerPublicConsent: false,
      }),
    ).toBe(false);
    expect(
      isPubliclyVisibleMemory({
        visibility: 'GROUP',
        moderationStatus: 'APPROVED',
        ownerPublicConsent: true,
      }),
    ).toBe(false);
  });
});
