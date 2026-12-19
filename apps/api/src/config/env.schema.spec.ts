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
});

describe('parseCorsOrigins', () => {
  it('splits and trims a comma-separated origin list', () => {
    expect(parseCorsOrigins('http://localhost:5173, http://localhost:4173')).toEqual([
      'http://localhost:5173',
      'http://localhost:4173',
    ]);
  });
});
