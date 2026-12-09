import Database from "better-sqlite3";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { CachedFeed, FeedCache, FeedFailureReason, FeedMessage } from "../../src/realtime/feed.js";
import { createOtpLimiter } from "../../src/routing/otp-limit.js";
import type { OtpClient } from "../../src/routing/otp-client.js";
import type { OtpLimiter } from "../../src/routing/otp-limit.js";
import type { ToolDeps } from "../../src/tools/format.js";
import { feed } from "./feed-builder.js";
import { loadMiniGtfs } from "./mini-gtfs.js";

export const DISCLAIMER =
  "Unofficial helper by Kotui Access, using Auckland Transport open data. Not endorsed by AT. Times can be wrong: check AT Mobile for anything critical.";

// Mon 2 Nov 2026, NZDT (UTC+13)
export const at0750 = new Date("2026-11-01T18:50:00Z");
export const at0805 = new Date("2026-11-01T19:05:00Z");

export async function openMiniDb(): Promise<Database.Database> {
  return new Database(await loadMiniGtfs(), { readonly: true });
}

export function fixedCache(value: CachedFeed | null, failure: FeedFailureReason | null = null): FeedCache {
  return { get: async () => value, lastFailure: () => failure };
}

export function freshFeed(now: Date, message: FeedMessage = feed(), ageSeconds = 12): CachedFeed {
  return { feed: message, fetchedAt: new Date(now.getTime() - ageSeconds * 1000), stale: false };
}

const stubOtp: OtpClient = {
  plan: async () => [],
};

export function makeDeps(
  db: Database.Database,
  now: Date,
  cached: CachedFeed | null,
  extras?: { otp?: OtpClient; otpLimit?: OtpLimiter; failure?: FeedFailureReason },
): ToolDeps {
  return {
    db,
    feedCache: fixedCache(cached, extras?.failure ?? null),
    now: () => now,
    otp: extras?.otp ?? stubOtp,
    otpLimit: extras?.otpLimit ?? createOtpLimiter({ max: 4 }),
  };
}

export function textOf(result: CallToolResult): string {
  const [first] = result.content;
  if (first?.type !== "text") throw new Error("expected one text block");
  return first.text;
}
