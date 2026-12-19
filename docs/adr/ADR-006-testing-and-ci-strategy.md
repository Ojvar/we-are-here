# ADR-006: Testing and CI strategy

- Status: Accepted
- Date: 2026-12-19
- Phase: 1

## Context

Phase 1 must prove the engineering baseline: configuration validation, health/readiness, error handling, admin shell, and container builds. Later phases will add authorization, booking concurrency, and payment idempotency tests.

## Decision

- API tests use Vitest + Supertest. Admin tests use Vitest + Vue Test Utils. NestJS 12 is ESM-only, so Vitest is the API runner.
- Baseline API coverage includes config parsing, log redaction, health/readiness HTTP behavior, and the centralized exception filter.
- Readiness tests run against real PostgreSQL and Redis in local verification and in GitHub Actions service containers.
- CI (`.github/workflows/ci.yml`) runs frozen-lockfile install, Prettier, Prisma generate/validate, migrate deploy, lint, type-check, tests, build, and Docker image builds.
- Tests are not deleted or weakened to make CI pass.

## Consequences

- CI needs PostGIS and Redis services before API tests.
- Flutter tests are deferred until the mobile project exists.
- Phase 2 will add auth flow and cross-organization authorization tests on this pipeline.
