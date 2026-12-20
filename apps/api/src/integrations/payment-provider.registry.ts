import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { PaymentProviderCode } from '../generated/prisma/client.js';
import { MockIntlPaymentAdapter } from './mock-intl-payment.adapter.js';
import { MockIranPaymentAdapter } from './mock-iran-payment.adapter.js';
import type { PaymentProvider } from './payment-provider.js';

@Injectable()
export class PaymentProviderRegistry {
  constructor(
    private readonly iran: MockIranPaymentAdapter,
    private readonly intl: MockIntlPaymentAdapter,
  ) {}

  get(code: PaymentProviderCode): PaymentProvider {
    if (code === 'MOCK_IR') {
      return this.iran;
    }
    if (code === 'MOCK_INTL') {
      return this.intl;
    }

    throw new ServiceUnavailableException(
      `Payment provider ${code} is not configured. Phase 3 binds sandbox MOCK_IR and MOCK_INTL adapters only.`,
    );
  }
}
