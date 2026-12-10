import { readFileSync } from "node:fs";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { searchStops } from "../../src/gtfs/stops.js";

// Real AT names after the City Rail Link opened (codes as in AT's GTFS, December 2026).
const STOPS: readonly [id: string, code: string, name: string, type: number][] = [
  ["133-x", "133", "Waitemata Train Station", 1],
  ["11814-x", "11814", "Britomart", 1],
  ["11815-x", "11815", "Customs St/Britomart", 1],
  ["31986-x", "31986", "Britomart Lower Albert", 1],
  ["11895-x", "11895", "Britomart Queens Arcade", 1],
  ["5405-x", "5405", "Waitemata Drive", 0],
  ["131-x", "131", "Te Waihorotiu Train Station", 1],
  ["11011-x", "11011", "Te Waihorotiu Station", 1],
  ["7056-x", "7056", "Aotea Square", 0],
  ["132-x", "132", "Karanga-a-Hape Train Station", 1],
  ["7131-x", "7131", "Karangahape Rd/Queen Street", 0],
  ["136-x", "136", "Maungawhau Train Station", 1],
  ["11416-x", "11416", "Mt Eden Village", 1],
  ["4416-x", "4416", "100 Schnapper Rock Road", 0],
  ["7500-x", "7500", "St Mary's Bay Road", 0],
];

let db: Database.Database;
beforeAll(() => {
  db = new Database(":memory:");
  db.exec(readFileSync(new URL("../../src/gtfs/schema.sql", import.meta.url), "utf8"));
  const insert = db.prepare(
    "INSERT INTO stops (stop_id, stop_code, stop_name, stop_lat, stop_lon, location_type) VALUES (?, ?, ?, -36.85, 174.76, ?)",
  );
  for (const [id, code, name, type] of STOPS) insert.run(id, code, name, type);
});
afterAll(() => db.close());

const ids = (query: string) => searchStops(db, query).map((s) => s.id);
const first = (query: string) => ids(query)[0];

describe("searchStops with City Rail Link names", () => {
  it("finds Waitemata with or without the macron, train station first", () => {
    expect(first("Waitemata")).toBe("133-x");
    expect(first("Waitematā")).toBe("133-x");
    expect(first("waitematā station")).toBe("133-x");
  });

  it("sends Britomart train questions to Waitemata, and keeps the bus interchange for plain Britomart", () => {
    expect(first("Britomart train station")).toBe("133-x");
    expect(first("britomart station")).toBe("133-x");
    expect(ids("Britomart").slice(0, 2)).toEqual(["11814-x", "133-x"]);
  });

  it("maps Aotea to Te Waihorotiu", () => {
    expect(first("Aotea station")).toBe("131-x");
    expect(ids("aotea")).toEqual(expect.arrayContaining(["7056-x", "131-x"]));
  });

  it("maps Mt Eden and Mount Eden station to Maungawhau", () => {
    expect(first("Mt Eden station")).toBe("136-x");
    expect(first("mount eden train")).toBe("136-x");
    expect(ids("Mt Eden")).toEqual(expect.arrayContaining(["11416-x", "136-x"]));
  });

  it("maps K Road and Karangahape to Karanga-a-Hape, without unrelated roads", () => {
    expect(first("K Road station")).toBe("132-x");
    expect(ids("K Road")).toEqual(expect.arrayContaining(["132-x", "7131-x"]));
    expect(ids("K Road")).not.toContain("4416-x");
    expect(ids("k rd")).toContain("132-x");
    expect(ids("Karangahape")).toEqual(expect.arrayContaining(["7131-x", "132-x"]));
  });

  it("ignores hyphens, apostrophes and spacing typed on a phone", () => {
    expect(first("karanga a hape")).toBe("132-x");
    expect(first("Karanga-a-Hape")).toBe("132-x");
    expect(first("karangaahape")).toBe("132-x");
    expect(first("tewaihorotiu")).toBe("131-x");
    expect(first("maungawhau")).toBe("136-x");
    expect(first("st marys bay")).toBe("7500-x");
  });

  it("does not squash-match very short junk", () => {
    expect(ids("zz")).toEqual([]);
  });
});
