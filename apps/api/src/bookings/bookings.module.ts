import { Module, forwardRef } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  imports: [forwardRef(() => PaymentsModule)],
  controllers: [BookingsController],
  providers: [BookingsService, { provide: 'BOOKINGS_SERVICE', useExisting: BookingsService }],
  exports: [BookingsService, 'BOOKINGS_SERVICE'],
})
export class BookingsModule {}
