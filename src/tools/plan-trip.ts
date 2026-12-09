import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { DateTime } from "luxon";
import { z } from "zod";
import { ZONE } from "../gtfs/service-day.js";
import { formatItineraries } from "../routing/format-plan.js";
import { applyRealtimeToItineraries } from "../routing/live-plan.js";
import { resolvePlace } from "../routing/place.js";
import type { Itinerary, Place, Stop } from "../types.js";
import { type ToolDeps, feedStatusLine, stopLabel, toolText } from "./format.js";

const WINDOW_PAST_MS = 15 * 60_000;
const WINDOW_FUTURE_MS = 7 * 24 * 60 * 60_000;

export const planTripInput = {
  from: z.string().trim().min(1).max(100).describe("Origin stop code, id, name, or lat,lon"),
  to: z.string().trim().min(1).max(100).describe("Destination stop code, id, name, or lat,lon"),
  depart_at: z
    .string()
    .trim()
    .max(40)
    .optional()
    .describe("Depart at this local Auckland time (ISO or YYYY-MM-DDTHH:mm)"),
  arrive_by: z
    .string()
    .trim()
    .max(40)
    .optional()
    .describe("Arrive by this local Auckland time (ISO or YYYY-MM-DDTHH:mm)"),
};

export type PlanTripInput = {
  from: string;
  to: string;
  depart_at?: string;
  arrive_by?: string;
};

function didYouMean(side: "from" | "to", suggestions: readonly Stop[]): CallToolResult {
  return toolText([`Did you mean (${side}):`, ...suggestions.map((s) => stopLabel(s))]);
}

function parseWhen(raw: string): Date | null {
  const withZone = DateTime.fromISO(raw, { zone: ZONE });
  if (withZone.isValid) return withZone.toJSDate();
  const local = DateTime.fromFormat(raw, "yyyy-MM-dd'T'HH:mm", { zone: ZONE });
  if (local.isValid) return local.toJSDate();
  return null;
}

function resolveOrError(
  deps: ToolDeps,
  side: "from" | "to",
  input: string,
): Place | CallToolResult {
  const result = resolvePlace(deps.db, input);
  if ("error" in result) return toolText([result.error], true);
  if ("suggestions" in result) return didYouMean(side, result.suggestions);
  return result.place;
}

export async function planTrip(deps: ToolDeps, input: PlanTripInput): Promise<CallToolResult> {
  if (input.depart_at && input.arrive_by) {
    return toolText(["Give depart_at or arrive_by, not both."], true);
  }

  const from = resolveOrError(deps, "from", input.from);
  if ("content" in from) return from;
  const to = resolveOrError(deps, "to", input.to);
  if ("content" in to) return to;

  const arriveBy = Boolean(input.arrive_by);
  let when = deps.now();
  const raw = input.depart_at ?? input.arrive_by;
  if (raw) {
    const parsed = parseWhen(raw);
    if (!parsed) return toolText(["Could not parse that time. Use ISO or YYYY-MM-DDTHH:mm."], true);
    when = parsed;
  }

  const nowMs = deps.now().getTime();
  if (when.getTime() < nowMs - WINDOW_PAST_MS || when.getTime() > nowMs + WINDOW_FUTURE_MS) {
    return toolText(
      ["That time is outside the planning window (15 minutes ago through 7 days ahead)."],
      true,
    );
  }

  let itineraries: readonly Itinerary[];
  try {
    const slot = await deps.otpLimit.run(() => deps.otp.plan({ from, to, when, arriveBy }));
    if (!slot.ok) {
      return toolText(["Planning is busy. Please try again in a moment."], true);
    }
    itineraries = slot.value;
  } catch {
    return toolText(["Planning is temporarily unavailable. Please try again shortly."], true);
  }

  const cached = await deps.feedCache.get();
  const filtered = applyRealtimeToItineraries(itineraries, cached?.feed ?? null, deps.now());
  const emptyMessage =
    cached && itineraries.length > 0 && filtered.length === 0
      ? "Matching services are cancelled or not stopping. Try another time."
      : undefined;
  return toolText(
    formatItineraries(filtered, {
      feedStatus: feedStatusLine(cached, deps.now(), deps.feedCache.lastFailure()),
      emptyMessage,
    }),
  );
}
