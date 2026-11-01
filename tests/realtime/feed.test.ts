import { readFileSync } from "node:fs";
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../src/log.js";
import { type FeedMessage, createFeedCache, fetchCombinedFeed } from "../../src/realtime/feed.js";

const { FeedMessage: FeedMessageCodec } = GtfsRealtimeBindings.transit_realtime;
const FIXTURE = readFileSync(new URL("../fixtures/realtime-combined.pb", import.meta.url));

function fakeClock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

const feed = (id: string) => FeedMessageCodec.create({ header: { gtfsRealtimeVersion: id } });

describe("captured fixture", () => {
  it("decodes with trip updates and alerts", () => {
    const decoded = FeedMessageCodec.decode(FIXTURE);
    expect(decoded.entity.some((e) => e.tripUpdate)).toBe(true);
    expect(decoded.entity.some((e) => e.alert)).toBe(true);
  });
});

describe("createFeedCache", () => {
  let clock: ReturnType<typeof fakeClock>;
  let fetcher: ReturnType<typeof vi.fn<() => Promise<FeedMessage>>>;

  beforeEach(() => {
    clock = fakeClock();
    fetcher = vi.fn<() => Promise<FeedMessage>>().mockResolvedValue(feed("1"));
  });

  const makeCache = () => createFeedCache({ fetcher, now: clock.now });

  it("shares one in-flight fetch between concurrent callers", async () => {
    const cache = makeCache();
    await Promise.all(Array.from({ length: 100 }, () => cache.get()));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("serves a fresh feed for 60 s, then refetches", async () => {
    const cache = makeCache();
    await cache.get();
    clock.advance(59_000);
    await cache.get();
    expect(fetcher).toHaveBeenCalledTimes(1);
    clock.advance(2_000);
    await cache.get();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("returns the feed with its fetch time and stale false", async () => {
    const result = await makeCache().get();
    expect(result).toEqual({ feed: feed("1"), fetchedAt: new Date(clock.now()), stale: false });
  });

  // Review Focus 3: AT feed down or key rejected.
  it("falls back to the last good feed for up to 5 min, then null", async () => {
    const cache = makeCache();
    await cache.get();
    fetcher.mockRejectedValue(new Error("401"));
    clock.advance(61_000);
    expect((await cache.get())?.stale).toBe(true);
    clock.advance(300_000);
    expect(await cache.get()).toBeNull();
  });

  it("returns null when the first fetch fails", async () => {
    fetcher.mockRejectedValue(new Error("down"));
    expect(await makeCache().get()).toBeNull();
  });

  // Keeps the at-most-once-per-60s promise to AT while the feed is down.
  it("waits a full TTL before retrying after a failed fetch", async () => {
    fetcher.mockRejectedValue(new Error("down"));
    const cache = makeCache();
    await cache.get();
    clock.advance(30_000);
    await cache.get();
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockResolvedValue(feed("2"));
    clock.advance(31_000);
    expect((await cache.get())?.feed).toEqual(feed("2"));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("fetchCombinedFeed", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the key header and decodes the protobuf body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(FIXTURE, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const decoded = await fetchCombinedFeed("secret");
    expect(decoded.entity.length).toBe(891);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.at.govt.nz/realtime/legacy");
    expect(new Headers(init.headers).get("Ocp-Apim-Subscription-Key")).toBe("secret");
    expect(new Headers(init.headers).get("Accept")).toBe("application/x-protobuf");
  });

  it("throws on a non-200 response without echoing the key", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 401 })));
    await expect(fetchCombinedFeed("secret")).rejects.toThrow(/401/);
    await expect(fetchCombinedFeed("secret")).rejects.not.toThrow(/secret/);
  });

  // Lets the daily AT call count be checked from logs, without logging the key or URL.
  it("logs one upstream line per fetch, success or failure", async () => {
    const info = vi.spyOn(logger, "info");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(FIXTURE, { status: 200 })));
    await fetchCombinedFeed("secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 503 })));
    await fetchCombinedFeed("secret").catch(() => undefined);
    expect(info.mock.calls.map(([obj]) => obj)).toEqual([
      { upstream: "realtime", ok: true },
      { upstream: "realtime", ok: false },
    ]);
    info.mockRestore();
  });
});
