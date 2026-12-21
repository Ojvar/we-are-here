# QA and load-test report

Review date: 2026-12-21. These are acceptance-test observations from the Phase 9 workspace. They are not production guarantees.

## Environment

| Item           | Observed value                                                                            |
| -------------- | ----------------------------------------------------------------------------------------- |
| Host           | Cursor Cloud Agent VM, Ubuntu 24.04.5 LTS, 4 vCPU                                         |
| Node.js        | v22.24.0                                                                                  |
| pnpm           | 10.33.4                                                                                   |
| PostgreSQL     | 16.16 with PostGIS 3.4, local cluster on port 5432                                        |
| Redis          | 7.0.15, local server on port 6379                                                         |
| API under load | Compiled `apps/api/dist/main.js`, `NODE_ENV=development`, port 3010                       |
| Docker         | 29.1.3, overlay2                                                                          |
| Live providers | Not configured. Sandbox payment, map, LiveKit token, and mock storage adapters were used. |

File-descriptor limit observed: `ulimit -n` = 524288. The VM allowed the 1,000-connection probe.

## Critical-journey QA

Command:

```bash
pnpm --filter @wearehere/api exec vitest run src/qa/phase9.critical-journey.spec.ts src/qa/phase9.security.spec.ts
```

Observed after the Phase 9 fixes: both files passed as part of `pnpm --filter @wearehere/api test` (`36` files, `117` tests).

The journey covers registration/login/refresh, organization setup, plan subscription and entitlements, paid booking checkout/callback, commission snapshot, balanced ledger, live location, checkpoint/geofence, chat idempotency and reconnect catch-up, LiveKit token issuance, PTT floor control, Driver Mode, private media, memory consent/approval, verified review, complaint moderation, and admin dashboard/audit writes.

## Defects found and fixed

1. **P1 authorization:** `GET /api/v1/managed-tours/:tourId` allowed any authenticated caller to read a `PUBLISHED` tour through the managed serializer, including `ownerUserId`. `TourAuthzService.requirePrivateRead` now requires manage rights. Public reads remain on `GET /api/v1/tours/:tourId`.
2. **P1 rate-limit gap:** `POST /api/v1/auth/refresh` was not rate-limited. Refresh now consumes the Redis auth limiter by IP.

## Load and performance methodology

Script: [`infra/scripts/run-load-test.sh`](../../infra/scripts/run-load-test.sh)

1. Build the API.
2. Start the compiled server against local PostgreSQL and Redis.
3. Run [`infra/scripts/load-test/run.mjs`](../../infra/scripts/load-test/run.mjs).
4. Stop the API with `SIGTERM`.

Workload:

- 200 HTTP samples at concurrency 10 across `/api/v1/health`, `/api/v1/health/ready`, `/api/v1/plans`, and `/api/v1/tours`
- One 50-member tour group, 102 Socket.IO connections (`/location` + `/chat` for leader and 50 members)
- 10 chat sends and 10 location updates, measuring time until fan-out wait completed or 2 seconds
- 1,000 concurrent HTTP `/api/v1/health` requests in batches of 50
- 1,000 concurrent Socket.IO `/chat` connections using 20 reused access tokens

## Observed results

Generated at `2026-12-21T15:31:42.755Z`.

### HTTP latency target: API p95 < 500 ms

| Metric             | Observed                 |
| ------------------ | ------------------------ |
| Samples / failures | 200 / 0                  |
| Throughput         | 410.25 req/s             |
| p50                | 17.12 ms                 |
| p95                | 60.97 ms                 |
| p99                | 144.26 ms                |
| max                | 153.68 ms                |
| Target met         | Yes, in this environment |

### WebSocket delivery target: < 2 seconds

| Path                            | p50      | p95      | p99      | Target met |
| ------------------------------- | -------- | -------- | -------- | ---------- |
| Chat send-to-fan-out wait       | 8.52 ms  | 18.56 ms | 18.56 ms | Yes        |
| Location update-to-fan-out wait | 12.58 ms | 23.53 ms | 23.53 ms | Yes        |

50-member group: 50 members booked, operations started, 102 sockets opened in 531 ms.

### Concurrent connections

| Probe             | Target | Opened | Duration | Error |
| ----------------- | ------ | ------ | -------- | ----- |
| HTTP health       | 1,000  | 1,000  | 583 ms   | none  |
| Socket.IO `/chat` | 1,000  | 1,000  | 3,031 ms | none  |

The Socket.IO probe reused 20 authenticated users. It measures connection capacity, not 1,000 distinct accounts.

## Limits of this report

- Single API process, local PostgreSQL/Redis, no TLS terminator, no mobile clients
- No Redis Socket.IO adapter / multi-instance fan-out
- No live Zarinpal, IDPay, Stripe, Neshan, Mapbox, LiveKit SFU, TURN, or S3/MinIO traffic
- Numbers can change on different hardware, data volume, or network conditions
