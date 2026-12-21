import { CallQualityService } from './call-quality.service.js';

describe('CallQualityService fallback hints', () => {
  const service = new CallQualityService({} as never, {} as never, {} as never);

  it('recommends audio-only downgrade when video quality degrades', () => {
    expect(service.fallbackHint('VIDEO', 'QUALITY_DEGRADED')).toMatch(/audio-only/);
  });

  it('recommends TURN retry after ICE failure', () => {
    expect(service.fallbackHint('VOICE', 'ICE_FAILED')).toMatch(/TURN/);
  });
});
