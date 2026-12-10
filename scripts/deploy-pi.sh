#!/usr/bin/env bash
# Updates this host to the commit on the `deploy` branch, which GitHub Actions moves only after CI
# passes (.github/workflows/deploy.yml). Run from cron every few minutes as the user that owns the
# repo's deploy key; it does nothing when already up to date.
#
# Steps: fast-forward the checkout, rebuild the server image if its inputs changed, recreate only
# the containers whose config or image changed, then check /health. If the check fails, it rolls the
# checkout back, rebuilds the previous image and recreates again.
#
#   ./scripts/deploy-pi.sh            normal run
#   ./scripts/deploy-pi.sh --dry-run  show what would change, touch nothing
set -euo pipefail

cd "$(dirname "$0")/.."
DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

PROFILE_ARGS=(--profile tunnel)
HEALTH_URL="http://127.0.0.1:3000/health"
SERVER_INPUTS='^(src/|assets/|docs/privacy\.md$|docs/terms\.md$|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|tsconfig\.json$|Dockerfile$|\.dockerignore$|scripts/)'

log() { echo "$(date -Iseconds) $*"; }

git fetch -q origin "+refs/heads/deploy:refs/remotes/origin/deploy"
current="$(git rev-parse HEAD)"
target="$(git rev-parse origin/deploy)"

FAILED_MARK=".deploy-failed"
if [ "$current" = "$target" ]; then
  exit 0
fi
# A commit that failed once is not retried; the next CI-passed commit is.
if [ -f "$FAILED_MARK" ] && [ "$(cat "$FAILED_MARK")" = "$target" ]; then
  exit 0
fi
# Checkout already past the deploy branch (updated by hand): nothing to do until CI catches up.
if git merge-base --is-ancestor "$target" "$current"; then
  exit 0
fi
if ! git merge-base --is-ancestor "$current" "$target"; then
  log "deploy branch (${target:0:7}) and HEAD (${current:0:7}) have diverged; not touching anything"
  exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  log "working tree has local changes; not deploying"
  git status --short --untracked-files=no
  exit 1
fi

changed="$(git diff --name-only "$current" "$target")"
rebuild=0
if printf '%s\n' "$changed" | grep -Eq "$SERVER_INPUTS"; then rebuild=1; fi

log "deploying ${current:0:7} -> ${target:0:7} (rebuild server: $rebuild)"
printf '%s\n' "$changed" | sed 's/^/  /'
if [ "$DRY_RUN" = 1 ]; then
  log "dry run: stopping here"
  exit 0
fi

# Builds before swapping, so a failed build leaves the running containers alone.
apply() {
  local rev="$1" build="$2"
  # reset, not merge --ff-only: a fast-forward to an older commit is a silent no-op, which broke rollback.
  # The working tree was checked clean above, so nothing local is lost.
  git reset -q --hard "$rev" || return 1
  if [ "$build" = 1 ]; then
    docker compose build -q server || return 1
  fi
  docker compose "${PROFILE_ARGS[@]}" up -d || return 1
}

healthy() {
  local i
  for i in $(seq 1 24); do
    if curl -fsS -m 5 "$HEALTH_URL" 2>/dev/null | grep -q '"ok":true'; then return 0; fi
    sleep 5
  done
  return 1
}

if ! apply "$target" "$rebuild"; then
  log "update failed; rolling back to ${current:0:7}"
  echo "$target" > "$FAILED_MARK"
  apply "$current" "$rebuild" || true
  exit 1
fi

if healthy; then
  log "healthy at ${target:0:7}"
  rm -f "$FAILED_MARK"
  docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

log "health check failed at ${target:0:7}; rolling back to ${current:0:7}"
echo "$target" > "$FAILED_MARK"
apply "$current" "$rebuild"
if healthy; then
  log "rolled back to ${current:0:7}"
else
  log "rollback to ${current:0:7} is not healthy either; needs a person"
fi
exit 1
