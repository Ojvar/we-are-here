import { HealthService } from './health.service.js';
import type { PrismaService } from '../database/prisma.service.js';
import type { RedisService } from '../database/redis.service.js';

describe('HealthService', () => {
  it('returns liveness without probing dependencies', () => {
    const service = new HealthService(
      { ping: vi.fn() } as unknown as PrismaService,
      { ping: vi.fn() } as unknown as RedisService,
    );

    const result = service.getLiveness();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('wearehere-api');
  });

  it('marks readiness as error when Redis is down', async () => {
    const service = new HealthService(
      { ping: vi.fn().mockResolvedValue(undefined) } as unknown as PrismaService,
      { ping: vi.fn().mockRejectedValue(new Error('redis down')) } as unknown as RedisService,
    );

    const result = await service.getReadiness();

    expect(result.status).toBe('error');
    expect(result.checks).toEqual([
      { name: 'postgresql', status: 'up' },
      { name: 'redis', status: 'down' },
    ]);
  });
});
