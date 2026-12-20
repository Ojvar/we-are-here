import { Injectable } from '@nestjs/common';
import { assertCoordinates } from '../geo/coordinates.js';
import { MapProviderRegistry } from '../integrations/map-provider.registry.js';
import type { GeocodeQueryDto, ReverseGeocodeQueryDto } from './dto/geocode-query.dto.js';

@Injectable()
export class MapsService {
  constructor(private readonly maps: MapProviderRegistry) {}

  async geocode(query: GeocodeQueryDto) {
    const market = query.market ?? 'IR';
    const adapter = this.maps.get(market);
    const results = await adapter.geocode({ market, query: query.query });
    return {
      market,
      providerCode: adapter.providerCode,
      results,
    };
  }

  async reverseGeocode(query: ReverseGeocodeQueryDto) {
    assertCoordinates(query.latitude, query.longitude);
    const market = query.market ?? 'IR';
    const adapter = this.maps.get(market);
    const result = await adapter.reverseGeocode({
      market,
      latitude: query.latitude,
      longitude: query.longitude,
    });
    return {
      market,
      providerCode: adapter.providerCode,
      result,
    };
  }
}
