import { serializeUserMe } from './user.serializer.js';

describe('serializeUserMe', () => {
  it('never includes password or token fields', () => {
    const serialized = serializeUserMe({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'traveler@example.com',
      phoneE164: null,
      status: 'ACTIVE',
      emailVerifiedAt: new Date('2026-12-19T00:00:00.000Z'),
      phoneVerifiedAt: null,
      roles: [{ role: 'TOURIST' }],
      profile: {
        displayName: 'Sara',
        givenName: null,
        familyName: null,
        locale: 'en',
        timezone: 'UTC',
        bio: null,
      },
      preferences: {
        locale: 'en',
        timezone: 'UTC',
        marketingOptIn: false,
        notifyEmail: true,
        notifySms: false,
      },
    });

    expect(JSON.stringify(serialized)).not.toMatch(/password/i);
    expect(serialized).not.toHaveProperty('passwordHash');
    expect(serialized.roles).toEqual(['TOURIST']);
  });
});
