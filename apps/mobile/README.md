# WeAreHere mobile (placeholder)

The production mobile clients will be Flutter/Dart applications for Android and iOS.

Phase 1 does **not** include a runnable Flutter project. This directory reserves the mobile workspace and records the intended structure so later phases do not invent a second architecture.

## Planned stack

- Flutter and Dart
- Riverpod for state management
- GoRouter for navigation
- Dio for HTTP against `/api/v1`
- Freezed and `json_serializable` for models
- Drift only where local persistence or an offline queue is required
- Secure storage for tokens
- Flutter localization (`gen-l10n`)

## Planned layout

```text
apps/mobile/
  README.md
  apps/                 # later: traveler and leader flavors if needed
  packages/             # later: shared Dart contracts generated from packages/contracts
```

When the Flutter project is approved, generate it in this directory and keep API/event shapes aligned with `packages/contracts`. Background location will need native Android/Kotlin and iOS/Swift validation; do not assume identical behavior on both platforms.

## Out of scope for Phase 1

- Screens, navigation, and authentication
- Location permissions and background tracking
- Chat, calls, and Driver Mode
