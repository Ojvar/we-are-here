# ADR-020: Verified review eligibility and auditable moderation workflow

- Status: Accepted
- Date: 2026-12-21
- Phase: 7

## Context

Public tour ratings are trustworthy only when the reviewer actually completed the trip. Complaints and content actions need an immutable trail that operators can audit later.

## Decision

- Persist `tour_reviews` linked to `tour`, `tour_group`, `booking`, and `reviewerUserId`. One review is allowed per booking and per `(tourGroupId, reviewerUserId)`.
- A review can be created only when the caller owns a `CONFIRMED` booking on a `COMPLETED` tour group. Non-participants, canceled or unconfirmed bookings, and incomplete groups are rejected with `403`. Duplicate reviews return `409`.
- Published tours expose visible reviews and an aggregate rating summary (average rating and review count).
- Persist `complaints` with target type, category, description, evidence media refs, and status workflow `OPEN -> UNDER_REVIEW -> RESOLVED | DISMISSED`. Invalid transitions return `409`.
- Persist immutable `moderation_actions` for moderator user, target, action, reason, and timestamp. Sensitive transitions also write `audit_logs`.
- Complainants can read their own complaints. Group leaders moderate their group's memory approvals. `PLATFORM_ADMIN` and `SUPPORT_AGENT` handle platform complaints and moderation actions. Unauthorized attempts return `403`.

## Consequences

- Clients cannot review a tour before the departure is completed.
- Moderation history is append-only. Phase 8 can surface these records in the admin panel without changing the write path.
