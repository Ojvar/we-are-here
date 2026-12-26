# Project status

## Phase 0 — Repository Audit and Architecture Baseline

- Status: **DONE** (approved)
- Result: empty greenfield repository on `master` (`31d7b54` Initial commit)
- Approved defaults: pnpm + Turborepo monorepo, NestJS modular monolith, Vue 3 admin shell, Flutter placeholder, Prisma + PostGIS, adapter boundaries for Iran and international markets

## Phase 1 — Foundation and Engineering Baseline

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Monorepo root, strict TypeScript, ESLint (`curly: all`, no explicit `any`), Prettier
  - NestJS API foundation: `/api/v1`, Zod env validation, structured logging, error contract, Helmet/CORS, Swagger `/docs`, Prisma + PostGIS migration, `/health` and `/ready`
  - Vue 3 admin shell with smoke test
  - Docker Compose (PostGIS, Redis, MinIO) and production Dockerfiles
  - GitHub Actions CI
  - README, ADRs 001–007, this status file
- Out of scope: authentication, users, organizations, plans, tours, bookings, groups, location, chat, and other Phase 2+ business features

## Phase 2 — Identity, Accounts, and Organizations

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Identity schema: users, profiles, preferences, global roles, sessions/families, verifications
  - Organizations and organization membership, distinct from global roles
  - Audit logs for sensitive account, session, role, and membership actions
  - Auth endpoints: register, login, refresh rotation/reuse detection, logout, logout-all, session revocation
  - Argon2id password hashing, JWT access tokens, Redis auth rate limiting
  - Email/phone verification behind a mock delivery adapter
  - `/users/me` profile and preferences, privileged global role assignment
  - Organization CRUD and membership management with resource-level authorization
  - ADRs 008–009, Swagger updates, unit and API tests
- Out of scope: plans/subscriptions, payments/ledger, tours, bookings, groups, live locations, chat, calls, media/memories, reviews/complaints

## Phase 3 — Plans, Subscriptions, and Financial Foundation

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Monetization schema: plans, dynamic plan features, subscriptions, subscription payments/history
  - Finance schema: payment providers, payments, transactions, refunds, versioned commission rules/snapshots, leader balances/earnings, payout requests, double-entry ledger
  - Integer minor-unit money only; UTC timestamps; status enums; idempotency and immutability constraints
  - Public plan listing and `PLATFORM_ADMIN` plan/feature management
  - Reusable entitlement evaluation service for later phases
  - Subscription lifecycle for tour leaders and organizations with resource-level authorization
  - Sandbox `MOCK_IR` and `MOCK_INTL` payment adapters with HMAC callback verification and idempotent processing
  - Refunds with compensating ledger reversals
  - Versioned commission rules, leader payout eligibility, and admin financial visibility
  - ADRs 010–012, Swagger updates, unit and API tests
- Out of scope: tours, bookings, groups, live location, chat, calls, media/memories, reviews/complaints
- Provider limitation: live Zarinpal, IDPay, and Stripe credentials are not configured. Phase 3 uses documented sandbox adapters only.

## Phase 4 — Tours, Bookings, and Groups

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Tour categories, tours, schedules/occurrences, meeting points, ordered stops, and media URL metadata
  - Tour lifecycle `DRAFT -> PUBLISHED -> ARCHIVED` with edit rules that protect active bookings
  - Leader-owned and organization-owned tours with resource-level authorization
  - Public discovery for published tours with category, search, date/timezone, price, and pagination filters
  - Separate tour groups/departures with primary/co-leaders and membership status
  - Concurrency-safe bookings using `SELECT ... FOR UPDATE` on the tour group capacity row
  - Paid bookings reuse Phase 3 checkout, commission snapshots, ledger posting, and leader balances
  - Plan entitlement enforcement from stored `plan_features`
  - Sandbox Iran and international map adapters with coordinate and IANA timezone validation
  - ADRs 013–014, Swagger updates, unit and API tests
- Out of scope: live location, chat, voice/video, memories/albums, reviews/complaints, full admin UI
- Provider limitation: live Neshan, Balad, Mapbox, OpenStreetMap, and Google credentials are not configured. Phase 4 uses documented sandbox map adapters only.

## Phase 5 — Live Location and Tour Operations

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Explicit per-user, per-tour-group location consent with grant, pause, resume, revoke, and default-off enforcement
  - Tour-window and operational-status checks, plus explicit group start/end transitions that stop tracking
  - Current location storage, append-only history, retention purge, and user deletion
  - Authenticated Socket.IO gateway with group-scoped rooms, reconnect, stale-update protection, and duplicate-event idempotency
  - HTTP ingest fallback and authorized group map snapshots
  - Checkpoints, manual/proximity check-in, and leader attendance
  - Configurable geofence and route-deviation alerts with cooldown and leader acknowledgement
  - ADRs 015–016, Swagger updates, unit tests, and HTTP/WebSocket E2E tests
