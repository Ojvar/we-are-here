import { Injectable } from '@nestjs/common';
import type {
  MockVerificationOutboxEntry,
  VerificationDeliveryMessage,
  VerificationDeliveryProvider,
} from './verification-delivery-provider.js';

/**
 * In-process mock for development and automated tests.
 * This is not an email or SMS provider integration.
 */
@Injectable()
export class MockVerificationDeliveryAdapter implements VerificationDeliveryProvider {
  readonly kind = 'mock' as const;
  private readonly outbox: MockVerificationOutboxEntry[] = [];

  async send(message: VerificationDeliveryMessage): Promise<void> {
    this.outbox.push({
      ...message,
      sentAt: new Date(),
    });
  }

  listOutbox(): MockVerificationOutboxEntry[] {
    return this.outbox.map((entry) => ({ ...entry }));
  }

  findLatest(destination: string): MockVerificationOutboxEntry | undefined {
    for (let index = this.outbox.length - 1; index >= 0; index -= 1) {
      const entry = this.outbox[index];
      if (entry && entry.destination === destination) {
        return { ...entry };
      }
    }
    return undefined;
  }

  clear(): void {
    this.outbox.length = 0;
  }
}
