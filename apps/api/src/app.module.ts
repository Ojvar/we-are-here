import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module.js';
import { AuditModule } from './audit/audit.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CommissionsModule } from './commissions/commissions.module.js';
import { GroupsModule } from './groups/groups.module.js';
import { CallsModule } from './calls/calls.module.js';
import { ChatModule } from './chat/chat.module.js';
import { ComplaintsModule } from './complaints/complaints.module.js';
import { DriverModeModule } from './driver-mode/driver-mode.module.js';
import { MediaModule } from './media/media.module.js';
import { MemoriesModule } from './memories/memories.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { MapsModule } from './maps/maps.module.js';
import { ToursModule } from './tours/tours.module.js';
import { LedgerModule } from './ledger/ledger.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PayoutsModule } from './payouts/payouts.module.js';
import { PlansModule } from './plans/plans.module.js';
import { SubscriptionsModule } from './subscriptions/subscriptions.module.js';
import { SENSITIVE_LOG_PATHS } from './common/logging/redact.js';
import { resolveCorrelationId } from './common/middleware/correlation-id.js';
import { AppConfigModule } from './config/config.module.js';
import { AppConfigService } from './config/app-config.service.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { JwtAuthGuard } from './identity/guards/jwt-auth.guard.js';
import { RolesGuard } from './identity/guards/roles.guard.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { UsersModule } from './users/users.module.js';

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
    AuditModule,
    IdentityModule,
    UsersModule,
    OrganizationsModule,
    PlansModule,
    SubscriptionsModule,
    LedgerModule,
    PaymentsModule,
    CommissionsModule,
    PayoutsModule,
    AdminModule,
    MapsModule,
    ToursModule,
    GroupsModule,
    BookingsModule,
    LocationsModule,
    RealtimeModule,
    DriverModeModule,
    ChatModule,
    CallsModule,
    MediaModule,
    MemoriesModule,
    ReviewsModule,
    ComplaintsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
