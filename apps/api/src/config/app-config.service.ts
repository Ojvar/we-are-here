import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseCorsOrigins, type AppEnv } from './env.schema.js';

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService<AppEnv, true>) {}

  get nodeEnv(): AppEnv['NODE_ENV'] {
    return this.configService.get('NODE_ENV', { infer: true });
  }

  get port(): number {
    return this.configService.get('PORT', { infer: true });
  }

  get logLevel(): AppEnv['LOG_LEVEL'] {
    return this.configService.get('LOG_LEVEL', { infer: true });
  }

  get databaseUrl(): string {
    return this.configService.get('DATABASE_URL', { infer: true });
  }

  get redisUrl(): string {
    return this.configService.get('REDIS_URL', { infer: true });
  }

  get corsOrigins(): string[] {
    return parseCorsOrigins(this.configService.get('CORS_ORIGINS', { infer: true }));
  }

  get swaggerEnabled(): boolean {
    return this.configService.get('SWAGGER_ENABLED', { infer: true });
  }

  get appMarket(): AppEnv['APP_MARKET'] {
    return this.configService.get('APP_MARKET', { infer: true });
  }

  get shutdownTimeoutMs(): number {
    return this.configService.get('SHUTDOWN_TIMEOUT_MS', { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get jwtAccessSecret(): string {
    return this.configService.get('JWT_ACCESS_SECRET', { infer: true });
  }

  get jwtAccessTtlSeconds(): number {
    return this.configService.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  get jwtRefreshTtlSeconds(): number {
    return this.configService.get('JWT_REFRESH_TTL_SECONDS', { infer: true });
  }

  get authRateLimitWindowSeconds(): number {
    return this.configService.get('AUTH_RATE_LIMIT_WINDOW_SECONDS', { infer: true });
  }

  get authRateLimitMaxAttempts(): number {
    return this.configService.get('AUTH_RATE_LIMIT_MAX_ATTEMPTS', { infer: true });
  }

  get verificationCodeTtlSeconds(): number {
    return this.configService.get('VERIFICATION_CODE_TTL_SECONDS', { infer: true });
  }

  get verificationProvider(): AppEnv['VERIFICATION_PROVIDER'] {
    return this.configService.get('VERIFICATION_PROVIDER', { infer: true });
  }

  get verificationMockOutboxEnabled(): boolean {
    return this.configService.get('VERIFICATION_MOCK_OUTBOX_ENABLED', { infer: true });
  }

  get paymentProvider(): AppEnv['PAYMENT_PROVIDER'] {
    return this.configService.get('PAYMENT_PROVIDER', { infer: true });
  }

  get paymentMockCallbackSecret(): string {
    return this.configService.get('PAYMENT_MOCK_CALLBACK_SECRET', { infer: true });
  }

  get payoutHoldSeconds(): number {
    return this.configService.get('PAYOUT_HOLD_SECONDS', { infer: true });
  }

  get payoutMinAmountMinor(): bigint {
    return BigInt(this.configService.get('PAYOUT_MIN_AMOUNT_MINOR', { infer: true }));
  }

  get mapProvider(): AppEnv['MAP_PROVIDER'] {
    return this.configService.get('MAP_PROVIDER', { infer: true });
  }

  get locationTrackingPreStartGraceSeconds(): number {
    return this.configService.get('LOCATION_TRACKING_PRE_START_GRACE_SECONDS', { infer: true });
  }

  get locationTrackingPostEndGraceSeconds(): number {
    return this.configService.get('LOCATION_TRACKING_POST_END_GRACE_SECONDS', { infer: true });
  }

  get locationHistoryRetentionMs(): number {
    const hours = this.configService.get('LOCATION_HISTORY_RETENTION_HOURS', { infer: true });
    if (hours !== undefined) {
      return hours * 60 * 60 * 1000;
    }
    return (
      this.configService.get('LOCATION_HISTORY_RETENTION_DAYS', { infer: true }) *
      24 *
      60 *
      60 *
      1000
    );
  }

  get locationAlertCooldownSeconds(): number {
    return this.configService.get('LOCATION_ALERT_COOLDOWN_SECONDS', { infer: true });
  }

  get locationStaleSignalSeconds(): number {
    return this.configService.get('LOCATION_STALE_SIGNAL_SECONDS', { infer: true });
  }

  get locationDefaultCheckpointRadiusMeters(): number {
    return this.configService.get('LOCATION_DEFAULT_CHECKPOINT_RADIUS_METERS', { infer: true });
  }

  get rtcProvider(): AppEnv['RTC_PROVIDER'] {
    return this.configService.get('RTC_PROVIDER', { infer: true });
  }

  get livekitUrl(): string | undefined {
    const value = this.configService.get('LIVEKIT_URL', { infer: true });
    return value && value.length > 0 ? value : undefined;
  }

  get livekitApiKey(): string | undefined {
    const value = this.configService.get('LIVEKIT_API_KEY', { infer: true });
    return value && value.length > 0 ? value : undefined;
  }

  get livekitApiSecret(): string | undefined {
    const value = this.configService.get('LIVEKIT_API_SECRET', { infer: true });
    return value && value.length > 0 ? value : undefined;
  }

  get livekitConfigured(): boolean {
    return Boolean(this.livekitUrl && this.livekitApiKey && this.livekitApiSecret);
  }

  get livekitTokenTtlSeconds(): number {
    return this.configService.get('LIVEKIT_TOKEN_TTL_SECONDS', { infer: true });
  }

  get pttFloorTtlSeconds(): number {
    return this.configService.get('PTT_FLOOR_TTL_SECONDS', { infer: true });
  }

  get chatMessageMaxLength(): number {
    return this.configService.get('CHAT_MESSAGE_MAX_LENGTH', { infer: true });
  }

  get chatAttachmentMaxBytes(): number {
    return this.configService.get('CHAT_ATTACHMENT_MAX_BYTES', { infer: true });
  }

  get turnUrls(): string[] {
    const raw = this.configService.get('TURN_URLS', { infer: true });
    if (!raw) {
      return [];
    }
    return raw
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }

  get storageProvider(): AppEnv['STORAGE_PROVIDER'] {
    return this.configService.get('STORAGE_PROVIDER', { infer: true });
  }

  get storageBucket(): string {
    return (
      this.optionalString('STORAGE_BUCKET') ??
      this.optionalString('MINIO_BUCKET') ??
      'wearehere-local'
    );
  }

  get storageRegion(): string {
    return this.configService.get('STORAGE_REGION', { infer: true });
  }

  get storageEndpoint(): string | undefined {
    return this.optionalString('STORAGE_ENDPOINT') ?? this.optionalString('MINIO_ENDPOINT');
  }

  get storageAccessKey(): string {
    return (
      this.optionalString('STORAGE_ACCESS_KEY') ?? this.optionalString('MINIO_ACCESS_KEY') ?? ''
    );
  }

  get storageSecretKey(): string {
    return (
      this.optionalString('STORAGE_SECRET_KEY') ?? this.optionalString('MINIO_SECRET_KEY') ?? ''
    );
  }

  get storageForcePathStyle(): boolean {
    return this.configService.get('STORAGE_FORCE_PATH_STYLE', { infer: true });
  }

  get storageSignedUrlTtlSeconds(): number {
    return this.configService.get('STORAGE_SIGNED_URL_TTL_SECONDS', { infer: true });
  }

  get storagePublicBaseUrl(): string {
    return this.configService.get('STORAGE_PUBLIC_BASE_URL', { infer: true }).replace(/\/$/, '');
  }

  get storageMockSigningSecret(): string {
    return this.configService.get('STORAGE_MOCK_SIGNING_SECRET', { infer: true });
  }

  get mediaMaxBytes(): number {
    return this.configService.get('MEDIA_MAX_BYTES', { infer: true });
  }

  private optionalString(
    key:
      | 'STORAGE_BUCKET'
      | 'STORAGE_ENDPOINT'
      | 'STORAGE_ACCESS_KEY'
      | 'STORAGE_SECRET_KEY'
      | 'MINIO_ENDPOINT'
      | 'MINIO_ACCESS_KEY'
      | 'MINIO_SECRET_KEY'
      | 'MINIO_BUCKET',
  ): string | undefined {
    const value = this.configService.get(key, { infer: true });
    return value && value.length > 0 ? value : undefined;
  }
}
