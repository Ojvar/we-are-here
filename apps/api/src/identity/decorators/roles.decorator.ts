import { SetMetadata } from '@nestjs/common';
import type { GlobalRole } from '../../generated/prisma/client.js';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: GlobalRole[]): ReturnType<typeof SetMetadata> =>
  SetMetadata(ROLES_KEY, roles);
