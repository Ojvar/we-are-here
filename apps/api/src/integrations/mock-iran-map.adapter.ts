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

const IRAN_SANDBOX_PLACES: GeocodeResult[] = [
  {
    label: 'Azadi Tower, Tehran',
    latitude: 35.6997,
    longitude: 51.338,
    providerCode: 'MOCK_NESHAN',
  },
  {
    label: 'Naqsh-e Jahan Square, Isfahan',
    latitude: 32.6577,
    longitude: 51.6776,
    providerCode: 'MOCK_NESHAN',
  },
];

/**
 * Sandbox stand-in for Iran geodata providers such as Neshan or Balad.
 * This is not a live Neshan or Balad integration and uses no credentials.
 */
@Injectable()
export class MockIranMapAdapter implements MapProvider {
  readonly market = 'IR' as const;
  readonly providerCode = 'MOCK_NESHAN';

  geocode(query: GeocodeQuery): Promise<GeocodeResult[]> {
    const needle = query.query.trim().toLowerCase();
    const matches = IRAN_SANDBOX_PLACES.filter((place) =>
      place.label.toLowerCase().includes(needle),
    );
    return Promise.resolve(matches.length > 0 ? matches : IRAN_SANDBOX_PLACES.slice(0, 1));
  }

  async reverseGeocode(query: ReverseGeocodeQuery): Promise<GeocodeResult | null> {
    assertCoordinates(query.latitude, query.longitude);
    return Promise.resolve({
      label: `Iran sandbox location ${query.latitude.toFixed(4)},${query.longitude.toFixed(4)}`,
      latitude: query.latitude,
      longitude: query.longitude,
      providerCode: this.providerCode,
    });
  }

  route(query: RouteQuery): Promise<RouteResult> {
    return Promise.resolve(sandboxRoute(query, this.providerCode));
  }
}

export function sandboxRoute(query: RouteQuery, providerCode: string): RouteResult {
  if (query.stops.length < 2) {
    return { distanceMeters: 0, durationSeconds: 0, providerCode };
  }

  let distanceMeters = 0;
  for (let index = 1; index < query.stops.length; index += 1) {
    const previous = query.stops[index - 1];
    const current = query.stops[index];
    if (!previous || !current) {
      continue;
    }
    assertCoordinates(previous.latitude, previous.longitude);
    assertCoordinates(current.latitude, current.longitude);
    distanceMeters += haversineMeters(previous, current);
  }

  return {
    distanceMeters: Math.round(distanceMeters),
    durationSeconds: Math.round(distanceMeters / 1.3),
    providerCode,
  };
}

function haversineMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number {
  const earthRadius = 6371000;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLng = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}
