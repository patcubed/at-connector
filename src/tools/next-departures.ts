import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { scheduledDepartures } from "../gtfs/departures.js";
import { resolveStop, searchStops } from "../gtfs/stops.js";
import { applyRealtime } from "../realtime/merge.js";
import type { Departure } from "../types.js";
import {
  type ToolDeps,
  feedStatusLine,
  formatTime,
  stopLabel,
  toolText,
  windowPhrase,
} from "./format.js";

const SHOWN = 8;
const ALL = Number.MAX_SAFE_INTEGER;

export const nextDeparturesInput = {
  stop: z.string().trim().min(1).max(100).describe("Stop code (e.g. \"7036\"), stop id, or name"),
  minutes: z.number().int().min(1).max(180).optional().describe("How far ahead to look, default 60"),
};

export type NextDeparturesInput = { stop: string; minutes?: number };

function statusText(d: Departure): string {
  const minutes = Math.round(Math.abs(d.delaySeconds ?? 0) / 60);
  switch (d.status) {
    case "late":
      return `(${minutes} min late)`;
    case "early":
      return `(${minutes} min early)`;
    case "on_time":
      return "(on time)";
    case "skipped":
      return "SKIPPED: will not stop here.";
    case "timetable_only":
      return "(timetable)";
    case "cancelled":
      return "CANCELLED.";
  }
}

function departureLine(d: Departure, later: readonly Departure[], window: string): string {
  const head = `${d.routeShortName} to ${d.headsign}: ${formatTime(d.expected ?? d.scheduled)}`;
  if (d.status !== "cancelled") return `${head} ${statusText(d)}`;
  const next = later.find((x) => x.routeShortName === d.routeShortName && x.status !== "cancelled");
  const tail = next
    ? `Next ${d.routeShortName}: ${formatTime(next.expected ?? next.scheduled)}.`
    : `No later ${d.routeShortName} in ${window}.`;
  return `${head} CANCELLED. ${tail}`;
}

export async function nextDepartures(
  deps: ToolDeps,
  input: NextDeparturesInput,
): Promise<CallToolResult> {
  const minutes = input.minutes ?? 60;
  const resolved = resolveStop(deps.db, input.stop);
  if (!resolved) {
    const suggestions = searchStops(deps.db, input.stop, 5);
    if (suggestions.length === 0) {
      return toolText([`No stop found for "${input.stop}". Try find_stop to search.`]);
    }
    return toolText([
      "Did you mean one of these? Call next_departures again with the stop code.",
      ...suggestions.map(stopLabel),
    ]);
  }

  const now = deps.now();
  const cached = await deps.feedCache.get();
  const scheduled = scheduledDepartures(deps.db, resolved.platformIds, now, minutes);
  const all = applyRealtime(scheduled, cached?.feed ?? null, now, ALL);
  const window = windowPhrase(minutes);
  const lines =
    all.length === 0
      ? [`No departures in ${window}.`]
      : all.slice(0, SHOWN).map((d, i) => departureLine(d, all.slice(i + 1), window));

  return toolText([stopLabel(resolved.stop), ...lines, "", feedStatusLine(cached, now, deps.feedCache.lastFailure())]);
}
