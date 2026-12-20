import { Injectable } from '@nestjs/common';
import { assertCoordinates } from '../geo/coordinates.js';
import type {
  GeocodeQuery,
  GeocodeResult,
  MapProvider,
  ReverseGeocodeQuery,
  RouteQuery,
  RouteResult,
} from './map-provider.js';
import { sandboxRoute } from './mock-iran-map.adapter.js';

const INTL_SANDBOX_PLACES: GeocodeResult[] = [
  {
    label: 'Eiffel Tower, Paris',
    latitude: 48.8584,
    longitude: 2.2945,
    providerCode: 'MOCK_OSM',
  },
  {
    label: 'Central Park, New York',
    latitude: 40.7829,
    longitude: -73.9654,
    providerCode: 'MOCK_OSM',
  },
];

/**
 * Sandbox stand-in for international geodata providers such as Mapbox,
 * OpenStreetMap, or Google. This is not a live provider integration.
 */
@Injectable()
export class MockIntlMapAdapter implements MapProvider {
  readonly market = 'INTL' as const;
  readonly providerCode = 'MOCK_OSM';

  geocode(query: GeocodeQuery): Promise<GeocodeResult[]> {
    const needle = query.query.trim().toLowerCase();
    const matches = INTL_SANDBOX_PLACES.filter((place) =>
      place.label.toLowerCase().includes(needle),
    );
    return Promise.resolve(matches.length > 0 ? matches : INTL_SANDBOX_PLACES.slice(0, 1));
  }

  async reverseGeocode(query: ReverseGeocodeQuery): Promise<GeocodeResult | null> {
    assertCoordinates(query.latitude, query.longitude);
    return Promise.resolve({
      label: `International sandbox location ${query.latitude.toFixed(4)},${query.longitude.toFixed(4)}`,
      latitude: query.latitude,
      longitude: query.longitude,
      providerCode: this.providerCode,
    });
  }

  route(query: RouteQuery): Promise<RouteResult> {
    return Promise.resolve(sandboxRoute(query, this.providerCode));
  }
}
