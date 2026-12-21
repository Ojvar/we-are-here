# ADR-017: Chat architecture, idempotency, and Socket.IO reconnect

- Status: Accepted
- Date: 2026-12-21
- Phase: 6

## Context

Tour groups need durable group chat and authorized direct chat. Clients reconnect on mobile networks, so message retries must not create duplicates. Conversation access must stay resource-scoped.

## Decision

- Persist `chat_conversations`, `chat_participants`, `chat_messages`, and `chat_message_receipts`.
- `GROUP` conversations are unique per tour group. `DIRECT` conversations are unique per sorted user pair and require a shared active tour group or organization.
- Only active members or leaders of the tour group can read or send in a group conversation. Direct chat re-checks shared authorization on every access. Cross-group and cross-organization access returns `403`.
- Deduplicate sends by `(conversationId, senderId, clientMessageId)`.
- Message history and receipt lists use cursor/limit pagination. Reconnect catch-up accepts `afterMessageId` or an ISO timestamp.
- Serve Socket.IO namespace `/chat` with the same JWT handshake and session-family checks as `/location`. Room joins are authorized per conversation or group.

## Consequences

- Clients must re-join conversation rooms after reconnect and then call catch-up.
- Attachment payloads store URL, MIME type, size, and checksum only. Private album storage remains a Phase 7 concern.
- Redis adapter fan-out across multiple API instances stays deferred.
