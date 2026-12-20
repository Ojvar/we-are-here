import { Module, forwardRef } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module.js';
import { CommissionsModule } from '../commissions/commissions.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [SubscriptionsModule, LedgerModule, CommissionsModule, forwardRef(() => BookingsModule)],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
