import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { SENSITIVE_LOG_PATHS } from './common/logging/redact.js';
import { resolveCorrelationId } from './common/middleware/correlation-id.js';
import { AppConfigModule } from './config/config.module.js';
import { AppConfigService } from './config/app-config.service.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        pinoHttp: {
          level: config.logLevel,
          genReqId: (req, res) => resolveCorrelationId(req, res),
          customProps: (req) => ({
            correlationId: req.id,
          }),
          redact: {
            paths: [...SENSITIVE_LOG_PATHS],
            censor: '[Redacted]',
          },
        },
      }),
    }),
    DatabaseModule,
    HealthModule,
    IntegrationsModule,
  ],
})
export class AppModule {}
