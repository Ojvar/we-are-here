export interface RelationRef {
  resource: string;
  id: string;
  label: string;
  subtitle?: string;
  verified?: boolean;
  missing?: boolean;
}

export function formatDateTime(value: unknown, locale: string, jalali: boolean): string {
  if (typeof value !== 'string' || value.length === 0) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const resolvedLocale =
    jalali && locale === 'fa'
      ? 'fa-IR-u-ca-persian'
      : locale === 'fa'
        ? 'fa-IR'
        : locale === 'ar'
          ? 'ar'
          : 'en-GB';
  return new Intl.DateTimeFormat(resolvedLocale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatMoney(minorUnits: unknown, currency: unknown, locale: string): string {
  const amount =
    typeof minorUnits === 'string' || typeof minorUnits === 'number' ? Number(minorUnits) : NaN;
  if (!Number.isFinite(amount)) {
    return '—';
  }
  const code = typeof currency === 'string' && currency.length === 3 ? currency : 'USD';
  const fraction = code === 'IRR' || code === 'JPY' ? 0 : 2;
  const major = amount / 10 ** fraction;
  const resolved = locale === 'fa' ? 'fa-IR' : locale === 'ar' ? 'ar' : 'en-GB';
  try {
    return new Intl.NumberFormat(resolved, { style: 'currency', currency: code }).format(major);
  } catch {
    return `${major.toFixed(fraction)} ${code}`;
  }
}

export function shortenId(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    return '—';
  }
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value);
}

export function relationFromRecord(
  record: Record<string, unknown>,
  field: string,
): RelationRef | undefined {
  const relations = record.relations;
  if (!relations || typeof relations !== 'object' || Array.isArray(relations)) {
    return undefined;
  }
  const linked = (relations as Record<string, unknown>)[field];
  if (!linked || typeof linked !== 'object' || Array.isArray(linked)) {
    return undefined;
  }
  const ref = linked as Record<string, unknown>;
  if (
    typeof ref.resource !== 'string' ||
    typeof ref.id !== 'string' ||
    typeof ref.label !== 'string'
  ) {
    return undefined;
  }
  return {
    resource: ref.resource,
    id: ref.id,
    label: ref.label,
    ...(typeof ref.subtitle === 'string' ? { subtitle: ref.subtitle } : {}),
    ...(ref.verified === true ? { verified: true } : {}),
    ...(ref.missing === true ? { missing: true } : {}),
  };
}

export function displayValue(value: unknown, locale: string, jalali: boolean): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? '✓' : '—';
  }
  if (isIsoDate(value)) {
    return formatDateTime(value, locale, jalali);
  }
  if (Array.isArray(value)) {
    if (value.every((entry) => typeof entry === 'string' || typeof entry === 'number')) {
      return value.join(', ');
    }
    return `${value.length} items`;
  }
  if (typeof value === 'object') {
    return 'JSON';
  }
  return String(value);
}

export function looksLikeJson(value: unknown): boolean {
  return Boolean(value) && typeof value === 'object';
}
