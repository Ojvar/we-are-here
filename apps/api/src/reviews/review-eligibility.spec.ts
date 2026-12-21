import { reviewEligibilityFailure } from './review-eligibility.js';

describe('reviewEligibilityFailure', () => {
  const eligible = {
    bookingStatus: 'CONFIRMED',
    bookerUserId: 'user-1',
    reviewerUserId: 'user-1',
    groupStatus: 'COMPLETED',
  };

  it('accepts a confirmed booking on a completed group', () => {
    expect(reviewEligibilityFailure(eligible)).toBeUndefined();
  });

  it('rejects non-participants, canceled bookings, and incomplete groups', () => {
    expect(reviewEligibilityFailure({ ...eligible, reviewerUserId: 'user-2' })).toMatch(
      /participant/,
    );
    expect(reviewEligibilityFailure({ ...eligible, bookingStatus: 'CANCELED' })).toMatch(
      /Canceled/,
    );
    expect(reviewEligibilityFailure({ ...eligible, bookingStatus: 'RESERVED' })).toMatch(
      /confirmed/,
    );
    expect(reviewEligibilityFailure({ ...eligible, groupStatus: 'IN_PROGRESS' })).toMatch(
      /completed/,
    );
  });
});
