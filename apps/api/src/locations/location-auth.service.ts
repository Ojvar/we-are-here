import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { SessionService } from '../identity/session.service.js';
import { TokenService } from '../identity/token.service.js';

@Injectable()
export class LocationAuthService {
  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async authenticateAccessToken(token: string): Promise<AuthenticatedUser> {
    const payload = await this.tokens.verifyAccessToken(token);
    await this.sessions.assertFamilyActive(payload.sid, payload.sub);
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { roles: true },
    });
    if (!user || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      throw new UnauthorizedException('Authentication required');
    }
    return {
      id: user.id,
      sessionFamilyId: payload.sid,
      roles: user.roles.map((entry) => entry.role),
      status: user.status,
    };
  }
}
