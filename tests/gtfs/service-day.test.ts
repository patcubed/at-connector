import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activeServiceIds, aucklandDate, serviceTimeToInstant } from "../../src/gtfs/service-day.js";
import { loadMiniGtfs } from "../helpers/mini-gtfs.js";

let db: Database.Database;

beforeAll(async () => {
  db = new Database(await loadMiniGtfs(), { readonly: true });
});

afterAll(() => db.close());

describe("serviceTimeToInstant", () => {
  it("converts a morning time during NZDT (UTC+13)", () => {
    expect(serviceTimeToInstant("2026-11-02", 8 * 3600).toISOString()).toBe(
      "2026-11-01T19:00:00.000Z",
    );
  });

  it("puts 24:30:00 after midnight of the next calendar day", () => {
    expect(serviceTimeToInstant("2026-11-02", 88200).toISOString()).toBe(
      "2026-11-02T11:30:00.000Z",
    );
  });

  // DST ends 3am 4 Apr 2027: 08:00 NZST is 20:00Z the day before.
  it("counts from noon minus 12 h on a DST change day", () => {
    expect(serviceTimeToInstant("2027-04-04", 8 * 3600).toISOString()).toBe(
      "2027-04-03T20:00:00.000Z",
    );
  });
});

describe("aucklandDate", () => {
  it("returns the Auckland calendar date, not the UTC one", () => {
    expect(aucklandDate(new Date("2026-11-01T18:50:00Z"))).toBe("2026-11-02");
  });
});

describe("activeServiceIds", () => {
  it("uses calendar weekday flags", () => {
    expect(activeServiceIds(db, "2026-11-02")).toEqual(["WEEKDAY"]);
    expect(activeServiceIds(db, "2026-11-07")).toEqual(["SAT"]);
    expect(activeServiceIds(db, "2026-11-08")).toEqual([]);
  });

  it("removes services with a calendar_dates type 2 exception (Labour Day)", () => {
    expect(activeServiceIds(db, "2026-10-26")).toEqual([]);
  });

  it("ignores dates outside the calendar range", () => {
    expect(activeServiceIds(db, "2028-01-03")).toEqual([]);
  });
});
