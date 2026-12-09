import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { logger } from "../log.js";

const { FeedMessage: FeedMessageCodec } = GtfsRealtimeBindings.transit_realtime;

export type FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;

export const COMBINED_FEED_URL = "https://api.at.govt.nz/realtime/legacy";
const FETCH_TIMEOUT_MS = 10_000;

export type CachedFeed = { feed: FeedMessage; fetchedAt: Date; stale: boolean };

export type FeedFailureReason =
  | "timeout"
  | "network"
  | "auth"
  | "rate_limited"
  | "http_error"
  | "bad_data"
  | "unknown";

export class FeedError extends Error {
  constructor(
    readonly reason: FeedFailureReason,
    readonly status?: number,
  ) {
    super(status === undefined ? `AT realtime feed failed: ${reason}` : `AT realtime feed returned HTTP ${status}`);
    this.name = "FeedError";
  }
}

export type FeedCache = {
  get(): Promise<CachedFeed | null>;
  /** Why the most recent fetch failed, or null if it succeeded (or none has run). */
  lastFailure(): FeedFailureReason | null;
};

function reasonForStatus(status: number): FeedFailureReason {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limited";
  return "http_error";
}

function reasonForThrown(err: unknown): FeedFailureReason {
  if (err instanceof FeedError) return err.reason;
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) return "timeout";
  if (err instanceof TypeError) return "network";
  return "unknown";
}

/**
 * Logs one line per call: { upstream, ok, ms, status?, reason?, cause? }. Enough to count AT
 * calls and see why a fetch failed, without the key, URL or any request data.
 */
export async function fetchCombinedFeed(apiKey: string): Promise<FeedMessage> {
  const started = Date.now();
  let status: number | undefined;
  try {
    let res: Response;
    try {
      res = await fetch(COMBINED_FEED_URL, {
        headers: { "Ocp-Apim-Subscription-Key": apiKey, Accept: "application/x-protobuf" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (err) {
      throw new FeedError(reasonForThrown(err));
    }
    status = res.status;
    if (!res.ok) throw new FeedError(reasonForStatus(res.status), res.status);
    let feed: FeedMessage;
    try {
      feed = FeedMessageCodec.decode(new Uint8Array(await res.arrayBuffer()));
    } catch (err) {
      throw new FeedError(err instanceof Error && err.name === "TimeoutError" ? "timeout" : "bad_data", res.status);
    }
    logger.info({ upstream: "realtime", ok: true, ms: Date.now() - started, status });
    return feed;
  } catch (err) {
    const reason = reasonForThrown(err);
    logger.info({ upstream: "realtime", ok: false, ms: Date.now() - started, status, reason });
    throw err;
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
  let failure: FeedFailureReason | null = null;

  const refresh = (): Promise<void> => {
    lastAttemptAt = now();
    inFlight = fetcher()
      .then((feed) => {
        lastGood = { feed, fetchedAt: now() };
        failure = null;
      })
      .catch((err: unknown) => {
        failure = reasonForThrown(err);
      })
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
    lastFailure: () => failure,
  };
}
