import { parseCorsOrigins, parseEnv } from './env.schema.js';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://USER:PASSWORD@localhost:5432/wearehere?schema=public',
  REDIS_URL: 'redis://localhost:6379',
  CORS_ORIGINS: 'http://localhost:5173, http://localhost:4173',
  SWAGGER_ENABLED: 'true',
  APP_MARKET: 'BOTH',
  SHUTDOWN_TIMEOUT_MS: '10000',
  JWT_ACCESS_SECRET: 'test-jwt-access-secret-value-32chars',
  JWT_ACCESS_TTL_SECONDS: '900',
  JWT_REFRESH_TTL_SECONDS: '2592000',
  AUTH_RATE_LIMIT_WINDOW_SECONDS: '900',
  AUTH_RATE_LIMIT_MAX_ATTEMPTS: '10',
  VERIFICATION_CODE_TTL_SECONDS: '600',
  VERIFICATION_PROVIDER: 'mock',
  VERIFICATION_MOCK_OUTBOX_ENABLED: 'true',
  PAYMENT_PROVIDER: 'mock',
  PAYMENT_MOCK_CALLBACK_SECRET: 'test-payment-callback-secret-value-32',
  PAYOUT_HOLD_SECONDS: '0',
  PAYOUT_MIN_AMOUNT_MINOR: '1',
  MAP_PROVIDER: 'mock',
  LOCATION_TRACKING_PRE_START_GRACE_SECONDS: '0',
  LOCATION_TRACKING_POST_END_GRACE_SECONDS: '0',
  LOCATION_HISTORY_RETENTION_DAYS: '7',
  LOCATION_ALERT_COOLDOWN_SECONDS: '300',
  LOCATION_STALE_SIGNAL_SECONDS: '180',
  LOCATION_DEFAULT_CHECKPOINT_RADIUS_METERS: '50',
  RTC_PROVIDER: 'mock',
};

describe('parseEnv', () => {
  it('accepts a complete valid configuration', () => {
    const parsed = parseEnv(validEnv);

    expect(parsed.PORT).toBe(3000);
    expect(parsed.SWAGGER_ENABLED).toBe(true);
    expect(parsed.APP_MARKET).toBe('BOTH');
  });

  it('fails fast when DATABASE_URL is missing', () => {
    const { DATABASE_URL: _databaseUrl, ...withoutDatabase } = validEnv;

    expect(() => parseEnv(withoutDatabase)).toThrow(/DATABASE_URL/);
  });

  it('fails fast when REDIS_URL is not a Redis URL', () => {
    expect(() => parseEnv({ ...validEnv, REDIS_URL: 'http://localhost:6379' })).toThrow(
      /REDIS_URL/,
    );
  });

  it('rejects an unknown market selection', () => {
    expect(() => parseEnv({ ...validEnv, APP_MARKET: 'MARS' })).toThrow(/APP_MARKET/);
  });

  it('fails fast when JWT_ACCESS_SECRET is too short', () => {
    expect(() => parseEnv({ ...validEnv, JWT_ACCESS_SECRET: 'too-short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('rejects enabling the mock verification outbox in production', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        NODE_ENV: 'production',
        VERIFICATION_MOCK_OUTBOX_ENABLED: 'true',
      }),
    ).toThrow(/VERIFICATION_MOCK_OUTBOX_ENABLED/);
  });

  it('rejects the sandbox payment adapter in production', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        NODE_ENV: 'production',
        VERIFICATION_MOCK_OUTBOX_ENABLED: 'false',
        PAYMENT_PROVIDER: 'mock',
      }),
    ).toThrow(/PAYMENT_PROVIDER/);
  });

  it('rejects an unknown map provider', () => {
    expect(() => parseEnv({ ...validEnv, MAP_PROVIDER: 'neshan' })).toThrow(/MAP_PROVIDER/);
  });

  it('rejects livekit RTC without credentials', () => {
    expect(() => parseEnv({ ...validEnv, RTC_PROVIDER: 'livekit' })).toThrow(/LIVEKIT/);
  });

  it('rejects STORAGE_PROVIDER=s3 without bucket credentials', () => {
    expect(() => parseEnv({ ...validEnv, STORAGE_PROVIDER: 's3' })).toThrow(/STORAGE_BUCKET/);
  });
});

describe('parseCorsOrigins', () => {
  it('splits and trims a comma-separated origin list', () => {
    expect(parseCorsOrigins('http://localhost:5173, http://localhost:4173')).toEqual([
      'http://localhost:5173',
      'http://localhost:4173',
    ]);
  });
});
