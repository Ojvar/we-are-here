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

Phase 1 delivers the engineering baseline only. Authentication, tours, bookings, live location, and chat are later phases.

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

| Variable              | Purpose                                |
| --------------------- | -------------------------------------- |
| `NODE_ENV`            | `development`, `test`, or `production` |
| `PORT`                | API listen port                        |
| `LOG_LEVEL`           | Pino log level                         |
| `DATABASE_URL`        | PostgreSQL connection string           |
| `REDIS_URL`           | Redis connection string                |
| `CORS_ORIGINS`        | Comma-separated browser origins        |
| `SWAGGER_ENABLED`     | Serve `/docs` when true                |
| `APP_MARKET`          | `IR`, `INTL`, or `BOTH`                |
| `SHUTDOWN_TIMEOUT_MS` | Graceful shutdown budget               |

Never commit `.env` or real secrets.

## Database

Prisma schema: `apps/api/prisma/schema.prisma`

```bash
pnpm prisma:generate
pnpm db:migrate          # create/apply a development migration
pnpm db:migrate:deploy   # apply existing migrations
pnpm db:seed             # Phase 1 seed inserts no business data
pnpm prisma:validate
```

The first migration enables PostGIS (`CREATE EXTENSION IF NOT EXISTS postgis;`).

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
