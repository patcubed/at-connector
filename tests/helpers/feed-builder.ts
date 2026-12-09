import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { FeedMessage } from "../../src/realtime/feed.js";

const rt = GtfsRealtimeBindings.transit_realtime;
type Entity = GtfsRealtimeBindings.transit_realtime.IFeedEntity;

export type StopUpdate = {
  stopSequence: number;
  stopId?: string;
  delay?: number;
  time?: Date;
  relationship?: "SCHEDULED" | "SKIPPED" | "NO_DATA";
};

let nextId = 0;

/** Round-trips through protobuf so tests see exactly what the real decoder produces. */
export function feed(...entities: Entity[]): FeedMessage {
  const message = rt.FeedMessage.create({ header: { gtfsRealtimeVersion: "2.0" }, entity: entities });
  return rt.FeedMessage.decode(rt.FeedMessage.encode(message).finish());
}

export function tripUpdate(
  tripId: string,
  updates: StopUpdate[],
  relationship: "SCHEDULED" | "CANCELED" = "SCHEDULED",
  tripDelay?: number,
  startDate?: string,
): Entity {
  return {
    id: `tu-${nextId++}`,
    tripUpdate: {
      trip: {
        tripId,
        scheduleRelationship: rt.TripDescriptor.ScheduleRelationship[relationship],
        ...(startDate ? { startDate } : {}),
      },
      ...(tripDelay === undefined ? {} : { delay: tripDelay }),
      stopTimeUpdate: updates.map((u) => ({
        stopSequence: u.stopSequence,
        ...(u.stopId ? { stopId: u.stopId } : {}),
        scheduleRelationship:
          rt.TripUpdate.StopTimeUpdate.ScheduleRelationship[u.relationship ?? "SCHEDULED"],
        ...(u.delay === undefined && u.time === undefined
          ? {}
          : {
              departure: {
                ...(u.delay === undefined ? {} : { delay: u.delay }),
                ...(u.time === undefined ? {} : { time: Math.floor(u.time.getTime() / 1000) }),
              },
            }),
      })),
    },
  };
}

export type AlertSpec = {
  id: string;
  routeIds?: string[];
  stopIds?: string[];
  periods?: { start?: Date; end?: Date }[];
  header?: Record<string, string>;
  description?: Record<string, string>;
};

const translated = (texts: Record<string, string>) => ({
  translation: Object.entries(texts).map(([language, text]) => ({ language, text })),
});

const secs = (d?: Date) => (d ? { start: Math.floor(d.getTime() / 1000) } : {});

export function alert(spec: AlertSpec): Entity {
  return {
    id: spec.id,
    alert: {
      activePeriod: (spec.periods ?? []).map((p) => ({
        ...secs(p.start),
        ...(p.end ? { end: Math.floor(p.end.getTime() / 1000) } : {}),
      })),
      informedEntity: [
        ...(spec.routeIds ?? []).map((routeId) => ({ routeId })),
        ...(spec.stopIds ?? []).map((stopId) => ({ stopId })),
      ],
      headerText: translated(spec.header ?? { en: `${spec.id} header` }),
      descriptionText: translated(spec.description ?? { en: `${spec.id} description` }),
    },
  };
}
