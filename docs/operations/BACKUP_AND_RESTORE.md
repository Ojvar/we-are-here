# Backup and restore

PostgreSQL is the source of truth. Redis is ephemeral. Object storage needs its own bucket versioning or replication policy.

## Schedule

- Nightly custom-format `pg_dump`
- Additional dump immediately before a production migration
- Retain 7 daily, 4 weekly, and 3 monthly copies unless a stricter policy is required
- Target RPO: 24 hours for nightly dumps, near-zero if WAL archiving is added later
- Target RTO: restore a verified dump into a replacement database and repoint `DATABASE_URL`

## Backup

```bash
export DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/wearehere?schema=public'
BACKUP_FORMAT=custom ./infra/scripts/backup-postgres.sh
# or
BACKUP_FORMAT=gzip ./infra/scripts/backup-postgres.sh
```

The script writes the dump and a `.sha256` file under `infra/backups/` by default. It reads credentials from `DATABASE_URL` or standard `PG*` variables. It does not contain hardcoded passwords.

## Restore

Restore into a separate database first:

```bash
TARGET_DB=wearehere_restore_verify ./infra/scripts/restore-postgres.sh infra/backups/wearehere-wearehere-TIMESTAMP.dump
```

The restore script verifies the SHA-256 checksum and refuses to overwrite the source database unless `ALLOW_DESTRUCTIVE_RESTORE=true`.

## Verification drill

```bash
export DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/wearehere?schema=public'
./infra/scripts/verify-backup-restore.sh
```

The drill dumps the source database, checks the checksum, restores into `wearehere_restore_verify`, compares table counts and selected row counts, then drops the temporary database.

## Failure handling

- A checksum mismatch means the dump is unusable. Take a new backup.
- A restore that cannot `CREATE EXTENSION postgis` needs a PostGIS-enabled target.
- After a production restore, run `pnpm db:migrate:deploy` only if the dump is older than the current migration set.
