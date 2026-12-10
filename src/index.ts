import { readFileSync, statSync } from "node:fs";
import Database from "better-sqlite3";
import { loadConfig } from "./config.js";
import { logger } from "./log.js";
import { createFeedCache, fetchCombinedFeed } from "./realtime/feed.js";
import { createOtpClient } from "./routing/otp-client.js";
import { createOtpHealth } from "./routing/otp-health.js";
import { createOtpLimiter } from "./routing/otp-limit.js";
import { createApp } from "./server.js";

const config = loadConfig(process.env);
// Opened once; the daily GTFS refresh renames a new file into place, then restarts the server.
const db = new Database(config.gtfsDbPath, { readonly: true, fileMustExist: true });
const feedCache = createFeedCache({ fetcher: () => fetchCombinedFeed(config.atApiKey) });
const otp = createOtpClient({ baseUrl: config.otpUrl });
const otpLimit = createOtpLimiter({ max: 4 });

const app = createApp({
  db,
  feedCache,
  now: () => new Date(),
  otp,
  otpLimit,
  mcpPath: config.mcpPath,
  gtfsLoadedAt: statSync(config.gtfsDbPath).mtime,
  otpHealth: createOtpHealth({ baseUrl: config.otpUrl }),
  ...(config.publicUrl ? { publicUrl: config.publicUrl } : {}),
  privacyText: readFileSync(new URL("../docs/privacy.md", import.meta.url), "utf8"),
  termsText: readFileSync(new URL("../docs/terms.md", import.meta.url), "utf8"),
  ...(config.openaiAppsChallenge ? { openaiAppsChallenge: config.openaiAppsChallenge } : {}),
});

app.listen(config.port, () => {
  logger.info({ port: config.port, mcpPath: config.mcpPath }, "listening");
});
