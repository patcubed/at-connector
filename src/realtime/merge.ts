import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { Departure, DepartureStatus, ScheduledDeparture } from "../types.js";
import type { FeedMessage } from "./feed.js";
import { sent, sentNumber } from "./proto.js";

const rt = GtfsRealtimeBindings.transit_realtime;
const TripRelationship = rt.TripDescriptor.ScheduleRelationship;
const StopRelationship = rt.TripUpdate.StopTimeUpdate.ScheduleRelationship;

type TripUpdate = GtfsRealtimeBindings.transit_realtime.ITripUpdate;
type StopTimeUpdate = GtfsRealtimeBindings.transit_realtime.TripUpdate.IStopTimeUpdate;
type Live = Pick<Departure, "expected" | "delaySeconds" | "status">;

const ON_TIME_SECONDS = 60;

const TIMETABLE: Live = { expected: null, delaySeconds: null, status: "timetable_only" };

function withDelay(dep: ScheduledDeparture, delaySeconds: number): Live {
  const status: DepartureStatus =
    Math.abs(delaySeconds) < ON_TIME_SECONDS ? "on_time" : delaySeconds > 0 ? "late" : "early";
  return {
    expected: new Date(dep.scheduled.getTime() + delaySeconds * 1000),
    delaySeconds,
    status,
  };
}

function sequenceOf(update: StopTimeUpdate, dep: ScheduledDeparture): number | null {
  const seq = sentNumber(update, "stopSequence");
  if (seq !== undefined) return seq;
  return update.stopId === dep.stopId ? dep.stopSequence : null;
}

/** GTFS-RT delays carry forward: use the latest update at or before this stop. */
function carrierFor(updates: readonly StopTimeUpdate[], dep: ScheduledDeparture) {
  return updates
    .map((update) => ({ update, seq: sequenceOf(update, dep) }))
    .filter((c): c is { update: StopTimeUpdate; seq: number } => c.seq !== null)
    .filter((c) => c.seq <= dep.stopSequence)
    .reduce<{ update: StopTimeUpdate; seq: number } | null>(
      (best, c) => (best === null || c.seq > best.seq ? c : best),
      null,
    );
}

function liveFor(dep: ScheduledDeparture, tripUpdate: TripUpdate | undefined): Live {
  if (!tripUpdate) return TIMETABLE;
  if (tripUpdate.trip?.scheduleRelationship === TripRelationship.CANCELED) {
    return { expected: null, delaySeconds: null, status: "cancelled" };
  }

  const carrier = carrierFor(tripUpdate.stopTimeUpdate ?? [], dep);
  if (carrier) {
    const { update, seq } = carrier;
    const exact = seq === dep.stopSequence;
    if (update.scheduleRelationship === StopRelationship.NO_DATA) return TIMETABLE;
    if (exact && update.scheduleRelationship === StopRelationship.SKIPPED) {
      return { expected: null, delaySeconds: null, status: "skipped" };
    }
    const delay = sentNumber(update.departure, "delay") ?? sentNumber(update.arrival, "delay");
    if (delay !== undefined) return withDelay(dep, delay);
    const time = sentNumber(update.departure, "time") ?? sentNumber(update.arrival, "time");
    if (exact && time !== undefined) {
      return withDelay(dep, Math.round(time - dep.scheduled.getTime() / 1000));
    }
  }

  const tripDelay = sentNumber(tripUpdate, "delay");
  return tripDelay === undefined ? TIMETABLE : withDelay(dep, tripDelay);
}

function tripUpdatesById(feed: FeedMessage): ReadonlyMap<string, TripUpdate> {
  return new Map(
    feed.entity
      .filter((e) => e.tripUpdate && !sent(e, "isDeleted"))
      .map((e) => [e.tripUpdate?.trip?.tripId ?? "", e.tripUpdate as TripUpdate] as const)
      .filter(([tripId]) => tripId !== ""),
  );
}

/** Adds live delays and cancellations, drops departures that have gone, sorts by expected time. */
export function applyRealtime(
  scheduled: ScheduledDeparture[],
  feed: FeedMessage | null,
  now: Date,
  limit = 8,
): Departure[] {
  const updates = feed ? tripUpdatesById(feed) : new Map<string, TripUpdate>();
  const when = (d: Departure) => (d.expected ?? d.scheduled).getTime();
  return scheduled
    .map((dep): Departure => ({ ...dep, ...liveFor(dep, updates.get(dep.tripId)) }))
    .filter((d) => when(d) >= now.getTime())
    .sort((a, b) => when(a) - when(b))
    .slice(0, limit);
}
