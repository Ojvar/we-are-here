import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { REALTIME_MEDIA_PROVIDER, VERIFICATION_DELIVERY_PROVIDER } from './adapter.tokens.js';
import { LiveKitRtcAdapter } from './livekit.adapter.js';
import { MapProviderRegistry } from './map-provider.registry.js';
import { MockIntlMapAdapter } from './mock-intl-map.adapter.js';
import { MockIntlPaymentAdapter } from './mock-intl-payment.adapter.js';
import { MockIranMapAdapter } from './mock-iran-map.adapter.js';
import { MockIranPaymentAdapter } from './mock-iran-payment.adapter.js';
import { MockLiveKitAdapter } from './mock-livekit.adapter.js';
import { MockVerificationDeliveryAdapter } from './mock-verification-delivery.adapter.js';
import { PaymentProviderRegistry } from './payment-provider.registry.js';
import type { RealtimeMediaProvider } from './realtime-media-provider.js';

/**
 * Adapter tokens and interfaces live here so domain modules can bind
 * Iran and international providers without leaking SDK types.
 * Phase 4 registers mock verification, sandbox payments, and sandbox maps.
 * Phase 6 binds LiveKit when credentials are configured, otherwise the sandbox mock adapter.
 */
@Global()
@Module({
  providers: [
    MockVerificationDeliveryAdapter,
    MockIranPaymentAdapter,
    MockIntlPaymentAdapter,
    PaymentProviderRegistry,
    MockIranMapAdapter,
    MockIntlMapAdapter,
    MapProviderRegistry,
    LiveKitRtcAdapter,
    MockLiveKitAdapter,
    {
      provide: VERIFICATION_DELIVERY_PROVIDER,
      useExisting: MockVerificationDeliveryAdapter,
    },
    {
      provide: REALTIME_MEDIA_PROVIDER,
      inject: [AppConfigService, LiveKitRtcAdapter, MockLiveKitAdapter],
      useFactory: (
        config: AppConfigService,
        livekit: LiveKitRtcAdapter,
        mock: MockLiveKitAdapter,
      ): RealtimeMediaProvider => {
        if (config.rtcProvider === 'livekit' || config.livekitConfigured) {
          return livekit;
        }
        return mock;
      },
    },
  ],
  exports: [
    MockVerificationDeliveryAdapter,
    VERIFICATION_DELIVERY_PROVIDER,
    MockIranPaymentAdapter,
    MockIntlPaymentAdapter,
    PaymentProviderRegistry,
    MockIranMapAdapter,
    MockIntlMapAdapter,
    MapProviderRegistry,
    LiveKitRtcAdapter,
    MockLiveKitAdapter,
    REALTIME_MEDIA_PROVIDER,
  ],
})
export class IntegrationsModule {}
