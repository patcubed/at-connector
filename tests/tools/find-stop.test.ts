import type Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findStop } from "../../src/tools/find-stop.js";
import { DISCLAIMER, at0750, makeDeps, openMiniDb, textOf } from "../helpers/tool-deps.js";

let db: Database.Database;
beforeAll(async () => {
  db = await openMiniDb();
});
afterAll(() => db.close());

const deps = () => makeDeps(db, at0750, null);

describe("find_stop", () => {
  it("lists matching stops by name, one per line", () => {
    const text = textOf(findStop(deps(), { query: "symonds" }));
    expect(text).toContain("Symonds St / Wellesley St (stop 7036)");
    expect(text.endsWith(DISCLAIMER)).toBe(true);
  });

  it("lists nearest stops for coordinates", () => {
    const text = textOf(findStop(deps(), { lat: -36.847, lon: 174.77 }));
    expect(text.split("\n")[0]).toContain("Beach Rd / Tapora St (stop 1050)");
  });

  it("falls back to the stop id when there is no code", () => {
    expect(textOf(findStop(deps(), { query: "britomart" }))).toContain(
      "Britomart Train Station (stop BRITO)",
    );
  });

  it("returns an error result, not a throw, without a query or both coordinates", () => {
    expect(findStop(deps(), {}).isError).toBe(true);
    expect(findStop(deps(), { lat: -36.8 }).isError).toBe(true);
    expect(textOf(findStop(deps(), {}))).toContain(DISCLAIMER);
  });

  it("says so when nothing matches", () => {
    expect(textOf(findStop(deps(), { query: "zzz" }))).toContain('No stops found for "zzz".');
  });
});
