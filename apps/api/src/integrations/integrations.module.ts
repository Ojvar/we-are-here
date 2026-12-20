import { Global, Module } from '@nestjs/common';
import { VERIFICATION_DELIVERY_PROVIDER } from './adapter.tokens.js';
import { MockIntlPaymentAdapter } from './mock-intl-payment.adapter.js';
import { MockIranPaymentAdapter } from './mock-iran-payment.adapter.js';
import { MockVerificationDeliveryAdapter } from './mock-verification-delivery.adapter.js';
import { PaymentProviderRegistry } from './payment-provider.registry.js';

/**
 * Adapter tokens and interfaces live here so domain modules can bind
 * Iran and international providers without leaking SDK types.
 * Phase 3 registers mock verification delivery and sandbox payment adapters.
 */
@Global()
@Module({
  providers: [
    MockVerificationDeliveryAdapter,
    MockIranPaymentAdapter,
    MockIntlPaymentAdapter,
    PaymentProviderRegistry,
    {
      provide: VERIFICATION_DELIVERY_PROVIDER,
      useExisting: MockVerificationDeliveryAdapter,
    },
  ],
  exports: [
    MockVerificationDeliveryAdapter,
    VERIFICATION_DELIVERY_PROVIDER,
    MockIranPaymentAdapter,
    MockIntlPaymentAdapter,
    PaymentProviderRegistry,
  ],
})
export class IntegrationsModule {}
