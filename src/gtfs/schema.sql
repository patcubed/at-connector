CREATE TABLE stops (
  stop_id TEXT PRIMARY KEY,
  stop_code TEXT,
  stop_name TEXT NOT NULL,
  stop_lat REAL NOT NULL,
  stop_lon REAL NOT NULL,
  parent_station TEXT,
  location_type INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE routes (
  route_id TEXT PRIMARY KEY,
  route_short_name TEXT
);

CREATE TABLE trips (
  trip_id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  trip_headsign TEXT
);

-- departure_secs may exceed 86400 for after-midnight trips (GTFS 24:30:00 = 88200).
CREATE TABLE stop_times (
  trip_id TEXT NOT NULL,
  stop_id TEXT NOT NULL,
  stop_sequence INTEGER NOT NULL,
  departure_secs INTEGER,
  -- GTFS pickup_type: 1 = no pickup (AT sets this on every trip's last stop).
  pickup_type INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE calendar (
  service_id TEXT PRIMARY KEY,
  monday INTEGER NOT NULL,
  tuesday INTEGER NOT NULL,
  wednesday INTEGER NOT NULL,
  thursday INTEGER NOT NULL,
  friday INTEGER NOT NULL,
  saturday INTEGER NOT NULL,
  sunday INTEGER NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL
);

CREATE TABLE calendar_dates (
  service_id TEXT NOT NULL,
  date TEXT NOT NULL,
  exception_type INTEGER NOT NULL
);
