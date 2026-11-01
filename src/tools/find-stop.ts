import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { nearestStops, searchStops } from "../gtfs/stops.js";
import { type ToolDeps, stopLabel, toolText } from "./format.js";

export const findStopInput = {
  query: z.string().trim().min(1).max(100).optional().describe("Stop name or code, e.g. \"Symonds St\" or \"7036\""),
  lat: z.number().min(-90).max(90).optional().describe("Latitude, with lon, to find stops nearby"),
  lon: z.number().min(-180).max(180).optional().describe("Longitude, with lat"),
};

export type FindStopInput = { query?: string; lat?: number; lon?: number };

export function findStop(deps: ToolDeps, input: FindStopInput): CallToolResult {
  const { query, lat, lon } = input;
  if (query) {
    const stops = searchStops(deps.db, query);
    return toolText(stops.length > 0 ? stops.map(stopLabel) : [`No stops found for "${query}".`]);
  }
  if (lat !== undefined && lon !== undefined) {
    return toolText(nearestStops(deps.db, lat, lon).map(stopLabel));
  }
  return toolText(["Give a stop name or code as query, or both lat and lon."], true);
}
