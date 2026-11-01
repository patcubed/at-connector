import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { logger } from "../log.js";

const { FeedMessage: FeedMessageCodec } = GtfsRealtimeBindings.transit_realtime;

export type FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;

export const COMBINED_FEED_URL = "https://api.at.govt.nz/realtime/legacy";
const FETCH_TIMEOUT_MS = 10_000;

export type CachedFeed = { feed: FeedMessage; fetchedAt: Date; stale: boolean };

export type FeedCache = { get(): Promise<CachedFeed | null> };

/** Logs { upstream, ok } once per call so the daily AT call count can be checked. */
export async function fetchCombinedFeed(apiKey: string): Promise<FeedMessage> {
  let ok = false;
  try {
    const res = await fetch(COMBINED_FEED_URL, {
      headers: { "Ocp-Apim-Subscription-Key": apiKey, Accept: "application/x-protobuf" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`AT realtime feed returned HTTP ${res.status}`);
    const feed = FeedMessageCodec.decode(new Uint8Array(await res.arrayBuffer()));
    ok = true;
    return feed;
  } finally {
    logger.info({ upstream: "realtime", ok });
  }
}

type Snapshot = { readonly feed: FeedMessage; readonly fetchedAt: number };

/**
 * One upstream fetch per ttlMs at most, shared by every caller. Failed fetches also wait
 * ttlMs before retrying, so a down feed is not hammered.
 */
export function createFeedCache(opts: {
  fetcher: () => Promise<FeedMessage>;
  ttlMs?: number;
  maxStaleMs?: number;
  now?: () => number;
}): FeedCache {
  const { fetcher, ttlMs = 60_000, maxStaleMs = 300_000, now = Date.now } = opts;
  let lastGood: Snapshot | null = null;
  let lastAttemptAt = Number.NEGATIVE_INFINITY;
  let inFlight: Promise<void> | null = null;

  const refresh = (): Promise<void> => {
    lastAttemptAt = now();
    inFlight = fetcher()
      .then((feed) => {
        lastGood = { feed, fetchedAt: now() };
      })
      .catch(() => undefined)
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };

  const current = (): CachedFeed | null => {
    if (!lastGood) return null;
    const age = now() - lastGood.fetchedAt;
    if (age > maxStaleMs) return null;
    return { feed: lastGood.feed, fetchedAt: new Date(lastGood.fetchedAt), stale: age >= ttlMs };
  };

  return {
    async get() {
      if (inFlight) await inFlight;
      else if (now() - lastAttemptAt >= ttlMs) await refresh();
      return current();
    },
  };
}
