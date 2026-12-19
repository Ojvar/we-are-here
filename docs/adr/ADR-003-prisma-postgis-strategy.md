# ADR-003: Prisma and PostGIS strategy

- Status: Accepted
- Date: 2026-12-19
- Phase: 1

## Context

PostgreSQL is the source of truth. Spatial queries for meeting points, routes, and live location need PostGIS. Schema changes must be versioned. Prisma ORM 8 is currently a pre-release whose CLI does not match the migrate/generate workflow required here, so Phase 1 pins **Prisma ORM 7.10.1**.

## Decision

- Use Prisma Migrate for all schema changes. No ad-hoc production DDL.
- Enable PostGIS in the first migration with `CREATE EXTENSION IF NOT EXISTS postgis;`.
- Keep a Phase 1 `schema_bootstrap` table so the Prisma schema has a model before business tables exist.
- Use the Prisma 7 driver adapter (`@prisma/adapter-pg`) and `prisma.config.ts` for `DATABASE_URL`.
- Spatial columns will use `Unsupported("geography")` or `Unsupported("geometry")` plus parameterized SQL when those tables are introduced. Prisma Client is not treated as a full GIS query builder.

## Consequences

- Local and CI databases must use a PostGIS image (`postgis/postgis:16-3.4`).
- Future spatial indexes and queries will be reviewed as SQL, not assumed from Prisma model syntax alone.
- Prisma major upgrades, including a future stable Prisma 8, require a dedicated ADR.
