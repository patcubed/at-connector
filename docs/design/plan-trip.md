# Phase 2: plan_trip (approved design)

**Date:** 2026-12-07  
**Status:** Approved (revised after architecture + security review)  
**North star:** Public Claude directory listing under Kotui Access. Personal usefulness is the build path; multi-model MCP portability is a constraint; ChatGPT directory is optional (their unofficial-connector rule may block it).

## Goal

Add `plan_trip` so the connector answers “how do I get from A to B by time T?” with multi-leg journeys, then harden the listing materials and abuse controls needed for a public Claude connector.

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Router | Self-hosted OpenTripPlanner 2 (pinned image) on AT GTFS + Auckland OSM | Free data, no Google result terms, fits a public listing |
| OTP API | GTFS GraphQL at `/otp/gtfs/v1`, query `planConnection` | Current OTP 2.7 API; not Transmodel; not legacy REST |
| Google Routes | Out of scope for launch | Cost and terms; private spike only if OTP stalls |
| Place inputs | Stop code/id, unique stop name, or lat/lon inside Auckland | Matches existing tools; free-text street geocoding deferred |
| Parent stations | “Did you mean” platforms (codes), not auto-plan from station centroid | Avoids OTP snapping to the wrong platform/edge |
| Live data (Phase 2) | Drop itineraries whose transit leg is `CANCELED` or board-stop `SKIPPED` | Keeps users off dead services; delay *shifting* deferred until real OTP↔RT trip ids are proven |
| Auth | Still none | Public open data; Claude allows no-auth; **process-wide OTP concurrency cap** replaces IP quotas |
| OTP exposure | Compose network only — **no host `ports` on `otp`** | Mis-publish would expose unauthenticated GraphQL |
| Hosting | Size VPS from measured peak RSS (plan for ≥16 GB until measured) | 8 GB heap does not fit an 8 GB box with Node + Caddy + build |
| Graph rebuild | Manual / weekly first; serving JVM stopped during build | Daily dual-heap rebuild deferred; Phase 1 SQLite cron stays daily |
| Multi-model | Remote Streamable HTTP MCP only; purpose-built tools; no host-specific prompt hacks | Same server works as a custom connector elsewhere |

## Tool shape

`plan_trip(from, to, depart_at | arrive_by)`:

- Resolve `from` / `to` via stop code/id, unique name, or `lat,lon` inside a documented Auckland box; parent stations and ambiguous names return “Did you mean”; never call OTP on those.
- Exactly one of `depart_at` / `arrive_by`, or neither (= now). Times outside a short window (about 15 minutes ago through 7 days ahead) are rejected before OTP.
- Return up to 3 itineraries as plain steps (walk → board → alight → …), Auckland local times as `h:mma`, tight transfers called out. Labels sanitized to single-line capped text.
- Feed status line + exact Kotui disclaimer.
- Annotations: `title`, `readOnlyHint: true`, `destructiveHint: false` on all tools.

## Architecture

```
Claude / other MCP client
        │  HTTPS /mcp  (Caddy → server:3000 only)
        ▼
  Node MCP server
        ├── SQLite GTFS (place resolve)
        ├── AT realtime cache (cancel/skip filter)
        ├── In-flight OTP semaphore (max 4)
        └── HTTP → otp:8080  (Compose network only)
                      ▲
              graph from gtfs-data volume + Auckland OSM
```

## Abuse / security (Phase 2, not deferred)

- Max 4 in-flight OTP fetches per process; further `plan_trip` returns a busy result without calling OTP.
- `OTP_URL` allowlist: only `http://otp:8080` and `http://127.0.0.1:8080` (no userinfo, path appended in code).
- OTP client: static GraphQL document + variables; `redirect: "error"`; logs `{ upstream: "otp", ok }` only.
- Coordinates outside Auckland bounds never reach OTP.
- Tool results and logs must not echo AT keys, OTP URLs, or stack traces.
- Caddy receives `SITE_HOST` only (not `AT_API_KEY`).

## Done when

- **Daily use:** custom Claude connector plans a real Auckland trip using **stop codes or coordinates** (e.g. Beach Rd / Tapora `1050` → Symonds / Wellesley `7036` by 3pm) with a usable multi-leg answer comparable to AT Mobile.
- **Directory-ready:** four tools annotated; privacy policy on a stable HTTPS path; README with unofficial Kotui branding; AT terms + OSM ODbL attribution + “legitimate proxy of AT open data” recorded on the checklist; OTP concurrency + bounds in place.
- **Ops:** OTP has no published host port; graph build path copies GTFS from the `gtfs-data` volume; peak RSS recorded to set VPS size.

## Out of scope (Phase 3+)

- Delay *shifting* on planned legs (after one real OTP response is joined to the captured realtime fixture)
- Nightly automated OTP graph rebuild
- Street-address geocoding / Nominatim
- OAuth / per-caller quotas
- ChatGPT directory submission
- Ticketing, HOP, push notifications, maps UI
- User profiles or saved trips stored on the server
