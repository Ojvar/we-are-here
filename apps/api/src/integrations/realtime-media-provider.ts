export type RealtimeMediaPublishSource = 'microphone' | 'camera';

export interface RealtimeMediaTokenRequest {
  roomName: string;
  participantIdentity: string;
  canPublish: boolean;
  canSubscribe?: boolean;
  canPublishSources?: RealtimeMediaPublishSource[];
  ttlSeconds?: number;
}

export interface RealtimeMediaTokenResult {
  token: string;
  url: string;
  expiresAt: string;
  provider: 'livekit' | 'mock';
}

/**
 * Replaceable LiveKit/RTC adapter boundary.
 * Domain modules must not import LiveKit SDKs directly.
 */
export interface RealtimeMediaProvider {
  issueAccessToken(request: RealtimeMediaTokenRequest): Promise<RealtimeMediaTokenResult>;
}

export type LiveKitAdapter = RealtimeMediaProvider;
