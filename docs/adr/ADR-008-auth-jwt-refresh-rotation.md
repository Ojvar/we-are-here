# ADR-008: Authentication, JWT access tokens, and refresh-token rotation

- Status: Accepted
- Date: 2026-12-19
- Phase: 2

## Context

Phase 2 needs registration, login, logout, session revocation, and verification. Access tokens must be short-lived. Refresh tokens must rotate and detect reuse. Passwords and tokens must never be logged or returned from persistence fields.

## Decision

- Hash passwords with Argon2id (`argon2` package). Store only the hash.
- Issue short-lived JWT access tokens (`JWT_ACCESS_TTL_SECONDS`, default 15 minutes) signed with `JWT_ACCESS_SECRET`.
- Issue opaque refresh tokens, store only a SHA-256 hash, and rotate on every `/auth/refresh`.
- Group refresh tokens into a `session_families` row. Presenting a rotated token marks the family `COMPROMISED` and revokes the family.
- Access-token checks also require the session family to remain `ACTIVE`, so logout invalidates outstanding access tokens.
- Rate-limit register/login in Redis by IP and identifier. Refresh is rate-limited by IP.
- Deliver verification codes through `VerificationDeliveryProvider`. Phase 2 binds `MockVerificationDeliveryAdapter` only. This is not an email or SMS provider integration.
- Keep a development/test mock outbox behind `VERIFICATION_MOCK_OUTBOX_ENABLED`. Production refuses that flag.

## Consequences

- Clients must persist the latest refresh token and serialize refresh calls. Concurrent reuse of one refresh token is treated as compromise.
- A real email/SMS provider remains a later adapter binding. Until then, verification is testable only through the mock adapter.
- JWT secrets and TTLs are required environment variables documented in `.env.example`.
