# ADR-004: Configuration and secrets validation

- Status: Accepted
- Date: 2026-12-19
- Phase: 1

## Context

The API needs PostgreSQL, Redis, CORS origins, and later provider credentials. Missing configuration must fail at startup. Secrets must never be committed.

## Decision

- Validate process environment with Zod in `parseEnv()` before Nest listens, and again through `ConfigModule`.
- Document every variable in `.env.example` with placeholders only.
- Ignore `.env` and `.env.*` in Git, except `.env.example`.
- Redact `password`, `token`, `authorization`, `secret`, and `cookie` from structured logs.
- Docker images receive configuration at runtime. Images do not bake secrets.

## Consequences

- A missing `DATABASE_URL` or invalid `REDIS_URL` stops boot with a combined error message.
- Local Compose uses documented development-only passwords. Those values are not reused as production credentials.
- Provider secrets for SMS, payments, maps, and LiveKit will be added to `.env.example` when those adapters are implemented.
