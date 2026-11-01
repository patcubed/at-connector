import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { loadGtfs } from "../../src/gtfs/load.js";
import { makeTempDir, zipMiniGtfs } from "../helpers/mini-gtfs.js";

describe("loadGtfs", () => {
  it("returns row counts for stops, trips and stop_times", async () => {
    const dir = makeTempDir();
    const zipPath = await zipMiniGtfs(dir);
    const counts = await loadGtfs(zipPath, join(dir, "gtfs.sqlite"));
    expect(counts).toEqual({ stops: 5, trips: 5, stopTimes: 5 });
  });

  it("stores after-midnight GTFS times as seconds past 24h", async () => {
    const dir = makeTempDir();
    const dbPath = join(dir, "gtfs.sqlite");
    await loadGtfs(await zipMiniGtfs(dir), dbPath);
    const db = new Database(dbPath, { readonly: true });
    const row = db
      .prepare("SELECT departure_secs FROM stop_times WHERE trip_id = 'T3'")
      .get() as { departure_secs: number };
    db.close();
    expect(row.departure_secs).toBe(88200);
  });

  it("replaces an existing database when loaded twice", async () => {
    const dir = makeTempDir();
    const zipPath = await zipMiniGtfs(dir);
    const dbPath = join(dir, "gtfs.sqlite");
    await loadGtfs(zipPath, dbPath);
    const counts = await loadGtfs(zipPath, dbPath);
    expect(counts).toEqual({ stops: 5, trips: 5, stopTimes: 5 });
  });

  it("rejects a zip without stops.txt and leaves the existing database alone", async () => {
    const dir = makeTempDir();
    const dbPath = join(dir, "gtfs.sqlite");
    writeFileSync(dbPath, "previous");
    const zipPath = await zipMiniGtfs(dir, ["stops.txt"]);
    await expect(loadGtfs(zipPath, dbPath)).rejects.toThrow(/stops\.txt/);
    expect(readFileSync(dbPath, "utf8")).toBe("previous");
    expect(existsSync(`${dbPath}.tmp`)).toBe(false);
  });

  it("loads without the optional calendar_dates.txt", async () => {
    const dir = makeTempDir();
    const zipPath = await zipMiniGtfs(dir, ["calendar_dates.txt"]);
    const counts = await loadGtfs(zipPath, join(dir, "gtfs.sqlite"));
    expect(counts.stops).toBe(5);
  });
});
