# Local infrastructure

Canonical Compose file: [`infra/docker-compose.yml`](./docker-compose.yml)

A root [`docker-compose.yml`](../docker-compose.yml) includes this file so `docker compose up -d` works from the repository root.

## Services

| Service              | Image                           | Host ports                 | Purpose                            |
| -------------------- | ------------------------------- | -------------------------- | ---------------------------------- |
| PostgreSQL + PostGIS | `postgis/postgis:16-3.4`        | 5432                       | Source of truth                    |
| Redis                | `redis:7.4.2-alpine`            | 6379                       | Cache and ephemeral state          |
| MinIO                | `bitnamilegacy/minio:2025.7.23` | 9000 (API), 9001 (console) | Local S3-compatible object storage |

Official `minio/minio` tags were not pullable from this environment's registry path, so the pinned Bitnami legacy image is used for local S3 compatibility. Production object storage remains behind the `StorageAdapter` boundary. Local and CI API tests use `STORAGE_PROVIDER=mock` unless S3-compatible credentials are configured.

## Local-only credentials

These values are for developer machines only. They are not production secrets.

- PostgreSQL: `wearehere` / `wearehere_dev_password` / database `wearehere`
- MinIO: `wearehere_minio` / `wearehere_minio_dev_password`

Copy [`.env.example`](../.env.example) to `.env` and set:

```bash
DATABASE_URL=postgresql://wearehere:wearehere_dev_password@localhost:5432/wearehere?schema=public
REDIS_URL=redis://localhost:6379
```

## Commands

```bash
docker compose up -d
docker compose ps
docker compose down
```

Named volumes persist Postgres, Redis, and MinIO data across restarts.

## Backup and restore

PostgreSQL dumps are created with [`scripts/backup-postgres.sh`](./scripts/backup-postgres.sh) and restored with [`scripts/restore-postgres.sh`](./scripts/restore-postgres.sh). Run [`scripts/verify-backup-restore.sh`](./scripts/verify-backup-restore.sh) for a non-destructive drill. Details: [`docs/operations/BACKUP_AND_RESTORE.md`](../docs/operations/BACKUP_AND_RESTORE.md).

## Phase 9 verification scripts

| Script                                                                                 | Purpose                                                                          |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [`scripts/verify-clean-db.sh`](./scripts/verify-clean-db.sh)                           | Create a fresh database, migrate, seed twice, print counts                       |
| [`scripts/run-load-test.sh`](./scripts/run-load-test.sh)                               | Start the compiled API and run the load harness                                  |
| [`scripts/load-test/run.mjs`](./scripts/load-test/run.mjs)                             | HTTP latency, 50-member group, WebSocket delivery, connection probe              |
| [`scripts/verify-production-containers.sh`](./scripts/verify-production-containers.sh) | Build images, observe production mock refusal, check health/docs/admin/`SIGTERM` |

## Phase 6 LiveKit and TURN templates

Live media is optional for local API work. Token issuance uses the sandbox mock adapter unless LiveKit credentials are configured.

| Path                                                                 | Purpose                                       |
| -------------------------------------------------------------------- | --------------------------------------------- |
| [`livekit/livekit.yaml.example`](./livekit/livekit.yaml.example)     | LiveKit server template with placeholder keys |
| [`coturn/turnserver.conf.example`](./coturn/turnserver.conf.example) | TURN/TLS relay template                       |
| [`livekit/docker-compose.rtc.yml`](./livekit/docker-compose.rtc.yml) | Optional `rtc` Compose profile                |

These files contain placeholders only. Do not bake API secrets, TURN secrets, or TLS private keys into images or git.
