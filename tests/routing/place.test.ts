import type Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolvePlace } from "../../src/routing/place.js";
import { openMiniDb } from "../helpers/tool-deps.js";

let db: Database.Database;
beforeAll(async () => {
  db = await openMiniDb();
});
afterAll(() => db.close());

describe("resolvePlace", () => {
  it("resolves a stop code", () => {
    expect(resolvePlace(db, "7036")).toMatchObject({
      place: { stopId: "7036-a1" },
    });
  });

  it("resolves a unique stop name", () => {
    expect(resolvePlace(db, "Beach Rd / Tapora St")).toMatchObject({
      place: { stopId: "1050-b2" },
    });
  });

  // A station groups platforms (and, in AT's data, nearby bus stops). Routing is by coordinates,
  // so plan from the station itself and let the planner choose the platform.
  it("plans from a parent station's location when given its name", () => {
    expect(resolvePlace(db, "Britomart")).toMatchObject({
      place: { label: "Britomart Train Station (stop BRITO)", lat: -36.835, lon: 174.755, stopId: null },
    });
  });

  it("plans from a parent station's location when given its id or code", () => {
    expect(resolvePlace(db, "BRITO")).toMatchObject({
      place: { lat: -36.835, lon: 174.755, stopId: null },
    });
  });

  it("still resolves a single platform by its own code", () => {
    expect(resolvePlace(db, "9300")).toMatchObject({ place: { stopId: "BRITO-1" } });
  });

  it("accepts coordinates inside Auckland", () => {
    expect(resolvePlace(db, "-36.8469, 174.7700")).toMatchObject({ place: {
      lat: -36.8469,
      lon: 174.7700,
      stopId: null,
    } }
    );
  });

  it("accepts coordinates at AT's southern and northern edges", () => {
    // Pukekohe station and the southernmost AT stop inside the OSM crop; the old box cut them off.
    expect(resolvePlace(db, "-37.203, 174.91")).toHaveProperty("place");
    expect(resolvePlace(db, "-37.398, 174.95")).toHaveProperty("place");
    expect(resolvePlace(db, "-36.294, 174.6")).toHaveProperty("place");
  });

  it("rejects coordinates beyond the OSM crop, such as Hamilton", () => {
    expect(resolvePlace(db, "-37.791, 175.265")).toMatchObject({
      error: expect.stringMatching(/Auckland/i),
    });
  });

  it("rejects coordinates outside Auckland", () => {
    expect(resolvePlace(db, "0, 0")).toMatchObject({ error: expect.stringMatching(/Auckland/i) });
  });

  it("rejects invalid latitude", () => {
    expect(resolvePlace(db, "99, 174")).toMatchObject({
      error: expect.stringMatching(/lat|latitude/i),
    });
  });

  it("errors when nothing matches", () => {
    expect(resolvePlace(db, "zzz")).toMatchObject({ error: expect.stringContaining("zzz") });
  });
});
