import type { GlobalRole, UserStatus } from '../generated/prisma/client.js';

export interface AuthenticatedUser {
  id: string;
  sessionFamilyId: string;
  roles: GlobalRole[];
  status: UserStatus;
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  roles: GlobalRole[];
}
