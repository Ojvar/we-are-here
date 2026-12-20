import { BadRequestException } from '@nestjs/common';

const IANA_TIMEZONE_PATTERN = /^[A-Za-z0-9_+\-/]+$/;

export function assertLatitude(latitude: number): number {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new BadRequestException('Latitude must be between -90 and 90');
  }
  return latitude;
}

export function assertLongitude(longitude: number): number {
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new BadRequestException('Longitude must be between -180 and 180');
  }
  return longitude;
}

export function assertCoordinates(latitude: number, longitude: number): void {
  assertLatitude(latitude);
  assertLongitude(longitude);
}

export function assertIanaTimezone(timezone: string): string {
  const value = timezone.trim();
  if (!IANA_TIMEZONE_PATTERN.test(value)) {
    throw new BadRequestException('Timezone must be a valid IANA identifier');
  }

  try {
    Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
  } catch {
    throw new BadRequestException('Timezone must be a valid IANA identifier');
  }

  const supported =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : null;
  if (supported && !supported.includes(value) && value !== 'UTC') {
    throw new BadRequestException('Timezone must be a valid IANA identifier');
  }

  return value;
}

export function decimalToNumber(value: { toString(): string } | number): number {
  return typeof value === 'number' ? value : Number(value.toString());
}

const EARTH_RADIUS_METERS = 6_371_000;

export function haversineDistanceMeters(
  fromLatitude: number,
  fromLongitude: number,
  toLatitude: number,
  toLongitude: number,
): number {
  const fromLatRad = toRadians(fromLatitude);
  const toLatRad = toRadians(toLatitude);
  const deltaLat = toRadians(toLatitude - fromLatitude);
  const deltaLng = toRadians(toLongitude - fromLongitude);
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(fromLatRad) * Math.cos(toLatRad) * Math.sin(deltaLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(haversine)));
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}
