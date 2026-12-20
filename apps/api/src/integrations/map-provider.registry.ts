import { BadRequestException, Injectable } from '@nestjs/common';
import type { MarketRegion } from '@wearehere/contracts';
import type { MapProvider } from './map-provider.js';
import { MockIntlMapAdapter } from './mock-intl-map.adapter.js';
import { MockIranMapAdapter } from './mock-iran-map.adapter.js';

@Injectable()
export class MapProviderRegistry {
  constructor(
    private readonly iran: MockIranMapAdapter,
    private readonly intl: MockIntlMapAdapter,
  ) {}

  get(market: MarketRegion): MapProvider {
    if (market === 'IR') {
      return this.iran;
    }
    if (market === 'INTL') {
      return this.intl;
    }
    throw new BadRequestException('Map market must be IR or INTL');
  }
}
