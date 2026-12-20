import {
  addMinorUnits,
  applyBasisPoints,
  assertBalancedJournal,
  commissionSplit,
  MoneyError,
  parseMinorUnits,
  parsePositiveMinorUnits,
  serializeMinorUnits,
  subtractMinorUnits,
} from './money.js';

describe('money', () => {
  it('parses and serializes integer minor units without floating point', () => {
    expect(parseMinorUnits('1999')).toBe(1999n);
    expect(serializeMinorUnits(1999n)).toBe('1999');
    expect(parsePositiveMinorUnits('1')).toBe(1n);
  });

  it('rejects fractional, signed, and empty money strings', () => {
    expect(() => parseMinorUnits('19.99')).toThrow(MoneyError);
    expect(() => parseMinorUnits('-1')).toThrow(MoneyError);
    expect(() => parseMinorUnits('01')).toThrow(MoneyError);
    expect(() => parsePositiveMinorUnits('0')).toThrow(MoneyError);
  });

  it('adds and subtracts using bigint arithmetic only', () => {
    expect(addMinorUnits(10n, 15n)).toBe(25n);
    expect(subtractMinorUnits(25n, 10n)).toBe(15n);
    expect(() => subtractMinorUnits(5n, 6n)).toThrow(MoneyError);
  });

  it('computes commission with integer basis points and preserves gross = commission + net', () => {
    expect(applyBasisPoints(10000n, 1250)).toBe(1250n);
    const split = commissionSplit(10000n, 1250, 50n);
    expect(split.commissionMinorUnits).toBe(1300n);
    expect(split.netMinorUnits).toBe(8700n);
    expect(split.commissionMinorUnits + split.netMinorUnits).toBe(10000n);
  });

  it('enforces debit equals credit per currency', () => {
    expect(() =>
      assertBalancedJournal([
        { direction: 'DEBIT', amountMinorUnits: 500n, currency: 'IRR' },
        { direction: 'CREDIT', amountMinorUnits: 500n, currency: 'IRR' },
      ]),
    ).not.toThrow();

    expect(() =>
      assertBalancedJournal([
        { direction: 'DEBIT', amountMinorUnits: 500n, currency: 'IRR' },
        { direction: 'CREDIT', amountMinorUnits: 400n, currency: 'IRR' },
      ]),
    ).toThrow(/unbalanced/);
  });
});
