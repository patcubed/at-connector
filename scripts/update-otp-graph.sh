#!/usr/bin/env bash
# Install the newest OTP graph from the otp-graph branch (built by GitHub Actions).
# Safe to run daily: does nothing unless the graph changed. Only touches the otp service.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="${COMPOSE_PROJECT_NAME:-$(basename "$(pwd)")}"
OTP_VOL="${PROJECT}_otp-data"
BRANCH="${OTP_GRAPH_BRANCH:-otp-graph}"
REF="refs/remotes/origin/$BRANCH"

echo "$(date -Is) checking $BRANCH…"
git fetch -q origin "+refs/heads/$BRANCH:$REF"

manifest="$(git show "$REF:manifest.json")"
want_sha="$(printf '%s' "$manifest" | sed -n 's/.*"graphSha256": *"\([0-9a-f]*\)".*/\1/p')"
want_image="$(printf '%s' "$manifest" | sed -n 's/.*"otpImage": *"\([^"]*\)".*/\1/p')"
[ -n "$want_sha" ] || { echo "manifest has no graphSha256" >&2; exit 1; }

# The graph only loads in the exact OTP version that built it.
if ! grep -q "image: $want_image\$" compose.yaml; then
  echo "graph built with $want_image but compose.yaml runs a different OTP image; not installing" >&2
  exit 1
fi

# Let Compose create the volume (with its labels) on first run, without starting OTP.
docker volume inspect "$OTP_VOL" >/dev/null 2>&1 || docker compose create otp >/dev/null

have_sha="$(docker run --rm -v "$OTP_VOL":/v:ro alpine sh -c 'cat /v/graph.sha256 2>/dev/null || true')"
if [ "$have_sha" = "$want_sha" ]; then
  echo "graph up to date ($want_sha)"
  exit 0
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
git show "$REF:otp-graph.tar.gz" > "$tmp/otp-graph.tar.gz"
printf '%s\n' "$manifest" > "$tmp/manifest.json"

# Unpack and verify inside the volume, then swap graph.obj in one rename.
docker run --rm -v "$OTP_VOL":/v -v "$tmp":/in:ro -e WANT="$want_sha" alpine sh -c '
  set -e
  mkdir -p /v/incoming
  tar -xzf /in/otp-graph.tar.gz -C /v/incoming
  got="$(sha256sum /v/incoming/graph.obj | cut -d" " -f1)"
  if [ "$got" != "$WANT" ]; then echo "checksum mismatch: $got" >&2; rm -rf /v/incoming; exit 1; fi
  cp /v/incoming/otp-config.json /v/incoming/build-config.json /v/
  mv /v/incoming/graph.obj /v/graph.obj
  cp /in/manifest.json /v/graph-manifest.json
  echo "$WANT" > /v/graph.sha256
  rm -rf /v/incoming
'
echo "installed graph $want_sha"

# Reload only if OTP is already running; never start it on a host that does not use it.
if [ -n "$(docker compose ps -q --status running otp 2>/dev/null)" ]; then
  docker compose restart otp
  echo "otp restarted"
fi
