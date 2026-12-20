import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { signPaymentCallback, verifyPaymentCallbackSignature } from './mock-payment-signing.js';
import type {
  PaymentCallbackPayload,
  PaymentCheckoutRequest,
  PaymentCheckoutResult,
  PaymentProvider,
  PaymentRefundRequest,
  PaymentRefundResult,
  VerifiedPaymentCallback,
} from './payment-provider.js';

/**
 * Sandbox stand-in for international checkout/webhook providers such as Stripe.
 * This is not a live Stripe integration.
 */
@Injectable()
export class MockIntlPaymentAdapter implements PaymentProvider {
  readonly code = 'MOCK_INTL' as const;
  readonly market = 'INTL' as const;
  readonly pattern = 'WEBHOOK_CHECKOUT' as const;

  constructor(private readonly config: AppConfigService) {}

  createCheckout(request: PaymentCheckoutRequest): Promise<PaymentCheckoutResult> {
    const providerReference = `mock-intl-${request.paymentId}`;
    return Promise.resolve({
      providerReference,
      redirectUrl: `https://sandbox.wearehere.local/payments/intl/checkout?session=${providerReference}`,
    });
  }

  verifyCallback(payload: PaymentCallbackPayload): VerifiedPaymentCallback {
    return verifyPaymentCallbackSignature(this.config.paymentMockCallbackSecret, payload);
  }

  signCallback(payload: Omit<PaymentCallbackPayload, 'signature'>): string {
    return signPaymentCallback(this.config.paymentMockCallbackSecret, payload);
  }

  refund(request: PaymentRefundRequest): Promise<PaymentRefundResult> {
    return Promise.resolve({
      providerRefundId: `mock-intl-refund-${request.idempotencyKey}-${randomUUID()}`,
    });
  }
}
