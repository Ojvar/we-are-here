import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { signLiveKitAccessToken } from './livekit-token.js';
import type {
  LiveKitAdapter,
  RealtimeMediaTokenRequest,
  RealtimeMediaTokenResult,
} from './realtime-media-provider.js';

@Injectable()
export class LiveKitRtcAdapter implements LiveKitAdapter {
  constructor(private readonly config: AppConfigService) {}

  async issueAccessToken(request: RealtimeMediaTokenRequest): Promise<RealtimeMediaTokenResult> {
    const apiKey = this.config.livekitApiKey;
    const apiSecret = this.config.livekitApiSecret;
    const url = this.config.livekitUrl;
    if (!apiKey || !apiSecret || !url) {
      throw new Error('LiveKit credentials are not configured');
    }

    const ttlSeconds = request.ttlSeconds ?? this.config.livekitTokenTtlSeconds;
    const now = Math.floor(Date.now() / 1000);
    const token = signLiveKitAccessToken(apiKey, apiSecret, {
      iss: apiKey,
      sub: request.participantIdentity,
      nbf: now,
      exp: now + ttlSeconds,
      jti: request.participantIdentity,
      video: {
        roomJoin: true,
        room: request.roomName,
        canPublish: request.canPublish,
        canSubscribe: request.canSubscribe ?? true,
        canPublishData: true,
        ...(request.canPublishSources ? { canPublishSources: request.canPublishSources } : {}),
      },
    });

    return {
      token,
      url,
      expiresAt: new Date((now + ttlSeconds) * 1000).toISOString(),
      provider: 'livekit',
    };
  }
}
