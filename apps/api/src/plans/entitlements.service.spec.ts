import { EntitlementsService } from './entitlements.service.js';
import type { PrismaService } from '../database/prisma.service.js';

describe('EntitlementsService', () => {
  it('reads integer limits from stored plan features rather than plan names', async () => {
    const prisma = {
      subscription: {
        findFirst: async () => ({
          id: 'sub-1',
          plan: {
            id: 'plan-1',
            code: 'custom-enterprise',
            features: [
              {
                featureKey: 'max_active_tours',
                valueType: 'INTEGER',
                booleanValue: null,
                integerValue: 17n,
                stringValue: null,
              },
              {
                featureKey: 'live_location_enabled',
                valueType: 'BOOLEAN',
                booleanValue: true,
                integerValue: null,
                stringValue: null,
              },
            ],
          },
        }),
      },
    } as unknown as PrismaService;

    const service = new EntitlementsService(prisma);
    const snapshot = await service.forLeader('user-1');

    expect(snapshot.planCode).toBe('custom-enterprise');
    expect(service.getInteger(snapshot, 'max_active_tours')).toBe(17n);
    expect(service.getBoolean(snapshot, 'live_location_enabled')).toBe(true);
    expect(service.getInteger(snapshot, 'unknown_limit')).toBeNull();
  });
});
