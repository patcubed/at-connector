import type Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serviceAlerts } from "../../src/tools/service-alerts.js";
import { alert, feed } from "../helpers/feed-builder.js";
import { DISCLAIMER, at0750, freshFeed, makeDeps, openMiniDb, textOf } from "../helpers/tool-deps.js";

let db: Database.Database;
beforeAll(async () => {
  db = await openMiniDb();
});
afterAll(() => db.close());

const alertFeed = feed(
  alert({ id: "A1", routeIds: ["70-x"], header: { en: "Detour on 70" }, description: { en: "Roadworks." } }),
  alert({ id: "A2", stopIds: ["BRITO-1"], header: { en: "Platform 1 closed" } }),
  alert({ id: "A3", routeIds: ["E-W-x"], header: { en: "No trains Swanson to Henderson" } }),
  alert({ id: "A4", routeIds: ["O-W-x"], header: { en: "Onehunga line buses replace trains" } }),
);
const deps = () => makeDeps(db, at0750, freshFeed(at0750, alertFeed));

describe("service_alerts", () => {
  it("shows alerts for a route by short name", async () => {
    const text = textOf(await serviceAlerts(deps(), { route: "70" }));
    expect(text).toContain("Detour on 70\nRoadworks.");
    expect(text).not.toContain("Platform 1 closed");
    expect(text.endsWith(DISCLAIMER)).toBe(true);
  });

  it("finds a train line by its code", async () => {
    const text = textOf(await serviceAlerts(deps(), { route: "E-W" }));
    expect(text).toContain("No trains Swanson to Henderson");
    expect(text).not.toContain("Onehunga line");
  });

  it("maps everyday train line names to AT's line codes", async () => {
    const western = textOf(await serviceAlerts(deps(), { route: "Western Line" }));
    expect(western).toContain("No trains Swanson to Henderson");
    expect(western).toContain("Onehunga line buses replace trains");
    const onehunga = textOf(await serviceAlerts(deps(), { route: "onehunga line" }));
    expect(onehunga).toContain("Onehunga line buses replace trains");
    expect(onehunga).not.toContain("Swanson");
  });

  it("finds a stop by name, not just by code", async () => {
    expect(textOf(await serviceAlerts(deps(), { stop: "Britomart" }))).toContain("Platform 1 closed");
  });

  it("says so when no stop matches the name", async () => {
    expect(textOf(await serviceAlerts(deps(), { stop: "Nowhere Road" }))).toContain('No stop "Nowhere Road" found.');
  });

  it("shows alerts for a parent station's platforms", async () => {
    expect(textOf(await serviceAlerts(deps(), { stop: "BRITO" }))).toContain("Platform 1 closed");
  });

  it("says when a route has no alerts", async () => {
    expect(textOf(await serviceAlerts(deps(), { route: "EAST" }))).toContain(
      "No current alerts for route EAST.",
    );
  });

  it("does not fall back to all alerts for an unknown route or stop", async () => {
    expect(textOf(await serviceAlerts(deps(), { route: "999" }))).toContain('No route "999" found.');
    expect(textOf(await serviceAlerts(deps(), { stop: "nope" }))).toContain('No stop "nope" found.');
  });

  it("lists every alert without a filter", async () => {
    const text = textOf(await serviceAlerts(deps(), {}));
    expect(text).toContain("Detour on 70");
    expect(text).toContain("Platform 1 closed");
  });

  it("says why alerts are unavailable when the reason is known", async () => {
    const text = textOf(await serviceAlerts(makeDeps(db, at0750, null, { failure: "network" }), { route: "70" }));
    expect(text).toContain("Live alerts unavailable right now (couldn't reach AT's live feed).");
  });

  it("says alerts are unavailable when the feed is down", async () => {
    const text = textOf(await serviceAlerts(makeDeps(db, at0750, null), { route: "70" }));
    expect(text).toContain("Live alerts unavailable right now.");
  });
});
