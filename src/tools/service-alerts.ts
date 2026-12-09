import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { resolveStop } from "../gtfs/stops.js";
import { alertsFor } from "../realtime/alerts.js";
import { type ToolDeps, failureText, toolText } from "./format.js";

const MAX_ALERTS = 15;

export const serviceAlertsInput = {
  route: z.string().trim().min(1).max(20).optional().describe("Route short name, e.g. \"70\""),
  stop: z.string().trim().min(1).max(100).optional().describe("Stop code or id"),
};

export type ServiceAlertsInput = { route?: string; stop?: string };

function routeIdsFor(deps: ToolDeps, shortName: string): string[] {
  const rows = deps.db
    .prepare("SELECT route_id FROM routes WHERE route_short_name = ? COLLATE NOCASE")
    .all(shortName) as { route_id: string }[];
  return rows.map((r) => r.route_id);
}

export async function serviceAlerts(
  deps: ToolDeps,
  input: ServiceAlertsInput,
): Promise<CallToolResult> {
  const routeIds = input.route ? routeIdsFor(deps, input.route) : [];
  if (input.route && routeIds.length === 0) return toolText([`No route "${input.route}" found.`]);

  const resolved = input.stop ? resolveStop(deps.db, input.stop) : null;
  if (input.stop && !resolved) return toolText([`No stop "${input.stop}" found.`]);
  const stopIds = resolved ? [...new Set([resolved.stop.id, ...resolved.platformIds])] : [];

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
