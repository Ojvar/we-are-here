# ADR-016: Socket.IO live location fan-out, idempotency, and geofence alerts

- Status: Accepted
- Date: 2026-12-20
- Phase: 5

## Context

Leaders and participants need near-real-time group location updates. The transport must reuse existing JWT sessions, keep rooms group-scoped, and tolerate reconnects, stale timestamps, and duplicate client events.

## Decision

- Serve a NestJS Socket.IO gateway on namespace `/location`. Connections authenticate with the existing access-token verification and session-family checks.
- Room joins use `group:<groupId>` and succeed only for active members or leaders of that group. Fan-out never leaves the room.
- HTTP `POST /tour-groups/:groupId/locations` is the fallback ingest path and uses the same consent, membership, window, stale, and dedupe rules.
- Deduplicate by `(tourGroupId, userId, clientEventId)` and by identical `(tourGroupId, userId, recordedAt)`.
- If `recordedAt` is older than the stored current point, append history when the event is new, but do not overwrite `member_current_locations`.
- Evaluate circular geofences and route-stop deviation on ingest. Persist `location_alerts` with cooldown so repeated exits do not spam. Leaders acknowledge alerts.

## Consequences

- Clients must re-join the group room after reconnect.
- Redis adapter fan-out across multiple API instances is deferred; Phase 5 runs in the modular monolith process.
- Chat, LiveKit, and Driver Mode remain out of scope until Phase 6.
