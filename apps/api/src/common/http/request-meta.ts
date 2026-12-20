import type { Request } from 'express';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export function readRequestMeta(request: Request): RequestMeta {
  const forwarded = request.headers['x-forwarded-for'];
  const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim();
  const ip = forwardedIp || request.ip || request.socket.remoteAddress || undefined;
  const userAgentHeader = request.headers['user-agent'];
  const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader.slice(0, 255) : undefined;

  return {
    ...(ip ? { ip } : {}),
    ...(userAgent ? { userAgent } : {}),
  };
}
