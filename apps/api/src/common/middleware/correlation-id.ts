import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const CORRELATION_ID_HEADER = 'x-correlation-id';
export const REQUEST_ID_HEADER = 'x-request-id';

export function resolveCorrelationId(req: IncomingMessage, res: ServerResponse): string {
  const headerValue = firstHeader(
    req.headers[CORRELATION_ID_HEADER] ?? req.headers[REQUEST_ID_HEADER],
  );
  const correlationId = headerValue && headerValue.length > 0 ? headerValue : randomUUID();

  req.headers[CORRELATION_ID_HEADER] = correlationId;
  res.setHeader(CORRELATION_ID_HEADER, correlationId);
  return correlationId;
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}
