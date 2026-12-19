export const MARKET_REGIONS = ['IR', 'INTL'] as const;

export type MarketRegion = (typeof MARKET_REGIONS)[number];

export type MarketSelection = MarketRegion | 'BOTH';

export const ADAPTER_KINDS = ['payments', 'maps', 'sms', 'storage', 'livekit'] as const;

export type AdapterKind = (typeof ADAPTER_KINDS)[number];
