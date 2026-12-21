import { Module } from '@nestjs/common';
import { ComplaintsModule } from '../complaints/complaints.module.js';
import { HealthModule } from '../health/health.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminAccessService } from './admin-access.service.js';
import { AdminAuditService } from './admin-audit.service.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { AdminFinanceController } from './admin-finance.controller.js';
import { AdminOrganizationController } from './admin-organization.controller.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';
import { AdminPlatformController } from './admin-platform.controller.js';
import { AdminSupportService } from './admin-support.service.js';
import { AdminToursService } from './admin-tours.service.js';
import { AdminUsersService } from './admin-users.service.js';

@Module({
  imports: [
    SubscriptionsModule,
    PaymentsModule,
    LedgerModule,
    UsersModule,
    ComplaintsModule,
    HealthModule,
  ],
  controllers: [AdminFinanceController, AdminPlatformController, AdminOrganizationController],
  providers: [
    AdminAccessService,
    AdminUsersService,
    AdminOrganizationsService,
    AdminToursService,
    AdminDashboardService,
    AdminAuditService,
    AdminSupportService,
  ],
})
export class AdminModule {}
