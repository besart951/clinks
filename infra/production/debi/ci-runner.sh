#!/usr/bin/env bash
# systemd --user template timer (clinks-ci-jobs@<slot>.service).
# Launches an isolated ephemeral KVM VM for one queued CLinks CI job (never Deploy to debi, never fork PRs).
set -euo pipefail
umask 077

slot=${1:-1}
[[ "$slot" =~ ^[1-9][0-9]*$ ]] || { echo "Invalid slot: $slot" >&2; exit 2; }

cd "$HOME/.local/share/clinks-ci/kvm-ci"
mkdir -p claimed

exec 9>"lock-$slot"
flock -n 9 || exit 0

repo=besart951/clinks
api() { gh api "repos/$repo/$1" "${@:2}"; }

runs_json=$(api 'actions/runs?per_page=10')
active_ids=$(jq -r '.workflow_runs[] | select(.status != "completed" and .path == ".github/workflows/quality.yml") | .id' <<<"$runs_json")
[[ -n "$active_ids" ]] || exit 0

job_id=
id=
tmp=
cleanup() {
    if [[ "$id" =~ ^[0-9]+$ ]]; then
        if api "actions/runners/$id" --silent 2>/dev/null; then
            api "actions/runners/$id" -X DELETE --silent || true
        fi
    fi
    if [[ -n "$job_id" ]]; then
        rm -f -- "$HOME/.local/share/clinks-ci/kvm-ci/claimed/$job_id"
    fi
    if [[ -n "$tmp" ]]; then
        rm -rf -- "$tmp"
    fi
}
trap cleanup EXIT

selection=$(
    exec 8>claim.lock
    flock 8
    shopt -s nullglob
    claimed_json='[]'
    for f in claimed/*; do
        pid=$(cat "$f" 2>/dev/null || true)
        if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
            cid=$(basename "$f")
            claimed_json=$(jq -c --arg cid "$cid" '. + [$cid]' <<<"$claimed_json")
        else
            rm -f -- "$f"
        fi
    done

    jobs_by_run='{}'
    for rid in $active_ids; do
        rjobs=$(api "actions/runs/$rid/jobs?per_page=30" --jq '.jobs')
        jobs_by_run=$(jq -c --arg rid "$rid" --argjson rjobs "$rjobs" '.[$rid] = $rjobs' <<<"$jobs_by_run")
    done

    picked=$(jq -c --argjson jobs "$jobs_by_run" --argjson claimed "$claimed_json" \
        '{runs: .workflow_runs, jobs_by_run: $jobs, claimed: $claimed}' <<<"$runs_json" \
        | python3 ./select-ci-job.py)
    if [[ -n "$picked" ]]; then
        picked_job=$(cut -d' ' -f2 <<<"$picked")
        printf '%s\n' "$$" >"claimed/$picked_job"
        printf '%s\n' "$picked"
    fi
)

[[ -n "$selection" ]] || exit 0
read -r run_id job_id label vcpus ram_mb <<<"$selection"

name="clinks-zep-ci-s${slot}-${job_id}-$(date +%s)"
tmp=$(mktemp -d "$PWD/job-s${slot}.XXXXXXXX")
cd "$tmp"

api actions/runners/generate-jitconfig -X POST -f name="$name" -F runner_group_id=1 \
    -f 'labels[]=self-hosted' -f 'labels[]=linux' -f 'labels[]=x64' -f "labels[]=$label" >jit.json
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
fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
systemctl start docker
cd /opt/actions
echo CLINKS-CI-BOOTED >/dev/ttyS0
timeout 50m sudo -Hu runner ./run.sh --jitconfig "$ticket" >/var/log/job.log 2>&1
echo CLINKS-CI-FINISHED >/dev/ttyS0
GUEST

genisoimage -quiet -output seed.iso -volid cidata -joliet -rock user-data meta-data ticket
qemu-img create -q -f qcow2 -F qcow2 -b "$HOME/.local/share/clinks-ci/kvm-ci/ci-base.qcow2" guest.qcow2
echo "Starting $name for run $run_id job $job_id ($label, ${vcpus} vCPU, ${ram_mb} MiB)"
timeout 55m ../boot guest.qcow2 seed.iso "$vcpus" "$ram_mb" 2>&1 | grep --line-buffered -aoE 'CLINKS-CI-(BOOTED|FINISHED)'
