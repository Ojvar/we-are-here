# ADR-015: Live location privacy, consent, tour-window enforcement, and retention

- Status: Accepted
- Date: 2026-12-20
- Phase: 5

## Context

Live trip coordination needs participant locations, but location is sensitive personal data. Tracking must never start from a default-on setting, must stay inside a tour group's operational window, and must be deletable.

## Decision

- Store explicit per-user, per-tour-group consent in `location_consents`, with grant/pause/resume/revoke timestamps and an append-only `location_consent_events` audit trail.
- Consent is default-off. Location writes and live sharing require `GRANTED` + `LIVE` + `revoked_at IS NULL` for that exact group.
- Tracking is allowed only when the group is `IN_PROGRESS` and the current time is inside `[startsAt - preStartGrace, endsAt + postEndGrace]`. Grace defaults to `0`. Leaders start and end operations through explicit endpoints; completing or canceling a group deletes `member_current_locations`.
- Persist the latest point in `member_current_locations` and append-only points in `location_history`.
- Retain history for `LOCATION_HISTORY_RETENTION_DAYS`, or `LOCATION_HISTORY_RETENTION_HOURS` when set. Users can delete their own group history. Platform admins can purge expired rows.
- Do not log coordinates. Location reads require authenticated group membership or leadership. Cross-group and cross-organization access returns `403`.

## Consequences

- Mobile clients must collect consent before sending points.
- A paused or revoked consent immediately removes the current location and rejects further writes.
- Real-device battery and network measurement is deferred until the Flutter client exists.
