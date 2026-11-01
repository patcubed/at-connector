import type Database from "better-sqlite3";
import { DateTime } from "luxon";

export const ZONE = "Pacific/Auckland";

const WEEKDAY_COLUMNS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

function parseServiceDate(serviceDate: string): DateTime {
  const day = DateTime.fromISO(serviceDate, { zone: ZONE });
  if (!day.isValid) throw new Error(`Invalid service date: ${serviceDate}`);
  return day;
}

/** GTFS times count from "noon minus 12 h" local time, which differs from midnight on DST days. */
export function serviceTimeToInstant(serviceDate: string, secs: number): Date {
  return parseServiceDate(serviceDate)
    .set({ hour: 12 })
    .minus({ hours: 12 })
    .plus({ seconds: secs })
    .toJSDate();
}

/** Auckland calendar date of an instant, as YYYY-MM-DD. */
export function aucklandDate(instant: Date): string {
  return DateTime.fromJSDate(instant, { zone: ZONE }).toISODate() ?? "";
}

/** Shifts a YYYY-MM-DD date by whole calendar days. */
export function addDays(serviceDate: string, days: number): string {
  return parseServiceDate(serviceDate).plus({ days }).toISODate() ?? "";
}

export function activeServiceIds(db: Database.Database, serviceDate: string): string[] {
  const day = parseServiceDate(serviceDate);
  const gtfsDate = day.toFormat("yyyyMMdd");
  const weekday = WEEKDAY_COLUMNS[day.weekday - 1];

  const regular = db
    .prepare(
      `SELECT service_id FROM calendar
       WHERE ${weekday} = 1 AND start_date <= ? AND end_date >= ?`,
    )
    .all(gtfsDate, gtfsDate) as { service_id: string }[];
  const exceptions = db
    .prepare("SELECT service_id, exception_type FROM calendar_dates WHERE date = ?")
    .all(gtfsDate) as { service_id: string; exception_type: number }[];

  const added = exceptions.filter((e) => e.exception_type === 1).map((e) => e.service_id);
  const removed = new Set(
    exceptions.filter((e) => e.exception_type === 2).map((e) => e.service_id),
  );
  const active = new Set([...regular.map((r) => r.service_id), ...added]);
  return [...active].filter((id) => !removed.has(id)).sort();
}
