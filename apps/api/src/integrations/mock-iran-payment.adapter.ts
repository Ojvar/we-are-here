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
 * Sandbox stand-in for Iran redirect/verify providers such as Zarinpal or IDPay.
 * This is not a live Zarinpal or IDPay integration.
 */
@Injectable()
export class MockIranPaymentAdapter implements PaymentProvider {
  readonly code = 'MOCK_IR' as const;
  readonly market = 'IR' as const;
  readonly pattern = 'REDIRECT_VERIFY' as const;

  constructor(private readonly config: AppConfigService) {}

  createCheckout(request: PaymentCheckoutRequest): Promise<PaymentCheckoutResult> {
    const providerReference = `mock-ir-${request.paymentId}`;
    return Promise.resolve({
      providerReference,
      redirectUrl: `https://sandbox.wearehere.local/payments/ir/redirect?authority=${providerReference}`,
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
      providerRefundId: `mock-ir-refund-${request.idempotencyKey}-${randomUUID()}`,
    });
  }
}
