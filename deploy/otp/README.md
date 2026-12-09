# OpenTripPlanner (Phase 2)

Pinned image: `opentripplanner/opentripplanner:2.7.0`

## Data layout (volume `otp-data` → `/var/opentripplanner`)

- `auckland-gtfs.zip` — copy of AT GTFS from the `gtfs-data` volume (name must contain `gtfs`)
- `downloads/new-zealand-latest.osm.pbf` — Geofabrik NZ extract (no Auckland-only file exists; ~388 MB)  
  URL: `https://download.geofabrik.de/australia-oceania/new-zealand-latest.osm.pbf`
- `auckland.osm.pbf` — the NZ extract cropped with `osmium extract` to bbox `174.2,-37.45,175.85,-36.0`
  (plan_trip's Auckland bounds plus a margin; ~86 MB). Only this file is in `build-config.json`.
- `build-config.json`, `otp-config.json` — copied from this directory
- `graph.obj` — produced by `--build --save`

Feed id is fixed to `AT` so the MCP server can strip `AT:` from GraphQL `gtfsId`s before joining realtime.

## Memory

Graph build and serve use `-Xmx8g` (a ceiling; the JVM used far less).

Measured 2026-12-09 on OTP 2.7.0, Colima VM (6 CPU, 12 GiB), `docker stats` sampled every 2 s:

| Phase | Memory | Time |
| --- | --- | --- |
| Graph build (`--build --save`) | peak 3.9 GB | 1 min 48 s |
| Serving (`--load --serve`), after a few plans | ~1.5 GB | graph load ~5 s |

Graph: 6,862 stops, `graph.obj` 114 MB. Recommended VPS: **8 GB RAM** (build + serve + MCP server with headroom).

## Automatic weekly build (GitHub Actions)

`.github/workflows/otp-graph.yml` runs `scripts/ci-build-otp-graph.sh` every Monday
~3am NZ time (and on demand from the Actions tab). It force-pushes one commit to the
`otp-graph` branch holding `otp-graph.tar.gz` (~52 MB) and `manifest.json`.

A host that only serves (e.g. a 2 GB Pi) never builds. It installs the latest graph with:

```bash
./scripts/update-otp-graph.sh   # fetches otp-graph, verifies sha256, swaps graph.obj, restarts otp if running
```

`deploy/refresh-gtfs.cron` runs that daily at 04:30 from the crontab of the user that owns the repo's deploy key (root has no access to it); it does nothing when the graph is unchanged.

On Raspberry Pi OS the memory cgroup is disabled, so `OTP_MEM_LIMIT` is ignored; the Java heap cap (`OTP_JAVA_OPTS`) and `oom_score_adj: 1000` still apply. Measured on a Pi 4 (2 GB): graph load 52 s, ~810 MB resident, first plan ~8 s, then ~2 s.
Settings shared by all graph scripts (OSM URL, crop box, OTP image) live in `deploy/otp/osm.env`.

## Manual build on this machine

```bash
# After GTFS loader has populated gtfs-data:
./scripts/prepare-otp-data.sh
./scripts/build-otp-graph.sh
docker compose up -d otp server
```

OTP has **no host ports**. The MCP server reaches it as `http://otp:8080` on the Compose network.
