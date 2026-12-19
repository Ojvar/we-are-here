# ADR-001: Monorepo and tooling

- Status: Accepted
- Date: 2026-12-19
- Phase: 1

## Context

WeAreHere will ship a NestJS API, a Vue administration panel, and later Flutter mobile clients. The repository started empty. The team needs one install, one CI pipeline, and shared TypeScript/lint rules without introducing microservices.

## Decision

Use a **pnpm workspace + Turborepo** monorepo:

- `apps/api` — NestJS modular monolith
- `apps/admin` — Vue 3 + Vite administration shell
- `apps/mobile` — Flutter placeholder until the mobile phase is approved
- `packages/config` — shared TypeScript, ESLint, and Prettier
- `packages/contracts` — shared API/event contracts
- `infra/` — Compose and infrastructure notes

Node.js is pinned to 22.x (`.nvmrc` and `engines`). pnpm is pinned through `packageManager`. TypeScript is pinned to 5.9.x because the current `typescript-eslint` release supports TypeScript `<6.1`.

## Consequences

- One lockfile and frozen-lockfile CI installs.
- Shared lint rules, including `curly: ["error", "all"]` and no explicit `any`.
- Mobile remains a documented placeholder so Phase 1 does not pretend a Flutter app exists.
