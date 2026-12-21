import { redactSensitive } from './redact.js';

describe('redactSensitive', () => {
  it('redacts nested sensitive fields without mutating the original object', () => {
    const original = {
      user: 'traveler',
      password: 'plain-text',
      nested: {
        token: 'abc',
        authorization: 'Bearer xyz',
        cookie: 'sid=1',
        secret: 'hidden',
      },
    };

    const redacted = redactSensitive(original);

    expect(redacted).toEqual({
      user: 'traveler',
      password: '[Redacted]',
      nested: {
        token: '[Redacted]',
        authorization: '[Redacted]',
        cookie: '[Redacted]',
        secret: '[Redacted]',
      },
    });
    expect(original.password).toBe('plain-text');
  });

  it('redacts live location coordinates', () => {
    const redacted = redactSensitive({
      userId: 'user-1',
      latitude: 35.6892,
      longitude: 51.389,
      nested: { accuracyMeters: 8 },
    });
    expect(redacted).toEqual({
      userId: 'user-1',
      latitude: '[Redacted]',
      longitude: '[Redacted]',
      nested: { accuracyMeters: '[Redacted]' },
    });
  });
});
