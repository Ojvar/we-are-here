# ADR-002: Modular monolith boundaries

- Status: Accepted
- Date: 2026-12-19
- Phase: 1

## Context

Expected initial scale is about 1,000–10,000 users. The product needs clear domain boundaries (identity, tours, bookings, location, chat) without the operational cost of microservices.

## Decision

Implement the backend as a **NestJS modular monolith**.

Phase 1 establishes foundation modules only:

- `src/config` — validated environment
- `src/common` — logging, correlation IDs, exception filter
- `src/database` — Prisma and Redis
- `src/health` — liveness and readiness
- `src/integrations` — provider adapter interfaces for payments, maps, SMS, object storage, and LiveKit

Later phases add domain modules (`identity`, `organizations`, `tours`, `bookings`, `groups`, `locations`, `chat`, and others) behind the same process boundary. Controllers stay thin. Business rules live in application services.

Iran and international markets bind different adapters through the integration interfaces. Domain modules must not import provider SDKs directly.

## Consequences

- Module folders can grow without a network split.
- Cross-module access goes through exported services, not deep imports of another module's internals.
- Microservices remain unjustified until measured scale or team structure requires them.
