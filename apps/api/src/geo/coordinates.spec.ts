import { BadRequestException } from '@nestjs/common';
import {
  assertCoordinates,
  assertIanaTimezone,
  assertLatitude,
  assertLongitude,
  haversineDistanceMeters,
} from './coordinates.js';

describe('coordinate and timezone validation', () => {
  it('accepts valid WGS84 coordinates and IANA timezones', () => {
    expect(() => assertCoordinates(35.6892, 51.389)).not.toThrow();
    expect(assertIanaTimezone('Asia/Tehran')).toBe('Asia/Tehran');
    expect(assertIanaTimezone('UTC')).toBe('UTC');
    expect(assertIanaTimezone('America/New_York')).toBe('America/New_York');
  });

  it('rejects out-of-range coordinates', () => {
    expect(() => assertLatitude(90.1)).toThrow(BadRequestException);
    expect(() => assertLatitude(-90.1)).toThrow(BadRequestException);
    expect(() => assertLongitude(180.1)).toThrow(BadRequestException);
    expect(() => assertLongitude(-180.1)).toThrow(BadRequestException);
  });

  it('computes a short Haversine distance in meters', () => {
    const nearby = haversineDistanceMeters(35.6892, 51.389, 35.6893, 51.389);
    expect(nearby).toBeGreaterThan(5);
    expect(nearby).toBeLessThan(20);
    expect(haversineDistanceMeters(35.6892, 51.389, 35.6892, 51.389)).toBe(0);
  });

  it('rejects invalid timezone identifiers', () => {
    expect(() => assertIanaTimezone('Tehran')).toThrow(BadRequestException);
    expect(() => assertIanaTimezone('GMT+3.5')).toThrow(BadRequestException);
    expect(() => assertIanaTimezone('Not/A_Zone')).toThrow(BadRequestException);
  });
});
