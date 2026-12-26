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

export function displayValue(value: unknown, locale: string, jalali: boolean): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? '✓' : '—';
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return formatDateTime(value, locale, jalali);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => displayValue(entry, locale, jalali)).join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}
