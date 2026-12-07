import { formatTime } from "../tools/format.js";
import type { Itinerary, Leg } from "../types.js";

const LABEL_MAX = 120;

export function sanitizeLabel(s: string): string {
  return s
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LABEL_MAX);
}

function isTransit(mode: string): boolean {
  return mode.toUpperCase() !== "WALK";
}

function legLine(leg: Leg): string {
  const minutes = Math.max(1, Math.round((leg.end.getTime() - leg.start.getTime()) / 60_000));
  if (!isTransit(leg.mode)) {
    return `Walk to ${sanitizeLabel(leg.toLabel)} (${minutes} min)`;
  }
  const route = sanitizeLabel(leg.routeShortName ?? leg.mode);
  const dest = sanitizeLabel(leg.headsign ?? leg.toLabel);
  return `${route} to ${dest}: board ${formatTime(leg.start)}, alight ${formatTime(leg.end)}`;
}

export function formatItineraries(
  itineraries: readonly Itinerary[],
  opts: { feedStatus: string; emptyMessage?: string },
): string[] {
  if (itineraries.length === 0) {
    return [opts.emptyMessage ?? "No journeys found for that time.", "", opts.feedStatus];
  }

  const lines: string[] = [];
  itineraries.forEach((itinerary, index) => {
    if (index > 0) lines.push("");
    const minutes = Math.max(1, Math.round(itinerary.durationSeconds / 60));
    lines.push(
      `Option ${index + 1} — leave ${formatTime(itinerary.start)} arrive ${formatTime(itinerary.end)} (${minutes} min)`,
    );
    const transitIndexes = itinerary.legs
      .map((leg, i) => (isTransit(leg.mode) ? i : -1))
      .filter((i) => i >= 0);
    for (let i = 0; i < itinerary.legs.length; i++) {
      lines.push(legLine(itinerary.legs[i]!));
      const tPos = transitIndexes.indexOf(i);
      if (tPos >= 0 && tPos < transitIndexes.length - 1) {
        const prev = itinerary.legs[i]!;
        const next = itinerary.legs[transitIndexes[tPos + 1]!]!;
        const gapMin = Math.round((next.start.getTime() - prev.end.getTime()) / 60_000);
        if (gapMin < 5) {
          lines.push(`Tight transfer: only ${gapMin} min to connect.`);
        }
      }
    }
  });
  lines.push("", opts.feedStatus);
  return lines;
}
