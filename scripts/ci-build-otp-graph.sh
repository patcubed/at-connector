#!/usr/bin/env bash
# Build the OTP graph from scratch into OUT_DIR and bundle it for the Pi.
# Needs only Docker and curl, so it runs the same on GitHub Actions and a Mac.
# Output: OUT_DIR/otp-graph.tar.gz (graph.obj + configs) and OUT_DIR/manifest.json.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=../deploy/otp/osm.env
. deploy/otp/osm.env

OUT_DIR="${1:?usage: ci-build-otp-graph.sh OUT_DIR}"
OTP_HEAP="${OTP_HEAP:--Xmx5g}"
mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"
WORK="$OUT_DIR/work"
mkdir -p "$WORK"

echo "Downloading AT GTFS…"
curl -fsSL --retry 3 -D "$WORK/gtfs.headers" -o "$WORK/auckland-gtfs.zip" "$GTFS_URL"
GTFS_LAST_MODIFIED="$(grep -i '^last-modified:' "$WORK/gtfs.headers" | cut -d' ' -f2- | tr -d '\r' || true)"

if [ ! -f "$WORK/$OSM_FILE" ]; then
  echo "Downloading NZ OSM…"
  curl -fsSL --retry 3 -o "$WORK/$OSM_FILE.part" "$OSM_URL"
  mv "$WORK/$OSM_FILE.part" "$WORK/$OSM_FILE"
fi

echo "Cropping OSM to $OSM_BBOX…"
docker run --rm -v "$WORK":/w -e OSM_FILE="$OSM_FILE" -e OSM_BBOX="$OSM_BBOX" \
  debian:bookworm-slim sh -c '
    set -e
    apt-get update -qq >/dev/null
    apt-get install -y -qq --no-install-recommends osmium-tool >/dev/null
    osmium extract --overwrite -b "$OSM_BBOX" --strategy complete_ways \
      -o /w/auckland.osm.pbf "/w/$OSM_FILE"
  '

# OTP reads every file in its base dir, so build in a clean dir with only what it needs.
BUILD="$OUT_DIR/build"
mkdir -p "$BUILD"
cp "$WORK/auckland-gtfs.zip" "$WORK/auckland.osm.pbf" "$BUILD/"
cp deploy/otp/build-config.json deploy/otp/otp-config.json "$BUILD/"

echo "Building graph with $OTP_IMAGE ($OTP_HEAP)…"
docker run --rm -e JAVA_TOOL_OPTIONS="$OTP_HEAP" -v "$BUILD":/var/opentripplanner \
  "$OTP_IMAGE" --build --save

[ -s "$BUILD/graph.obj" ] || { echo "graph.obj missing after build" >&2; exit 1; }

GRAPH_SHA="$(shasum -a 256 "$BUILD/graph.obj" | cut -d' ' -f1)"
FEED_VERSION="$(unzip -p "$WORK/auckland-gtfs.zip" feed_info.txt | sed -n 2p | awk -F, '{print $NF}' | tr -d '\r')"

tar -C "$BUILD" -czf "$OUT_DIR/otp-graph.tar.gz" graph.obj build-config.json otp-config.json
cat > "$OUT_DIR/manifest.json" <<EOF
{
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "otpImage": "$OTP_IMAGE",
  "graphSha256": "$GRAPH_SHA",
  "gtfsFeedVersion": "$FEED_VERSION",
  "gtfsLastModified": "$GTFS_LAST_MODIFIED",
  "osmBbox": "$OSM_BBOX"
}
EOF
echo "Done: $(du -h "$OUT_DIR/otp-graph.tar.gz" | cut -f1) bundle, sha256 $GRAPH_SHA"
