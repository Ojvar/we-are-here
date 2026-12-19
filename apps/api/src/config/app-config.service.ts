import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseCorsOrigins, type AppEnv } from './env.schema.js';

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService<AppEnv, true>) {}

  get nodeEnv(): AppEnv['NODE_ENV'] {
    return this.configService.get('NODE_ENV', { infer: true });
  }

  get port(): number {
    return this.configService.get('PORT', { infer: true });
  }

  get logLevel(): AppEnv['LOG_LEVEL'] {
    return this.configService.get('LOG_LEVEL', { infer: true });
  }

  get databaseUrl(): string {
    return this.configService.get('DATABASE_URL', { infer: true });
  }

  get redisUrl(): string {
    return this.configService.get('REDIS_URL', { infer: true });
  }

  get corsOrigins(): string[] {
    return parseCorsOrigins(this.configService.get('CORS_ORIGINS', { infer: true }));
  }

  get swaggerEnabled(): boolean {
    return this.configService.get('SWAGGER_ENABLED', { infer: true });
  }

  get appMarket(): AppEnv['APP_MARKET'] {
    return this.configService.get('APP_MARKET', { infer: true });
  }

  get shutdownTimeoutMs(): number {
    return this.configService.get('SHUTDOWN_TIMEOUT_MS', { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }
}
