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

/**
 * Old or everyday names for places AT renamed when the City Rail Link opened. A matching query
 * also searches the new name; "exclusive" rules skip the literal search, whose words ("k",
 * "road") would match unrelated stops.
 */
const RENAMED_PLACES: readonly { from: string; to: readonly string[]; exclusive?: boolean }[] = [
  { from: "k road", to: ["karanga a hape", "karangahape"], exclusive: true },
  { from: "k rd", to: ["karanga a hape", "karangahape"], exclusive: true },
  { from: "karangahape", to: ["karanga a hape"] },
  { from: "aotea", to: ["te waihorotiu"] },
  { from: "mount eden", to: ["maungawhau"] },
  { from: "mt eden", to: ["maungawhau"] },
];

/** Words that mean the person wants the station, so renamed stations rank first. */
const STATION_WORDS = /\b(station|stn|train|trains|rail)\b/;

/** Squashed matching only for queries this long, so "zz" does not match half the city. */
const MIN_SQUASHED_LENGTH = 4;

/** Lower case, no accents, punctuation as spaces: "Karanga-a-Hape" -> "karanga a hape". */
function canonical(text: string): string {
  return normalize(text).replace(/[^a-z0-9]+/g, " ").trim();
}

/** Letters and digits only: "Karanga-a-Hape" -> "karangaahape". */
function squash(text: string): string {
  return normalize(text).replace(/[^a-z0-9]/g, "");
}

type Ranked = { readonly row: StopRow; readonly rank: number };

/** Lower sorts first. */
const RANK = {
  code: 0,
  exactName: 1,
  renamedStation: 2,
  prefix: 3,
  respelled: 4,
  other: 5,
} as const;

/**
 * Every word (or an equivalent spelling) must appear in the name. Ranked by RANK.
 */
function searchByWords(db: Database.Database, query: string): Ranked[] {
  const words = canonical(query).split(" ").filter(Boolean);
  if (words.length === 0) return [];

  const alternatives = words.map(spellings);
  const nameClause = alternatives
    .map((alts) => `(${alts.map(() => "stop_name LIKE ? ESCAPE '\\'").join(" OR ")})`)
    .join(" AND ");
  const rows = db
    .prepare(`SELECT ${STOP_COLUMNS} FROM stops WHERE stop_code = ? OR (${nameClause})`)
    .all(query, ...alternatives.flat().map((w) => `%${escapeLike(w)}%`)) as StopRow[];

  const typed = words.join(" ");
  const [head = "", ...rest] = words;
  const respelled = spellings(head)
    .filter((word) => word !== head)
    .map((word) => [word, ...rest].join(" "));
  const rank = (row: StopRow): number => {
    if (row.stop_code === query) return RANK.code;
    const name = canonical(row.stop_name);
    if (name === typed) return RANK.exactName;
    if (name.startsWith(typed)) return RANK.prefix;
    if (!respelled.some((prefix) => name.startsWith(prefix))) return RANK.other;
    // "Britomart" -> Waitemata Train Station: right after the stop actually named Britomart.
    return isTrainStation(row) ? RANK.renamedStation : RANK.respelled;
  };
  return rows.map((row) => ({ row, rank: rank(row) }));
}

/** Last resort for run-together typing: "karangaahape", "tewaihorotiu". */
function searchSquashed(db: Database.Database, query: string): Ranked[] {
  const needle = squash(query);
  if (needle.length < MIN_SQUASHED_LENGTH) return [];
  const rows = db.prepare(`SELECT ${STOP_COLUMNS} FROM stops`).all() as StopRow[];
  return rows
    .filter((row) => squash(row.stop_name).includes(needle))
    .map((row) => ({ row, rank: squash(row.stop_name).startsWith(needle) ? RANK.prefix : RANK.other }));
}

/** 1 for AT's rail stations; AT also marks bus interchanges (e.g. "Te Waihorotiu Station") as stations. */
function isTrainStation(row: StopRow): number {
  return row.location_type === 1 && /train station/i.test(row.stop_name) ? 1 : 0;
}

function sortRanked(ranked: readonly Ranked[]): Ranked[] {
  return [...ranked].sort(
    (a, b) =>
      a.rank - b.rank ||
      b.row.location_type - a.row.location_type ||
      isTrainStation(b.row) - isTrainStation(a.row) ||
      a.row.stop_name.localeCompare(b.row.stop_name),
  );
}

/** Drops repeats and platforms whose parent station is also in the list. */
function distinctStops(ranked: readonly Ranked[]): StopRow[] {
  const ids = new Set(ranked.map(({ row }) => row.stop_id));
  const seen = new Set<string>();
  return ranked
    .map(({ row }) => row)
    .filter((row) => {
      if (seen.has(row.stop_id) || (row.parent_station && ids.has(row.parent_station))) return false;
      seen.add(row.stop_id);
      return true;
    });
}

/**
 * Exact code first, then names starting with the query, then other name matches. Accents,
 * punctuation and spacing are ignored, and old names of renamed stations (Aotea, Mt Eden,
 * K Road, Britomart) also find the new ones.
 */
export function searchStops(db: Database.Database, query: string, limit = 10): Stop[] {
  const trimmed = query.trim();
  const plain = canonical(trimmed);
  if (!plain) return [];

  const padded = ` ${plain} `;
  const rule = RENAMED_PLACES.find((r) => padded.includes(` ${r.from} `));
  const literal = rule?.exclusive ? [] : sortRanked(searchByWords(db, trimmed));
  const renamed = rule
    ? sortRanked(rule.to.flatMap((to) => searchByWords(db, padded.replace(` ${rule.from} `, ` ${to} `).trim())))
    : [];
  const wantsStation = STATION_WORDS.test(plain);
  // A station question ranks the stations that matched first (e.g. "Britomart train station").
  const stationsFirst = (ranked: Ranked[]) =>
    wantsStation
      ? [...ranked].sort(
          (a, b) => isTrainStation(b.row) - isTrainStation(a.row) || b.row.location_type - a.row.location_type,
        )
      : ranked;

  let ordered = wantsStation || literal.length === 0 ? [...renamed, ...literal] : [...literal, ...renamed];
  if (ordered.length === 0) ordered = sortRanked(searchSquashed(db, trimmed));
  return distinctStops(stationsFirst(ordered).slice(0, limit * 3))
    .slice(0, limit)
    .map(toStop);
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
