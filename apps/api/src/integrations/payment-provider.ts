import type { MarketRegion } from '@wearehere/contracts';

export interface PaymentCheckoutRequest {
  market: MarketRegion;
  amountMinorUnits: number;
  currency: string;
  idempotencyKey: string;
}

export interface PaymentCheckoutResult {
  providerReference: string;
  redirectUrl: string;
}

/**
 * Replaceable payment boundary. Iran and international markets will bind
 * different adapters in Phase 3. No provider SDK is wired in Phase 1.
 */
export interface PaymentProvider {
  readonly market: MarketRegion;
  createCheckout(request: PaymentCheckoutRequest): Promise<PaymentCheckoutResult>;
}
