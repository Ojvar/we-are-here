# Project status

## Phase 0 — Repository Audit and Architecture Baseline

- Status: **DONE** (approved)
- Result: empty greenfield repository on `master` (`31d7b54` Initial commit)
- Approved defaults: pnpm + Turborepo monorepo, NestJS modular monolith, Vue 3 admin shell, Flutter placeholder, Prisma + PostGIS, adapter boundaries for Iran and international markets

## Phase 1 — Foundation and Engineering Baseline

- Status: **DONE** (approved and merged)
- Scope delivered:
  - Monorepo root, strict TypeScript, ESLint (`curly: all`, no explicit `any`), Prettier
  - NestJS API foundation: `/api/v1`, Zod env validation, structured logging, error contract, Helmet/CORS, Swagger `/docs`, Prisma + PostGIS migration, `/health` and `/ready`
  - Vue 3 admin shell with smoke test
  - Docker Compose (PostGIS, Redis, MinIO) and production Dockerfiles
  - GitHub Actions CI
  - README, ADRs 001–007, this status file
- Out of scope: authentication, users, organizations, plans, tours, bookings, groups, location, chat, and other Phase 2+ business features

## Phase 2 — Identity, Accounts, and Organizations

- Status: **DONE** (implementation complete; awaiting explicit approval before Phase 3)
- Scope delivered:
  - Identity schema: users, profiles, preferences, global roles, sessions/families, verifications
  - Organizations and organization membership, distinct from global roles
  - Audit logs for sensitive account, session, role, and membership actions
  - Auth endpoints: register, login, refresh rotation/reuse detection, logout, logout-all, session revocation
  - Argon2id password hashing, JWT access tokens, Redis auth rate limiting
  - Email/phone verification behind a mock delivery adapter
  - `/users/me` profile and preferences, privileged global role assignment
  - Organization CRUD and membership management with resource-level authorization
  - ADRs 008–009, Swagger updates, unit and API tests
- Out of scope: plans/subscriptions, payments/ledger, tours, bookings, groups, live locations, chat, calls, media/memories, reviews/complaints

## Next

Phase 3 — Plans, Subscriptions, and Financial Foundation, after explicit approval.
