import { Injectable } from '@nestjs/common';
import type { LivenessResponse, ReadinessCheck, ReadinessResponse } from '@wearehere/contracts';
import { PrismaService } from '../database/prisma.service.js';
import { RedisService } from '../database/redis.service.js';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  getLiveness(): LivenessResponse {
    return {
      status: 'ok',
      service: 'wearehere-api',
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness(): Promise<ReadinessResponse> {
    const checks: ReadinessCheck[] = [
      await this.check('postgresql', () => this.prisma.ping()),
      await this.check('redis', () => this.redis.ping()),
    ];

    const healthy = checks.every((check) => check.status === 'up');

    return {
      status: healthy ? 'ok' : 'error',
      service: 'wearehere-api',
      timestamp: new Date().toISOString(),
      checks,
    };
  }

  private async check(
    name: ReadinessCheck['name'],
    probe: () => Promise<void>,
  ): Promise<ReadinessCheck> {
    try {
      await withTimeout(probe(), 2500);
      return { name, status: 'up' };
    } catch {
      return { name, status: 'down' };
    }
  }
}

async function withTimeout(promise: Promise<void>, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Readiness probe timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    await Promise.race([promise, timeout]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
