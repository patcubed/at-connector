import type Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextDepartures } from "../../src/tools/next-departures.js";
import { feed, tripUpdate } from "../helpers/feed-builder.js";
import {
  DISCLAIMER,
  at0750,
  at0805,
  freshFeed,
  makeDeps,
  openMiniDb,
  textOf,
} from "../helpers/tool-deps.js";

let db: Database.Database;
beforeAll(async () => {
  db = await openMiniDb();
});
afterAll(() => db.close());

describe("next_departures", () => {
  it("lists departures for a stop code and ends with the disclaimer", async () => {
    const text = textOf(await nextDepartures(makeDeps(db, at0750, freshFeed(at0750)), { stop: "7036" }));
    expect(text).toContain("Symonds St / Wellesley St (stop 7036)");
    expect(text).toContain("70 to Botany: 8:00am (timetable)");
    expect(text).toContain("Live times from AT, updated 12 s ago.");
    expect(text.endsWith(DISCLAIMER)).toBe(true);
  });

  it("shows live delays", async () => {
    const live = freshFeed(at0805, feed(tripUpdate("T1", [{ stopSequence: 2, delay: 480 }])));
    const text = textOf(await nextDepartures(makeDeps(db, at0805, live), { stop: "7036" }));
    expect(text).toContain("70 to Botany: 8:08am (8 min late)");
  });

  // Review Focus 5
  it("suggests stops when given a name", async () => {
    const result = await nextDepartures(makeDeps(db, at0750, freshFeed(at0750)), { stop: "Britomart" });
    const text = textOf(result);
    expect(text.startsWith("Did you mean")).toBe(true);
    expect(text).toContain("Britomart Train Station");
    expect(result.isError).toBeFalsy();
  });

  it("says so when nothing matches", async () => {
    const text = textOf(await nextDepartures(makeDeps(db, at0750, null), { stop: "zzz" }));
    expect(text).toContain('No stop found for "zzz"');
    expect(text.endsWith(DISCLAIMER)).toBe(true);
  });

  it("labels a cancelled trip and names the next one on that route", async () => {
    const live = freshFeed(at0805, feed(tripUpdate("T2", [], "CANCELED")));
    const text = textOf(await nextDepartures(makeDeps(db, at0805, live), { stop: "7036" }));
    expect(text).toContain("70 to Botany: 8:15am CANCELLED. No later 70 in the next hour.");
  });

  it("names the next departure after a cancelled one", async () => {
    const live = freshFeed(at0750, feed(tripUpdate("T1", [], "CANCELED")));
    const text = textOf(await nextDepartures(makeDeps(db, at0750, live), { stop: "7036" }));
    expect(text).toContain("70 to Botany: 8:00am CANCELLED. Next 70: 8:15am.");
  });

  // Review Focus 3
  it("falls back to the timetable when the live feed is unavailable", async () => {
    const text = textOf(await nextDepartures(makeDeps(db, at0750, null), { stop: "7036" }));
    expect(text).toContain("Live times unavailable, showing timetable.");
    expect(text).toContain("70 to Botany: 8:00am (timetable)");
  });

  it("says why live times are unavailable when the reason is known", async () => {
    const deps = makeDeps(db, at0750, null, { failure: "timeout" });
    const text = textOf(await nextDepartures(deps, { stop: "7036" }));
    expect(text).toContain("Live times unavailable (AT's live feed didn't respond in time), showing timetable.");
  });

  it("says why live times may be out of date", async () => {
    const stale = { ...freshFeed(at0750, feed(), 120), stale: true };
    const deps = makeDeps(db, at0750, stale, { failure: "auth" });
    const text = textOf(await nextDepartures(deps, { stop: "7036" }));
    expect(text).toContain("Live times may be out of date (AT rejected the connector's API key).");
  });

  it("warns when live times are stale", async () => {
    const stale = { ...freshFeed(at0750, feed(), 120), stale: true };
    const text = textOf(await nextDepartures(makeDeps(db, at0750, stale), { stop: "7036" }));
    expect(text).toContain("Live times may be out of date.");
  });

  it("combines platforms of a parent station and respects minutes", async () => {
    const deps = makeDeps(db, at0750, null);
    const text = textOf(await nextDepartures(deps, { stop: "BRITO" }));
    expect(text).toContain("EAST to Manukau: 8:05am (timetable)");
    expect(text).toContain("EAST to Manukau: 8:10am (timetable)");
    const short = textOf(await nextDepartures(deps, { stop: "BRITO", minutes: 17 }));
    expect(short).not.toContain("8:10am");
  });

  it("says when there is nothing in the window", async () => {
    const text = textOf(await nextDepartures(makeDeps(db, at0750, null), { stop: "1050" }));
    expect(text).toContain("No departures in the next hour.");
  });
});