- Out of scope: group/direct chat, LiveKit voice/video/PTT/Driver Mode, memories/albums, reviews/complaints/moderation, full admin UI
- Device limitation: real-device battery and network measurement is deferred until mobile integration.

## Phase 6 — Chat, Voice, Video, and Driver Mode

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Group and direct chat with participant authorization, attachment metadata validation, delivery/read receipts, and `(conversationId, senderId, clientMessageId)` idempotency
  - Socket.IO `/chat` namespace with JWT handshake, authorized room joins, broadcast, receipt events, and reconnect catch-up
  - LiveKit adapter boundary with signed tokens when credentials exist and a sandbox mock adapter otherwise
  - Voice, video, and PTT call sessions with resource-authorized token issuance
  - Atomic PTT floor acquire/release/leader force-release and TTL expiration
  - Driver Mode restrictions for manual text chat and video publish, with preset status messages and PTT still allowed
  - Call quality/failure telemetry and TURN/LiveKit deployment templates
  - ADRs 017–018, Swagger updates, unit tests, and HTTP/WebSocket E2E tests
- Out of scope: memories/albums, verified reviews/complaints/moderation, full admin UI, Flutter app rewrite
- Provider limitation: live LiveKit/TURN credentials and real Android/iOS devices are not available in this environment. Tests sign tokens against configured test LiveKit keys and do not join a live SFU.

## Phase 7 — Memories, Reviews, Complaints, and Moderation

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Replaceable `StorageAdapter` with S3-compatible presigned upload/download and a sandbox mock adapter refused in production
  - Private-by-default `media_assets` with MIME allowlist, size limits, SHA-256 verification, and authorized short-lived download URLs
  - Group memory albums, comments, idempotent likes, owner public-sharing consent, and leader approval
  - Public memory reads only when owner consent and `APPROVED` + `PUBLIC_APPROVED` are both present; consent revocation hides the memory immediately
  - Verified tour reviews for confirmed bookings on completed groups, plus public rating summaries
  - Complaints lifecycle and immutable `moderation_actions` with `audit_logs` integration
  - ADRs 019–020, Swagger updates, unit tests, and HTTP E2E tests
- Out of scope: full admin web panel UI, production deployment/backup runbooks, Flutter mobile rewrite
- Provider limitation: live S3/MinIO/ArvanCloud/R2 credentials are not configured in this environment. Phase 7 uses the documented sandbox storage adapter for local and CI verification.

## Phase 8 — Admin and Operational Readiness

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Platform and organization admin APIs for users, organizations, tours, subscriptions, complaints, memories, support notes, dashboards, and audit logs
  - `PLATFORM_ADMIN` platform-wide access and organization `OWNER`/`ADMIN` tenant scoping, with `403` for cross-org and non-admin callers
  - Mandatory `audit_logs` writes for administrative mutations, plus last-admin and self-demotion guards
  - Vue 3 admin console with login, route guards, JWT refresh, and management views
  - PostgreSQL backup/restore scripts and a verified local restore drill
  - Deployment, backup, and security runbooks plus ADR-021
- Out of scope: full load-test/release-candidate sign-off, Flutter mobile rewrite, automatic production deployment
- Provider limitation: live payment, map, RTC, and object-storage credentials remain unconfigured. Local and CI verification continue to use the documented sandbox adapters.

## Phase 9 — MVP QA, Hardening, and Release Candidate

- Status: **DONE** (implementation complete; awaiting review. No production deployment was performed.)
- Scope delivered:
  - Full-stack critical-journey QA covering identity, subscriptions, paid booking/ledger, live operations, chat/calls/PTT/Driver Mode, media/memories, reviews/complaints, and admin audit
  - Security regression for unauthenticated, cross-tenant, and cross-group denial, Helmet/CORS, and auth rate limits
  - P1 fixes: managed published-tour private reads now require manage rights; refresh is rate-limited
  - Idempotent seed for providers, categories, baseline plans, default commission rule, and local admin
  - Clean-database migrate/seed verification and repeated backup/restore drill
  - Load/performance harness and observed VM results in `docs/operations/QA_AND_LOAD_TEST_REPORT.md`
  - Production image build, mock-adapter production boot refusal, container health/docs/admin checks, and `SIGTERM` shutdown
  - `RELEASE_NOTES.md`, `KNOWN_ISSUES.md`, and this status file
- Out of scope: production deployment, live third-party providers, Flutter real-device testing
- Provider limitation: live payment, map, RTC, storage, and mobile device verification remain unavailable. See `KNOWN_ISSUES.md`.

## Final Acceptance Checklist

Evidence is from the Phase 9 workspace on 2026-12-21. Status values are PASS / PARTIAL / NOT VERIFIED.

