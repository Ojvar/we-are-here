# ADR-019: Private-by-default media storage and owner-consent memory visibility

- Status: Accepted
- Date: 2026-12-21
- Phase: 7

## Context

Trip memories include personal photos. Objects must stay private unless the owner consents and a leader approves public sharing. Live S3, MinIO, ArvanCloud, or R2 credentials are not always available in local or CI environments.

## Decision

- Bind object storage through `StorageAdapter`. `STORAGE_PROVIDER=s3` uses S3-compatible presigned upload, completion verification, and short-lived signed download URLs. Otherwise a documented sandbox mock adapter is used. Production refuses `STORAGE_PROVIDER=mock`.
- Persist `media_assets` with owner, optional group/organization scope, storage key, MIME allowlist, size limit, SHA-256 checksum, `visibility`, and `status`. Default visibility is `PRIVATE`.
- Persist `memory_albums` per tour group, plus `memories`, `memory_comments`, and `memory_likes`. Likes are unique per `(memoryId, userId)` and therefore idempotent.
- Only active or past (`LEFT`) members, leaders, or tour managers of the group can upload or view group memories. Cross-group access returns `403`.
- A memory is publicly readable only when owner public-sharing consent is present **and** moderation status is `APPROVED` with visibility `PUBLIC_APPROVED`. Revoking owner consent immediately removes public visibility.
- Signed download URLs are issued only after authentication and resource-level authorization, and they expire.

## Consequences

- Clients must complete the init/upload/complete flow before attaching media to a memory.
- Local and CI tests use the mock adapter. Live bucket credentials remain an operator concern.
- Public gallery reads never expose a permanent unsigned object URL.
