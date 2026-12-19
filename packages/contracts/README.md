# `@wearehere/contracts`

Shared API and event contracts for WeAreHere clients (admin web, future Flutter app, and backend).

## Phase 1 scope

This workspace currently publishes:

- The versioned HTTP error payload (`ApiErrorResponse`)
- Health and readiness response shapes
- Market and adapter kind identifiers used by Iran and international provider boundaries

Phase 2 and later will add request/response DTOs and WebSocket event contracts here before dependent clients are built. Do not duplicate those shapes in `apps/admin` or `apps/mobile`.
