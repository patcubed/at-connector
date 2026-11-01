import { describe, expect, it } from "vitest";
import { alertsFor } from "../../src/realtime/alerts.js";
import { alert, feed } from "../helpers/feed-builder.js";

const at0750 = new Date("2026-11-01T18:50:00Z");
const hour = 3_600_000;
const ago = (h: number) => new Date(at0750.getTime() - h * hour);
const ahead = (h: number) => new Date(at0750.getTime() + h * hour);

const alertFeed = feed(
  alert({ id: "A1", routeIds: ["70-x"], periods: [{ start: ago(1), end: ahead(1) }] }),
  alert({ id: "A2", routeIds: ["70-x"], periods: [{ start: ago(5), end: ago(2) }] }),
  alert({ id: "A3", stopIds: ["7036-a1"] }),
  alert({ id: "A4", routeIds: ["EAST-x"], periods: [{ start: ago(1) }] }),
  alert({
    id: "A5",
    stopIds: ["BRITO-1"],
    periods: [
      { start: ago(10), end: ago(9) },
      { start: ago(1), end: ahead(2) },
    ],
    header: { mi: "Panui", en: "Platform change" },
    description: { mi: "Whakamarama" },
  }),
);

const ids = (filter: Parameters<typeof alertsFor>[1]) =>
  alertsFor(alertFeed, filter, at0750).map((a) => a.id);

describe("alertsFor", () => {
  it("matches by route and leaves out expired alerts", () => {
    expect(ids({ routeIds: ["70-x"] })).toEqual(["A1"]);
  });

  it("matches by stop; an alert with no period is always active", () => {
    expect(ids({ stopIds: ["7036-a1"] })).toEqual(["A3"]);
  });

  it("matches routes or stops, and an open-ended period", () => {
    expect(ids({ routeIds: ["EAST-x"], stopIds: ["7036-a1"] })).toEqual(["A3", "A4"]);
  });

  it("returns every active alert for an empty filter", () => {
    expect(ids({})).toEqual(["A1", "A3", "A4", "A5"]);
  });

  it("prefers English text, else the first translation, and reports the current period", () => {
    expect(alertsFor(alertFeed, { stopIds: ["BRITO-1"] }, at0750)[0]).toEqual({
      id: "A5",
      header: "Platform change",
      description: "Whakamarama",
      routeIds: [],
      stopIds: ["BRITO-1"],
      activeFrom: ago(1),
      activeUntil: ahead(2),
    });
  });
});
