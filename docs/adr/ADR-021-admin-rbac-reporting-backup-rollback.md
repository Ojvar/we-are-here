# ADR-021: Admin RBAC scoping, operational reporting, and backup/rollback strategy

- Status: Accepted
- Date: 2026-12-21
- Phase: 8

## Context

Operators need a single admin console for users, organizations, tours, subscriptions, complaints, and audit history. Organization owners and admins must stay inside their tenant. Production also needs a documented backup, restore, and rollback path.

## Decision

- Keep admin APIs inside the existing NestJS modular monolith under `/api/v1/admin`.
- `PLATFORM_ADMIN` has platform-wide mutation rights. `SUPPORT_AGENT` can read operational queues, dashboards, complaints, memories, and audit logs.
- Organization `OWNER` and `ADMIN` memberships receive org-scoped dashboard, member, tour, subscription, complaint, memory, support, and audit views. Cross-organization and platform-only routes return `403`.
- Every administrative mutation writes `audit_logs` with actor, action, target type/id, and metadata. Role revocation keeps last-admin and self-demotion guards.
- Operational dashboards return live database counts and stringified minor-unit financial totals.
- PostgreSQL backups use `pg_dump` custom or gzip format, SHA-256 checksums, and restore into a separate verification database by default.
- Application rollback prefers the previous container image plus `prisma migrate deploy`. Destructive down-migrations are a last resort and require a verified backup.

## Consequences

- The Vue admin panel can share one API client and route guard model for platform and organization operators.
- Support work stays auditable without introducing a separate ticketing product in Phase 8.
- Restore drills can run without touching the source database.
