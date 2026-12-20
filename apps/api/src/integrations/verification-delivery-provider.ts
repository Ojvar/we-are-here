import type { VerificationChannel } from '@wearehere/contracts';

export interface VerificationDeliveryMessage {
  channel: VerificationChannel;
  destination: string;
  code: string;
  expiresAt: Date;
}

/**
 * Delivers email/phone verification codes.
 * Phase 2 binds a mock adapter only. A real email or SMS provider is not integrated.
 */
export interface VerificationDeliveryProvider {
  readonly kind: 'mock' | 'email' | 'sms';
  send(message: VerificationDeliveryMessage): Promise<void>;
}

export interface MockVerificationOutboxEntry extends VerificationDeliveryMessage {
  sentAt: Date;
}
