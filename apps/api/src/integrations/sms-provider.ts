import type { MarketRegion } from '@wearehere/contracts';

export interface SmsMessage {
  market: MarketRegion;
  toE164: string;
  body: string;
}

/**
 * SMS delivery boundary for verification and operational messages.
 * Phase 2 will bind a sandbox or provider adapter per market.
 */
export interface SmsProvider {
  readonly market: MarketRegion;
  send(message: SmsMessage): Promise<void>;
}
