import { createHmac } from 'node:crypto';
import type { RealtimeMediaPublishSource } from './realtime-media-provider.js';

export interface LiveKitVideoGrant {
  roomJoin: boolean;
  room: string;
  canPublish: boolean;
  canSubscribe: boolean;
  canPublishData: boolean;
  canPublishSources?: RealtimeMediaPublishSource[];
}

export interface LiveKitAccessTokenClaims {
  iss: string;
  sub: string;
  nbf: number;
  exp: number;
  jti: string;
  video: LiveKitVideoGrant;
}

export function signLiveKitAccessToken(
  _apiKey: string,
  apiSecret: string,
  claims: LiveKitAccessTokenClaims,
): string {
  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson(claims);
  const signingInput = `${header}.${payload}`;
  const signature = createHmac('sha256', apiSecret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length < 2 || !parts[1]) {
    throw new Error('Token payload is missing');
  }
  const json = Buffer.from(parts[1], 'base64url').toString('utf8');
  const parsed: unknown = JSON.parse(json);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Token payload is invalid');
  }
  return parsed as Record<string, unknown>;
}

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}
