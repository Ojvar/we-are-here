export const SENSITIVE_LOG_PATHS = [
  'password',
  'passwordHash',
  'temporaryPassword',
  'currentPassword',
  'newPassword',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'secret',
  'cookie',
  'code',
  '*.password',
  '*.passwordHash',
  '*.temporaryPassword',
  '*.currentPassword',
  '*.newPassword',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.authorization',
  '*.secret',
  '*.cookie',
  '*.code',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'res.headers["set-cookie"]',
  'latitude',
  'longitude',
  'accuracy',
  'accuracyMeters',
  'heading',
  'headingDegrees',
  'speed',
  'speedMps',
  'coordinates',
  '*.latitude',
  '*.longitude',
  '*.accuracy',
  '*.accuracyMeters',
  '*.heading',
  '*.headingDegrees',
  '*.speed',
  '*.speedMps',
  '*.coordinates',
] as const;

export function redactSensitive<T>(value: T): T {
  return redactValue(value) as T;
}

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => redactValue(entry));
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).map(([key, nested]) => {
      if (isSensitiveKey(key)) {
        return [key, '[Redacted]'];
      }
      return [key, redactValue(nested)];
    });
    return Object.fromEntries(entries);
  }

  return value;
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return (
    normalized.includes('password') ||
    normalized.includes('token') ||
    normalized.includes('authorization') ||
    normalized.includes('secret') ||
    normalized.includes('cookie') ||
    normalized === 'code' ||
    normalized.endsWith('codehash') ||
    normalized === 'latitude' ||
    normalized === 'longitude' ||
    normalized === 'coordinates' ||
    normalized === 'accuracy' ||
    normalized === 'accuracymeters' ||
    normalized === 'heading' ||
    normalized === 'headingdegrees' ||
    normalized === 'speed' ||
    normalized === 'speedmps'
  );
}
