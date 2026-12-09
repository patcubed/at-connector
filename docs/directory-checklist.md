# Connector directory checklist

Tick each box only after reading or doing it. Submission can wait until everything is ticked.

## Data source and naming

- [ ] Read AT's open data terms (https://at.govt.nz/about-us/at-data-sources/) and AT developer portal terms; note any attribution wording they require.
- [ ] Attribution: every answer ends with the unofficial disclaimer (in place, `src/tools/format.ts`).
- [ ] Name and description say "unofficial" and do not use AT branding or logos.
- [ ] Decide the legitimate-proxy question: is reselling or re-serving AT data through a public MCP endpoint allowed under AT's terms? Record the answer and source here.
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
