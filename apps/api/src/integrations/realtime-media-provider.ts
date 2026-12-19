export interface RealtimeMediaTokenRequest {
  roomName: string;
  participantIdentity: string;
  canPublish: boolean;
}

export interface RealtimeMediaTokenResult {
  token: string;
  url: string;
}

/**
 * LiveKit (or equivalent) boundary for voice and video.
 * Deployment topology is evaluated before Phase 6; no LiveKit SDK is wired yet.
 */
export interface RealtimeMediaProvider {
  issueAccessToken(request: RealtimeMediaTokenRequest): Promise<RealtimeMediaTokenResult>;
}