| Item                                                        | Status       | Evidence                                                                                                                                                                                 |
| ----------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo install, lint, typecheck, test, build              | PASS         | `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` succeeded locally                                                        |
| Prisma generate/validate and migrate deploy                 | PASS         | 8 migrations applied on the working DB and on fresh `wearehere_clean_verify`                                                                                                             |
| Idempotent seed                                             | PASS         | `pnpm db:seed` twice; clean DB counts: providers 2, categories 3, plans 2, features 10, commission rules 1, users 1, platform admins 1                                                   |
| Identity, org RBAC, refresh rotation                        | PASS         | Phase 2 tests plus Phase 9 journey login/refresh                                                                                                                                         |
| Plans, entitlements, sandbox payments, ledger               | PASS         | Phase 3/4 tests plus Phase 9 paid booking commission snapshot and balanced journal                                                                                                       |
| Tours, groups, concurrent booking capacity                  | PASS         | Phase 4 tests plus Phase 9 concurrent paid/racer bookings                                                                                                                                |
| Live location consent, tracking stop on group end           | PASS         | Phase 5 tests plus Phase 9 Socket.IO update, checkpoint, geofence, post-end `409`                                                                                                        |
| Chat idempotency, reconnect catch-up, PTT, Driver Mode      | PASS         | Phase 6 tests plus Phase 9 journey                                                                                                                                                       |
| Private media, memory consent/approval, reviews, complaints | PASS         | Phase 7 tests plus Phase 9 journey                                                                                                                                                       |
| Admin dashboards, tenant scoping, audit logs                | PASS         | Phase 8 tests plus Phase 9 dashboard/audit assertions                                                                                                                                    |
| Cross-tenant / unauthenticated denial                       | PASS         | Phase 9 security spec; managed published-tour leak fixed                                                                                                                                 |
| Auth rate limiting including refresh                        | PASS         | Phase 9 security spec observed HTTP `429`                                                                                                                                                |
| Helmet/CORS headers                                         | PASS         | Container `/api/v1/health` returned Helmet headers including `X-Content-Type-Options: nosniff` and `X-Frame-Options: SAMEORIGIN`                                                         |
| `pnpm audit --prod`                                         | PASS         | `No known vulnerabilities found`                                                                                                                                                         |
| Full `pnpm audit`                                           | PARTIAL      | 5 dev-only advisories remain (`minimatch`/`glob`)                                                                                                                                        |
| API p95 < 500 ms under agreed VM workload                   | PASS         | Observed HTTP p95 60.97 ms on compiled API                                                                                                                                               |
| WebSocket delivery < 2 s                                    | PASS         | Observed chat p95 18.56 ms and location p95 23.53 ms                                                                                                                                     |
| 50-member tour group                                        | PASS         | 50 booked members, 102 sockets, fan-out measured                                                                                                                                         |
| 1,000 concurrent connections                                | PASS         | 1,000 HTTP health requests and 1,000 Socket.IO connections opened on this VM                                                                                                             |
| Backup/restore drill                                        | PASS         | `backup_restore_drill=ok`, 66 tables matched                                                                                                                                             |
| Production Docker builds                                    | PASS         | `wearehere-api:rc` and `wearehere-admin:rc` built                                                                                                                                        |
| Production container runtime health/docs/admin/`SIGTERM`    | PARTIAL      | Images served `/api/v1/health`, `/api/v1/health/ready`, `/docs`, and admin HTML; API `SIGTERM` exit 0. Runtime used `NODE_ENV=development` because production boot refuses mock adapters |
| Production `NODE_ENV=production` boot                       | NOT VERIFIED | Observed refusal: `PAYMENT_PROVIDER=mock` cannot be used in production; live payment/map adapters are not implemented                                                                    |
| Live Zarinpal/IDPay/Stripe                                  | NOT VERIFIED | No live credentials                                                                                                                                                                      |
| Live Neshan/Mapbox                                          | NOT VERIFIED | No live credentials                                                                                                                                                                      |
| Live LiveKit/TURN                                           | NOT VERIFIED | Token signing only; no live SFU join                                                                                                                                                     |
| Live S3/MinIO media                                         | NOT VERIFIED | Sandbox storage adapter used                                                                                                                                                             |
| Flutter Android/iOS real-device GPS/PTT                     | NOT VERIFIED | Mobile app is still a placeholder                                                                                                                                                        |
| Redis Socket.IO multi-instance adapter                      | NOT VERIFIED | Single-process load test only                                                                                                                                                            |
| Unpaid booking auto-expiry worker                           | NOT VERIFIED | Not implemented                                                                                                                                                                          |
| Production deployment                                       | NOT VERIFIED | Explicitly not performed                                                                                                                                                                 |

## Admin console rebuild

- Status: **IN REVIEW**
- Scope delivered:
  - Quasar back-office console with grouped navigation, resource tables, detail tabs, forms, bulk actions, CSV export, i18n, and RTL
  - Generic `/api/v1/admin/resources` list/detail/mutate API covering the platform data model
  - Role-aware access for platform admins, support agents, and organization admins
  - Optional `pnpm db:seed:demo` data for local walkthroughs
- Out of scope: live payment/map/RTC/storage adapters, Flutter app, production deployment

## Next

Review the Phase 9 release candidate. Do not deploy to production until live adapters, production boot, and the items in `KNOWN_ISSUES.md` are resolved.
