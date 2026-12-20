# `@wearehere/contracts`

Shared API and event contracts for WeAreHere clients (admin web, future Flutter app, and backend).

## Current scope

This workspace currently publishes:

- The versioned HTTP error payload (`ApiErrorResponse`)
- Health and readiness response shapes
- Market and adapter kind identifiers used by Iran and international provider boundaries
- Phase 2 identity enums: global roles, user status, organization member roles/status, and verification channels
- Phase 4 payment-required error code used by entitlement enforcement

Later phases will add request/response DTOs and WebSocket event contracts here before dependent clients are built. Do not duplicate those shapes in `apps/admin` or `apps/mobile`.
