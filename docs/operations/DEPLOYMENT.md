# Deployment

This runbook covers a single-region WeAreHere API and admin deployment. It does not automate production rollout.

## Production environment checklist

- Node.js 22.12+ images, non-root runtime users, and container healthchecks
- PostgreSQL 16 with PostGIS, Redis, and object storage credentials supplied at runtime
- TLS termination in front of the API and admin
- `NODE_ENV=production`
- `SWAGGER_ENABLED=false` unless an internal docs host is required
- `VERIFICATION_PROVIDER`, `PAYMENT_PROVIDER`, `MAP_PROVIDER`, `RTC_PROVIDER`, and `STORAGE_PROVIDER` set to live adapters
- Mock adapters refused by production configuration
- Secrets injected from the host or secret manager, never baked into images

## Required environment variables

See [`.env.example`](../../.env.example). Production must set at least:

| Variable                                | Purpose                                                |
| --------------------------------------- | ------------------------------------------------------ |
| `DATABASE_URL`                          | PostgreSQL connection string                           |
| `REDIS_URL`                             | Redis connection string                                |
| `JWT_ACCESS_SECRET`                     | Access-token HMAC secret, 32+ characters               |
| `CORS_ORIGINS`                          | Admin and client browser origins                       |
| `PAYMENT_MOCK_CALLBACK_SECRET`          | Required by schema even when live payments are enabled |
| `STORAGE_PROVIDER` / bucket credentials | Media storage                                          |
| `LIVEKIT_*`                             | Required when `RTC_PROVIDER=livekit`                   |

## Build and migrate

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm db:migrate:deploy
docker build -f apps/api/Dockerfile -t wearehere-api .
docker build -f apps/admin/Dockerfile --build-arg VITE_API_BASE_URL=https://api.example.invalid -t wearehere-admin .
```

Apply schema changes with `prisma migrate deploy` before shifting traffic to a new API image.

## Health and readiness

- Liveness: `GET /health` and `GET /api/v1/health`
- Readiness: `GET /ready` and `GET /api/v1/health/ready`

Readiness checks PostgreSQL and Redis. Do not send traffic to an instance whose readiness probe is failing.

## Graceful shutdown

The API image uses `STOPSIGNAL SIGTERM`. Nest shutdown hooks drain in-flight requests within `SHUTDOWN_TIMEOUT_MS`. Give the orchestrator a termination grace period longer than that timeout.

## Rollback

1. Keep the previous API and admin image tags.
2. Shift traffic back to the previous images.
3. Prefer a forward-fix migration if the new schema is backward compatible.
4. If a migration must be reversed, restore from the latest verified backup using [`BACKUP_AND_RESTORE.md`](./BACKUP_AND_RESTORE.md) rather than inventing an untested down migration.
5. Confirm `/ready` and a smoke login before reopening traffic.

Do not roll back by deleting production volumes.
