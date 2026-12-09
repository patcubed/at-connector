import type Database from "better-sqlite3";
import { resolveStop, searchStops } from "../gtfs/stops.js";
import type { Place, Stop } from "../types.js";

/**
 * Covers every AT stop inside the OSM crop (stops span lat -37.398 to -36.294, incl. Pukekohe,
 * Waiuku, Tuakau); stays inside the crop box in scripts/prepare-otp-data.sh. Coordinates outside
 * never reach OTP. Te Huia stops beyond (Huntly, Hamilton) are excluded on purpose.
 */
export const AUCKLAND_LAT = { min: -37.42, max: -36.25 } as const;
export const AUCKLAND_LON = { min: 174.4, max: 175.55 } as const;

const COORDS = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;

export type ResolvePlaceResult =
  | { readonly place: Place }
  | { readonly suggestions: readonly Stop[] }
  | { readonly error: string };

function placeFromStop(stop: Stop): Place {
  return {
    label: `${stop.name} (stop ${stop.code ?? stop.id})`,
    lat: stop.lat,
    lon: stop.lon,
    stopId: stop.id,
  };
}

function platformsForParent(db: Database.Database, parentId: string): Stop[] {
  return (
    db
      .prepare(
        `SELECT stop_id, stop_code, stop_name, stop_lat, stop_lon, parent_station
         FROM stops WHERE parent_station = ? ORDER BY stop_code, stop_id`,
      )
      .all(parentId) as {
      stop_id: string;
      stop_code: string | null;
      stop_name: string;
      stop_lat: number;
      stop_lon: number;
      parent_station: string | null;
    }[]
  ).map((row) => ({
    id: row.stop_id,
    code: row.stop_code,
    name: row.stop_name,
    lat: row.stop_lat,
    lon: row.stop_lon,
    parentId: row.parent_station,
  }));
}

function fromResolved(
  db: Database.Database,
  resolved: { stop: Stop; platformIds: string[] },
): ResolvePlaceResult {
  const { stop, platformIds } = resolved;
  if (platformIds.length > 1 || (platformIds.length === 1 && platformIds[0] !== stop.id)) {
    const platforms = platformsForParent(db, stop.id);
    return { suggestions: platforms.length > 0 ? platforms : platformIds.map((id) => ({ ...stop, id })) };
  }
  return { place: placeFromStop(stop) };
}

function fromSearchHit(db: Database.Database, stop: Stop): ResolvePlaceResult {
  const resolved = resolveStop(db, stop.id);
  if (!resolved) return { place: placeFromStop(stop) };
  return fromResolved(db, resolved);
}

export function resolvePlace(db: Database.Database, input: string): ResolvePlaceResult {
  const trimmed = input.trim();
  const coords = COORDS.exec(trimmed);
  if (coords) {
    const lat = Number(coords[1]);
    const lon = Number(coords[2]);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return { error: "Latitude must be between -90 and 90." };
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      return { error: "Longitude must be between -180 and 180." };
    }
    if (
      lat < AUCKLAND_LAT.min ||
      lat > AUCKLAND_LAT.max ||
      lon < AUCKLAND_LON.min ||
      lon > AUCKLAND_LON.max
    ) {
      return { error: "Coordinates must be inside the Auckland area." };
    }
    return {
      place: {
        label: `${lat},${lon}`,
        lat,
        lon,
        stopId: null,
      },
    };
  }

  const resolved = resolveStop(db, trimmed);
  if (resolved) return fromResolved(db, resolved);

  const hits = searchStops(db, trimmed, 5);
  if (hits.length === 0) return { error: `No place found for "${trimmed}".` };
  if (hits.length === 1) return fromSearchHit(db, hits[0]!);
  return { suggestions: hits };
}
