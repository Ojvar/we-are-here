# ADR-013: Tour/group separation and concurrency-safe booking capacity

- Status: Accepted
- Date: 2026-12-20
- Phase: 4

## Context

A published tour is a catalog product. Actual departures have their own leaders, members, capacity, and lifecycle. Concurrent booking requests for the last seats must never overbook.

## Decision

- Store catalog data on `tours`, `tour_categories`, `tour_schedules`, `tour_stops`, and `tour_media`.
- Store each departure as a separate `tour_groups` row with `tour_group_leaders` and `tour_group_members`.
- Keep booking state on `bookings` and `booking_participants`.
- Enforce capacity inside a Prisma interactive transaction by locking the tour group row with `SELECT ... FOR UPDATE`, then incrementing `reserved_seats` or `confirmed_seats`. A database check constraint also rejects `reserved_seats + confirmed_seats > capacity`.
- Tour lifecycle is `DRAFT -> PUBLISHED -> ARCHIVED`. Published tours with active bookings cannot change price, timezone, or drop capacity below occupied seats.
- Paid bookings reuse Phase 3 checkout, callback verification, versioned commission snapshots, double-entry ledger posting, and leader balances. They do not introduce a second money path.
- Plan limits are read from stored `plan_features` through `EntitlementsService`. Application code does not branch on plan names.

## Consequences

- Group operations and live-trip features in later phases attach to `tour_groups`, not to the catalog tour.
- Capacity races are decided by PostgreSQL row locks rather than in-memory counters.
- Canceling a paid confirmed booking refunds through the Phase 3 payment service and releases seats.
