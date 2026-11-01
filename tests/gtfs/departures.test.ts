import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scheduledDepartures } from "../../src/gtfs/departures.js";
import { loadMiniGtfs } from "../helpers/mini-gtfs.js";

let db: Database.Database;

beforeAll(async () => {
  db = new Database(await loadMiniGtfs(), { readonly: true });
});

afterAll(() => db.close());

// Mon 2 Nov 2026 07:50 NZDT
const at0750 = new Date("2026-11-01T18:50:00Z");
const tripIds = (stopIds: string[], now: Date, windowMinutes?: number) =>
  scheduledDepartures(db, stopIds, now, windowMinutes).map((d) => d.tripId);

describe("scheduledDepartures", () => {
  it("returns departures in the next hour, sorted by time", () => {
    expect(tripIds(["7036-a1"], at0750)).toEqual(["T1", "T2"]);
  });

  it("fills in route, headsign, sequence and scheduled time", () => {
    expect(scheduledDepartures(db, ["7036-a1"], at0750)[0]).toEqual({
      tripId: "T1",
      stopId: "7036-a1",
      stopSequence: 5,
      routeShortName: "70",
      headsign: "Botany",
      scheduled: new Date("2026-11-01T19:00:00Z"),
    });
  });

  // Review Focus 1: 08:20 still includes T1 (scheduled 08:00) because of the 30 min lookback.
  it("keeps departures up to 30 min in the past", () => {
    expect(tripIds(["7036-a1"], new Date("2026-11-01T19:20:00Z"))).toContain("T1");
    expect(tripIds(["7036-a1"], new Date("2026-11-01T19:31:00Z"))).not.toContain("T1");
  });

  // Review Focus 2: Tue 3 Nov 00:20 NZDT finds T3 (24:30 on Monday's service day).
  it("includes after-midnight trips from yesterday's service day", () => {
    expect(tripIds(["7036-a1"], new Date("2026-11-02T11:20:00Z"))).toEqual(["T3"]);
  });

  it("combines departures from several platforms", () => {
    expect(tripIds(["BRITO-1", "BRITO-2"], at0750)).toEqual(["T4", "T5"]);
  });

  it("respects the window and inactive service days", () => {
    expect(tripIds(["7036-a1"], at0750, 15)).toEqual(["T1"]);
    // Labour Day, Mon 26 Oct 2026 07:50 NZDT
    expect(tripIds(["7036-a1"], new Date("2026-10-25T18:50:00Z"))).toEqual([]);
  });

  // AT marks every trip's last stop pickup_type 1; buses ending here are not departures.
  it("leaves out stops where passengers cannot board", () => {
    expect(tripIds(["1050-b2"], at0750)).toEqual([]);
  });

  it("returns nothing for no stops", () => {
    expect(tripIds([], at0750)).toEqual([]);
  });
});
