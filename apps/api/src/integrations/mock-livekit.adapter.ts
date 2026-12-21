import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import type {
  LiveKitAdapter,
  RealtimeMediaTokenRequest,
  RealtimeMediaTokenResult,
} from './realtime-media-provider.js';

/**
 * Sandbox RTC adapter used when LiveKit credentials are not configured.
 * Tokens are unsigned placeholders and must never be treated as production credentials.
 */
@Injectable()
export class MockLiveKitAdapter implements LiveKitAdapter {
  constructor(private readonly config: AppConfigService) {}

  async issueAccessToken(request: RealtimeMediaTokenRequest): Promise<RealtimeMediaTokenResult> {
    const ttlSeconds = request.ttlSeconds ?? this.config.livekitTokenTtlSeconds;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const payload = Buffer.from(
      JSON.stringify({
        sub: request.participantIdentity,
        room: request.roomName,
        canPublish: request.canPublish,
        canPublishSources: request.canPublishSources ?? [],
        sandbox: true,
      }),
      'utf8',
    ).toString('base64url');

    return {
      token: `mock.livekit.${payload}`,
      url: 'wss://livekit.mock.invalid',
      expiresAt,
      provider: 'mock',
    };
  }
}
