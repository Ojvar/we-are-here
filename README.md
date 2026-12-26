# WeAreHere

Tourism and tour-management platform for Iran and international markets. Travelers, tour leaders, and organizations use WeAreHere to publish tours, manage groups, and coordinate live trips.

This repository is a pnpm + Turborepo monorepo:

| Path                 | Role                                          |
| -------------------- | --------------------------------------------- |
| `apps/api`           | NestJS modular monolith (`/api/v1`)           |
| `apps/admin`         | Vue 3 administration console                  |
| `apps/mobile`        | Flutter placeholder (no app yet)              |
| `packages/config`    | Shared TypeScript, ESLint, Prettier           |
| `packages/contracts` | Shared API/event contracts                    |
| `infra/`             | Docker Compose and local infrastructure notes |
| `docs/adr/`          | Architecture Decision Records                 |

Phase 9 is the MVP QA, hardening, and release-candidate pass on top of Phases 1–8. It does not deploy to production. See [`RELEASE_NOTES.md`](./RELEASE_NOTES.md) and [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md).

## Prerequisites

- Node.js 22.12 or newer (see `.nvmrc`)
- pnpm 10 (`corepack enable`)
- Docker and Docker Compose

## Quick start

```bash
corepack enable
pnpm install
cp .env.example .env
```

Edit `.env` and set local Compose credentials:

```bash
DATABASE_URL=postgresql://wearehere:wearehere_dev_password@localhost:5432/wearehere?schema=public
REDIS_URL=redis://localhost:6379
```

Start infrastructure, generate the Prisma client, and apply migrations:

```bash
docker compose up -d
pnpm prisma:generate
pnpm db:migrate:deploy
```

Run the API and admin shell:

```bash
pnpm --filter @wearehere/api dev
pnpm --filter @wearehere/admin dev
```

- API: http://localhost:3000
- Swagger UI: http://localhost:3000/docs
- Liveness: http://localhost:3000/health and http://localhost:3000/api/v1/health
- Readiness: http://localhost:3000/ready and http://localhost:3000/api/v1/health/ready
- Admin: http://localhost:5173

## Environment variables

See [`.env.example`](./.env.example). Required API variables:

