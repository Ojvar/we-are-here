# ADR-011: Payment provider adapters, callback verification, and idempotency

- Status: Accepted
- Date: 2026-12-20
- Phase: 3

## Context

WeAreHere must support Iran redirect/verify providers and international checkout/webhook providers without coupling domain logic to a vendor SDK. Duplicate callbacks are expected and must not double-credit balances or double-activate subscriptions.

## Decision

- Keep payments behind `PaymentProvider`. Domain services select an adapter through `PaymentProviderRegistry`.
- Phase 3 binds two documented sandbox adapters only:
  - `MOCK_IR` for Zarinpal/IDPay-style redirect/verify
  - `MOCK_INTL` for Stripe-style checkout/webhook
- Live Zarinpal, IDPay, and Stripe credentials are not configured. Requesting those provider codes returns a service-unavailable error.
- Verify every callback with HMAC-SHA256 over a canonical payload and reject tampered signatures.
- Make checkout and callbacks idempotent with unique payment idempotency keys, provider transaction IDs, callback transaction keys, and ledger journal keys. Concurrent callbacks lock the payment row with `SELECT ... FOR UPDATE`.
- Refunds call the same adapter boundary and post compensating ledger reversals.

## Consequences

- Production cannot start with `PAYMENT_PROVIDER=mock`.
- A later live adapter can replace a mock without changing subscription or ledger services.
- Operators must supply real provider secrets before any live charge is attempted.
