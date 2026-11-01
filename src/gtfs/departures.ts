import type Database from "better-sqlite3";
import type { ScheduledDeparture } from "../types.js";
import { destinationOf } from "./headsign.js";
import { activeServiceIds, addDays, aucklandDate, serviceTimeToInstant } from "./service-day.js";

/** Kept so late-running buses can still be shown once realtime is merged (Task 6 drops gone ones). */
export const LOOKBACK_MINUTES = 30;

/** GTFS pickup_type for stops where passengers cannot board. */
const NO_PICKUP = 1;

type DepartureRow = {
  trip_id: string;
  stop_id: string;
  stop_sequence: number;
  departure_secs: number;
  route_short_name: string | null;
  trip_headsign: string | null;
};

const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(", ");

function departuresForServiceDay(
  db: Database.Database,
  stopIds: readonly string[],
  serviceDate: string,
  from: Date,
  to: Date,
): ScheduledDeparture[] {
  const serviceIds = activeServiceIds(db, serviceDate);
  if (serviceIds.length === 0) return [];

  const dayStart = serviceTimeToInstant(serviceDate, 0).getTime();
  const fromSecs = Math.ceil((from.getTime() - dayStart) / 1000);
  const toSecs = Math.floor((to.getTime() - dayStart) / 1000);

  const rows = db
    .prepare(
      `SELECT st.trip_id, st.stop_id, st.stop_sequence, st.departure_secs,
              r.route_short_name, t.trip_headsign
       FROM stop_times st
       JOIN trips t ON t.trip_id = st.trip_id
       JOIN routes r ON r.route_id = t.route_id
       WHERE st.stop_id IN (${placeholders(stopIds.length)})
         AND st.departure_secs BETWEEN ? AND ?
         AND st.pickup_type != ${NO_PICKUP}
         AND t.service_id IN (${placeholders(serviceIds.length)})`,
    )
    .all(...stopIds, fromSecs, toSecs, ...serviceIds) as DepartureRow[];

  return rows.map((row) => ({
    tripId: row.trip_id,
    stopId: row.stop_id,
    stopSequence: row.stop_sequence,
    routeShortName: row.route_short_name ?? "",
    headsign: destinationOf(row.trip_headsign ?? ""),
    scheduled: serviceTimeToInstant(serviceDate, row.departure_secs),
  }));
}

/** Departures in [now - 30 min, now + windowMinutes], from today's and yesterday's service days. */
export function scheduledDepartures(
  db: Database.Database,
  stopIds: string[],
  now: Date,
  windowMinutes = 60,
): ScheduledDeparture[] {
  if (stopIds.length === 0) return [];
  const from = new Date(now.getTime() - LOOKBACK_MINUTES * 60_000);
  const to = new Date(now.getTime() + windowMinutes * 60_000);
  const today = aucklandDate(now);

  return [addDays(today, -1), today]
    .flatMap((serviceDate) => departuresForServiceDay(db, stopIds, serviceDate, from, to))
    .sort((a, b) => a.scheduled.getTime() - b.scheduled.getTime());
}
