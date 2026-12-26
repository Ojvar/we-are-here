const SECRET_FIELDS = new Set([
  'passwordHash',
  'refreshTokenHash',
  'codeHash',
  'meetingPoint',
  'location',
]);

export type AdminJson =
  string | number | boolean | null | AdminJson[] | { [key: string]: AdminJson };

export function serializeAdminValue(value: unknown): AdminJson {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'bigint') {
    return value.toString(10);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((entry) => serializeAdminValue(entry));
  }
  if (typeof value === 'object') {
    if (isDecimalLike(value)) {
      return value.toString();
    }
    const record = value as Record<string, unknown>;
    const output: { [key: string]: AdminJson } = {};
    for (const [key, entry] of Object.entries(record)) {
      if (SECRET_FIELDS.has(key)) {
        continue;
      }
      output[key] = serializeAdminValue(entry);
    }
    return output;
  }
  return String(value);
}

export function serializeAdminRecord(value: unknown): { [key: string]: AdminJson } {
  const serialized = serializeAdminValue(value);
  if (serialized && typeof serialized === 'object' && !Array.isArray(serialized)) {
    return serialized;
  }
  return { value: serialized };
}

function isDecimalLike(value: object): value is { toString(): string } {
  return (
    'd' in value &&
    'e' in value &&
    's' in value &&
    typeof (value as { toString?: unknown }).toString === 'function'
  );
}

export function csvEscape(value: AdminJson): string {
  if (value === null) {
    return '';
  }
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}
