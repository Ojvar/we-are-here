import type { MarketRegion } from '@wearehere/contracts';

export interface GeocodeQuery {
  market: MarketRegion;
  query: string;
}

export interface ReverseGeocodeQuery {
  market: MarketRegion;
  latitude: number;
  longitude: number;
}

export interface GeocodeResult {
  label: string;
  latitude: number;
  longitude: number;
  providerCode: string;
}

export interface RouteQuery {
  market: MarketRegion;
  stops: Array<{ latitude: number; longitude: number }>;
}

export interface RouteResult {
  distanceMeters: number;
  durationSeconds: number;
  providerCode: string;
}

/**
 * Map data, geocoding, and routing boundary. MapLibre is a renderer only.
 * Iran adapters may later bind Neshan or Balad. International adapters may
 * later bind Mapbox, OpenStreetMap, or Google. Phase 4 binds sandbox mocks only.
 */
export interface MapProvider {
  readonly market: MarketRegion;
  readonly providerCode: string;
  geocode(query: GeocodeQuery): Promise<GeocodeResult[]>;
  reverseGeocode(query: ReverseGeocodeQuery): Promise<GeocodeResult | null>;
  route(query: RouteQuery): Promise<RouteResult>;
}
