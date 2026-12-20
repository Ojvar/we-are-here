import type { MarketRegion } from '@wearehere/contracts';
import type { PaymentProviderCode } from '../generated/prisma/client.js';

export type PaymentPattern = 'REDIRECT_VERIFY' | 'WEBHOOK_CHECKOUT';

export interface PaymentCheckoutRequest {
  paymentId: string;
  amountMinorUnits: bigint;
  currency: string;
  idempotencyKey: string;
  description: string;
}

export interface PaymentCheckoutResult {
  providerReference: string;
  redirectUrl: string;
}

export interface PaymentCallbackPayload {
  providerReference: string;
  providerTransactionId: string;
  amountMinorUnits: string;
  currency: string;
  status: 'SUCCEEDED' | 'FAILED';
  signature: string;
}

export interface VerifiedPaymentCallback {
  providerReference: string;
  providerTransactionId: string;
  amountMinorUnits: bigint;
  currency: string;
  status: 'SUCCEEDED' | 'FAILED';
}

export interface PaymentRefundRequest {
  providerReference: string;
  amountMinorUnits: bigint;
  currency: string;
  idempotencyKey: string;
}

export interface PaymentRefundResult {
  providerRefundId: string;
}

/**
 * Replaceable payment boundary. Iran adapters use redirect/verify.
 * International adapters use checkout plus signed webhooks.
 * Phase 3 binds documented sandbox mocks only.
 */
export interface PaymentProvider {
  readonly code: PaymentProviderCode;
  readonly market: MarketRegion;
  readonly pattern: PaymentPattern;
  createCheckout(request: PaymentCheckoutRequest): Promise<PaymentCheckoutResult>;
  verifyCallback(payload: PaymentCallbackPayload): VerifiedPaymentCallback;
  signCallback(payload: Omit<PaymentCallbackPayload, 'signature'>): string;
  refund(request: PaymentRefundRequest): Promise<PaymentRefundResult>;
}
