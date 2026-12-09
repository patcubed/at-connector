#!/usr/bin/env bash
# Stop OTP if running, build graph with 8g heap (no published ports), restart only on success.
set -euo pipefail
cd "$(dirname "$0")/.."

# Compose prefixes named volumes with the project name.
PROJECT="${COMPOSE_PROJECT_NAME:-$(basename "$(pwd)")}"
OTP_VOL="${PROJECT}_otp-data"
GTFS_VOL="${PROJECT}_gtfs-data"

# shellcheck source=../deploy/otp/osm.env
. deploy/otp/osm.env
IMAGE="$OTP_IMAGE"

echo "Stopping otp (if running)…"
docker compose stop otp 2>/dev/null || true

echo "Building OTP graph with $IMAGE (-Xmx8g)…"
docker run --rm \
  --name at-connector-otp-build \
  -e JAVA_TOOL_OPTIONS='-Xmx8g' \
  -v "$OTP_VOL":/var/opentripplanner \
  "$IMAGE" --build --save

echo "Starting otp…"
docker compose up -d otp
echo "Graph build finished; otp started."
