# Security and operational risks

Review date: 2026-12-21. Commands were re-executed in the Phase 9 workspace against the local toolchain.

## Dependency audit

Initial `pnpm audit --prod` reported 10 vulnerabilities, including one critical `fast-xml-parser` advisory through `@aws-sdk/client-s3`. Initial full `pnpm audit` reported 15 vulnerabilities.

Safe overrides were applied:

```json
"overrides": {
  "fast-xml-parser": "5.12.1",
  "effect": "3.22.1"
}
```

Observed results after the overrides:

- `pnpm audit --prod`: `No known vulnerabilities found` (exit 0)
- `pnpm audit`: `5 vulnerabilities found` / `Severity: 1 low | 4 moderate` (exit 1)

Remaining advisories are development or test-tooling only:

| Severity | Package   | Path                                                 | Mitigation                                                             |
| -------- | --------- | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| moderate | minimatch | `@vue/test-utils` -> `js-beautify` -> `editorconfig` | Dev-only. Do not expose the admin test toolchain in production images. |
| moderate | glob      | `@vue/test-utils` -> `js-beautify`                   | Dev-only.                                                              |
| moderate | minimatch | same test path                                       | Dev-only.                                                              |
| moderate | glob      | same test path                                       | Dev-only.                                                              |
| low      | minimatch | `@nestjs/cli`                                        | Dev-only CLI dependency.                                               |

Re-run `pnpm audit` and `pnpm audit --prod` before each release candidate.

## Secrets and container checks

- `.env.example` and docs use placeholders such as `USER`, `PASSWORD`, and `CHANGE_ME`.
- Dockerfiles do not copy `.env` files. `.dockerignore` excludes `.env` and `.env.*`.
- API image runs as non-root user `wearehere` and defines a `/health` healthcheck.
- Admin image uses `nginxinc/nginx-unprivileged` and a healthcheck on port 8080.
- Backup scripts read credentials from `DATABASE_URL` or `PG*` variables and do not hardcode production secrets.

## Ranked operational risks

1. **Unverified restore** — A dump that was never restored can fail during an incident. Mitigation: run `infra/scripts/verify-backup-restore.sh` after every backup policy change and before production migrations.
2. **Migration rollback without a dump** — Prisma migrations are forward-first. Mitigation: take a custom-format dump immediately before `prisma migrate deploy`, then roll the API image back if the release fails.
3. **Admin session theft** — Access tokens live in `sessionStorage`. Mitigation: keep access-token TTL short, use HTTPS, and restrict `CORS_ORIGINS`.
4. **Last platform admin lockout** — Self-demotion and last-admin guards reduce accidental lockout, but a suspended sole admin still needs a break-glass database procedure. Mitigation: keep at least two active `PLATFORM_ADMIN` accounts.
5. **Organization admin overreach** — Org owners can suspend or archive only their organization's tours. Cross-org and platform-only routes return `403`.
6. **Mock providers in production** — Production configuration already refuses mock verification, payment, map, RTC, and storage adapters. Do not weaken those checks.
7. **Redis or Postgres outage** — Readiness fails closed. Keep Compose/orchestrator probes on `/ready` or `/api/v1/health/ready`.
