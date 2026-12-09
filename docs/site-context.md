# Site: context for whoever plans and builds it

These are facts and decisions, not a plan. Planning and building are up to you. Ask the owner (Patrick) about anything marked **Open**.

## What the site is for

A small public page for the **Auckland Transit connector**: a free MCP connector that lets AI assistants (Claude, ChatGPT and others) answer Auckland public transport questions. The page explains what it is, shows how to add it, and links to a donation page.

**Why it exists:** Patrick finds getting around Auckland on public transport hard. He built this for himself, and now offers it free to anyone who struggles the same way, including neurodivergent people and anyone who finds the official apps overwhelming. The tone should be warm, plain and calm. It is not a startup pitch.

It is published under **Kotui Access**, Patrick's free and open accessibility project. (Kotui Health is separate; never mention it.) The connector already signs every answer "Unofficial helper by Kotui Access".

## The connector

- **URL:** `https://transit.patcubed.com/mcp` (MCP Streamable HTTP, no sign-in)
- **Tools:**
  - `find_stop`: find stops by name, code or location
  - `next_departures`: upcoming departures with live delays and cancellations
  - `service_alerts`: detours, closures and disruptions
  - `plan_trip`: multi-leg journeys with walking
- **Adding it:**
  - Claude: Settings → Connectors → Add custom connector → paste the URL, no authentication.
  - ChatGPT: Settings → Apps & Connectors → Advanced → Developer mode on → Create → paste the URL, no authentication. Needs a paid plan.
  - Other MCP clients: any client that supports remote Streamable HTTP servers.
- **Example questions:**
  - "When's the next bus from stop 7036?"
  - "How do I get from Britomart to Waiheke tomorrow at 9?"
  - "Any disruptions on the Western Line?"
- **Other endpoints on the same host:**
  - `/health` (JSON)
  - `/privacy` (plain-text privacy policy; the source is `docs/privacy.md`)
  - `/favicon.svg`, `/favicon.ico` and `/icon-192.png`

## Rules the site must follow (AT terms, decided 2026-12-10, see `docs/directory-checklist.md`)

- **Never use Auckland Transport's logo** or anything resembling it. Their marks need written permission.
- **Say clearly that it is unofficial:** "Not affiliated with or endorsed by Auckland Transport."
- **Attribute the data:**
  - Transit data: "Uses Auckland Transport open data."
  - Walking maps: "© OpenStreetMap contributors (ODbL)", linked to https://www.openstreetmap.org/copyright
- **Keep it free:** no ads, no paid tier. Word the donation link as covering costs, e.g. "Help cover hosting".
- Don't call the AT trademarks "AT" in a way that reads as branding. "Auckland Transport data" in plain text is fine.

## Look and feel

The owner wants the design to follow Auckland Transport's colour palette, from AT's public brand guide. Colours are fine to use; the logo is not.

| Name | Hex | Use |
|---|---|---|
| Shore | `#0073BD` | primary blue |
| Ocean | `#001930` | deep blue, dark backgrounds or text |
| Shore Light | `#00A7E5` | light accent, dark-mode accent |
| Safety | `#FFDD00` | sparing highlight |
| Bright Green | `#95C11F` | sparing accent |

AT's guide asks for accessible contrast. Check WCAG AA, especially white on Shore Light, which is weak.

**Icon:** `assets/favicon.svg` in this repo. It is the owner's P³ mark (from patcubed.com) in a circle, with the ³ in Shore. Reuse it as the site's favicon and logo mark.

**Owner's personal brand** (patcubed.com, for any "made by" footer):
- cream `#f6f3ee`
- ink `#1b1a17`
- moss `#5f7a4e`

## Hosting facts

- The domain `patcubed.com` is on Cloudflare (DNS, plus email routing for `me@patcubed.com`).
- Cloudflare Pages (free) can host a static site on a subdomain or path.
- `transit.patcubed.com` is the connector itself: an Express server on a Raspberry Pi behind a Cloudflare Tunnel. It already serves `/privacy` and the icons, so it could also serve a static page at `/`. Alternatively, the site lives elsewhere and links to it.
- Deploys: pushing to `main` runs CI. When CI passes, the Pi updates itself within about 10 minutes (`scripts/deploy-pi.sh`).
- Repo rules: see `AGENTS.md`. They require Conventional Commits, no AI credit lines and no emoji, and both hooks and CI enforce them.

## Open questions for the owner

1. **Address:**
   - the root of `transit.patcubed.com` (served by the connector),
   - a separate site such as `kotui.patcubed.com` on Cloudflare Pages, or
   - a page on patcubed.com.
2. **Branding:** should the page lead with "Kotui Access", with "Auckland Transit", or show both?
3. **Buy Me a Coffee:** the account URL. It does not exist yet.
4. **Public contact email:** the privacy policy still says `CONTACT_EMAIL_TO_FILL`. `me@patcubed.com` is an option, if the owner agrees.
5. Should the page link to the source code? (The repo is private for now.)
