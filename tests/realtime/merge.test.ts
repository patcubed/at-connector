import { describe, expect, it } from "vitest";
import { applyRealtime } from "../../src/realtime/merge.js";
import type { ScheduledDeparture } from "../../src/types.js";
import { feed, tripUpdate } from "../helpers/feed-builder.js";

// Mon 2 Nov 2026, NZDT (UTC+13)
const at0750 = new Date("2026-11-01T18:50:00Z");
const at0805 = new Date("2026-11-01T19:05:00Z");

const dep = (tripId: string, isoUtc: string): ScheduledDeparture => ({
  tripId,
  stopId: "7036-a1",
  stopSequence: 5,
  routeShortName: "70",
  headsign: "Botany",
  scheduled: new Date(isoUtc),
});

const T1 = dep("T1", "2026-11-01T19:00:00Z"); // 08:00
const T2 = dep("T2", "2026-11-01T19:15:00Z"); // 08:15
const sched = [T1, T2];

const find = (deps: ReturnType<typeof applyRealtime>, tripId: string) =>
  deps.find((d) => d.tripId === tripId);

describe("applyRealtime", () => {
  // Review Focus 1
  it("keeps a bus scheduled in the past that is running late", () => {
    const d = applyRealtime(sched, feed(tripUpdate("T1", [{ stopSequence: 2, delay: 480 }])), at0805);
    expect(d[0]).toMatchObject({
      tripId: "T1",
      status: "late",
      delaySeconds: 480,
      expected: new Date("2026-11-01T19:08:00Z"),
    });
  });

  it("drops a bus whose expected time has passed", () => {
    const d = applyRealtime(sched, feed(tripUpdate("T1", [{ stopSequence: 5, delay: 120 }])), at0805);
    expect(d.map((x) => x.tripId)).not.toContain("T1");
  });

  it("keeps an upcoming cancelled trip, labelled", () => {
    const d = applyRealtime(sched, feed(tripUpdate("T2", [], "CANCELED")), at0805);
    expect(find(d, "T2")).toMatchObject({ status: "cancelled", expected: null, delaySeconds: null });
  });

  it("drops a cancelled trip once its scheduled time has passed", () => {
    const d = applyRealtime(sched, feed(tripUpdate("T1", [], "CANCELED")), at0805);
    expect(find(d, "T1")).toBeUndefined();
  });

  it("marks everything timetable_only without a feed", () => {
    const d = applyRealtime(sched, null, at0750);
    expect(d.map((x) => x.status)).toEqual(["timetable_only", "timetable_only"]);
    expect(d[0]).toMatchObject({ expected: null, delaySeconds: null });
  });

  it("marks trips missing from the feed timetable_only", () => {
    const d = applyRealtime(sched, feed(tripUpdate("T1", [{ stopSequence: 1, delay: 0 }])), at0750);
    expect(find(d, "T2")?.status).toBe("timetable_only");
  });

  it("labels on time within a minute, and early", () => {
    const d = applyRealtime(
      sched,
      feed(
        tripUpdate("T1", [{ stopSequence: 4, delay: 59 }]),
        tripUpdate("T2", [{ stopSequence: 4, delay: -120 }]),
      ),
      at0750,
    );
    expect(find(d, "T1")?.status).toBe("on_time");
    expect(find(d, "T2")).toMatchObject({ status: "early", delaySeconds: -120 });
  });

  it("uses the latest update at or before this stop, not later ones", () => {
    const update = tripUpdate("T2", [
      { stopSequence: 3, delay: 60 },
      { stopSequence: 5, delay: 300 },
      { stopSequence: 8, delay: 900 },
    ]);
    expect(find(applyRealtime(sched, feed(update), at0750), "T2")?.delaySeconds).toBe(300);
  });

  it("uses an absolute time when the update for this exact stop has no delay", () => {
    const time = new Date("2026-11-01T19:18:00Z");
    const d = applyRealtime(sched, feed(tripUpdate("T2", [{ stopSequence: 5, time }])), at0750);
    expect(find(d, "T2")).toMatchObject({ expected: time, delaySeconds: 180, status: "late" });
  });

  // An unset protobuf delay decodes as 0; it must not read as "on time".
  it("falls back to the trip-level delay, then to timetable_only, when no delay was sent", () => {
    const time = new Date("2026-11-01T18:40:00Z");
    const noDelay = feed(tripUpdate("T2", [{ stopSequence: 2, time }]));
    expect(find(applyRealtime(sched, noDelay, at0750), "T2")?.status).toBe("timetable_only");
    const withTripDelay = feed(tripUpdate("T2", [{ stopSequence: 2, time }], "SCHEDULED", 240));
    expect(find(applyRealtime(sched, withTripDelay, at0750), "T2")?.delaySeconds).toBe(240);
  });

  it("treats NO_DATA as no live information", () => {
    const update = tripUpdate("T2", [
      { stopSequence: 2, delay: 600 },
      { stopSequence: 4, relationship: "NO_DATA" },
    ]);
    expect(find(applyRealtime(sched, feed(update), at0750), "T2")).toMatchObject({
      status: "timetable_only",
      delaySeconds: null,
    });
  });

  it("labels a skipped stop", () => {
    const update = tripUpdate("T2", [{ stopSequence: 5, relationship: "SKIPPED" }]);
    expect(find(applyRealtime(sched, feed(update), at0750), "T2")).toMatchObject({
      status: "skipped",
      expected: null,
    });
  });

  it("sorts by expected time and applies the limit", () => {
    const update = tripUpdate("T1", [{ stopSequence: 5, delay: 1200 }]); // 08:20, after T2
    const d = applyRealtime(sched, feed(update), at0750);
    expect(d.map((x) => x.tripId)).toEqual(["T2", "T1"]);
    expect(applyRealtime(sched, feed(update), at0750, 1).map((x) => x.tripId)).toEqual(["T2"]);
  });
});
