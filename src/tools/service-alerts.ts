import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { resolveStop, searchStops } from "../gtfs/stops.js";
import { trainLineCodes } from "../gtfs/train-lines.js";
import { alertsFor } from "../realtime/alerts.js";
import { type ToolDeps, failureText, toolText } from "./format.js";

const MAX_ALERTS = 15;

export const serviceAlertsInput = {
  route: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .optional()
    .describe('Route short name, e.g. "70", or a train line, e.g. "E-W" or "Western Line"'),
  stop: z.string().trim().min(1).max(100).optional().describe("Stop name, code or id"),
};

export type ServiceAlertsInput = { route?: string; stop?: string };

const STOP_NAME_MATCHES = 5;

function routeIdsByShortName(deps: ToolDeps, shortName: string): string[] {
  const rows = deps.db
    .prepare("SELECT route_id FROM routes WHERE route_short_name = ? COLLATE NOCASE")
    .all(shortName) as { route_id: string }[];
  return rows.map((r) => r.route_id);
}

function routeIdsFor(deps: ToolDeps, name: string): string[] {
  const direct = routeIdsByShortName(deps, name);
  if (direct.length > 0) return direct;
  return trainLineCodes(name).flatMap((code) => routeIdsByShortName(deps, code));
}

/** A code or id resolves exactly; otherwise every stop whose name matches (with its platforms). */
function stopIdsFor(deps: ToolDeps, stop: string): string[] {
  const exact = resolveStop(deps.db, stop);
  if (exact) return [...new Set([exact.stop.id, ...exact.platformIds])];
  const ids = searchStops(deps.db, stop, STOP_NAME_MATCHES).flatMap((hit) => {
    const resolved = resolveStop(deps.db, hit.id);
    return resolved ? [hit.id, ...resolved.platformIds] : [hit.id];
  });
  return [...new Set(ids)];
}

export async function serviceAlerts(
  deps: ToolDeps,
  input: ServiceAlertsInput,
): Promise<CallToolResult> {
  const routeIds = input.route ? routeIdsFor(deps, input.route) : [];
  if (input.route && routeIds.length === 0) return toolText([`No route "${input.route}" found.`]);

  const stopIds = input.stop ? stopIdsFor(deps, input.stop) : [];
  if (input.stop && stopIds.length === 0) return toolText([`No stop "${input.stop}" found.`]);

  const cached = await deps.feedCache.get();
  if (!cached) {
    const why = failureText(deps.feedCache.lastFailure());
    return toolText([`Live alerts unavailable right now${why ? ` (${why})` : ""}.`]);
  }

  const alerts = alertsFor(cached.feed, { routeIds, stopIds }, deps.now());
  if (alerts.length === 0) {
    const scope = [input.route && `route ${input.route}`, input.stop && `stop ${input.stop}`]
      .filter(Boolean)
      .join(" or ");
    return toolText([scope ? `No current alerts for ${scope}.` : "No current alerts."]);
  }
  const blocks = alerts
    .slice(0, MAX_ALERTS)
    .flatMap((a, i) => [...(i > 0 ? [""] : []), a.header, ...(a.description ? [a.description] : [])]);
  const more = alerts.length > MAX_ALERTS ? ["", `${alerts.length - MAX_ALERTS} more not shown.`] : [];
  return toolText([...blocks, ...more]);
}
