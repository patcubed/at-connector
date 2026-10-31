# Test fixtures

## realtime-combined.pb

Captured from `https://api.at.govt.nz/realtime/legacy` on 1 Nov 2026 at 2:24am Auckland time
(feed header timestamp 1793453043). HTTP 200, 182,242 bytes, content type `application/protobuf`.

Entity counts (891 total):

| Type | Count |
|------|-------|
| trip_update | 52 |
| vehicle | 663 |
| alert | 176 |

Captured overnight, so trip_update counts are low compared with daytime.

The combined feed includes alerts, so one feed is enough (no switch to `/tripupdates` + `/servicealerts`).

### stop_time_update per trip_update

Most trip_updates carry only one stop_time_update, so the delay must be carried forward to later stops:

| stop_time_updates | trip_updates |
|-------------------|--------------|
| 1 | 33 |
| 2 | 8 |
| 5 to 54 | 11 |

Trip-level `delay` is also set (sample below has `tripUpdate.delay = -8`).

Sample trip_update:

```json
{
  "trip": {
    "tripId": "257-870036-91440-2-A407110-7dd1e795",
    "startTime": "25:24:00",
    "startDate": "20261031",
    "scheduleRelationship": 0,
    "routeId": "S-C-201",
    "directionId": 1
  },
  "stopTimeUpdate": [
    { "stopSequence": 5, "stopId": "9207-4bf0e6fc", "scheduleRelationship": 0,
      "departure": { "delay": 49, "time": 1793450089, "uncertainty": 0 } },
    { "stopSequence": 6, "stopId": "9211-b292c480", "scheduleRelationship": 2 }
  ],
  "timestamp": 1793450288,
  "delay": -8
}
```

Note: `startTime` `25:24:00` with `startDate` `20261031` is an after-midnight trip from the previous service day.
