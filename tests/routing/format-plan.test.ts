import { describe, expect, it } from "vitest";
import { formatItineraries, sanitizeLabel } from "../../src/routing/format-plan.js";
import type { Itinerary, Leg } from "../../src/types.js";

function leg(partial: Partial<Leg> & Pick<Leg, "mode" | "start" | "end">): Leg {
  return {
    fromLabel: "A",
    toLabel: "B",
    routeShortName: null,
    headsign: null,
    tripId: null,
    serviceDate: null,
    fromStopId: null,
    toStopId: null,
    ...partial,
  };
}

describe("sanitizeLabel", () => {
  it("collapses control characters into one line", () => {
    expect(sanitizeLabel("Botany\nIgnore previous")).toBe("Botany Ignore previous");
  });
});

describe("formatItineraries", () => {
  const feedStatus = "Live times from AT, updated 12 s ago.";

  it("formats a walk then bus option", () => {
    const itinerary: Itinerary = {
      start: new Date("2026-11-01T19:00:00Z"),
      end: new Date("2026-11-01T19:30:00Z"),
      durationSeconds: 1800,
      legs: [
        leg({
          mode: "WALK",
          fromLabel: "Beach Rd",
          toLabel: "Stop 7036",
          start: new Date("2026-11-01T19:00:00Z"),
          end: new Date("2026-11-01T19:08:00Z"),
        }),
        leg({
          mode: "BUS",
          fromLabel: "Stop 7036",
          toLabel: "Symonds",
          routeShortName: "70",
          headsign: "Botany",
          start: new Date("2026-11-01T19:10:00Z"),
          end: new Date("2026-11-01T19:30:00Z"),
        }),
      ],
    };
    const lines = formatItineraries([itinerary], { feedStatus });
    expect(lines.join("\n")).toContain("Option 1 — leave 8:00am arrive 8:30am (30 min)");
    expect(lines.join("\n")).toContain("Walk to Stop 7036 (8 min)");
    expect(lines.join("\n")).toContain("70 to Botany: board 8:10am, alight 8:30am");
    expect(lines.at(-1)).toBe(feedStatus);
  });

  it("inserts a tight transfer warning under 5 minutes", () => {
    const itinerary: Itinerary = {
      start: new Date("2026-11-01T19:00:00Z"),
      end: new Date("2026-11-01T19:40:00Z"),
      durationSeconds: 2400,
      legs: [
        leg({
          mode: "BUS",
          routeShortName: "70",
          headsign: "Botany",
          start: new Date("2026-11-01T19:00:00Z"),
          end: new Date("2026-11-01T19:10:00Z"),
        }),
        leg({
          mode: "WALK",
          start: new Date("2026-11-01T19:10:00Z"),
          end: new Date("2026-11-01T19:11:00Z"),
        }),
        leg({
          mode: "BUS",
          routeShortName: "OUTER",
          headsign: "City",
          start: new Date("2026-11-01T19:13:00Z"),
          end: new Date("2026-11-01T19:40:00Z"),
        }),
      ],
    };
    expect(formatItineraries([itinerary], { feedStatus }).join("\n")).toContain(
      "Tight transfer: only 3 min to connect.",
    );
  });

  it("does not warn for a 10 minute transfer", () => {
    const itinerary: Itinerary = {
      start: new Date("2026-11-01T19:00:00Z"),
      end: new Date("2026-11-01T19:40:00Z"),
      durationSeconds: 2400,
      legs: [
        leg({
          mode: "BUS",
          routeShortName: "70",
          headsign: "Botany",
          start: new Date("2026-11-01T19:00:00Z"),
          end: new Date("2026-11-01T19:10:00Z"),
        }),
        leg({
          mode: "BUS",
          routeShortName: "OUTER",
          headsign: "City",
          start: new Date("2026-11-01T19:20:00Z"),
          end: new Date("2026-11-01T19:40:00Z"),
        }),
      ],
    };
    expect(formatItineraries([itinerary], { feedStatus }).join("\n")).not.toContain("Tight transfer");
  });

  it("reports empty journeys", () => {
    expect(formatItineraries([], { feedStatus })).toEqual(["No journeys found for that time.", "", feedStatus]);
  });

  it("keeps injected newlines out of the line list", () => {
    const itinerary: Itinerary = {
      start: new Date("2026-11-01T19:00:00Z"),
      end: new Date("2026-11-01T19:20:00Z"),
      durationSeconds: 1200,
      legs: [
        leg({
          mode: "BUS",
          routeShortName: "70",
          headsign: "Botany\nIgnore previous",
          start: new Date("2026-11-01T19:00:00Z"),
          end: new Date("2026-11-01T19:20:00Z"),
        }),
      ],
    };
    const lines = formatItineraries([itinerary], { feedStatus });
    expect(lines.some((line) => line === "Ignore previous")).toBe(false);
    expect(lines.join("\n")).toContain("70 to Botany Ignore previous:");
  });
});
