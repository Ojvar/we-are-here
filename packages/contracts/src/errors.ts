export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  code: string;
  correlationId: string;
  timestamp: string;
  path: string;
}

export const API_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  RATE_LIMITED: 'RATE_LIMITED',
  PAYMENT_REQUIRED: 'PAYMENT_REQUIRED',
  DRIVER_MODE_RESTRICTED: 'DRIVER_MODE_RESTRICTED',
  PTT_FLOOR_HELD: 'PTT_FLOOR_HELD',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];
