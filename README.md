# WeAreHere

Tourism and tour-management platform for Iran and international markets. Travelers, tour leaders, and organizations use WeAreHere to publish tours, manage groups, and coordinate live trips.

This repository is a pnpm + Turborepo monorepo:

| Path                 | Role                                          |
| -------------------- | --------------------------------------------- |
| `apps/api`           | NestJS modular monolith (`/api/v1`)           |
| `apps/admin`         | Vue 3 administration shell                    |
| `apps/mobile`        | Flutter placeholder (no app yet)              |
| `packages/config`    | Shared TypeScript, ESLint, Prettier           |
| `packages/contracts` | Shared API/event contracts                    |
| `infra/`             | Docker Compose and local infrastructure notes |
| `docs/adr/`          | Architecture Decision Records                 |

Phase 4 delivers tours, bookings, and groups on top of identity and the financial foundation. Live location and chat are later phases.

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
- Liveness: http://localhost:3000/health
- Readiness: http://localhost:3000/ready
- Admin: http://localhost:5173

## Environment variables

See [`.env.example`](./.env.example). Required API variables:

| Variable                           | Purpose                                 |
| ---------------------------------- | --------------------------------------- |
| `NODE_ENV`                         | `development`, `test`, or `production`  |
| `PORT`                             | API listen port                         |
| `LOG_LEVEL`                        | Pino log level                          |
| `DATABASE_URL`                     | PostgreSQL connection string            |
| `REDIS_URL`                        | Redis connection string                 |
| `CORS_ORIGINS`                     | Comma-separated browser origins         |
| `SWAGGER_ENABLED`                  | Serve `/docs` when true                 |
| `APP_MARKET`                       | `IR`, `INTL`, or `BOTH`                 |
| `SHUTDOWN_TIMEOUT_MS`              | Graceful shutdown budget                |
| `JWT_ACCESS_SECRET`                | HMAC secret for access tokens           |
| `JWT_ACCESS_TTL_SECONDS`           | Access-token lifetime                   |
| `JWT_REFRESH_TTL_SECONDS`          | Refresh-token lifetime                  |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS`   | Auth rate-limit window                  |
| `AUTH_RATE_LIMIT_MAX_ATTEMPTS`     | Auth attempts per window                |
| `VERIFICATION_CODE_TTL_SECONDS`    | Verification code lifetime              |
| `VERIFICATION_PROVIDER`            | `mock` in Phase 2                       |
| `VERIFICATION_MOCK_OUTBOX_ENABLED` | Dev/test mock outbox                    |
| `PAYMENT_PROVIDER`                 | `mock` sandbox adapters in Phase 3      |
| `PAYMENT_MOCK_CALLBACK_SECRET`     | HMAC secret for sandbox callbacks       |
| `PAYOUT_HOLD_SECONDS`              | Hold window before earnings are payable |
| `PAYOUT_MIN_AMOUNT_MINOR`          | Minimum payout amount in minor units    |
| `MAP_PROVIDER`                     | `mock` sandbox adapters in Phase 4      |

Never commit `.env` or real secrets.

## Database

Prisma schema: `apps/api/prisma/schema.prisma`

```bash
pnpm prisma:generate
pnpm db:migrate          # create/apply a development migration
pnpm db:migrate:deploy   # apply existing migrations
pnpm db:seed             # Registers sandbox payment providers and default tour categories
pnpm prisma:validate
```

The first migration enables PostGIS (`CREATE EXTENSION IF NOT EXISTS postgis;`). Phase 2 adds identity, organization, and audit tables. Phase 3 adds plans, subscriptions, payments, commissions, payouts, and the double-entry ledger. Phase 4 adds tours, schedules, groups, bookings, and PostGIS meeting-point/stop geography.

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

## Tests and checks

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

API tests expect PostgreSQL and Redis. With Compose running, the defaults in `apps/api/test/setup-env.ts` match the local database.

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

- [`PROJECT_STATUS.md`](./PROJECT_STATUS.md)
- [`docs/adr/`](./docs/adr/)
- [`apps/mobile/README.md`](./apps/mobile/README.md)
- [`packages/contracts/README.md`](./packages/contracts/README.md)
