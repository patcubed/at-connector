# Connector directory checklist

Tick each box only after reading or doing it. Submission can wait until everything is ticked.

## Data source and naming

- [x] Read AT's terms (2026-12-10). The API terms page (https://dev-portal.at.govt.nz/api-terms-of-use) only says that using the site means agreeing. The general digital terms (https://at.govt.nz/about-us/about-this-site/terms-conditions/website-mobile-app-digital-terms-of-use) cover APIs too. The Copyright Statement (https://at.govt.nz/about-us/about-this-site/terms-conditions/copyright-statement) allows free reuse if we "reproduce the material accurately", avoid a "misleading context", and "acknowledge the source". It requires no specific attribution wording.
- [x] API limits (dev portal home page): 600 calls/min and 35,000 calls/week. The connector fetches realtime at most once a minute, so about 10k a week at most.
- [ ] Attribution: every answer ends with the unofficial disclaimer (in place, `src/tools/format.ts`).
- [ ] Name and description say "unofficial" and do not use AT branding or logos.
- [x] Decided the legitimate-proxy question (2026-12-10). Clause 6.4 of the digital terms limits platform use to "personal and domestic purposes", and no AT page addresses a free public tool directly. Decision: go ahead without asking AT for now, and lean safe:
  - keep it free, with no ads;
  - keep the attribution and the not-endorsed line;
  - word any donation link as covering hosting costs;
  - comply promptly if AT asks.
  The contact for written confirmation, if wanted later, is atapidev@at.govt.nz.
- [ ] OpenStreetMap attribution (ODbL): in `docs/privacy.md`; add it to the directory listing text too.

## Privacy and support

- [ ] Replace `CONTACT_EMAIL_TO_FILL` in `docs/privacy.md` with a real support and security contact.
- [ ] Privacy policy at a public HTTPS URL: `https://$SITE_HOST/privacy` (served by the Node app from `docs/privacy.md`). Write the final URL here: ______
- [ ] Confirm the deployed logs match the policy: `docker compose logs server` shows only tool, ms, ok and upstream lines.

## Technical

- [x] Tool annotations: all four tools are `readOnlyHint: true`, `destructiveHint: false`.
- [x] `/health` returns `{ ok, gtfsLoadedAt, otp }` and stays 200 when OTP is down.
- [x] OTP has no public port; OTP in-flight limit 4; AT realtime at most one fetch per 60 s.
- [ ] Deployed host has HTTPS (Caddy) and `plan_trip` works through the custom Claude connector on a real stop-code query (for example `1050` to `7036`).

## Submission

- [ ] Claude directory submission (Phase 3).
- [ ] ChatGPT: custom MCP only unless their policy allows unofficial connectors.
