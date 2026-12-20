# ADR-010: Money representation and double-entry financial ledger

- Status: Accepted
- Date: 2026-12-20
- Phase: 3

## Context

Subscriptions, commissions, refunds, and payouts require exact money arithmetic and an auditable financial history. Floating-point amounts would create rounding errors and make reconciliation unsafe.

## Decision

- Store every monetary amount as integer minor units in PostgreSQL `BIGINT` / Prisma `BigInt`. JSON APIs serialize those amounts as decimal strings.
- Never use IEEE floating-point arithmetic for financial calculations. Commission math uses integer basis points.
- Record finalized money movement in `ledger_journals` plus double-entry `financial_ledger` rows. Each finalized journal must balance debits and credits per currency.
- Finalized ledger entries are immutable. Database triggers reject updates and deletes. Corrections and refunds create compensating reversal journals.
- Keep running leader totals in `leader_balances`, derived from earnings, holds, reservations, and payouts.

## Consequences

- Clients must treat money fields as strings, not JSON numbers.
- Later booking payments can reuse the same ledger posting and reversal path.
- Reporting queries should sum minor units and format for display outside the ledger.
