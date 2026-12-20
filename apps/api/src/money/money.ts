const MINOR_UNITS_PATTERN = /^(0|[1-9][0-9]*)$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

export function parseMinorUnits(value: string | bigint): bigint {
  if (typeof value === 'bigint') {
    if (value < 0n) {
      throw new MoneyError('Money amounts cannot be negative');
    }
    return value;
  }

  if (!MINOR_UNITS_PATTERN.test(value)) {
    throw new MoneyError('Money amounts must be integer minor units encoded as a decimal string');
  }

  return BigInt(value);
}

export function parsePositiveMinorUnits(value: string | bigint): bigint {
  const amount = parseMinorUnits(value);
  if (amount <= 0n) {
    throw new MoneyError('Money amounts must be greater than zero');
  }
  return amount;
}

export function serializeMinorUnits(value: bigint): string {
  return value.toString(10);
}

export function assertCurrency(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!CURRENCY_PATTERN.test(normalized)) {
    throw new MoneyError('Currency must be a 3-letter ISO 4217 code');
  }
  return normalized;
}

export function addMinorUnits(left: bigint, right: bigint): bigint {
  return left + right;
}

export function subtractMinorUnits(left: bigint, right: bigint): bigint {
  if (right > left) {
    throw new MoneyError('Insufficient minor units for subtraction');
  }
  return left - right;
}

export function applyBasisPoints(amount: bigint, percentBps: number): bigint {
  if (!Number.isInteger(percentBps) || percentBps < 0 || percentBps > 10000) {
    throw new MoneyError('Commission basis points must be an integer between 0 and 10000');
  }
  return (amount * BigInt(percentBps)) / 10000n;
}

export function commissionSplit(
  grossMinorUnits: bigint,
  percentBps: number,
  fixedFeeMinorUnits: bigint,
): { commissionMinorUnits: bigint; netMinorUnits: bigint } {
  if (grossMinorUnits <= 0n) {
    throw new MoneyError('Gross amount must be greater than zero');
  }
  if (fixedFeeMinorUnits < 0n) {
    throw new MoneyError('Fixed fee cannot be negative');
  }

  const percentCommission = applyBasisPoints(grossMinorUnits, percentBps);
  const commissionMinorUnits = percentCommission + fixedFeeMinorUnits;
  if (commissionMinorUnits > grossMinorUnits) {
    throw new MoneyError('Commission cannot exceed the gross amount');
  }

  return {
    commissionMinorUnits,
    netMinorUnits: grossMinorUnits - commissionMinorUnits,
  };
}

export function assertBalancedJournal(
  entries: Array<{ direction: 'DEBIT' | 'CREDIT'; amountMinorUnits: bigint; currency: string }>,
): void {
  if (entries.length < 2) {
    throw new MoneyError('A ledger journal requires at least two entries');
  }

  const totals = new Map<string, { debit: bigint; credit: bigint }>();
  for (const entry of entries) {
    if (entry.amountMinorUnits <= 0n) {
      throw new MoneyError('Ledger amounts must be greater than zero');
    }
    const currency = assertCurrency(entry.currency);
    const current = totals.get(currency) ?? { debit: 0n, credit: 0n };
    if (entry.direction === 'DEBIT') {
      current.debit += entry.amountMinorUnits;
    } else {
      current.credit += entry.amountMinorUnits;
    }
    totals.set(currency, current);
  }

  for (const [currency, total] of totals) {
    if (total.debit !== total.credit) {
      throw new MoneyError(`Ledger journal is unbalanced for ${currency}`);
    }
  }
}
