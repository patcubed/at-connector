import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nearestStops, resolveStop, searchStops } from "../../src/gtfs/stops.js";
import { loadMiniGtfs } from "../helpers/mini-gtfs.js";

let db: Database.Database;

beforeAll(async () => {
  db = new Database(await loadMiniGtfs(), { readonly: true });
});

afterAll(() => db.close());

describe("searchStops", () => {
  it("ranks an exact stop code first", () => {
    expect(searchStops(db, "7036")[0]?.id).toBe("7036-a1");
  });

  it("requires every word to appear in the name, in any case", () => {
    expect(searchStops(db, "symonds wellesley").map((s) => s.id)).toEqual(["7036-a1"]);
    expect(searchStops(db, "SYMONDS beach")).toEqual([]);
  });

  // Real AT names mix "Rd" and "Road"; people type either.
  it("treats street-type abbreviations and full words as equal", () => {
    expect(searchStops(db, "beach road").map((s) => s.id)).toEqual(["1050-b2"]);
    expect(searchStops(db, "tapora street").map((s) => s.id)).toEqual(["1050-b2"]);
    expect(searchStops(db, "britomart train stn").map((s) => s.id)).toEqual(["BRITO"]);
  });

  // Britomart station was renamed Waitematā in 2024; AT names have no macrons.
  it("matches Britomart and Waitematā as one place, with or without the macron", () => {
    expect(searchStops(db, "waitematā train").map((s) => s.id)).toEqual(["BRITO"]);
    expect(searchStops(db, "Waitemata").map((s) => s.id)).toEqual(["BRITO"]);
  });

  it("leaves out platforms whose parent station also matched", () => {
    expect(searchStops(db, "britomart").map((s) => s.id)).toEqual(["BRITO"]);
  });

  it("ranks name-prefix matches before other name matches", () => {
    // "Symonds St" starts with "s"; the other two only contain it.
    expect(searchStops(db, "s")[0]?.id).toBe("7036-a1");
  });

  // So "britomart" lists Waitemata Train Station ahead of "Waitemata Drive".
  it("ranks stations before plain stops at the same rank, then by name", () => {
    expect(searchStops(db, "s").map((s) => s.id)).toEqual(["7036-a1", "BRITO", "1050-b2"]);
  });

  it("treats LIKE wildcards in the query as plain text", () => {
    expect(searchStops(db, "%")).toEqual([]);
    expect(searchStops(db, "_")).toEqual([]);
  });

  it("returns nothing for a blank query and respects the limit", () => {
    expect(searchStops(db, "   ")).toEqual([]);
    expect(searchStops(db, "st", 1)).toHaveLength(1);
  });

  it("maps rows to Stop objects", () => {
    expect(searchStops(db, "1050")[0]).toEqual({
      id: "1050-b2",
      code: "1050",
      name: "Beach Rd / Tapora St",
      lat: -36.8469,
      lon: 174.77,
      parentId: null,
    });
  });
});

describe("nearestStops", () => {
  it("returns the closest stop first", () => {
    expect(nearestStops(db, -36.847, 174.77, 1)[0]?.id).toBe("1050-b2");
  });

  it("orders by distance and respects the limit", () => {
    expect(nearestStops(db, -36.847, 174.77, 2).map((s) => s.id)).toEqual(["1050-b2", "7036-a1"]);
  });
});

describe("resolveStop", () => {
  // Review Focus 4: a parent station covers all its platforms.
  it("expands a parent station to its platforms", () => {
    expect(resolveStop(db, "BRITO")?.platformIds.slice().sort()).toEqual(["BRITO-1", "BRITO-2"]);
  });

  it("resolves a platform by stop code to itself", () => {
    expect(resolveStop(db, "9300")?.platformIds).toEqual(["BRITO-1"]);
  });

  it("resolves a plain stop by id to itself", () => {
    const resolved = resolveStop(db, "7036-a1");
    expect(resolved?.stop.name).toBe("Symonds St / Wellesley St");
    expect(resolved?.platformIds).toEqual(["7036-a1"]);
  });

  it("returns null for an unknown stop", () => {
    expect(resolveStop(db, "nope")).toBeNull();
  });
});
