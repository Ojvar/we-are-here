import { RequestMethod, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { RedisService } from '../database/redis.service.js';

describe('Health HTTP endpoints', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', {
      exclude: [
        { path: 'health', method: RequestMethod.GET },
        { path: 'ready', method: RequestMethod.GET },
        { path: 'api/v1/health', method: RequestMethod.GET },
        { path: 'api/v1/health/ready', method: RequestMethod.GET },
      ],
    });
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /health returns liveness and a correlation id', async () => {
    const response = await request(app.getHttpServer()).get('/health').expect(200);

    expect(response.body.status).toBe('ok');
    expect(response.body.service).toBe('wearehere-api');
    expect(response.headers['x-correlation-id']).toEqual(expect.any(String));
  });

  it('GET /api/v1/health and /api/v1/health/ready expose versioned aliases', async () => {
    const live = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(ready.body.status).toBe('ok');
  });

  it('GET /ready reports PostgreSQL and Redis connectivity', async () => {
    const response = await request(app.getHttpServer()).get('/ready').expect(200);

    expect(response.body.status).toBe('ok');
    expect(response.body.checks).toEqual(
      expect.arrayContaining([
        { name: 'postgresql', status: 'up' },
        { name: 'redis', status: 'up' },
      ]),
    );
  });

  it('GET /ready returns 503 when Redis is unavailable', async () => {
    const redis = app.get(RedisService);
    const ping = vi.spyOn(redis, 'ping').mockRejectedValueOnce(new Error('redis unavailable'));

    const response = await request(app.getHttpServer()).get('/ready').expect(503);

    expect(response.body.status).toBe('error');
    expect(response.body.checks).toEqual(
      expect.arrayContaining([{ name: 'redis', status: 'down' }]),
    );
    ping.mockRestore();
  });
});
