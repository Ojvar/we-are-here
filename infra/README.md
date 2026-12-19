# Local infrastructure

Canonical Compose file: [`infra/docker-compose.yml`](./docker-compose.yml)

A root [`docker-compose.yml`](../docker-compose.yml) includes this file so `docker compose up -d` works from the repository root.

## Services

| Service              | Image                           | Host ports                 | Purpose                            |
| -------------------- | ------------------------------- | -------------------------- | ---------------------------------- |
| PostgreSQL + PostGIS | `postgis/postgis:16-3.4`        | 5432                       | Source of truth                    |
| Redis                | `redis:7.4.2-alpine`            | 6379                       | Cache and ephemeral state          |
| MinIO                | `bitnamilegacy/minio:2025.7.23` | 9000 (API), 9001 (console) | Local S3-compatible object storage |

Official `minio/minio` tags were not pullable from this environment's registry path, so the pinned Bitnami legacy image is used for local S3 compatibility. Production object storage remains behind the `ObjectStorageProvider` adapter.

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
