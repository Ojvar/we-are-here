# ADR-009: RBAC and multi-tenant organization authorization

- Status: Accepted
- Date: 2026-12-19
- Phase: 2

## Context

Users may hold multiple global roles and may belong to multiple organizations with different organization-specific roles. Possessing a global role must never grant access to another organization's resources.

## Decision

- Store global roles on `user_roles`: `TOURIST`, `TOUR_LEADER`, `ORGANIZATION_ADMIN`, `ORGANIZATION_MEMBER`, `PLATFORM_ADMIN`, `SUPPORT_AGENT`.
- Self-registration always assigns `TOURIST`. Privileged global role assignment is restricted to `PLATFORM_ADMIN` and audited.
- Store organization membership separately on `organization_members` with roles `OWNER`, `ADMIN`, and `MEMBER`.
- Organization reads require an `ACTIVE` membership in that organization. Mutations require `OWNER` or `ADMIN` as documented on each endpoint.
- Global `ORGANIZATION_ADMIN` or `PLATFORM_ADMIN` does not bypass organization membership checks in Phase 2.
- Write `audit_logs` for registration, login, session reuse, verification, profile/preference updates, role changes, and organization membership changes.

## Consequences

- Later tour and group modules can reuse the same resource-level membership check pattern.
- Platform support access, if required later, needs an explicit audited policy rather than implicit global-role bypass.
- Organization invitation currently requires the invitee to already have an account. Email delivery of invitations is deferred with the real notification providers.
