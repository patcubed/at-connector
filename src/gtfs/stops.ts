import type Database from "better-sqlite3";
import type { Stop } from "../types.js";

type StopRow = {
  stop_id: string;
  stop_code: string | null;
  stop_name: string;
  stop_lat: number;
  stop_lon: number;
  parent_station: string | null;
  location_type: number;
};

const STOP_COLUMNS =
  "stop_id, stop_code, stop_name, stop_lat, stop_lon, parent_station, location_type";

const EARTH_RADIUS_KM = 6371;

function toStop(row: StopRow): Stop {
  return {
    id: row.stop_id,
    code: row.stop_code,
    name: row.stop_name,
    lat: row.stop_lat,
    lon: row.stop_lon,
    parentId: row.parent_station,
  };
}

// Words that name the same thing. AT stop names mix "Karangahape Rd" and "Karangahape Road",
// and Britomart station was renamed Waitemata in 2024.
const EQUIVALENT_WORDS: readonly (readonly [string, string])[] = [
  ["rd", "road"],
  ["st", "street"],
  ["ave", "avenue"],
  ["dr", "drive"],
  ["pl", "place"],
  ["tce", "terrace"],
  ["cres", "crescent"],
  ["hwy", "highway"],
  ["sq", "square"],
  ["stn", "station"],
  ["britomart", "waitemata"],
];

function spellings(word: string): string[] {
  const pair = EQUIVALENT_WORDS.find(([a, b]) => word === a || word === b);
  if (!pair) return [word];
  return pair[0] === word ? [word, pair[1]] : [word, pair[0]];
}

/** Lower case without macrons or other accents; AT stop names are plain ASCII. */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function escapeLike(word: string): string {
  return word.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Exact code first, then names starting with the query, then other name matches. */
export function searchStops(db: Database.Database, query: string, limit = 10): Stop[] {
  const trimmed = query.trim();
  const words = normalize(trimmed).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const alternatives = words.map(spellings);
  const nameClause = alternatives
    .map((alts) => `(${alts.map(() => "stop_name LIKE ? ESCAPE '\\'").join(" OR ")})`)
    .join(" AND ");
  const rows = db
    .prepare(`SELECT ${STOP_COLUMNS} FROM stops WHERE stop_code = ? OR (${nameClause})`)
    .all(trimmed, ...alternatives.flat().map((w) => `%${escapeLike(w)}%`)) as StopRow[];

  const matchedIds = new Set(rows.map((row) => row.stop_id));
  const [first = "", ...rest] = words;
  const prefixes = spellings(first).map((word) => [word, ...rest].join(" "));
  const rank = (row: StopRow): number => {
    if (row.stop_code === trimmed) return 0;
    const name = normalize(row.stop_name);
    return prefixes.some((prefix) => name.startsWith(prefix)) ? 1 : 2;
  };

  return rows
    .filter((row) => !(row.parent_station && matchedIds.has(row.parent_station)))
    .map((row) => ({ row, rank: rank(row) }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.row.location_type - a.row.location_type ||
        a.row.stop_name.localeCompare(b.row.stop_name),
    )
    .slice(0, limit)
    .map(({ row }) => toStop(row));
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Closest stops or stations by straight-line distance. */
export function nearestStops(db: Database.Database, lat: number, lon: number, limit = 5): Stop[] {
  const rows = db
    .prepare(`SELECT ${STOP_COLUMNS} FROM stops WHERE location_type IN (0, 1)`)
    .all() as StopRow[];
  return rows
    .map((row) => ({ row, km: haversineKm(lat, lon, row.stop_lat, row.stop_lon) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map(({ row }) => toStop(row));
}

/** Finds a stop by id or code; a parent station expands to its child platforms. */
export function resolveStop(
  db: Database.Database,
  idOrCode: string,
): { stop: Stop; platformIds: string[] } | null {
  const row = db
    .prepare(`SELECT ${STOP_COLUMNS} FROM stops WHERE stop_id = ? OR stop_code = ? LIMIT 1`)
    .get(idOrCode, idOrCode) as StopRow | undefined;
  if (!row) return null;

  const children =
    row.location_type === 1
      ? (db.prepare("SELECT stop_id FROM stops WHERE parent_station = ?").all(row.stop_id) as {
          stop_id: string;
        }[])
      : [];
  const platformIds = children.length > 0 ? children.map((c) => c.stop_id) : [row.stop_id];
  return { stop: toStop(row), platformIds };
}
