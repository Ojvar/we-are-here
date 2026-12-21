import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { API_ERROR_CODES, type ApiErrorResponse } from '@wearehere/contracts';
import type { Request, Response } from 'express';
import { CORRELATION_ID_HEADER } from '../middleware/correlation-id.js';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const correlationId = readCorrelationId(request);

    const payload = this.toErrorPayload(exception, request, correlationId);

    if (payload.statusCode >= 500) {
      this.logger.error(
        {
          correlationId,
          path: request.url,
        },
        'Unhandled exception',
      );
    }

    response.status(payload.statusCode).json(payload);
  }

  private toErrorPayload(
    exception: unknown,
    request: Request,
    correlationId: string,
  ): ApiErrorResponse {
    const timestamp = new Date().toISOString();
    const path = request.originalUrl ?? request.url;

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const message = extractHttpMessage(exceptionResponse, exception.message);

      return {
        statusCode,
        error: HttpStatus[statusCode] ?? exception.name,
        message,
        code: extractErrorCode(exceptionResponse, statusCode),
        correlationId,
        timestamp,
        path,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      code: API_ERROR_CODES.INTERNAL_ERROR,
      correlationId,
      timestamp,
      path,
    };
  }
}

function extractHttpMessage(
  exceptionResponse: string | object,
  fallback: string,
): string | string[] {
  if (typeof exceptionResponse === 'string') {
    return exceptionResponse;
  }

  if ('message' in exceptionResponse) {
    const message = exceptionResponse.message;
    if (typeof message === 'string' || Array.isArray(message)) {
      return message as string | string[];
    }
  }

  return fallback;
}

function extractErrorCode(exceptionResponse: string | object, statusCode: number): string {
  if (
    typeof exceptionResponse === 'object' &&
    exceptionResponse !== null &&
    'code' in exceptionResponse
  ) {
    const code = exceptionResponse.code;
    if (typeof code === 'string' && code.length > 0) {
      return code;
    }
  }
  return mapStatusToCode(statusCode);
}

function mapStatusToCode(statusCode: number): string {
  if (statusCode === HttpStatus.BAD_REQUEST) {
    return API_ERROR_CODES.VALIDATION_ERROR;
  }
  if (statusCode === HttpStatus.UNAUTHORIZED) {
    return API_ERROR_CODES.UNAUTHORIZED;
  }
  if (statusCode === HttpStatus.FORBIDDEN) {
    return API_ERROR_CODES.FORBIDDEN;
  }
  if (statusCode === HttpStatus.NOT_FOUND) {
    return API_ERROR_CODES.NOT_FOUND;
  }
  if (statusCode === HttpStatus.CONFLICT) {
    return API_ERROR_CODES.CONFLICT;
  }
  if (statusCode === HttpStatus.SERVICE_UNAVAILABLE) {
    return API_ERROR_CODES.SERVICE_UNAVAILABLE;
  }
  if (statusCode === HttpStatus.TOO_MANY_REQUESTS) {
    return API_ERROR_CODES.RATE_LIMITED;
  }
  if (statusCode === HttpStatus.PAYMENT_REQUIRED) {
    return API_ERROR_CODES.PAYMENT_REQUIRED;
  }
  if (statusCode >= 500) {
    return API_ERROR_CODES.INTERNAL_ERROR;
  }
  return API_ERROR_CODES.VALIDATION_ERROR;
}

function readCorrelationId(request: Request): string {
  const header = request.headers[CORRELATION_ID_HEADER];
  if (typeof header === 'string' && header.length > 0) {
    return header;
  }
  return 'unknown';
}
