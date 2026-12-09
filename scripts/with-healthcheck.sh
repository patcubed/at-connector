#!/usr/bin/env bash
# Usage: with-healthcheck.sh <ping-url> <command> [args...]
# Runs the command, then reports its exit code to a Healthchecks.io check
# (<ping-url>/<exit-code>), so a failed or missing run raises an alert.
# The ping URL is passed from the crontab and never stored in this repo.
# Pass "-" as the URL to run without reporting.
set -u
url="$1"
shift
"$@"
rc=$?
if [ "$url" != "-" ]; then
  curl -fsS -m 10 --retry 3 -o /dev/null "$url/$rc" || echo "$(date -Iseconds) healthcheck ping failed" >&2
fi
exit "$rc"
