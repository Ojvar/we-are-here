import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppConfigService } from '../config/app-config.service.js';
import type { AccessTokenPayload } from './auth-user.js';
import { hmacSha256Hex, randomToken, sha256Hex } from '../common/crypto/hash.js';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
  ) {}

  async signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.config.jwtAccessSecret,
      expiresIn: this.config.jwtAccessTtlSeconds,
    });
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.jwtAccessSecret,
      });
      if (!payload.sub || !payload.sid || !Array.isArray(payload.roles)) {
        throw new UnauthorizedException('Invalid access token');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }
  }

  createRefreshToken(): string {
    return randomToken(48);
  }

  hashRefreshToken(token: string): string {
    return sha256Hex(token);
  }

  hashVerificationCode(userId: string, channel: string, code: string): string {
    return hmacSha256Hex(this.config.jwtAccessSecret, `${userId}:${channel}:${code}`);
  }
}
