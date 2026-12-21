import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import {
  REALTIME_MEDIA_PROVIDER,
  STORAGE_ADAPTER,
  VERIFICATION_DELIVERY_PROVIDER,
} from './adapter.tokens.js';
import { MockStorageAdapter } from './mock-storage.adapter.js';
import { S3StorageAdapter } from './s3-storage.adapter.js';
import type { StorageAdapter } from './storage-adapter.js';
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
 * Phase 7 binds S3-compatible storage or the sandbox mock storage adapter.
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
    MockStorageAdapter,
    S3StorageAdapter,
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
    {
      provide: STORAGE_ADAPTER,
      inject: [AppConfigService, S3StorageAdapter, MockStorageAdapter],
      useFactory: (
        config: AppConfigService,
        s3: S3StorageAdapter,
        mock: MockStorageAdapter,
      ): StorageAdapter => {
        if (config.storageProvider === 's3') {
          return s3;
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
    MockStorageAdapter,
    S3StorageAdapter,
    STORAGE_ADAPTER,
  ],
})
export class IntegrationsModule {}
