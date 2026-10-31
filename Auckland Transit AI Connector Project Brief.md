# Auckland Transit AI Connector: Project Brief

Oct 29, 2026 · @Patrick Taylor

## Overview

An unofficial, free MCP connector that lets anyone in Auckland ask Claude or ChatGPT for public transport directions, live departures, delays and service alerts. It wraps Auckland Transport's public data plus a journey planner, so people can ask "how do I get from Beach Rd to Symonds St by 3pm?" in plain language.

- **Who it's for:** anyone in Auckland using an AI assistant, especially people without a car.
- **Goal:** a public connector listed in the Claude and ChatGPT directories, not affiliated with or endorsed by AT.
- **Why it's cheap to run:** users' own AI plans pay for the model; the connector only answers API calls.

## Data sources

AT's API covers timetables and live status but has no journey planner, so routing has to come from somewhere else.

| Source | What it gives | Gap |
| --- | --- | --- |
| [AT GTFS Static API](https://dev-portal.at.govt.nz/GTFS-API) | Routes, stops, trips and timetables over REST (JSON:API) | Only a subset of GTFS entities; no trip planning |
| [AT Realtime API](https://dev-portal.at.govt.nz/realtime-api) | Trip updates (delays), vehicle positions, service alerts; refreshed at least every 30 s; JSON or protobuf | Live status only, not routes |
| OpenStreetMap | Street and footpath network for walking legs | Needed only if self-hosting a planner |
| Google Routes API (transit mode) | Full multi-leg journey planning, already fed by AT data | Paid per call; Google's terms limit how results are used |

AT signup is free at the [AT Developer Portal](https://dev-portal.at.govt.nz/).

## Architecture

Recommended for a public release: self-hosted OpenTripPlanner on AT's GTFS for routing, with AT Realtime layered on for live delays. Google Routes is the fastest way to prototype, but its cost and terms make it a weaker fit once it's public.

&#91;embedded content: connector architecture · 1 server, 3 data sources\]

The MCP server is the only part you build; the user's AI calls it, and it fans out to the router and AT's two APIs.

| Option | Pros | Cons | Fit |
| --- | --- | --- | --- |
| Google Routes API | Quickest to build, proven routing | Per-call cost grows with users; terms restrict use of results | Prototype |
| OpenTripPlanner (self-hosted) | Free data, full control, no third-party terms on results | Java server, needs real RAM, rebuild graph when GTFS updates | Public release |
| Hybrid | Best routing quality plus AT live data | Still carries Google's cost and terms | Only if OTP falls short |

**MCP tools to expose**

- `plan_trip(from, to, depart_at or arrive_by)`: multi-leg journey with walking, times and connections
- `next_departures(stop)`: upcoming services at a stop with live delays
- `service_alerts(route or stop)`: current disruptions
- `find_stop(query)`: search stops by name or near a place

## Terms and branding checklist

None of this needs you to work at AT, but these need clearing before it goes public.

- [ ] Read AT's API terms of use: redistribution, attribution and commercial-use rules
- [ ] Ask AT for a higher rate limit if public use will exceed the free tier
- [ ] Name it as unofficial (e.g. "unofficial Auckland transit helper"); no AT logos, colours or wording implying endorsement
- [ ] If using Google Routes, read the Google Maps Platform terms on storing and displaying results
- [ ] Privacy: don't log or store users' origins, destinations or locations beyond the request
- [ ] Add a disclaimer: times can be wrong, check AT Mobile for anything critical
- [ ] Check the listing requirements for the Claude and ChatGPT connector directories

## Costs and rate limits

The AI model costs nothing here because users' own Claude or ChatGPT plans pay for it; the real costs are hosting and, if used, Google.

| Item | Cost | Notes |
| --- | --- | --- |
| AT API | Free | 600 calls/min, 35,000 calls/week; contact AT for more |
| MCP server hosting | Low (free tiers exist) | e.g. Cloudflare Workers or Vercel |
| OpenTripPlanner server | Monthly VPS cost, not yet priced | Needs enough RAM to hold Auckland's routing graph |
| Google Routes API | Per call, not yet priced | Check current Google Maps Platform pricing |

Cache GTFS static data and realtime feeds (they refresh every \~30 s) so many users share one AT call instead of each making their own.

## Build plan

Start personal, prove it works, then clear terms before going public.

1. **Personal prototype:** get an AT API key; build `next_departures`, `service_alerts` and `find_stop` on AT data.
2. **Add routing:** prototype `plan_trip` on Google Routes, then stand up OpenTripPlanner with AT GTFS and compare.
3. **Deploy:** host the MCP server remotely and add it to Claude as a custom connector; use it for real trips.
4. **Harden:** caching to stay under rate limits, clear error messages, timezone handling for Pacific/Auckland.
5. **Clear terms:** work through the checklist above and contact AT about limits and attribution.
6. **Go public:** submit to the Claude and ChatGPT connector directories with a short landing page and disclaimer.

## Open questions

- [ ] Do AT's API terms allow a free public service built on their data, and what attribution do they want?
- [ ] Google Routes or OpenTripPlanner for launch?
- [ ] Where to host OTP, and how much RAM does Auckland's graph need?
- [ ] Project name and domain (unofficial, no AT branding)
- [ ] Language: TypeScript or Python for the MCP server?
- [ ] Open source it?

## Sources

- [AT Developer Portal](https://dev-portal.at.govt.nz/)
- [AT Realtime API docs](https://dev-portal.at.govt.nz/realtime-api)
- [AT GTFS API docs](https://dev-portal.at.govt.nz/GTFS-API)
