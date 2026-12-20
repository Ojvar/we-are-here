# ADR-014: Map and geo provider adapter boundary

- Status: Accepted
- Date: 2026-12-20
- Phase: 4

## Context

WeAreHere serves Iran and international markets. Geocoding and routing vendors differ by market, and domain modules must not import a map SDK. Phase 4 needs a replaceable boundary without live credentials.

## Decision

- Extend `MapProvider` with geocode, reverse geocode, and route operations.
- Bind documented sandbox adapters only:
  - `MOCK_NESHAN` for Iran (Neshan/Balad-shaped)
  - `MOCK_OSM` for international markets (Mapbox/OpenStreetMap/Google-shaped)
- Select adapters through `MapProviderRegistry` using market `IR` or `INTL`.
- Validate latitude `-90..90`, longitude `-180..180`, and IANA timezones before persistence or adapter calls.
- Store meeting points and stops as validated coordinates plus PostGIS `geography(Point,4326)` columns.

## Consequences

- Live Neshan, Balad, Mapbox, OpenStreetMap, or Google credentials are not configured in Phase 4.
- Production cannot start with `MAP_PROVIDER=mock`.
- A later live adapter can replace a mock without changing tour or booking services.
