export const GLOBAL_ROLES = [
  'TOURIST',
  'TOUR_LEADER',
  'ORGANIZATION_ADMIN',
  'ORGANIZATION_MEMBER',
  'PLATFORM_ADMIN',
  'SUPPORT_AGENT',
] as const;

export type GlobalRole = (typeof GLOBAL_ROLES)[number];

export const USER_STATUSES = [
  'PENDING_VERIFICATION',
  'ACTIVE',
  'SUSPENDED',
  'DEACTIVATED',
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export const ORGANIZATION_MEMBER_ROLES = ['OWNER', 'ADMIN', 'MEMBER'] as const;

export type OrganizationMemberRole = (typeof ORGANIZATION_MEMBER_ROLES)[number];

export const ORGANIZATION_MEMBER_STATUSES = ['INVITED', 'ACTIVE', 'REMOVED'] as const;

export type OrganizationMemberStatus = (typeof ORGANIZATION_MEMBER_STATUSES)[number];

export const VERIFICATION_CHANNELS = ['EMAIL', 'PHONE'] as const;

export type VerificationChannel = (typeof VERIFICATION_CHANNELS)[number];
