import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { AdminFinanceController } from './admin-finance.controller.js';

@Module({
  imports: [SubscriptionsModule, PaymentsModule, LedgerModule],
  controllers: [AdminFinanceController],
})
export class AdminModule {}
