import type Database from "better-sqlite3";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { DateTime } from "luxon";
import { ZONE } from "../gtfs/service-day.js";
import type { OtpClient } from "../routing/otp-client.js";
import type { OtpLimiter } from "../routing/otp-limit.js";
import type { CachedFeed, FeedCache } from "../realtime/feed.js";
import type { Stop } from "../types.js";

export type ToolDeps = {
  readonly db: Database.Database;
  readonly feedCache: FeedCache;
  readonly now: () => Date;
  readonly otp: OtpClient;
  readonly otpLimit: OtpLimiter;
};

export const DISCLAIMER =
  "Unofficial helper by Kotui Access, using Auckland Transport open data. Not endorsed by AT. Times can be wrong: check AT Mobile for anything critical.";

/** "8:08am" in Auckland time. */
export function formatTime(instant: Date): string {
  return DateTime.fromJSDate(instant, { zone: ZONE }).toFormat("h:mma").toLowerCase();
}

export function stopLabel(stop: Stop): string {
  return `${stop.name} (stop ${stop.code ?? stop.id})`;
}

/** "the next hour" for 60, else "the next 17 min". */
export function windowPhrase(minutes: number): string {
  return minutes === 60 ? "the next hour" : `the next ${minutes} min`;
}

export function feedStatusLine(cached: CachedFeed | null, now: Date): string {
  if (!cached) return "Live times unavailable, showing timetable.";
  if (cached.stale) return "Live times may be out of date.";
  const ageSeconds = Math.max(0, Math.round((now.getTime() - cached.fetchedAt.getTime()) / 1000));
  return `Live times from AT, updated ${ageSeconds} s ago.`;
}

/** One text block; every tool result ends with the disclaimer. */
export function toolText(lines: readonly string[], isError = false): CallToolResult {
  const text = [...lines, "", DISCLAIMER].join("\n");
  return { content: [{ type: "text", text }], ...(isError ? { isError: true } : {}) };
}
