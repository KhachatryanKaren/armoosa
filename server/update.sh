#!/usr/bin/env bash
# Puts one version of the app on this server. People can work until the last step, which takes a few
# seconds. When the new version does not answer, the one before comes back.
#
#   server/update.sh <commit or tag>
#
# Folders in /srv/armoosa:
#   .env         the only file with settings and secrets
#   repository   a copy of the Git repository
#   releases     one folder for each version
#   current      a link to the version that runs
set -euo pipefail

version=${1:?'Say which version, for example: server/update.sh v1.0.0'}
home=${ARMOOSA_HOME:-/srv/armoosa}
address=${ARMOOSA_ADDRESS:-http://127.0.0.1:3000}
kept=3

# Only one update at a time. `--close` keeps the lock away from what the build leaves running.
if [ "${ARMOOSA_LOCKED:-}" != yes ]; then
  export ARMOOSA_LOCKED=yes
  status=0
  flock --nonblock --close --conflict-exit-code 75 "$home/.update.lock" "$0" "$@" || status=$?
  [ "$status" != 75 ] || echo 'Another update is running'
  exit "$status"
fi

start_version() {
  ln --symbolic --force --no-target-directory "$1" "$home/current"
  sudo systemctl restart armoosa-api armoosa-web
  for _ in {1..30}; do
    if curl --silent --fail --max-time 5 --output /dev/null "$address/api/v1/health/ready" &&
      curl --silent --fail --max-time 5 --output /dev/null "$address/login"; then
      return 0
    fi
    sleep 2
  done
  return 1
}

git -C "$home/repository" fetch --quiet --tags --prune origin
commit=$(git -C "$home/repository" rev-parse --verify --quiet "origin/$version^{commit}" ||
  git -C "$home/repository" rev-parse --verify "$version^{commit}")
release="$home/releases/$commit"

if [ ! -e "$release/.ready" ]; then
  echo "Building $commit"
  rm --recursive --force -- "$release"
  mkdir --parents "$release"
  git -C "$home/repository" archive "$commit" | tar --extract --directory "$release"
  ln --symbolic "$home/.env" "$release/.env"
  (cd "$release" && pnpm install --frozen-lockfile && pnpm run build)
  touch "$release/.ready"
fi

echo 'Applying database changes'
(cd "$release" && pnpm run db:migrate)

previous=$(readlink "$home/current" || true)
echo "Starting $commit"
if ! start_version "$release"; then
  echo 'The new version does not answer'
  if [ -n "$previous" ] && [ "$previous" != "$release" ] && start_version "$previous"; then
    echo "The version before runs again: $(basename "$previous")"
  else
    echo 'No version runs now. The reason is in: journalctl -u armoosa-api -u armoosa-web'
  fi
  exit 1
fi

# The newest folders stay, so going back to an older version takes only a moment.
ls --sort=time --directory "$home"/releases/*/ | sed 's:/$::' | tail --lines=+$((kept + 1)) |
  while read -r old; do
    if [ "$old" != "$release" ] && [ "$old" != "$previous" ]; then
      rm --recursive --force -- "$old"
    fi
  done
echo "Done: $commit runs"
