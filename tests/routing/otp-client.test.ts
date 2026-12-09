import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createOtpClient } from "../../src/routing/otp-client.js";
import type { Place } from "../../src/types.js";

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL("../fixtures/otp-plan-beach-symonds.json", import.meta.url)), "utf8"),
);

const from: Place = {
  label: "Beach Rd",
  lat: -36.8469,
  lon: 174.77,
  stopId: "1050-b2",
};
const to: Place = {
  label: "Symonds",
  lat: -36.857,
  lon: 174.765,
  stopId: "7036-a1",
};

describe("createOtpClient", () => {
  it("sends arriveBy NZDT local time as latestArrival variables", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(fixture), { status: 200 }));
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock as typeof fetch });
    await client.plan({
      from,
      to,
      when: new Date("2026-11-02T02:00:00.000Z"),
      arriveBy: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://127.0.0.1:8080/otp/gtfs/v1");
    expect(init?.redirect).toBe("error");
    const body = JSON.parse(String(init?.body));
    expect(typeof body.query).toBe("string");
    expect(body.query).toContain("planConnection");
    // OTP 2.7 rejects Float! for coordinates (VariableTypeMismatch); found in live smoke test.
    for (const v of ["fromLat", "fromLon", "toLat", "toLon"]) {
      expect(body.query).toContain(`$${v}: CoordinateValue!`);
    }
    expect(body.variables.dateTime).toEqual({ latestArrival: "2026-11-02T15:00:00+13:00" });
    expect(body.variables.fromLat).toBe(-36.8469);
    expect(body.variables.fromLon).toBe(174.77);
    expect(JSON.stringify(body)).not.toContain("Beach Rd");
  });

  it("formats NZST local time under Pacific/Auckland", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(fixture), { status: 200 }));
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock as typeof fetch });
    await client.plan({
      from,
      to,
      when: new Date("2027-04-04T03:00:00.000Z"),
      arriveBy: false,
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(body.variables.dateTime).toEqual({ earliestDeparture: "2027-04-04T15:00:00+12:00" });
  });

  it("maps fixture itineraries and strips feed id", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(fixture), { status: 200 }));
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock as typeof fetch });
    const itineraries = await client.plan({ from, to, when: new Date(), arriveBy: false });
    expect(itineraries).toHaveLength(2);
    expect(itineraries[0]!.legs[0]!.mode).toBe("WALK");
    expect(itineraries[0]!.legs[1]!.tripId).toBe("T2");
    expect(itineraries[0]!.legs[1]!.fromStopId).toBe("7036-a1");
  });

  it("requests leg serviceDate from OTP", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(fixture), { status: 200 }));
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock });
    await client.plan({ from, to, when: new Date(), arriveBy: false });
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(body.query).toMatch(/\bserviceDate\b/);
  });

  it("uses OTP's service date for a leg boarding after midnight", async () => {
    // Shape seen live from OTP 2.7: a 00:30 ferry belongs to the previous service day.
    const afterMidnight = {
      data: {
        planConnection: {
          edges: [
            {
              node: {
                start: "2026-12-10T11:30:00.000Z",
                end: "2026-12-10T12:10:00.000Z",
                legs: [
                  {
                    mode: "FERRY",
                    serviceDate: "2026-12-10",
                    from: { name: "Matiatia", stop: { gtfsId: "AT:9800" }, departure: { scheduledTime: "2026-12-11T00:30:00+13:00" } },
                    to: { name: "Downtown", stop: { gtfsId: "AT:9810" }, arrival: { scheduledTime: "2026-12-11T01:10:00+13:00" } },
                    route: { shortName: "MTIA" },
                    trip: { gtfsId: "AT:902-98011" },
                  },
                ],
              },
            },
          ],
        },
      },
    };
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(afterMidnight)));
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock });
    const [itinerary] = await client.plan({ from, to, when: new Date(), arriveBy: false });
    expect(itinerary!.legs[0]!.serviceDate).toBe("20261210");
  });

  it("times out when OTP sends headers but stalls the body", async () => {
    vi.useFakeTimers();
    try {
      const stalled = new ReadableStream<Uint8Array>({ start() {} }); // never enqueues or closes
      const fetchMock = vi.fn<typeof fetch>(async () => new Response(stalled, { status: 200 }));
      const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock, timeoutMs: 1000 });
      const pending = client.plan({ from, to, when: new Date(), arriveBy: false });
      const settled = expect(pending).rejects.toThrow("otp_upstream");
      await vi.advanceTimersByTimeAsync(1001);
      await settled;
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects non-OK HTTP", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("nope", { status: 503 }));
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock as typeof fetch });
    await expect(client.plan({ from, to, when: new Date(), arriveBy: false })).rejects.toThrow(
      /otp_upstream/,
    );
  });

  it("does not forward GraphQL error details", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ errors: [{ message: "coord -36.8,174.7 secret" }] }), {
          status: 200,
        }),
    );
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock as typeof fetch });
    await expect(client.plan({ from, to, when: new Date(), arriveBy: false })).rejects.toThrow(
      "otp_upstream",
    );
    try {
      await client.plan({ from, to, when: new Date(), arriveBy: false });
    } catch (err) {
      expect(String(err)).not.toContain("secret");
      expect(String(err)).not.toContain("-36.8");
    }
  });

  it("does not follow redirects", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 302, headers: { Location: "http://evil" } }));
    const client = createOtpClient({ baseUrl: "http://127.0.0.1:8080", fetch: fetchMock as typeof fetch });
    await expect(client.plan({ from, to, when: new Date(), arriveBy: false })).rejects.toThrow(
      /otp_upstream/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
