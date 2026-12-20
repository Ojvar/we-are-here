# ADR-012: Dynamic plan entitlements and commission rule versioning

- Status: Accepted
- Date: 2026-12-20
- Phase: 3

## Context

Plan limits such as active tours, group size, storage, and feature flags will change over time. Commission percentages will also change. Application code must not hardcode plan names or commercial rates, and historical charges must remain explainable after a rule change.

## Decision

- Store entitlements on `plan_features` with typed boolean, integer, or string values. `EntitlementsService` evaluates the active subscription's stored features.
- Tour, booking, and group modules in later phases must query this service instead of branching on plan codes.
- Version commission rules by `(code, version)`. Creating a new version supersedes the previous active row and never mutates historical commercial fields.
- Persist an immutable JSON snapshot of the applied rule on every `commission_transaction`.

## Consequences

- Admins can change plan limits without a code deploy.
- Finance reports can reconstruct the exact commission rule used for a past earning.
- Phase 4 entitlement enforcement should call `EntitlementsService` rather than introducing a second limits table.
