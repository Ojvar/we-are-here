export interface ReviewEligibilityInput {
  bookingStatus: string;
  bookerUserId: string;
  reviewerUserId: string;
  groupStatus: string;
}

export function reviewEligibilityFailure(input: ReviewEligibilityInput): string | undefined {
  if (input.bookerUserId !== input.reviewerUserId) {
    return 'Only the booking participant can review this trip';
  }
  if (input.bookingStatus === 'CANCELED') {
    return 'Canceled bookings cannot create a review';
  }
  if (input.bookingStatus !== 'CONFIRMED') {
    return 'Only a confirmed booking can create a review';
  }
  if (input.groupStatus !== 'COMPLETED') {
    return 'Reviews are allowed only after the tour group is completed';
  }
  return undefined;
}
