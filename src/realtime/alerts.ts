import type GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { Alert } from "../types.js";
import type { FeedMessage } from "./feed.js";
import { sentNumber } from "./proto.js";

type RtAlert = GtfsRealtimeBindings.transit_realtime.IAlert;
type TranslatedString = GtfsRealtimeBindings.transit_realtime.ITranslatedString;
type TimeRange = GtfsRealtimeBindings.transit_realtime.ITimeRange;

export type AlertFilter = { routeIds?: string[]; stopIds?: string[] };

function text(value: TranslatedString | null | undefined): string {
  const translations = value?.translation ?? [];
  const english = translations.find((t) => t.language?.toLowerCase().startsWith("en"));
  return (english ?? translations[0])?.text ?? "";
}

/** Seconds since epoch; 0 or unset means open-ended. */
function bound(range: TimeRange, key: "start" | "end"): number | null {
  const value = sentNumber(range, key);
  return value ? value : null;
}

function currentPeriod(alert: RtAlert, nowSecs: number): TimeRange | null {
  const periods = alert.activePeriod ?? [];
  if (periods.length === 0) return {};
  return (
    periods.find((p) => {
      const start = bound(p, "start");
      const end = bound(p, "end");
      return (start === null || start <= nowSecs) && (end === null || nowSecs <= end);
    }) ?? null
  );
}

const unique = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((v): v is string => Boolean(v)))];

const toDate = (secs: number | null) => (secs === null ? null : new Date(secs * 1000));

/** Active alerts touching any of the given routes or stops; an empty filter returns all. */
export function alertsFor(feed: FeedMessage, filter: AlertFilter, now: Date): Alert[] {
  const routeIds = new Set(filter.routeIds ?? []);
  const stopIds = new Set(filter.stopIds ?? []);
  const matchAll = routeIds.size === 0 && stopIds.size === 0;
  const nowSecs = now.getTime() / 1000;

  return feed.entity.flatMap((entity): Alert[] => {
    const alert = entity.alert;
    if (!alert) return [];
    const period = currentPeriod(alert, nowSecs);
    if (!period) return [];
    const informed = alert.informedEntity ?? [];
    const matches =
      matchAll ||
      informed.some(
        (e) => (e.routeId && routeIds.has(e.routeId)) || (e.stopId && stopIds.has(e.stopId)),
      );
    if (!matches) return [];
    return [
      {
        id: entity.id,
        header: text(alert.headerText),
        description: text(alert.descriptionText),
        routeIds: unique(informed.map((e) => e.routeId)),
        stopIds: unique(informed.map((e) => e.stopId)),
        activeFrom: toDate(bound(period, "start")),
        activeUntil: toDate(bound(period, "end")),
      },
    ];
  });
}
