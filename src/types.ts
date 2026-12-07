export type Stop = {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  readonly parentId: string | null;
};

export type ScheduledDeparture = {
  readonly tripId: string;
  readonly stopId: string;
  readonly stopSequence: number;
  readonly routeShortName: string;
  readonly headsign: string;
  readonly scheduled: Date;
};

export type DepartureStatus =
  | "on_time"
  | "late"
  | "early"
  | "cancelled"
  | "skipped"
  | "timetable_only";

export type Departure = ScheduledDeparture & {
  readonly expected: Date | null;
  readonly delaySeconds: number | null;
  readonly status: DepartureStatus;
};

export type Alert = {
  readonly id: string;
  readonly header: string;
  readonly description: string;
  readonly routeIds: readonly string[];
  readonly stopIds: readonly string[];
  readonly activeFrom: Date | null;
  readonly activeUntil: Date | null;
};

export type Place = {
  readonly label: string;
  readonly lat: number;
  readonly lon: number;
  readonly stopId: string | null;
};

export type Leg = {
  readonly mode: string;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly start: Date;
  readonly end: Date;
  readonly routeShortName: string | null;
  readonly headsign: string | null;
  readonly tripId: string | null;
  readonly serviceDate: string | null;
  readonly fromStopId: string | null;
  readonly toStopId: string | null;
};

export type Itinerary = {
  readonly start: Date;
  readonly end: Date;
  readonly durationSeconds: number;
  readonly legs: readonly Leg[];
};
