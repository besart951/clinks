#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-admin}" in
    admin|role) profile="${1:-admin}" ;;
    *) echo 'Usage: run.sh [admin|role]' >&2; exit 2 ;;
esac
unset DOCKER_CONTEXT DOCKER_TLS_VERIFY COMPOSE_PROFILES COMPOSE_ENV_FILES
export DOCKER_HOST=unix:///var/run/docker.sock COMPOSE_DISABLE_ENV_FILE=1
export COMPOSE_FILE="$PWD/tools/sync-load/compose.yml"
COMPOSE_PROJECT_NAME="clinks-load-$(node -p 'crypto.randomUUID()')"
export COMPOSE_PROJECT_NAME
export LAB_SUBNET="10.249.$((RANDOM%256)).0/28"
export LAB_DB="load_${COMPOSE_PROJECT_NAME//-/}"
LAB_PASSWORD=$(openssl rand -hex 24)
LAB_ADMIN=$(openssl rand -hex 24)
LAB_KEY=$(node --input-type=module -e "import {generatePrivateJwk} from './apps/api/src/tokens.ts'; console.log(JSON.stringify(await generatePrivateJwk()))")
export LAB_PASSWORD LAB_ADMIN LAB_KEY
test -S /var/run/docker.sock
echo "$COMPOSE_PROJECT_NAME" >&2
trap 'docker compose --profile driver down -v --timeout 3 >&2 || exit 1' EXIT
trap 'exit 130' INT TERM HUP
docker compose up --wait --wait-timeout 90 postgres >&2
docker compose run --rm -T load node tools/sync-load/fixtures.mjs "$profile" >&2
docker compose up --wait --wait-timeout 120 >&2
node tools/sync-load/measure.mjs "$profile"
