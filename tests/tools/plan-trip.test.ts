import type Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { logger } from "../../src/log.js";
import { createOtpLimiter } from "../../src/routing/otp-limit.js";
import { planTrip } from "../../src/tools/plan-trip.js";
import type { Itinerary } from "../../src/types.js";
import {
  DISCLAIMER,
  at0750,
  freshFeed,
  makeDeps,
  openMiniDb,
  textOf,
} from "../helpers/tool-deps.js";

const sample: Itinerary = {
  start: new Date("2026-11-01T19:00:00Z"),
  end: new Date("2026-11-01T19:30:00Z"),
  durationSeconds: 1800,
  legs: [
    {
      mode: "WALK",
      fromLabel: "Beach Rd",
      toLabel: "Stop",
      start: new Date("2026-11-01T19:00:00Z"),
      end: new Date("2026-11-01T19:08:00Z"),
      routeShortName: null,
      headsign: null,
      tripId: null,
      serviceDate: null,
      fromStopId: null,
      toStopId: null,
    },
    {
      mode: "BUS",
      fromLabel: "Stop",
      toLabel: "Symonds",
      start: new Date("2026-11-01T19:10:00Z"),
      end: new Date("2026-11-01T19:30:00Z"),
      routeShortName: "70",
      headsign: "Botany",
      tripId: "T2",
      serviceDate: "20261102",
      fromStopId: "7036-a1",
      toStopId: "1050-b2",
    },
  ],
};

let db: Database.Database;
beforeAll(async () => {
  db = await openMiniDb();
});
afterAll(() => db.close());

describe("plan_trip", () => {
  it("plans between stop codes", async () => {
    const plan = vi.fn(async () => [sample]);
    const deps = makeDeps(db, at0750, freshFeed(at0750), {
      otp: { plan },
      otpLimit: createOtpLimiter({ max: 4 }),
    });
    const text = textOf(await planTrip(deps, { from: "1050", to: "7036" }));
    expect(text).toContain("Option 1");
    expect(text.endsWith(DISCLAIMER)).toBe(true);
    expect(plan).toHaveBeenCalled();
  });

  it("plans from Britomart station's location instead of asking for a platform", async () => {
    const plan = vi.fn(async () => [sample]);
    const deps = makeDeps(db, at0750, null, {
      otp: { plan },
      otpLimit: createOtpLimiter({ max: 4 }),
    });
    const text = textOf(await planTrip(deps, { from: "Britomart", to: "7036" }));
    expect(text.startsWith("Did you mean")).toBe(false);
    expect(plan).toHaveBeenCalledTimes(1);
    const [request] = plan.mock.calls[0] as unknown as [unknown];
    expect(request).toMatchObject({ from: { lat: -36.835, lon: 174.755, stopId: null } });
  });

  it("rejects coordinates outside Auckland without calling OTP", async () => {
    const plan = vi.fn(async () => [sample]);
    const deps = makeDeps(db, at0750, null, {
      otp: { plan },
      otpLimit: createOtpLimiter({ max: 4 }),
    });
    const text = textOf(await planTrip(deps, { from: "0,0", to: "7036" }));
    expect(text).toMatch(/Auckland/i);
    expect(plan).not.toHaveBeenCalled();
  });

  it("hides upstream secrets when OTP fails", async () => {
    const plan = vi.fn(async () => {
      throw new Error("coord -36.8,174.7 secret");
    });
    const info = vi.spyOn(logger, "info");
    const deps = makeDeps(db, at0750, null, {
      otp: { plan },
      otpLimit: createOtpLimiter({ max: 4 }),
    });
    const result = await planTrip(deps, { from: "1050", to: "7036" });
    const text = textOf(result);
    expect(text).toContain("Planning is temporarily unavailable");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("-36.8");
    expect(result.isError).toBe(true);
    const logged = info.mock.calls.map(([obj]) => obj as Record<string, unknown>);
    expect(JSON.stringify(logged)).not.toContain("secret");
    expect(JSON.stringify(logged)).not.toContain("-36.8");
    info.mockRestore();
  });

  it("returns busy when the OTP limiter is full", async () => {
    const plan = vi.fn(async () => [sample]);
    const otpLimit = createOtpLimiter({ max: 1 });
    const hold = otpLimit.tryAcquire();
    expect(hold).not.toBeNull();
    const deps = makeDeps(db, at0750, null, { otp: { plan }, otpLimit });
    const text = textOf(await planTrip(deps, { from: "1050", to: "7036" }));
    expect(text).toContain("Planning is busy");
    expect(plan).not.toHaveBeenCalled();
    hold!();
  });

  it("passes arriveBy true for arrive_by", async () => {
    const plan = vi.fn(async () => [sample]);
    const deps = makeDeps(db, at0750, freshFeed(at0750), {
      otp: { plan },
      otpLimit: createOtpLimiter({ max: 4 }),
    });
    await planTrip(deps, {
      from: "1050",
      to: "7036",
      arrive_by: "2026-11-02T15:00",
    });
    expect(plan).toHaveBeenCalledWith(expect.objectContaining({ arriveBy: true }));
  });
});
