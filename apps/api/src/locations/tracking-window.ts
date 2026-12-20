import type { TourGroupStatus } from '../generated/prisma/client.js';

export interface TrackingWindowInput {
  status: TourGroupStatus;
  startsAt: Date;
  endsAt: Date;
  now?: Date;
  preStartGraceSeconds: number;
  postEndGraceSeconds: number;
}

export interface TrackingWindowResult {
  allowed: boolean;
  reason: 'ALLOWED' | 'GROUP_NOT_OPERATIONAL' | 'GROUP_ENDED' | 'OUTSIDE_TOUR_WINDOW';
}

const OPERATIONAL_STATUSES: ReadonlySet<TourGroupStatus> = new Set(['IN_PROGRESS']);
const TERMINAL_STATUSES: ReadonlySet<TourGroupStatus> = new Set(['COMPLETED', 'CANCELED']);

export function evaluateTrackingWindow(input: TrackingWindowInput): TrackingWindowResult {
  if (TERMINAL_STATUSES.has(input.status)) {
    return { allowed: false, reason: 'GROUP_ENDED' };
  }
  if (!OPERATIONAL_STATUSES.has(input.status)) {
    return { allowed: false, reason: 'GROUP_NOT_OPERATIONAL' };
  }

  const now = (input.now ?? new Date()).getTime();
  const windowStart = input.startsAt.getTime() - input.preStartGraceSeconds * 1000;
  const windowEnd = input.endsAt.getTime() + input.postEndGraceSeconds * 1000;
  if (now < windowStart || now > windowEnd) {
    return { allowed: false, reason: 'OUTSIDE_TOUR_WINDOW' };
  }

  return { allowed: true, reason: 'ALLOWED' };
}

export function isActiveConsent(
  status: string,
  sharingMode: string,
  revokedAt: Date | null,
): boolean {
  return status === 'GRANTED' && sharingMode === 'LIVE' && revokedAt === null;
}
