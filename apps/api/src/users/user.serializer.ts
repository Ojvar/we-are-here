import type { GlobalRole, UserStatus } from '../generated/prisma/client.js';

export interface UserMeResponse {
  id: string;
  email: string | null;
  phoneE164: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  roles: GlobalRole[];
  profile: {
    displayName: string;
    givenName: string | null;
    familyName: string | null;
    locale: string;
    timezone: string;
    bio: string | null;
  };
  preferences: {
    locale: string;
    timezone: string;
    marketingOptIn: boolean;
    notifyEmail: boolean;
    notifySms: boolean;
  };
}

export function serializeUserMe(user: {
  id: string;
  email: string | null;
  phoneE164: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  roles: Array<{ role: GlobalRole }>;
  profile: {
    displayName: string;
    givenName: string | null;
    familyName: string | null;
    locale: string;
    timezone: string;
    bio: string | null;
  } | null;
  preferences: {
    locale: string;
    timezone: string;
    marketingOptIn: boolean;
    notifyEmail: boolean;
    notifySms: boolean;
  } | null;
}): UserMeResponse {
  if (!user.profile || !user.preferences) {
    throw new Error('User profile or preferences are missing');
  }

  return {
    id: user.id,
    email: user.email,
    phoneE164: user.phoneE164,
    status: user.status,
    mustChangePassword: user.mustChangePassword,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    phoneVerifiedAt: user.phoneVerifiedAt ? user.phoneVerifiedAt.toISOString() : null,
    roles: user.roles.map((entry) => entry.role),
    profile: {
      displayName: user.profile.displayName,
      givenName: user.profile.givenName,
      familyName: user.profile.familyName,
      locale: user.profile.locale,
      timezone: user.profile.timezone,
      bio: user.profile.bio,
    },
    preferences: {
      locale: user.preferences.locale,
      timezone: user.preferences.timezone,
      marketingOptIn: user.preferences.marketingOptIn,
      notifyEmail: user.preferences.notifyEmail,
      notifySms: user.preferences.notifySms,
    },
  };
}
