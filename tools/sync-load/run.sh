#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
mode="${1:-admin}"
export LAB_STATS=''
case "$mode" in
    admin|role) profile="$mode" ;;
    postgres|postgres-index) profile=role; export LAB_STATS=pg_stat_statements ;;
    capacity)
        [[ ${2:-} =~ ^(100|250|500)$ && ${3:-} =~ ^(fixed|scaled)$ ]] || { echo 'Usage: run.sh capacity 100|250|500 fixed|scaled' >&2; exit 2; }
        profile=capacity ;;
    *) echo 'Usage: run.sh [admin|role|postgres|postgres-index|capacity]' >&2; exit 2 ;;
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
docker compose run --rm -T load node tools/sync-load/fixtures.mjs "$profile" "${2:-}" >&2
if [[ -n "$LAB_STATS" ]]; then
    # Only the fresh, internal lab. No changes to the PowerSync schema.
    sql=(docker compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d "$LAB_DB")
    "${sql[@]}" -c 'CREATE EXTENSION pg_stat_statements' >&2
    if [[ "$mode" == postgres-index ]]; then
        "${sql[@]}" -c 'ALTER ROLE postgres IN DATABASE powersync_storage SET enable_hashjoin = off;
            ALTER ROLE postgres IN DATABASE powersync_storage SET enable_mergejoin = off' >&2
    fi
fi
docker compose up --wait --wait-timeout 120 >&2
node tools/sync-load/measure.mjs "$mode" "${2:-}" "${3:-}"
