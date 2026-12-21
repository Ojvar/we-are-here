import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { LivenessResponse, ReadinessResponse } from '@wearehere/contracts';
import type { Response } from 'express';
import { Public } from '../identity/decorators/public.decorator.js';
import { HealthService } from './health.service.js';

@ApiTags('health')
@Public()
@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('health')
  @ApiOperation({ summary: 'Liveness probe' })
  @ApiOkResponse({ description: 'The API process is running.' })
  getHealth(): LivenessResponse {
    return this.healthService.getLiveness();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe for PostgreSQL and Redis' })
  @ApiOkResponse({ description: 'PostgreSQL and Redis are reachable.' })
  @ApiServiceUnavailableResponse({ description: 'One or more dependencies are unavailable.' })
  async getReady(@Res({ passthrough: true }) response: Response): Promise<ReadinessResponse> {
    const readiness = await this.healthService.getReadiness();
    if (readiness.status !== 'ok') {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return readiness;
  }

  @Get('api/v1/health')
  @ApiOperation({ summary: 'Versioned liveness probe alias' })
  getVersionedHealth(): LivenessResponse {
    return this.healthService.getLiveness();
  }

  @Get('api/v1/health/ready')
  @ApiOperation({ summary: 'Versioned readiness probe alias' })
  async getVersionedReady(
    @Res({ passthrough: true }) response: Response,
  ): Promise<ReadinessResponse> {
    return this.getReady(response);
  }
}
