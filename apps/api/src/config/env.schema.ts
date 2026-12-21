import { z } from 'zod';

const booleanFromString = z.union([z.boolean(), z.string()]).transform((value, ctx) => {
  if (typeof value === 'boolean') {
    return value;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }

  ctx.addIssue({
    code: 'custom',
    message: 'Expected a boolean value (true/false)',
  });
  return z.NEVER;
});

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string',
    ),
  REDIS_URL: z
    .string()
    .min(1, 'REDIS_URL is required')
    .refine(
      (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
      'REDIS_URL must be a Redis connection string',
    ),
  CORS_ORIGINS: z.string().min(1, 'CORS_ORIGINS is required'),
  SWAGGER_ENABLED: booleanFromString.default(true),
  APP_MARKET: z.enum(['IR', 'INTL', 'BOTH']).default('BOTH'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(10000),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().min(3600).max(7776000).default(2592000),
  AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(30).max(3600).default(900),
  AUTH_RATE_LIMIT_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(100).default(10),
  VERIFICATION_CODE_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  VERIFICATION_PROVIDER: z.enum(['mock']).default('mock'),
  VERIFICATION_MOCK_OUTBOX_ENABLED: booleanFromString.default(false),
  PAYMENT_PROVIDER: z.enum(['mock']).default('mock'),
  PAYMENT_MOCK_CALLBACK_SECRET: z
    .string()
    .min(32, 'PAYMENT_MOCK_CALLBACK_SECRET must be at least 32 characters'),
  PAYOUT_HOLD_SECONDS: z.coerce.number().int().min(0).max(2592000).default(259200),
  PAYOUT_MIN_AMOUNT_MINOR: z.coerce.number().int().min(1).max(1_000_000_000).default(1),
  MAP_PROVIDER: z.enum(['mock']).default('mock'),
  LOCATION_TRACKING_PRE_START_GRACE_SECONDS: z.coerce.number().int().min(0).max(86400).default(0),
  LOCATION_TRACKING_POST_END_GRACE_SECONDS: z.coerce.number().int().min(0).max(86400).default(0),
  LOCATION_HISTORY_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(7),
  LOCATION_HISTORY_RETENTION_HOURS: z.coerce.number().int().min(1).max(87600).optional(),
  LOCATION_ALERT_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(86400).default(300),
  LOCATION_STALE_SIGNAL_SECONDS: z.coerce.number().int().min(30).max(86400).default(180),
  LOCATION_DEFAULT_CHECKPOINT_RADIUS_METERS: z.coerce.number().int().min(5).max(5000).default(50),
  RTC_PROVIDER: z.enum(['mock', 'livekit']).default('mock'),
  LIVEKIT_URL: z.string().optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),
  LIVEKIT_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(600),
  PTT_FLOOR_TTL_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
  CHAT_MESSAGE_MAX_LENGTH: z.coerce.number().int().min(1).max(8000).default(4000),
  CHAT_ATTACHMENT_MAX_BYTES: z.coerce.number().int().min(1).max(52_428_800).default(10_485_760),
  TURN_URLS: z.string().optional(),
  STORAGE_PROVIDER: z.enum(['mock', 's3']).default('mock'),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_REGION: z.string().default('us-east-1'),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_ACCESS_KEY: z.string().optional(),
  STORAGE_SECRET_KEY: z.string().optional(),
  STORAGE_FORCE_PATH_STYLE: booleanFromString.default(true),
  STORAGE_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(120),
  STORAGE_PUBLIC_BASE_URL: z.string().default('http://localhost:3000'),
  STORAGE_MOCK_SIGNING_SECRET: z
    .string()
    .min(32, 'STORAGE_MOCK_SIGNING_SECRET must be at least 32 characters')
    .default('dev-storage-mock-signing-secret-32ch'),
  MEDIA_MAX_BYTES: z.coerce.number().int().min(1).max(52_428_800).default(10_485_760),
  MINIO_ENDPOINT: z.string().optional(),
  MINIO_ACCESS_KEY: z.string().optional(),
  MINIO_SECRET_KEY: z.string().optional(),
  MINIO_BUCKET: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, unknown>): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  if (result.data.NODE_ENV === 'production' && result.data.VERIFICATION_MOCK_OUTBOX_ENABLED) {
    throw new Error(
      'Invalid environment configuration: VERIFICATION_MOCK_OUTBOX_ENABLED cannot be true in production',
    );
  }

  if (result.data.NODE_ENV === 'production' && result.data.PAYMENT_PROVIDER === 'mock') {
    throw new Error(
      'Invalid environment configuration: PAYMENT_PROVIDER=mock is a sandbox adapter and cannot be used in production',
    );
  }

  if (result.data.NODE_ENV === 'production' && result.data.MAP_PROVIDER === 'mock') {
    throw new Error(
      'Invalid environment configuration: MAP_PROVIDER=mock is a sandbox adapter and cannot be used in production',
    );
  }

  const livekitConfigured = Boolean(
    result.data.LIVEKIT_URL && result.data.LIVEKIT_API_KEY && result.data.LIVEKIT_API_SECRET,
  );

  if (result.data.RTC_PROVIDER === 'livekit' && !livekitConfigured) {
    throw new Error(
      'Invalid environment configuration: RTC_PROVIDER=livekit requires LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET',
    );
  }

  if (result.data.NODE_ENV === 'production' && result.data.RTC_PROVIDER === 'mock') {
    throw new Error(
      'Invalid environment configuration: RTC_PROVIDER=mock is a sandbox adapter and cannot be used in production',
    );
  }

  if (result.data.NODE_ENV === 'production' && !livekitConfigured) {
    throw new Error(
      'Invalid environment configuration: production RTC requires LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET',
    );
  }

  if (result.data.NODE_ENV === 'production' && result.data.STORAGE_PROVIDER === 'mock') {
    throw new Error(
      'Invalid environment configuration: STORAGE_PROVIDER=mock is a sandbox adapter and cannot be used in production',
    );
  }

  const storageBucket = result.data.STORAGE_BUCKET ?? result.data.MINIO_BUCKET;
  const storageAccessKey = result.data.STORAGE_ACCESS_KEY ?? result.data.MINIO_ACCESS_KEY;
  const storageSecretKey = result.data.STORAGE_SECRET_KEY ?? result.data.MINIO_SECRET_KEY;
  if (result.data.STORAGE_PROVIDER === 's3') {
    if (!storageBucket || !storageAccessKey || !storageSecretKey) {
      throw new Error(
        'Invalid environment configuration: STORAGE_PROVIDER=s3 requires STORAGE_BUCKET, STORAGE_ACCESS_KEY, and STORAGE_SECRET_KEY',
      );
    }
  }

  return result.data;
}

export function parseCorsOrigins(corsOrigins: string): string[] {
  return corsOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
