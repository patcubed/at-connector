import { statSync } from "node:fs";
import Database from "better-sqlite3";
import { loadConfig } from "./config.js";
import { logger } from "./log.js";
import { createFeedCache, fetchCombinedFeed } from "./realtime/feed.js";
import { createApp } from "./server.js";

const config = loadConfig(process.env);
// Opened once; the daily GTFS refresh renames a new file into place, then restarts the server.
const db = new Database(config.gtfsDbPath, { readonly: true, fileMustExist: true });
const feedCache = createFeedCache({ fetcher: () => fetchCombinedFeed(config.atApiKey) });

const app = createApp({
  db,
  feedCache,
  now: () => new Date(),
  mcpPath: config.mcpPath,
  gtfsLoadedAt: statSync(config.gtfsDbPath).mtime,
});

app.listen(config.port, () => {
  logger.info({ port: config.port, mcpPath: config.mcpPath }, "listening");
});
