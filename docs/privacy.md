# Privacy policy: Auckland Transit connector (Kotui Access)

Last updated: 2026-12-10

This is an unofficial helper that answers Auckland public transport questions inside AI assistants such as Claude and ChatGPT. It is run by Kotui Access and is not endorsed by Auckland Transport (AT).

## What the connector receives

When your assistant calls a tool, the connector receives only that tool's arguments:

- `find_stop`: a stop name, stop code, or coordinates
- `next_departures`: a stop name or code
- `service_alerts`: optionally a route or stop
- `plan_trip`: a start and end (stop name, stop code, or coordinates) and optionally a departure or arrival time

No tool asks who you are. The connector does not receive your name, email, account, or chat history.

## What happens to it

Arguments are used only to answer that one request, then discarded. They are **not stored** and **not logged**.

- Logs hold only the tool name, how long it took, and whether it succeeded, plus one line per fetch from AT or the trip planner.
- No arguments, stop codes, place names, coordinates, times, or IP addresses are logged.
- The server keeps no web access log.
- There are no cookies, accounts, analytics, or advertising.

## Who else is involved

- **Auckland Transport:** the connector downloads AT's public timetable once a day and AT's live feed at most once a minute. These are shared fetches; your request is never sent to AT.
- **Trip planning:** `plan_trip` uses OpenTripPlanner running on the same server. Your start and end points go to it over the server's internal network and are not stored.
- **Network:** requests reach the server through Cloudflare's tunnel. Cloudflare handles connection data (such as IP addresses) to deliver them, under its own privacy policy. The connector does not log or store your IP address.
- **Your AI assistant** (for example Anthropic for Claude, or OpenAI for ChatGPT) sees your conversation and the connector's answers under its own privacy policy.

## How long it is kept, and your choices

- Tool arguments are kept only in memory while your request is answered, then discarded.
- The operational log lines above (tool name, duration, success) contain nothing about you. The log is capped at about 10 MB, so older lines are deleted automatically (usually within a few weeks), and it is cleared whenever the server is updated.
- Because nothing about you is stored, there is nothing to access, correct, or delete. You can stop using the connector at any time by removing it from your AI assistant.

## Data sources and attribution

- Timetable and live data: Auckland Transport open data.
- Maps for walking directions: © OpenStreetMap contributors, available under the Open Database Licence (ODbL), https://www.openstreetmap.org/copyright

## Accuracy

Times can be wrong. Check AT Mobile for anything critical.

## Contact

Questions, problems, or security reports: me@patcubed.com

Changes to this policy will be posted at this address with a new "Last updated" date.
