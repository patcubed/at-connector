import { createWriteStream, mkdirSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { loadGtfs } from "../src/gtfs/load.js";

const GTFS_URL = "https://gtfs.at.govt.nz/gtfs.zip";
const ZIP_PATH = "data/gtfs.zip";
const DB_PATH = process.env["GTFS_DB_PATH"] ?? "data/gtfs.sqlite";

async function main(): Promise<void> {
  const started = Date.now();
  mkdirSync("data", { recursive: true });
  const res = await fetch(GTFS_URL);
  if (!res.ok || !res.body) throw new Error(`GTFS download failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(ZIP_PATH));
  const counts = await loadGtfs(ZIP_PATH, DB_PATH);
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  process.stdout.write(`Loaded ${DB_PATH} in ${secs}s: ${JSON.stringify(counts)}\n`);
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
