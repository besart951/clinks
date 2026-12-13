#!/usr/bin/env bash
set -euo pipefail
umask 077
. infra/production/debi/hosts.sh
: "${PROVIDERS:?Missing production configuration}" "${DEPLOY_KEY:?Missing deploy key}" "${HOST_KEYS:?Missing host key}"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
printf '%s\n' "$DEPLOY_KEY" >"$tmp/key"
printf '%s\n' "$HOST_KEYS" >"$tmp/hosts"
unset DEPLOY_KEY HOST_KEYS
remote() {
    ssh -T -o BatchMode=yes -o ConnectTimeout=15 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
        -o UserKnownHostsFile="$tmp/hosts" -i "$tmp/key" debian@83.228.246.96 "$1 $GITHUB_SHA"
}
previous=$(remote status)
printf '%s\n' "$PROVIDERS" | remote providers
unset PROVIDERS
# Include dependency and build inputs. A change in one application leaves the other artifact untouched.
common=(package.json pnpm-workspace.yaml pnpm-lock.yaml .dockerignore .node-version infra/production/Dockerfile packages localization)
digest() { git ls-tree -r HEAD -- "$@" | sha256sum | cut -d' ' -f1; }
backend=$(digest "${common[@]}" apps/api apps/collab)
web=$(printf '%s\n' "$(digest "${common[@]}" apps/web apps/*/package.json infra/production/debi/hosts.sh tsconfig.base.json)" "${SUPPORT_EMAIL:-}" | sha256sum | cut -d' ' -f1)
mkdir "$tmp/bundle"
printf '%s\n' "$backend" "$web" >"$tmp/bundle/version"
if [[ "${previous%% *}" != "$backend" ]]; then
    docker build -f infra/production/Dockerfile --target workspace -t "clinks-workspace:$backend" .
    docker save "clinks-workspace:$backend" | zstd -T2 -3 >"$tmp/bundle/backend.zst"
fi
if [[ "${previous##* }" != "$web" ]]; then
    docker buildx build -f infra/production/Dockerfile --target static-files --output "type=local,dest=$tmp/site" \
        --build-arg API_ORIGIN="https://$API_HOST" --build-arg SYNC_ORIGIN="https://$SYNC_HOST" \
        --build-arg COLLAB_ORIGIN="wss://$COLLAB_HOST" --build-arg SUPPORT_EMAIL="${SUPPORT_EMAIL:-}" .
    tar -C "$tmp/site" -cf - . | zstd -T2 -3 >"$tmp/bundle/site.zst"
fi
cp infra/production/powersync.yaml infra/powersync/sync-config.yaml infra/production/debi/vps.yml "$tmp/bundle/"
cd "$tmp/bundle"
sha256sum * > SHA256SUMS
tar -cf - . | remote release
