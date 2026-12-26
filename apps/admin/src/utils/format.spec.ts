import { describe, expect, it } from 'vitest';
import { displayValue, formatMoney, relationFromRecord, shortenId } from './format';

describe('admin formatters', () => {
  it('formats money from minor units and never dumps objects', () => {
    expect(formatMoney('45000000', 'IRR', 'en')).toContain('45');
    expect(displayValue({ name: 'Caspian Trails' }, 'en', false)).toBe('JSON');
    expect(displayValue([{ id: '1' }], 'en', false)).toBe('1 items');
    expect(shortenId('06421c37-b7b8-44be-91e7-4614fdaf4264')).toBe('06421c37…');
  });

  it('reads relation labels from the API payload', () => {
    expect(
      relationFromRecord(
        {
          userId: 'user-1',
          relations: {
            userId: {
              resource: 'users',
              id: 'user-1',
              label: 'Ada Lovelace',
              subtitle: 'ada@example.com',
            },
          },
        },
        'userId',
      ),
    ).toEqual({
      resource: 'users',
      id: 'user-1',
      label: 'Ada Lovelace',
      subtitle: 'ada@example.com',
    });
  });
});
