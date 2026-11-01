import { mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import type { Readable } from "node:stream";
import Database from "better-sqlite3";
import { parse } from "csv-parse";
import yauzl from "yauzl";

export type LoadCounts = { stops: number; trips: number; stopTimes: number };

type Row = Record<string, string | undefined>;
type Value = string | number | null;

type TableSpec = {
  readonly file: string;
  readonly table: string;
  readonly required: boolean;
  readonly columns: Readonly<Record<string, (row: Row) => Value>>;
};

const SCHEMA = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

const text = (key: string) => (row: Row) => row[key] || null;
const int = (key: string, fallback: number | null = null) => (row: Row) => {
  const raw = row[key];
  return raw ? Number.parseInt(raw, 10) : fallback;
};
const real = (key: string) => (row: Row) => Number.parseFloat(row[key] ?? "");

/** GTFS "HH:MM:SS" to seconds into the service day; hours may exceed 23. */
export function gtfsTimeToSecs(time: string | undefined): number | null {
  const match = /^(\d{1,3}):(\d{2}):(\d{2})$/.exec(time?.trim() ?? "");
  if (!match) return null;
  const [, h, m, s] = match.map(Number) as [number, number, number, number];
  return h * 3600 + m * 60 + s;
}

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

const TABLES: readonly TableSpec[] = [
  {
    file: "stops.txt",
    table: "stops",
    required: true,
    columns: {
      stop_id: text("stop_id"),
      stop_code: text("stop_code"),
      stop_name: text("stop_name"),
      stop_lat: real("stop_lat"),
      stop_lon: real("stop_lon"),
      parent_station: text("parent_station"),
      location_type: int("location_type", 0),
    },
  },
  {
    file: "routes.txt",
    table: "routes",
    required: true,
    columns: { route_id: text("route_id"), route_short_name: text("route_short_name") },
  },
  {
    file: "trips.txt",
    table: "trips",
    required: true,
    columns: {
      trip_id: text("trip_id"),
      route_id: text("route_id"),
      service_id: text("service_id"),
      trip_headsign: text("trip_headsign"),
    },
  },
  {
    file: "stop_times.txt",
    table: "stop_times",
    required: true,
    columns: {
      trip_id: text("trip_id"),
      stop_id: text("stop_id"),
      stop_sequence: int("stop_sequence"),
      departure_secs: (row) =>
        gtfsTimeToSecs(row["departure_time"]) ?? gtfsTimeToSecs(row["arrival_time"]),
      pickup_type: int("pickup_type", 0),
    },
  },
  {
    file: "calendar.txt",
    table: "calendar",
    required: false,
    columns: {
      service_id: text("service_id"),
      ...Object.fromEntries(DAYS.map((day) => [day, int(day, 0)])),
      start_date: text("start_date"),
      end_date: text("end_date"),
    },
  },
  {
    file: "calendar_dates.txt",
    table: "calendar_dates",
    required: false,
    columns: {
      service_id: text("service_id"),
      date: text("date"),
      exception_type: int("exception_type"),
    },
  },
];

const INDEXES = `
  CREATE INDEX idx_stop_times_stop_dep ON stop_times(stop_id, departure_secs);
  CREATE INDEX idx_stop_times_trip ON stop_times(trip_id, stop_sequence);
  CREATE INDEX idx_stops_code ON stops(stop_code);
  CREATE INDEX idx_stops_parent ON stops(parent_station);
`;

function openZip(zipPath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, autoClose: false }, (err, zip) =>
      err ? reject(err) : resolve(zip),
    );
  });
}

function listEntries(zip: yauzl.ZipFile): Promise<ReadonlyMap<string, yauzl.Entry>> {
  return new Promise((resolve, reject) => {
    const entries = new Map<string, yauzl.Entry>();
    zip.on("entry", (entry: yauzl.Entry) => {
      entries.set(entry.fileName.split("/").pop() ?? entry.fileName, entry);
      zip.readEntry();
    });
    zip.on("end", () => resolve(entries));
    zip.on("error", reject);
    zip.readEntry();
  });
}

function openEntry(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<Readable> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (err, stream) => (err ? reject(err) : resolve(stream)));
  });
}

async function loadTable(db: Database.Database, stream: Readable, spec: TableSpec) {
  const names = Object.keys(spec.columns);
  const getters = Object.values(spec.columns);
  const insert = db.prepare(
    `INSERT INTO ${spec.table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
  );
  const rows = stream.pipe(
    parse({ columns: true, bom: true, skip_empty_lines: true, relax_column_count: true }),
  );
  db.exec("BEGIN");
  try {
    for await (const row of rows as AsyncIterable<Row>) {
      insert.run(getters.map((get) => get(row)));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function countRows(db: Database.Database): LoadCounts {
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return { stops: count("stops"), trips: count("trips"), stopTimes: count("stop_times") };
}

/** Builds the SQLite file at dbPath + ".tmp", then renames it over dbPath. */
export async function loadGtfs(zipPath: string, dbPath: string): Promise<LoadCounts> {
  const tmpPath = `${dbPath}.tmp`;
  mkdirSync(dirname(dbPath), { recursive: true });
  rmSync(tmpPath, { force: true });

  const zip = await openZip(zipPath);
  const db = new Database(tmpPath);
  try {
    db.pragma("journal_mode = OFF");
    db.pragma("synchronous = OFF");
    db.exec(SCHEMA);
    const entries = await listEntries(zip);
    for (const spec of TABLES) {
      const entry = entries.get(spec.file);
      if (!entry) {
        if (spec.required) throw new Error(`GTFS zip is missing ${spec.file}`);
        continue;
      }
      await loadTable(db, await openEntry(zip, entry), spec);
    }
    db.exec(INDEXES);
    const counts = countRows(db);
    db.close();
    renameSync(tmpPath, dbPath);
    return counts;
  } catch (err) {
    if (db.open) db.close();
    rmSync(tmpPath, { force: true });
    throw err;
  } finally {
    zip.close();
  }
}
