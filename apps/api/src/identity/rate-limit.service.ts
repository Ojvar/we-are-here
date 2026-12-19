import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { RedisService } from '../database/redis.service.js';

@Injectable()
export class RateLimitService {
  constructor(
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
  ) {}

  async consume(scope: string, ip: string | undefined, identifier: string): Promise<void> {
    const key = this.buildKey(scope, ip, identifier);
    const count = await this.redis.incrementWithExpiry(key, this.config.authRateLimitWindowSeconds);
    if (count > this.config.authRateLimitMaxAttempts) {
      throw new HttpException('Too many authentication attempts', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async reset(scope: string, ip: string | undefined, identifier: string): Promise<void> {
    await this.redis.deleteKey(this.buildKey(scope, ip, identifier));
  }

  private buildKey(scope: string, ip: string | undefined, identifier: string): string {
    const normalizedIp = ip && ip.length > 0 ? ip : 'unknown';
    const normalizedIdentifier = identifier.trim().toLowerCase() || 'unknown';
    return `auth:rl:${scope}:${normalizedIp}:${normalizedIdentifier}`;
  }
}
