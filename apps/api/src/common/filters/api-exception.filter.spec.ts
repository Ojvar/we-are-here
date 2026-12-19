import { Controller, Get, type INestApplication, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ApiExceptionFilter } from './api-exception.filter.js';

@Controller('errors')
class ErrorProbeController {
  @Get('not-found')
  notFound(): never {
    throw new NotFoundException('Tour was not found');
  }

  @Get('boom')
  boom(): never {
    throw new Error('database password=super-secret stack should not leak');
  }
}

describe('ApiExceptionFilter', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ErrorProbeController],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns the consistent error contract for HTTP exceptions', async () => {
    const response = await request(app.getHttpServer())
      .get('/errors/not-found')
      .set('x-correlation-id', 'corr-test-1')
      .expect(404);

    expect(response.body).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Tour was not found',
      correlationId: 'corr-test-1',
      path: '/errors/not-found',
    });
    expect(response.body.stack).toBeUndefined();
    expect(JSON.stringify(response.body)).not.toContain('super-secret');
  });

  it('hides internal exception details for unexpected errors', async () => {
    const response = await request(app.getHttpServer()).get('/errors/boom').expect(500);

    expect(response.body).toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
    expect(response.body.stack).toBeUndefined();
    expect(JSON.stringify(response.body)).not.toContain('super-secret');
    expect(JSON.stringify(response.body)).not.toContain('password=');
  });
});
