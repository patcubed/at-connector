import { describe, expect, it } from "vitest";
import { applyRealtimeToItineraries } from "../../src/routing/live-plan.js";
import type { Itinerary, Leg } from "../../src/types.js";
import { feed, tripUpdate } from "../helpers/feed-builder.js";

function busLeg(partial: Partial<Leg> & Pick<Leg, "tripId" | "serviceDate" | "start" | "end">): Leg {
  return {
    mode: "BUS",
    fromLabel: "A",
    toLabel: "B",
    routeShortName: "70",
    headsign: "Botany",
    fromStopId: "7036-a1",
    toStopId: "1050-b2",
    ...partial,
  };
}

function itinerary(legs: Leg[]): Itinerary {
  return {
    start: legs[0]!.start,
    end: legs.at(-1)!.end,
    durationSeconds: Math.round((legs.at(-1)!.end.getTime() - legs[0]!.start.getTime()) / 1000),
    legs,
  };
}

const start = new Date("2026-11-01T19:00:00Z");
const end = new Date("2026-11-01T19:30:00Z");
const now = new Date("2026-11-01T18:50:00Z");

describe("applyRealtimeToItineraries", () => {
  it("drops a cancelled itinerary and keeps a sibling", () => {
    const kept = itinerary([
      busLeg({ tripId: "T2", serviceDate: "20261102", start, end }),
    ]);
    const cancelled = itinerary([
      busLeg({ tripId: "T1", serviceDate: "20261102", start, end }),
    ]);
    const result = applyRealtimeToItineraries(
      [cancelled, kept],
      feed(tripUpdate("T1", [], "CANCELED", undefined, "20261102")),
      now,
    );
    expect(result).toHaveLength(1);
    expect(result[0]!.legs[0]!.tripId).toBe("T2");
  });

  it("drops when the board stop is SKIPPED", () => {
    const plan = itinerary([
      busLeg({ tripId: "T1", serviceDate: "20261102", start, end, fromStopId: "7036-a1" }),
    ]);
    const result = applyRealtimeToItineraries(
      [plan],
      feed(
        tripUpdate("T1", [{ stopSequence: 1, stopId: "7036-a1", relationship: "SKIPPED" }], "SCHEDULED", undefined, "20261102"),
      ),
      now,
    );
    expect(result).toEqual([]);
  });

  it("does not match a cancelled trip on the wrong startDate", () => {
    const plan = itinerary([
      busLeg({ tripId: "T1", serviceDate: "20261102", start, end }),
    ]);
    const result = applyRealtimeToItineraries(
      [plan],
      feed(tripUpdate("T1", [], "CANCELED", undefined, "20261101")),
      now,
    );
    expect(result).toHaveLength(1);
    expect(result[0]!.legs[0]!.start.getTime()).toBe(start.getTime());
  });

  it("returns itineraries unchanged when feed is null", () => {
    const plan = itinerary([busLeg({ tripId: "T1", serviceDate: "20261102", start, end })]);
    expect(applyRealtimeToItineraries([plan], null, now)).toEqual([plan]);
  });
});
