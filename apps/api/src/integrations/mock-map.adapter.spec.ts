import { BadRequestException } from '@nestjs/common';
import { MapProviderRegistry } from './map-provider.registry.js';
import { MockIntlMapAdapter } from './mock-intl-map.adapter.js';
import { MockIranMapAdapter } from './mock-iran-map.adapter.js';

describe('map provider adapter boundary', () => {
  const registry = new MapProviderRegistry(new MockIranMapAdapter(), new MockIntlMapAdapter());

  it('binds Iran and international sandbox adapters without live credentials', async () => {
    const iran = registry.get('IR');
    const intl = registry.get('INTL');

    expect(iran.providerCode).toBe('MOCK_NESHAN');
    expect(intl.providerCode).toBe('MOCK_OSM');

    const iranResults = await iran.geocode({ market: 'IR', query: 'Azadi' });
    expect(iranResults[0]?.label).toMatch(/Azadi/);

    const intlResults = await intl.geocode({ market: 'INTL', query: 'Eiffel' });
    expect(intlResults[0]?.label).toMatch(/Eiffel/);
  });

  it('rejects reverse geocoding for invalid coordinates', async () => {
    await expect(
      registry.get('IR').reverseGeocode({ market: 'IR', latitude: 120, longitude: 51 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
