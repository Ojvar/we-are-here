import { Module } from '@nestjs/common';
import { CommissionsModule } from '../commissions/commissions.module.js';
import { ComplaintsModule } from '../complaints/complaints.module.js';
import { HealthModule } from '../health/health.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { LocationsModule } from '../locations/locations.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PayoutsModule } from '../payouts/payouts.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminAccessService } from './admin-access.service.js';
import { AdminAuditService } from './admin-audit.service.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { AdminFinanceController } from './admin-finance.controller.js';
import { AdminOrganizationController } from './admin-organization.controller.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';
import { AdminPlatformController } from './admin-platform.controller.js';
import { AdminResourcesController } from './admin-resources.controller.js';
import { AdminSupportService } from './admin-support.service.js';
import { AdminToursService } from './admin-tours.service.js';
import { AdminPasswordResetService } from './admin-password-reset.service.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminResourceMutationsService } from './resources/admin-resource-mutations.service.js';
import { AdminResourceService } from './resources/admin-resource.service.js';

@Module({
  imports: [
    SubscriptionsModule,
    PaymentsModule,
    LedgerModule,
    UsersModule,
    ComplaintsModule,
    HealthModule,
    IdentityModule,
    PlansModule,
    OrganizationsModule,
    PayoutsModule,
    CommissionsModule,
    LocationsModule,
  ],
  controllers: [
    AdminFinanceController,
    AdminPlatformController,
    AdminOrganizationController,
    AdminResourcesController,
  ],
  providers: [
    AdminAccessService,
    AdminUsersService,
    AdminPasswordResetService,
    AdminOrganizationsService,
    AdminToursService,
    AdminDashboardService,
    AdminAuditService,
    AdminSupportService,
    AdminResourceService,
    AdminResourceMutationsService,
  ],
})
export class AdminModule {}