| Variable                                    | Purpose                                                          |
| ------------------------------------------- | ---------------------------------------------------------------- |
| `NODE_ENV`                                  | `development`, `test`, or `production`                           |
| `PORT`                                      | API listen port                                                  |
| `LOG_LEVEL`                                 | Pino log level                                                   |
| `DATABASE_URL`                              | PostgreSQL connection string                                     |
| `REDIS_URL`                                 | Redis connection string                                          |
| `CORS_ORIGINS`                              | Comma-separated browser origins                                  |
| `SWAGGER_ENABLED`                           | Serve `/docs` when true                                          |
| `APP_MARKET`                                | `IR`, `INTL`, or `BOTH`                                          |
| `SHUTDOWN_TIMEOUT_MS`                       | Graceful shutdown budget                                         |
| `JWT_ACCESS_SECRET`                         | HMAC secret for access tokens                                    |
| `JWT_ACCESS_TTL_SECONDS`                    | Access-token lifetime                                            |
| `JWT_REFRESH_TTL_SECONDS`                   | Refresh-token lifetime                                           |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS`            | Auth rate-limit window                                           |
| `AUTH_RATE_LIMIT_MAX_ATTEMPTS`              | Auth attempts per window                                         |
| `VERIFICATION_CODE_TTL_SECONDS`             | Verification code lifetime                                       |
| `VERIFICATION_PROVIDER`                     | `mock` in Phase 2                                                |
| `VERIFICATION_MOCK_OUTBOX_ENABLED`          | Dev/test mock outbox                                             |
| `PAYMENT_PROVIDER`                          | `mock` sandbox adapters in Phase 3                               |
| `PAYMENT_MOCK_CALLBACK_SECRET`              | HMAC secret for sandbox callbacks                                |
| `PAYOUT_HOLD_SECONDS`                       | Hold window before earnings are payable                          |
| `PAYOUT_MIN_AMOUNT_MINOR`                   | Minimum payout amount in minor units                             |
| `MAP_PROVIDER`                              | `mock` sandbox adapters in Phase 4                               |
| `LOCATION_TRACKING_PRE_START_GRACE_SECONDS` | Seconds before group start when tracking may begin. Default `0`. |
| `LOCATION_TRACKING_POST_END_GRACE_SECONDS`  | Seconds after group end when tracking may continue. Default `0`. |
| `LOCATION_HISTORY_RETENTION_DAYS`           | Location history retention in days                               |
| `LOCATION_HISTORY_RETENTION_HOURS`          | Optional hour override for retention                             |
| `LOCATION_ALERT_COOLDOWN_SECONDS`           | Default geofence/alert cooldown                                  |
| `LOCATION_STALE_SIGNAL_SECONDS`             | Age after which a current point is stale                         |
| `LOCATION_DEFAULT_CHECKPOINT_RADIUS_METERS` | Default checkpoint proximity radius                              |
| `RTC_PROVIDER`                              | `mock` or `livekit`. Mock is refused in production.              |
| `LIVEKIT_URL`                               | LiveKit WebSocket URL when RTC credentials are configured        |
| `LIVEKIT_API_KEY`                           | LiveKit API key                                                  |
| `LIVEKIT_API_SECRET`                        | LiveKit API secret                                               |
| `LIVEKIT_TOKEN_TTL_SECONDS`                 | Signed LiveKit token lifetime                                    |
| `PTT_FLOOR_TTL_SECONDS`                     | Automatic PTT floor expiration                                   |
| `CHAT_MESSAGE_MAX_LENGTH`                   | Maximum chat text length                                         |
| `CHAT_ATTACHMENT_MAX_BYTES`                 | Maximum attachment metadata size                                 |
| `TURN_URLS`                                 | Optional comma-separated TURN URLs advertised to clients         |
| `STORAGE_PROVIDER`                          | `mock` or `s3`. Mock is refused in production.                   |
| `STORAGE_MOCK_SIGNING_SECRET`               | HMAC secret for sandbox signed storage URLs                      |
| `STORAGE_SIGNED_URL_TTL_SECONDS`            | Signed upload/download URL lifetime                              |
| `STORAGE_PUBLIC_BASE_URL`                   | Base URL used by the sandbox storage adapter                     |
| `MEDIA_MAX_BYTES`                           | Maximum uploaded media size                                      |
| `STORAGE_BUCKET`                            | S3-compatible bucket when `STORAGE_PROVIDER=s3`                  |
| `STORAGE_REGION`                            | S3 region                                                        |
| `STORAGE_ENDPOINT`                          | Optional S3-compatible endpoint for MinIO, ArvanCloud, or R2     |
| `STORAGE_ACCESS_KEY`                        | S3 access key                                                    |
| `STORAGE_SECRET_KEY`                        | S3 secret key                                                    |

Never commit `.env` or real secrets.

## Database

Prisma schema: `apps/api/prisma/schema.prisma`

```bash
pnpm prisma:generate
pnpm db:migrate          # create/apply a development migration
pnpm db:migrate:deploy   # apply existing migrations
pnpm db:seed             # Idempotent baseline: providers, categories, plans, commission rule, local admin
pnpm db:seed:demo        # Optional local demo users, organization, tour, booking, chat, and complaint
pnpm prisma:validate
```

Clean-database verification:

```bash
export DATABASE_URL=postgresql://wearehere:wearehere_dev_password@localhost:5432/wearehere?schema=public
./infra/scripts/verify-clean-db.sh
```

The local seed creates `admin@wearehere.local` outside production unless `SEED_ADMIN_PASSWORD` is unset in production. Change that password before any shared environment.

The first migration enables PostGIS (`CREATE EXTENSION IF NOT EXISTS postgis;`). Phase 2 adds identity, organization, and audit tables. Phase 3 adds plans, subscriptions, payments, commissions, payouts, and the double-entry ledger. Phase 4 adds tours, schedules, groups, bookings, and PostGIS meeting-point/stop geography. Phase 5 adds location consent, current/history points, checkpoints, geofences, and alerts. Phase 8 adds organization verification, tour suspension, and support notes. Phase 6 adds chat conversations/messages/receipts, call sessions, PTT floor events, Driver Mode sessions, and call quality events. Phase 7 adds media assets, memory albums, reviews, complaints, and moderation actions.

## Authentication notes

- Register/login/refresh/logout live under `/api/v1/auth`.
- Access tokens are short-lived JWTs. Refresh tokens rotate and reuse revokes the session family.
- Verification uses a mock delivery adapter. No email or SMS provider is integrated yet.
- When `VERIFICATION_MOCK_OUTBOX_ENABLED=true` outside production, `GET /api/v1/auth/verify/mock-outbox` returns mock codes for local testing.

## Plans, payments, and ledger notes

- Active plans and dynamic features are listed at `GET /api/v1/plans`. Plan limits live in `plan_features`, not in application constants.
- Tour leaders and organization managers manage subscriptions under `/api/v1/subscriptions`.
- `POST /api/v1/payments/checkout` starts a sandbox checkout. Iran-style callbacks use `/api/v1/payments/callbacks/iran`. International webhooks use `/api/v1/payments/webhooks/intl`.
- Phase 3 binds `MOCK_IR` and `MOCK_INTL` only. Live Zarinpal, IDPay, and Stripe credentials are not configured.
- Money is stored and calculated as integer minor units. Ledger entries are double-entry and immutable after finalization.

## Tours, groups, and bookings notes

- Leaders manage their own tours. Organization owners and admins manage organization tours. Cross-owner private reads and mutations return `403`.
- Public discovery at `GET /api/v1/tours` returns `PUBLISHED` tours only.
- Tour groups are separate departures. Private group details and member lists require group leadership, membership, or tour management rights.
- Booking capacity is enforced with a PostgreSQL row lock on the tour group. Concurrent requests cannot overbook.
- Paid bookings use `POST /api/v1/bookings/:bookingId/checkout` and the existing Phase 3 callback endpoints.
- Map geocoding uses sandbox adapters at `GET /api/v1/maps/geocode` and `GET /api/v1/maps/reverse-geocode`. Live Neshan, Balad, Mapbox, and Google credentials are not configured.

## Live location and tour operations notes

- Location sharing is default-off. Participants grant, pause, resume, or revoke consent per tour group under `/api/v1/tour-groups/:groupId/location-consent`.
- Leaders start and end operations with `POST /api/v1/tour-groups/:groupId/operations/start` and `.../end`. Tracking is accepted only while the group is `IN_PROGRESS` and inside the configured tour window.
- Live updates use Socket.IO namespace `/location`. Clients authenticate with the access token, join `group:<groupId>`, and emit `location:update`. HTTP ingest remains available at `POST /api/v1/tour-groups/:groupId/locations`.
- Group map snapshots, checkpoints, proximity check-in, geofence rules, and leader alert acknowledgement are group-scoped. Cross-group access returns `403`.
- Users can delete their own location history. Expired history is removed by the retention policy. Coordinates are redacted from logs.

## Chat, voice, video, and Driver Mode notes

- Group chat is created with `POST /api/v1/tour-groups/:groupId/chat`. Direct chat uses `POST /api/v1/chat/direct` and requires a shared active tour group or organization.
- Message sends are idempotent on `clientMessageId`. History and receipts use cursor/limit pagination. Attachment payloads accept HTTPS URL, MIME type, size, and SHA-256 checksum metadata only.
- Realtime chat uses Socket.IO namespace `/chat`. Clients authenticate with the access token, join `conversation:<conversationId>`, send `message:send`, and catch up with `conversation:catchup`.
- Call sessions are created with `POST /api/v1/tour-groups/:groupId/calls`. Tokens come from `POST /api/v1/tour-groups/:groupId/calls/:sessionId/token` after membership checks.
- PTT floor control is atomic: acquire, release, and leader force-release. A second speaker is rejected while the floor is held.
- Driver Mode blocks manual text composition and video token publish with `DRIVER_MODE_RESTRICTED`. Preset statuses and PTT remain available.
- Live LiveKit/TURN servers are not required for API tests. Production refuses `RTC_PROVIDER=mock`.

## Memories, reviews, complaints, and moderation notes

- Media uploads start at `POST /api/v1/media/uploads`. Assets are private by default. Download URLs are short-lived and issued only after authentication and resource-level authorization.
- Group albums live under `/api/v1/tour-groups/:groupId/memories`. Cross-group access returns `403`.
- A memory becomes publicly readable only after the owner grants public-sharing consent and a leader approves it. Revoking consent removes public visibility immediately.
- Verified reviews use `POST /api/v1/bookings/:bookingId/review` and require a confirmed booking on a completed group. Published tours expose `GET /api/v1/tours/:tourId/reviews` and `GET /api/v1/tours/:tourId/rating-summary`.
- Complaints follow `OPEN -> UNDER_REVIEW -> RESOLVED | DISMISSED`. Platform moderation writes immutable `moderation_actions` and `audit_logs`.
- Live S3/MinIO credentials are not required for API tests. Production refuses `STORAGE_PROVIDER=mock`.

## Admin and operations notes

- Platform operators use `/api/v1/admin/*`. Organization owners and admins use `/api/v1/admin/orgs/:organizationId/*` and `/api/v1/admin/organizations/:organizationId`.
- The resource console API lives under `/api/v1/admin/resources`. List queries accept `page`, `pageSize`, `sort`, `search`, and JSON `filters`. CSV export is `GET /api/v1/admin/resources/:resource/export`.
- Administrative mutations write `audit_logs`. Role changes keep last-admin and self-demotion guards. Ledger journals, moderation actions, and audit logs stay read-only.
- The Quasar admin console at `apps/admin` signs in with `/api/v1/auth/login`, refreshes JWTs automatically, and is translated in English, Persian, and Arabic.
- Backup, restore, deployment, and risk notes live under [`docs/operations/`](./docs/operations/).

## Tests and checks

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

API tests expect PostgreSQL and Redis. With Compose running, the defaults in `apps/api/test/setup-env.ts` match the local database.

Load and release-candidate checks:

```bash
./infra/scripts/run-load-test.sh
./infra/scripts/verify-backup-restore.sh
./infra/scripts/verify-production-containers.sh
```

Observed Phase 9 results are in [`docs/operations/QA_AND_LOAD_TEST_REPORT.md`](./docs/operations/QA_AND_LOAD_TEST_REPORT.md).

## Docker

Local dependencies:

```bash
docker compose up -d
docker compose ps
docker compose down
```

Canonical Compose file: `infra/docker-compose.yml`. Details: [`infra/README.md`](./infra/README.md).

Production images (build from the repository root):

```bash
docker build -f apps/api/Dockerfile -t wearehere-api .
docker build -f apps/admin/Dockerfile -t wearehere-admin .
```

The API image runs as a non-root user, listens on port 3000, and handles `SIGTERM`. The admin image serves static files on port 8080.

## Documentation

- [`docs/manual/README.md`](./docs/manual/README.md) — multilingual admin and user manuals (English, فارسی, العربية). Build the offline HTML site with `pnpm docs:manual`.
- [`PROJECT_STATUS.md`](./PROJECT_STATUS.md)
- [`RELEASE_NOTES.md`](./RELEASE_NOTES.md)
- [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md)
- [`docs/adr/`](./docs/adr/)
- [`docs/admin-panel.md`](./docs/admin-panel.md)
- [`docs/operations/QA_AND_LOAD_TEST_REPORT.md`](./docs/operations/QA_AND_LOAD_TEST_REPORT.md)
- [`docs/operations/DEPLOYMENT.md`](./docs/operations/DEPLOYMENT.md)
- [`docs/operations/BACKUP_AND_RESTORE.md`](./docs/operations/BACKUP_AND_RESTORE.md)
- [`docs/operations/SECURITY_AND_OPERATIONAL_RISKS.md`](./docs/operations/SECURITY_AND_OPERATIONAL_RISKS.md)
- [`apps/mobile/README.md`](./apps/mobile/README.md)
- [`packages/contracts/README.md`](./packages/contracts/README.md)
