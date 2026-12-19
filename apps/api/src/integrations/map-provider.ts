import type { MarketRegion } from '@wearehere/contracts';

export interface GeocodeQuery {
  market: MarketRegion;
  query: string;
}

export interface GeocodeResult {
  label: string;
  latitude: number;
  longitude: number;
}

/**
 * Map data, geocoding, and routing boundary. MapLibre is a renderer only.
 * Iran and international markets may bind different geodata providers later.
 */
export interface MapProvider {
  readonly market: MarketRegion;
  geocode(query: GeocodeQuery): Promise<GeocodeResult[]>;
}
