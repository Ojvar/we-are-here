# Admin panel

The Vue admin console in `apps/admin` is a Quasar back office for platform operators and organization admins.

## Local use

```bash
pnpm db:seed
pnpm db:seed:demo
pnpm --filter @wearehere/api dev
pnpm --filter @wearehere/admin dev
```

Open http://localhost:5173 and sign in with the seeded local platform admin. Demo accounts created by `pnpm db:seed:demo` use a separate local-only password stored in `apps/api/prisma/seed-demo.ts`. Do not reuse these credentials outside a private development database.

## What operators can do

- Platform admins can browse every registered resource, including users, organizations, catalog, bookings, finance, live operations, communication, moderation, and audit logs.
- Organization owners and admins see only resources that can be scoped to their organization.
- Support agents can read operational queues and moderate content. They cannot change platform-only finance or identity records.
- Ledger journals, ledger entries, payment transactions, moderation actions, and audit logs are read-only so financial and compliance history stays immutable.
- Location history can be read by platform admins and deleted under the existing retention rules. CSV export omits coordinates.

## Resource API

`GET /api/v1/admin/resources` returns the catalog visible to the current operator.

List endpoints use:

- `page`, `pageSize`
- `sort=field:asc|desc`
- `search` or `q`
- `filters` as a JSON object
- optional `organizationId`

Mutations go through create/update/delete plus `POST /api/v1/admin/resources/:resource/:id/actions/:action`. Every mutation writes `audit_logs`.

## UI

The console uses Quasar tables with search, filters, sorting, column visibility, bulk actions, CSV export, detail tabs, create/edit forms, toasts, dark mode, and RTL layout for Persian and Arabic.
