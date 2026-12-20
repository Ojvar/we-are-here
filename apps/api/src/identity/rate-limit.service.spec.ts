import { HttpException } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { RedisService } from '../database/redis.service.js';
import { RateLimitService } from './rate-limit.service.js';

describe('RateLimitService', () => {
  const redis = new RedisService({
    redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  } as AppConfigService);
  const config = {
    authRateLimitWindowSeconds: 60,
    authRateLimitMaxAttempts: 3,
  } as AppConfigService;
  const service = new RateLimitService(redis, config);
  const identifier = `rate-limit-${Date.now()}@example.com`;

  afterAll(async () => {
    await redis.deleteKey(`auth:rl:login:127.0.0.1:${identifier}`);
    await redis.onModuleDestroy();
  });

  it('blocks further attempts after the configured maximum', async () => {
    await service.consume('login', '127.0.0.1', identifier);
    await service.consume('login', '127.0.0.1', identifier);
    await service.consume('login', '127.0.0.1', identifier);
    await expect(service.consume('login', '127.0.0.1', identifier)).rejects.toBeInstanceOf(
      HttpException,
    );
  });
});
