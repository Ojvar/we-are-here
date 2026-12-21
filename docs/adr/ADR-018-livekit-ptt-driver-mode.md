# ADR-018: LiveKit voice/video, PTT floor control, TURN/NAT, and Driver Mode

- Status: Accepted
- Date: 2026-12-21
- Phase: 6

## Context

Leaders and participants need group voice, video, and push-to-talk without leaking media tokens across groups. Drivers need distraction-minimizing restrictions. LiveKit and TURN credentials are not always available in local or CI environments.

## Decision

- Bind RTC through `LiveKitAdapter`. When `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` are configured, the API signs LiveKit JWTs. Otherwise a documented sandbox mock adapter is used. `RTC_PROVIDER=mock` is refused in production.
- Persist `call_sessions` (`VOICE`, `VIDEO`, `PTT`), `call_participants`, `ptt_floor_events`, `driver_mode_sessions`, and `call_quality_events`.
- `POST /tour-groups/:groupId/calls/:sessionId/token` verifies active group membership and session state. Optional plan features `voice_calls`, `video_calls`, and `ptt_calls` are enforced only when present on the owner's active plan.
- PTT uses an atomic row lock on `call_sessions`. Only one unexpired floor holder is allowed. Leaders can force-release. Floor grants expire after `PTT_FLOOR_TTL_SECONDS`.
- Driver Mode is per user and tour group. While active, the API blocks manual text composition and video token publish with `DRIVER_MODE_RESTRICTED`, and still allows PTT/audio and preset statuses `ARRIVING_SOON`, `STOPPING_NOW`, `NEED_ASSISTANCE`, and `ALL_CLEAR`.
- Connection quality events `QUALITY_DEGRADED`, `RECONNECTING`, `ICE_FAILED`, and `DISCONNECTED` are stored and fanned out with fallback guidance, including audio-only downgrade when video degrades.
- TURN/LiveKit deployment templates live under `infra/` with placeholder secrets only.

## Consequences

- Live media still requires a reachable LiveKit and TURN deployment. Local and CI tests sign tokens without joining a real SFU.
- Real-device Android/iOS call quality and Driver Mode UX remain unverified until mobile clients exist.
