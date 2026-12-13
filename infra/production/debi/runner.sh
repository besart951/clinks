#!/usr/bin/env bash
# systemd --user timer. Only an approved deployment of the current main SHA can wake a guest.
set -euo pipefail
umask 077
cd "$HOME/.local/share/clinks-ci/kvm"
exec 9>lock
flock -n 9 || exit 0
repo=besart951/clinks
api() { gh api "repos/$repo/$1" "${@:2}"; }
run=$(api 'actions/runs?event=push&branch=main&per_page=1' --jq '.workflow_runs[]|select(.status!="completed" and .path==".github/workflows/quality.yml")|.id')
[[ -n "$run" ]] || exit 0
job=$(api "actions/runs/$run/jobs" --jq '.jobs[]|select(.status=="queued" and .name=="Deploy to debi")|.head_sha')
[[ "$job" =~ ^[a-f0-9]{40}$ ]] || exit 0
[[ "$(api commits/main --jq .sha)" == "$job" ]] || exit 0
name="clinks-zep-$run-$(date +%s)"
tmp=$(mktemp -d "$PWD/job.XXXXXXXX")
id=
cleanup() {
    if [[ "$id" =~ ^[0-9]+$ ]]; then
        if api "actions/runners/$id" --silent 2>/dev/null; then
            api "actions/runners/$id" -X DELETE --silent
        fi
    fi
    rm -rf -- "$tmp"
}
trap cleanup EXIT
cd "$tmp"
api actions/runners/generate-jitconfig -X POST -f name="$name" -F runner_group_id=1 \
    -f 'labels[]=self-hosted' -f 'labels[]=linux' -f 'labels[]=x64' -f "labels[]=clinks-release-$job" >jit.json
id=$(jq -er .runner.id jit.json)
jq -er .encoded_jit_config jit.json >ticket
echo "instance-id: $name" >meta-data
cat >user-data <<'GUEST'
#!/bin/bash
set -euo pipefail
trap 'systemctl poweroff' EXIT
mkdir -p /mnt/job
mount -o ro /dev/vdb /mnt/job
ticket=$(cat /mnt/job/ticket)
umount /mnt/job
systemctl start docker
cd /opt/actions
echo CLINKS-BOOTED >/dev/ttyS0
timeout 65m sudo -Hu runner ./run.sh --jitconfig "$ticket" >/var/log/job.log 2>&1
echo CLINKS-FINISHED >/dev/ttyS0
GUEST
genisoimage -quiet -output seed.iso -volid cidata -joliet -rock user-data meta-data ticket
qemu-img create -q -f qcow2 -F qcow2 -b "$HOME/.local/share/clinks-ci/kvm/base.qcow2" guest.qcow2
echo "Starting $name for main $job"
timeout 70m ../boot guest.qcow2 seed.iso 2>&1 | grep --line-buffered -aoE 'CLINKS-(BOOTED|FINISHED)'
