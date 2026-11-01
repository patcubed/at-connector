# Auckland Transit connector (Kotui Access)

A remote MCP server that lets Claude answer Auckland public transport questions:

- `find_stop`: find stops by name, code, or location
- `next_departures`: upcoming departures from a stop or station, with live delays and cancellations
- `service_alerts`: current disruptions, optionally for one route or stop

Every answer ends with:

> Unofficial helper by Kotui Access, using Auckland Transport open data. Not endorsed by AT. Times can be wrong: check AT Mobile for anything critical.

## How it works

- **Timetable:** AT's public GTFS zip (`https://gtfs.at.govt.nz/gtfs.zip`, no key) is loaded into a local SQLite file once a day. Stop and timetable lookups cost no AT API calls.
- **Live data:** AT's combined realtime feed is fetched at most once every 60 s and shared by every user, so at most 1,440 calls a day (AT's limit is 35,000 a week). If the feed is down, answers fall back to the timetable and say so.
- **Privacy:** no tool asks about the user. Logs hold only the tool name, duration and ok/error, plus one line per AT fetch. No arguments, stop IDs, coordinates or IP addresses are logged.

## Local setup

Needs Node 22+ and pnpm.

```bash
cp .env.example .env      # put your AT key in AT_API_KEY (dev-portal.at.govt.nz, Realtime product)
pnpm install
pnpm gtfs:load            # downloads the GTFS zip and builds data/gtfs.sqlite (about 10 s)
pnpm dev                  # serves MCP on http://localhost:3000/mcp
pnpm test                 # or: pnpm vitest run --coverage
```

Try it with the MCP Inspector: `npx @modelcontextprotocol/inspector`, transport "Streamable HTTP", URL `http://localhost:3000/mcp`.

## Docker

```bash
docker compose build
docker compose run --rm loader      # builds the GTFS database in the gtfs-data volume
docker compose up -d server
curl localhost:3000/health          # {"ok":true,"gtfsLoadedAt":"..."}
```

## Deploy (VPS)

1. Create a small Linux VPS (4 GB RAM is plenty for this phase) and install Docker.
2. Set its clock to Auckland time, for the daily refresh: `sudo timedatectl set-timezone Pacific/Auckland`.
3. Copy the repo to `/opt/at-connector` and create `.env` with `AT_API_KEY` and `SITE_HOST`. Until there is a domain, use `<ip-with-dashes>.sslip.io` (for example `203-0-113-7.sslip.io`).
4. Run the Docker steps above, then start Caddy for HTTPS: `docker compose --profile public up -d caddy`.
5. Check `curl https://$SITE_HOST/health`.
6. Install the daily refresh: `crontab deploy/refresh-gtfs.cron` (replaces the current user's crontab; merge by hand if it has other entries).
7. In Claude: Settings, Connectors, Add custom connector, URL `https://$SITE_HOST/mcp`.

The server is open (no auth). That is deliberate for this phase: the 60 s cache caps AT calls however many people connect, and nothing about users is stored.

To count AT calls for a day: `docker compose logs --since 24h server | grep -c '"upstream":"realtime"'` (expect at most 1,440).
