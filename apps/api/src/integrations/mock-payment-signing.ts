import { hmacSha256Hex, safeEqualHex } from '../common/crypto/hash.js';
import { parsePositiveMinorUnits } from '../money/money.js';
import type { PaymentCallbackPayload, VerifiedPaymentCallback } from './payment-provider.js';

export function canonicalCallbackPayload(
  payload: Omit<PaymentCallbackPayload, 'signature'>,
): string {
  return [
    payload.providerReference,
    payload.providerTransactionId,
    payload.amountMinorUnits,
    payload.currency.toUpperCase(),
    payload.status,
  ].join('|');
}

export function signPaymentCallback(
  secret: string,
  payload: Omit<PaymentCallbackPayload, 'signature'>,
): string {
  return hmacSha256Hex(secret, canonicalCallbackPayload(payload));
}

export function verifyPaymentCallbackSignature(
  secret: string,
  payload: PaymentCallbackPayload,
): VerifiedPaymentCallback {
  const expected = signPaymentCallback(secret, payload);
  if (!safeEqualHex(expected, payload.signature)) {
    throw new Error('Payment callback signature is invalid');
  }

  return {
    providerReference: payload.providerReference,
    providerTransactionId: payload.providerTransactionId,
    amountMinorUnits: parsePositiveMinorUnits(payload.amountMinorUnits),
    currency: payload.currency.toUpperCase(),
    status: payload.status,
  };
}
