# ADR-022: MVP QA, hardening, and release candidate

- Status: Accepted
- Date: 2026-12-21
- Phase: 9

## Context

Phases 1–8 delivered the MVP modules. Phase 9 must prove the critical journey, measure initial performance targets, verify clean-database seed and backup/restore, and publish an honest release-candidate record without deploying to production.

## Decision

- Keep a full-stack critical-journey Vitest suite and a security regression suite in `apps/api`.
- Require manage rights for `GET /managed-tours/:tourId`, including published tours.
- Rate-limit refresh in Redis by IP, matching the existing auth limiter.
- Seed baseline providers, categories, plans, a default commission rule, and a local admin idempotently.
- Record load, container, and backup observations as test-environment evidence, not production SLOs.
- Treat missing live providers, Flutter devices, and production boot as documented NO-GO items.

## Consequences

- CI now seeds after migrate deploy so the baseline seed stays executable.
- Production deployment remains blocked until live payment and map adapters exist and production configuration can boot.
- Load scripts live under `infra/scripts/` and are run locally, not as a CI gate.
