import { decodeJwtPayload, signLiveKitAccessToken } from './livekit-token.js';
import { LiveKitRtcAdapter } from './livekit.adapter.js';
import { MockLiveKitAdapter } from './mock-livekit.adapter.js';
import type { AppConfigService } from '../config/app-config.service.js';

function configStub(overrides: Partial<AppConfigService> = {}): AppConfigService {
  return {
    livekitApiKey: 'lk_test_key',
    livekitApiSecret: 'lk_test_secret_value_32chars_min',
    livekitUrl: 'wss://livekit.example.test',
    livekitTokenTtlSeconds: 600,
    ...overrides,
  } as AppConfigService;
}

describe('LiveKit adapters', () => {
  it('signs a LiveKit JWT with room and publish claims', async () => {
    const adapter = new LiveKitRtcAdapter(configStub());
    const issued = await adapter.issueAccessToken({
      roomName: 'group-room-1',
      participantIdentity: 'user-1',
      canPublish: true,
      canPublishSources: ['microphone'],
    });

    expect(issued.provider).toBe('livekit');
    expect(issued.url).toBe('wss://livekit.example.test');
    const payload = decodeJwtPayload(issued.token);
    expect(payload.iss).toBe('lk_test_key');
    expect(payload.sub).toBe('user-1');
    expect(payload.video).toMatchObject({
      roomJoin: true,
      room: 'group-room-1',
      canPublish: true,
      canPublishSources: ['microphone'],
    });
  });

  it('issues a clearly marked sandbox token when LiveKit is unconfigured', async () => {
    const adapter = new MockLiveKitAdapter(configStub());
    const issued = await adapter.issueAccessToken({
      roomName: 'group-room-1',
      participantIdentity: 'user-1',
      canPublish: false,
    });
    expect(issued.provider).toBe('mock');
    expect(issued.token.startsWith('mock.livekit.')).toBe(true);
    expect(issued.url).toBe('wss://livekit.mock.invalid');
  });

  it('round-trips signed claims', () => {
    const token = signLiveKitAccessToken('key', 'secret', {
      iss: 'key',
      sub: 'user-2',
      nbf: 1,
      exp: 2,
      jti: 'user-2',
      video: {
        roomJoin: true,
        room: 'room-a',
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      },
    });
    expect(decodeJwtPayload(token).sub).toBe('user-2');
  });
});
