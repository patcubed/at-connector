import { DateTime } from "luxon";
import { ZONE } from "../gtfs/service-day.js";
import type { Itinerary, Leg, Place } from "../types.js";

// Pinned against OpenTripPlanner 2.7 GTFS GraphQL API (`/otp/gtfs/v1`, planConnection).
const OTP_GRAPHQL_PATH = "/otp/gtfs/v1";
const FEED_ID_PREFIX = "AT:";

const PLAN_QUERY = `query PlanTrip(
  $fromLat: CoordinateValue!
  $fromLon: CoordinateValue!
  $toLat: CoordinateValue!
  $toLon: CoordinateValue!
  $dateTime: PlanDateTimeInput!
  $numItineraries: Int!
) {
  planConnection(
    origin: { location: { coordinate: { latitude: $fromLat, longitude: $fromLon } } }
    destination: { location: { coordinate: { latitude: $toLat, longitude: $toLon } } }
    dateTime: $dateTime
    first: $numItineraries
  ) {
    edges {
      node {
        start
        end
        legs {
          mode
          serviceDate
          headsign
          from {
            name
            stop { gtfsId }
            departure { scheduledTime }
          }
          to {
            name
            stop { gtfsId }
            arrival { scheduledTime }
          }
          route { shortName }
          trip { gtfsId }
        }
      }
    }
  }
}`;

export type OtpClient = {
  readonly plan: (args: {
    from: Place;
    to: Place;
    when: Date;
    arriveBy: boolean;
    numItineraries?: number;
  }) => Promise<Itinerary[]>;
};

type OtpLegJson = {
  mode?: string;
  /** GTFS service day as YYYY-MM-DD; differs from the calendar date for trips past midnight. */
  serviceDate?: string | null;
  headsign?: string | null;
  from?: {
    name?: string | null;
    stop?: { gtfsId?: string | null } | null;
    departure?: { scheduledTime?: string | null } | null;
  };
  to?: {
    name?: string | null;
    stop?: { gtfsId?: string | null } | null;
    arrival?: { scheduledTime?: string | null } | null;
  };
  route?: { shortName?: string | null } | null;
  trip?: { gtfsId?: string | null } | null;
};

function stripFeedId(gtfsId: string | null | undefined): string | null {
  if (!gtfsId) return null;
  return gtfsId.startsWith(FEED_ID_PREFIX) ? gtfsId.slice(FEED_ID_PREFIX.length) : gtfsId;
}

function parseInstant(value: string | null | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms) : fallback;
}

/** Prefer OTP's service date; fall back to the board time's Auckland calendar date. */
function serviceDateFor(otpServiceDate: string | null | undefined, start: Date): string {
  if (otpServiceDate && /^\d{4}-\d{2}-\d{2}$/.test(otpServiceDate)) {
    return otpServiceDate.replaceAll("-", "");
  }
  return DateTime.fromJSDate(start, { zone: ZONE }).toFormat("yyyyMMdd");
}

function mapLeg(raw: OtpLegJson, itineraryStart: Date, itineraryEnd: Date): Leg {
  const start = parseInstant(raw.from?.departure?.scheduledTime ?? undefined, itineraryStart);
  const end = parseInstant(raw.to?.arrival?.scheduledTime ?? undefined, itineraryEnd);
  return {
    mode: (raw.mode ?? "WALK").toUpperCase(),
    fromLabel: raw.from?.name ?? "Origin",
    toLabel: raw.to?.name ?? "Destination",
    start,
    end,
    routeShortName: raw.route?.shortName ?? null,
    headsign: raw.headsign ?? null,
    tripId: stripFeedId(raw.trip?.gtfsId),
    serviceDate: raw.trip?.gtfsId ? serviceDateFor(raw.serviceDate, start) : null,
    fromStopId: stripFeedId(raw.from?.stop?.gtfsId),
    toStopId: stripFeedId(raw.to?.stop?.gtfsId),
  };
}

function mapItinerary(node: {
  start?: string;
  end?: string;
  legs?: OtpLegJson[];
}): Itinerary {
  const start = parseInstant(node.start, new Date(0));
  const end = parseInstant(node.end, start);
  const legs = (node.legs ?? []).map((leg) => mapLeg(leg, start, end));
  return {
    start,
    end,
    durationSeconds: Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000)),
    legs,
  };
}

export function createOtpClient(opts: {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): OtpClient {
  const fetchFn = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const endpoint = `${opts.baseUrl.replace(/\/$/, "")}${OTP_GRAPHQL_PATH}`;

  return {
    async plan({ from, to, when, arriveBy, numItineraries = 3 }) {
      const local = DateTime.fromJSDate(when, { zone: ZONE });
      const whenIso = local.toISO({ suppressMilliseconds: true, includeOffset: true });
      if (!whenIso) throw new Error("otp_upstream");

      const dateTime = arriveBy
        ? { latestArrival: whenIso }
        : { earliestDeparture: whenIso };

      // One deadline covers headers and body, so a stalled body cannot hold a limiter slot.
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("otp_upstream"));
        }, timeoutMs);
      });
      let payload: {
        errors?: unknown;
        data?: { planConnection?: { edges?: { node: Parameters<typeof mapItinerary>[0] }[] } };
      };
      try {
        payload = await Promise.race([
          (async () => {
            const response = await fetchFn(endpoint, {
              method: "POST",
              headers: { "content-type": "application/json", Accept: "application/json" },
              body: JSON.stringify({
                query: PLAN_QUERY,
                variables: {
                  fromLat: from.lat,
                  fromLon: from.lon,
                  toLat: to.lat,
                  toLon: to.lon,
                  dateTime,
                  numItineraries,
                },
              }),
              redirect: "error",
              signal: controller.signal,
            });
            if (!response.ok) throw new Error("otp_upstream");
            return (await response.json()) as typeof payload;
          })(),
          deadline,
        ]);
      } catch {
        throw new Error("otp_upstream");
      } finally {
        clearTimeout(timer);
      }
      if (payload.errors) throw new Error("otp_upstream");

      const edges = payload.data?.planConnection?.edges ?? [];
      return edges.map((edge) => mapItinerary(edge.node));
    },
  };
}
