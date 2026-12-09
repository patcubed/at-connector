import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { Itinerary, Leg } from "../types.js";
import type { FeedMessage } from "../realtime/feed.js";
import { sent } from "../realtime/proto.js";

const rt = GtfsRealtimeBindings.transit_realtime;
const TripRelationship = rt.TripDescriptor.ScheduleRelationship;
const StopRelationship = rt.TripUpdate.StopTimeUpdate.ScheduleRelationship;

type TripUpdate = GtfsRealtimeBindings.transit_realtime.ITripUpdate;

type TripKey = string;

function tripKey(tripId: string, startDate: string | null | undefined): TripKey {
  return `${tripId}|${startDate ?? ""}`;
}

function tripUpdatesByKey(feed: FeedMessage): ReadonlyMap<TripKey, TripUpdate> {
  return new Map(
    feed.entity
      .filter((e) => e.tripUpdate && !sent(e, "isDeleted"))
      .map((e) => {
        const trip = e.tripUpdate?.trip;
        const id = trip?.tripId ?? "";
        return [tripKey(id, trip?.startDate ?? null), e.tripUpdate as TripUpdate] as const;
      })
      .filter(([key]) => !key.startsWith("|")),
  );
}

function isTransit(leg: Leg): boolean {
  return leg.mode.toUpperCase() !== "WALK";
}

function boardSkipped(update: TripUpdate, fromStopId: string | null): boolean {
  if (!fromStopId) return false;
  return (update.stopTimeUpdate ?? []).some(
    (stu) =>
      stu.stopId === fromStopId && stu.scheduleRelationship === StopRelationship.SKIPPED,
  );
}

function shouldDropItinerary(
  legs: readonly Leg[],
  updates: ReadonlyMap<TripKey, TripUpdate>,
): boolean {
  for (const leg of legs) {
    if (!isTransit(leg) || !leg.tripId) continue;
    const update = updates.get(tripKey(leg.tripId, leg.serviceDate));
    if (!update) continue;
    if (update.trip?.scheduleRelationship === TripRelationship.CANCELED) return true;
    if (boardSkipped(update, leg.fromStopId)) return true;
  }
  return false;
}

/** Drops itineraries with cancelled trips or skipped board stops. Does not shift delays. */
export function applyRealtimeToItineraries(
  itineraries: readonly Itinerary[],
  feed: FeedMessage | null,
  _now: Date,
): Itinerary[] {
  if (!feed) return [...itineraries];
  const updates = tripUpdatesByKey(feed);
  return itineraries.filter((itinerary) => !shouldDropItinerary(itinerary.legs, updates));
}
