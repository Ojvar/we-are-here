# Known issues

These items are deferred or blocked by missing hardware, credentials, or later product work. They are not hidden failures of the Phase 9 sandbox verification.

## External integrations not verified live

- Flutter mobile application is still a placeholder. Android/iOS real-device builds, GPS, background location, and PTT audio are **NOT VERIFIED**.
- Live Zarinpal, IDPay, and Stripe credentials are not configured. Payments use sandbox `MOCK_IR` / `MOCK_INTL` adapters only.
- Live Neshan, Balad, Mapbox, OpenStreetMap, and Google credentials are not configured. Maps use sandbox adapters only.
- Live LiveKit SFU and TURN servers were not running. API tests sign tokens with configured test keys and do not join a live room.
- Live S3, MinIO, ArvanCloud, or R2 credentials were not used for Phase 9 runtime verification. Local/CI media uses the sandbox storage adapter.

## Production boot gap

`NODE_ENV=production` refuses mock payment, map, RTC, and storage adapters. The current schema still only accepts `PAYMENT_PROVIDER=mock` and `MAP_PROVIDER=mock`, and live payment/map adapters are not implemented. A production API process therefore cannot boot until those live adapters exist. Phase 9 observed this refusal:

```text
Invalid environment configuration: PAYMENT_PROVIDER=mock is a sandbox adapter and cannot be used in production
```

## Operational gaps

- Redis Socket.IO adapter for multi-instance fan-out is not implemented. Load results are from one API process.
- Unpaid booking auto-expiry worker is not implemented. Reserved unpaid seats stay reserved until cancel or later work.
- Email/SMS verification still uses the mock delivery adapter.
- Global request rate limiting exists for register, login, and refresh. Other write endpoints are not globally rate-limited.
- `pnpm audit` still reports 5 development-only advisories (`minimatch` / `glob` through admin test tooling and `@nestjs/cli`). `pnpm audit --prod` reported no known vulnerabilities.

## Test-environment caveats

- Load numbers in [`docs/operations/QA_AND_LOAD_TEST_REPORT.md`](./docs/operations/QA_AND_LOAD_TEST_REPORT.md) are VM observations, not SLOs.
- Production container health checks were executed with `NODE_ENV=development` because production boot is blocked as described above.
