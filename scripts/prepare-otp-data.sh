#!/usr/bin/env bash
# Copy AT GTFS from the gtfs-data volume, download NZ OSM and crop it to Auckland in otp-data.
set -euo pipefail
cd "$(dirname "$0")/.."

# Compose prefixes named volumes with the project name.
PROJECT="${COMPOSE_PROJECT_NAME:-$(basename "$(pwd)")}"
OTP_VOL="${PROJECT}_otp-data"
GTFS_VOL="${PROJECT}_gtfs-data"

# Geofabrik has no Auckland-only extract; full NZ is ~388 MB.
OSM_URL="${OSM_URL:-https://download.geofabrik.de/australia-oceania/new-zealand-latest.osm.pbf}"
OSM_FILE="${OSM_FILE:-new-zealand-latest.osm.pbf}"

echo "Ensuring otp-data volume and config…"
docker compose run --rm --no-deps --user root \
  -v "$(pwd)/deploy/otp/build-config.json:/cfg/build-config.json:ro" \
  -v "$(pwd)/deploy/otp/otp-config.json:/cfg/otp-config.json:ro" \
  -v "$OTP_VOL":/otp \
  --entrypoint sh server -c '
    set -e
    cp /cfg/build-config.json /otp/build-config.json
    cp /cfg/otp-config.json /otp/otp-config.json
  '

echo "Copying gtfs.zip from gtfs-data volume…"
docker compose run --rm --no-deps --user root \
  -v "$GTFS_VOL":/gtfs:ro \
  -v "$OTP_VOL":/otp \
  --entrypoint sh server -c '
    set -e
    if [ ! -f /gtfs/gtfs.zip ]; then
      echo "missing /gtfs/gtfs.zip — run: docker compose run --rm loader" >&2
      exit 1
    fi
    cp /gtfs/gtfs.zip /otp/auckland-gtfs.zip
  '

echo "Downloading NZ OSM (if missing) and cropping to Auckland…"
# Crop box = plan_trip bounds (src/routing/place.ts) plus ~0.15-0.3 deg margin so
# walking edges near the boundary still link. Full NZ graph needs far more heap.
OSM_BBOX="${OSM_BBOX:-174.2,-37.45,175.85,-36.0}"
docker run --rm \
  -e "OSM_URL=$OSM_URL" \
  -e "OSM_FILE=$OSM_FILE" \
  -e "OSM_BBOX=$OSM_BBOX" \
  -v "$OTP_VOL":/otp \
  debian:bookworm-slim sh -c '
    set -e
    apt-get update -qq >/dev/null
    apt-get install -y -qq --no-install-recommends ca-certificates curl osmium-tool >/dev/null
    mkdir -p /otp/downloads
    if [ ! -f "/otp/downloads/$OSM_FILE" ]; then
      curl -fL --retry 3 -o "/otp/downloads/$OSM_FILE.part" "$OSM_URL"
      mv "/otp/downloads/$OSM_FILE.part" "/otp/downloads/$OSM_FILE"
    else
      echo "OSM already present: $OSM_FILE"
    fi
    # Remove any uncropped pbf left in the OTP base dir by older versions of this script.
    rm -f "/otp/$OSM_FILE"
    osmium extract --overwrite -b "$OSM_BBOX" --strategy complete_ways \
      -o /otp/auckland.osm.pbf "/otp/downloads/$OSM_FILE"
    ls -lh /otp/auckland.osm.pbf
  '

echo "OTP data ready in volume $OTP_VOL."
