import { Global, Module } from '@nestjs/common';
import { VERIFICATION_DELIVERY_PROVIDER } from './adapter.tokens.js';
import { MockVerificationDeliveryAdapter } from './mock-verification-delivery.adapter.js';

/**
 * Adapter tokens and interfaces live here so domain modules can bind
 * Iran and international providers without leaking SDK types.
 * Phase 2 registers only the mock verification delivery adapter.
 */
@Global()
@Module({
  providers: [
    MockVerificationDeliveryAdapter,
    {
      provide: VERIFICATION_DELIVERY_PROVIDER,
      useExisting: MockVerificationDeliveryAdapter,
    },
  ],
  exports: [MockVerificationDeliveryAdapter, VERIFICATION_DELIVERY_PROVIDER],
})
export class IntegrationsModule {}
