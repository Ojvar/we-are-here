# Release notes — v0.1.0-rc.1

WeAreHere MVP release candidate covering Phases 1–9. This candidate is for review and sandbox verification. It is not a production deployment.

## Summary

The monorepo now includes identity, organizations, plans/subscriptions, sandbox payments and ledger, tours/bookings/groups, live location, chat, LiveKit token/PTT/Driver Mode, private media, memories, verified reviews, complaints/moderation, platform and organization admin APIs, the Vue admin console, backup/restore scripts, and Phase 9 QA/hardening.

## Capabilities

- Versioned NestJS API at `/api/v1` with Swagger `/docs`, health, and readiness
- JWT auth with refresh rotation, Argon2id passwords, and Redis rate limits on register/login/refresh
- Organization membership authorization distinct from global roles
- Dynamic plan features and subscription entitlements
- Concurrency-safe bookings, sandbox checkout/callbacks, commission snapshots, double-entry ledger
- Tour groups, consent-based live location, checkpoints, geofences, and alerts
- Group chat over HTTP and Socket.IO with idempotency and reconnect catch-up
- Call session/token issuance, PTT floor control, Driver Mode restrictions
- Private media signed URLs, memory consent plus leader approval
- Verified reviews, complaints, audited moderation
- Platform/org admin dashboards, user/org actions, `audit_logs`
- Idempotent seed for sandbox providers, categories, baseline plans, default commission rule, and a local admin

## Breaking / operational notes

- Production refuses mock payment, map, RTC, and storage adapters. Live adapters are still required before a production process can start.
- Local seed creates `admin@wearehere.local` unless `NODE_ENV=production` and `SEED_ADMIN_PASSWORD` is unset. Change the password before any shared environment.
- `GET /api/v1/managed-tours/:tourId` now requires tour manage rights even when the tour is published.
- Refresh is rate-limited by IP.

## Go / No-Go checklist

| Item                                           | Status                                                    |
| ---------------------------------------------- | --------------------------------------------------------- |
| Format, lint, typecheck, unit/API tests, build | GO for RC review                                          |
| Clean database migrate + idempotent seed       | GO for RC review                                          |
| Backup/restore drill                           | GO for RC review                                          |
| Production image build                         | GO for RC review                                          |
| Production process boot with live adapters     | **NO-GO** — live payment/map adapters are not implemented |
| Live third-party providers                     | **NO-GO**                                                 |
| Flutter real-device verification               | **NO-GO**                                                 |
| Production deployment                          | **Not performed**                                         |

**Release candidate decision:** GO for internal RC review of the sandbox MVP. **NO-GO for production deployment.**
