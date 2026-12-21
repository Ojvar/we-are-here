import 'reflect-metadata';

process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';
process.env.PORT = process.env.PORT ?? '3000';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://wearehere:wearehere_dev_password@localhost:5432/wearehere?schema=public';
process.env.REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? 'http://localhost:5173';
process.env.SWAGGER_ENABLED = process.env.SWAGGER_ENABLED ?? 'true';
process.env.APP_MARKET = process.env.APP_MARKET ?? 'BOTH';
process.env.SHUTDOWN_TIMEOUT_MS = process.env.SHUTDOWN_TIMEOUT_MS ?? '10000';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'test-jwt-access-secret-value-32chars';
process.env.JWT_ACCESS_TTL_SECONDS = process.env.JWT_ACCESS_TTL_SECONDS ?? '900';
process.env.JWT_REFRESH_TTL_SECONDS = process.env.JWT_REFRESH_TTL_SECONDS ?? '2592000';
process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS = process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS ?? '900';
process.env.AUTH_RATE_LIMIT_MAX_ATTEMPTS = process.env.AUTH_RATE_LIMIT_MAX_ATTEMPTS ?? '100';
process.env.VERIFICATION_CODE_TTL_SECONDS = process.env.VERIFICATION_CODE_TTL_SECONDS ?? '600';
process.env.VERIFICATION_PROVIDER = process.env.VERIFICATION_PROVIDER ?? 'mock';
process.env.VERIFICATION_MOCK_OUTBOX_ENABLED =
  process.env.VERIFICATION_MOCK_OUTBOX_ENABLED ?? 'true';
process.env.PAYMENT_PROVIDER = process.env.PAYMENT_PROVIDER ?? 'mock';
process.env.PAYMENT_MOCK_CALLBACK_SECRET =
  process.env.PAYMENT_MOCK_CALLBACK_SECRET ?? 'test-payment-callback-secret-value-32';
process.env.PAYOUT_HOLD_SECONDS = process.env.PAYOUT_HOLD_SECONDS ?? '0';
process.env.PAYOUT_MIN_AMOUNT_MINOR = process.env.PAYOUT_MIN_AMOUNT_MINOR ?? '1';
process.env.MAP_PROVIDER = process.env.MAP_PROVIDER ?? 'mock';
process.env.LOCATION_TRACKING_PRE_START_GRACE_SECONDS =
  process.env.LOCATION_TRACKING_PRE_START_GRACE_SECONDS ?? '0';
process.env.LOCATION_TRACKING_POST_END_GRACE_SECONDS =
  process.env.LOCATION_TRACKING_POST_END_GRACE_SECONDS ?? '0';
process.env.LOCATION_HISTORY_RETENTION_DAYS = process.env.LOCATION_HISTORY_RETENTION_DAYS ?? '7';
process.env.LOCATION_ALERT_COOLDOWN_SECONDS = process.env.LOCATION_ALERT_COOLDOWN_SECONDS ?? '300';
process.env.LOCATION_STALE_SIGNAL_SECONDS = process.env.LOCATION_STALE_SIGNAL_SECONDS ?? '180';
process.env.LOCATION_DEFAULT_CHECKPOINT_RADIUS_METERS =
  process.env.LOCATION_DEFAULT_CHECKPOINT_RADIUS_METERS ?? '50';
process.env.RTC_PROVIDER = process.env.RTC_PROVIDER ?? 'livekit';
process.env.LIVEKIT_URL = process.env.LIVEKIT_URL ?? 'wss://livekit.test.local';
process.env.LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY ?? 'test-livekit-api-key';
process.env.LIVEKIT_API_SECRET =
  process.env.LIVEKIT_API_SECRET ?? 'test-livekit-api-secret-value-32';
process.env.LIVEKIT_TOKEN_TTL_SECONDS = process.env.LIVEKIT_TOKEN_TTL_SECONDS ?? '600';
process.env.PTT_FLOOR_TTL_SECONDS = process.env.PTT_FLOOR_TTL_SECONDS ?? '30';
process.env.CHAT_MESSAGE_MAX_LENGTH = process.env.CHAT_MESSAGE_MAX_LENGTH ?? '4000';
process.env.CHAT_ATTACHMENT_MAX_BYTES = process.env.CHAT_ATTACHMENT_MAX_BYTES ?? '10485760';
process.env.STORAGE_PROVIDER = process.env.STORAGE_PROVIDER ?? 'mock';
process.env.STORAGE_MOCK_SIGNING_SECRET =
  process.env.STORAGE_MOCK_SIGNING_SECRET ?? 'test-storage-mock-signing-secret-32';
process.env.STORAGE_SIGNED_URL_TTL_SECONDS = process.env.STORAGE_SIGNED_URL_TTL_SECONDS ?? '120';
process.env.STORAGE_PUBLIC_BASE_URL =
  process.env.STORAGE_PUBLIC_BASE_URL ?? 'http://localhost:3000';
process.env.MEDIA_MAX_BYTES = process.env.MEDIA_MAX_BYTES ?? '10485760';
