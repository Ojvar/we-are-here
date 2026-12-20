import { MockIranPaymentAdapter } from './mock-iran-payment.adapter.js';
import { MockIntlPaymentAdapter } from './mock-intl-payment.adapter.js';
import type { AppConfigService } from '../config/app-config.service.js';

const config = {
  paymentMockCallbackSecret: 'test-payment-callback-secret-value-32',
} as AppConfigService;

describe('sandbox payment adapters', () => {
  const iran = new MockIranPaymentAdapter(config);
  const intl = new MockIntlPaymentAdapter(config);

  it('signs and verifies Iran redirect/verify callbacks', () => {
    const unsigned = {
      providerReference: 'mock-ir-1',
      providerTransactionId: 'txn-1',
      amountMinorUnits: '2500',
      currency: 'IRR',
      status: 'SUCCEEDED' as const,
    };
    const signature = iran.signCallback(unsigned);
    const verified = iran.verifyCallback({ ...unsigned, signature });
    expect(verified.amountMinorUnits).toBe(2500n);
    expect(verified.status).toBe('SUCCEEDED');
  });

  it('rejects tampered international webhook signatures', () => {
    const unsigned = {
      providerReference: 'mock-intl-1',
      providerTransactionId: 'evt-1',
      amountMinorUnits: '1999',
      currency: 'USD',
      status: 'SUCCEEDED' as const,
    };
    const signature = intl.signCallback(unsigned);
    expect(() =>
      intl.verifyCallback({
        ...unsigned,
        amountMinorUnits: '1',
        signature,
      }),
    ).toThrow(/signature/);
  });
});
