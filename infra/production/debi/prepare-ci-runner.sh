#!/usr/bin/env bash
# Build the pre-warmed base qcow2 image for isolated ephemeral CLinks CI VMs on zep.
# Keeps ~/.local/share/clinks-ci/kvm (the production release VM) untouched.
set -euo pipefail
umask 077

rebuild=false
if [[ "${1:-}" == "--rebuild" ]]; then
    rebuild=true
elif [[ $# -gt 0 ]]; then
    echo "Usage: $0 [--rebuild]" >&2
    exit 2
fi

dest="$HOME/.local/share/clinks-ci/kvm-ci"
release_dir="$HOME/.local/share/clinks-ci/kvm"
mkdir -p "$dest"
cd "$dest"

img=noble-server-cloudimg-amd64.img
# Pinned SHA-256 hashes matching prepare-runner.sh
img_sha=04e8f2461a16a44e78a370284471f29616cdd9baf1893df25807b71f985b6c94
runner_tgz=runner.tgz
runner_sha=f0838d46be1acab720e7d01fdb60ff7b3b5b6c763c3de9d045aadfcbbb4a1599

if [[ ! -s "$img" ]]; then
    if [[ -s "$release_dir/$img" ]]; then
        cp "$release_dir/$img" "$img"
    else
        curl -fsSL --retry 3 -o "$img" "https://cloud-images.ubuntu.com/noble/20261017/$img"
    fi
fi
echo "$img_sha  $img" | sha256sum -c -

if [[ ! -s "$runner_tgz" ]]; then
    if [[ -s "$release_dir/$runner_tgz" ]]; then
        cp "$release_dir/$runner_tgz" "$runner_tgz"
    else
        curl -fLsS --retry 3 -o "$runner_tgz" \
            https://github.com/actions/runner/releases/download/v2.339.0/actions-runner-linux-x64-2.339.0.tar.gz
    fi
fi
echo "$runner_sha  $runner_tgz" | sha256sum -c -

if [[ -e ci-base.qcow2 ]]; then
    if [[ "$rebuild" == true ]]; then
        rm -f ci-base.qcow2 ci-base.log setup.iso
    else
        echo "ci-base.qcow2 already exists (pass --rebuild to replace it)" >&2
        exit 1
    fi
fi

D=$PWD
qemu-img create -f qcow2 -F qcow2 -b "$D/$img" ci-base.qcow2 40G

cat > boot <<'EOF'
#!/bin/bash
set -eu
disk=$1
seed=$2
vcpus=${3:-4}
ram_mb=${4:-6144}
exec qemu-system-x86_64 -nodefaults -machine q35,accel=kvm -cpu host \
    -smp "$vcpus" -m "$ram_mb" -display none -serial stdio -monitor none -no-reboot \
    -nic user,model=virtio-net-pci,ipv6=off \
    -drive "file=$disk,format=qcow2,if=virtio" \
    -drive "file=$seed,format=raw,if=virtio,readonly=on" \
    -device virtio-rng-pci \
    -sandbox on,obsolete=deny,elevateprivileges=deny,spawn=deny,resourcecontrol=deny \
    </dev/null
EOF
chmod 700 boot

echo 'instance-id: clinks-ci-base-1' >meta-data
cat > user-data <<'EOF'
#!/bin/bash
set -euo pipefail
trap 'echo "CI-BASE-EXIT $?" >/dev/ttyS0; systemctl poweroff' EXIT
export DEBIAN_FRONTEND=noninteractive

systemctl disable --now apt-daily.timer apt-daily-upgrade.timer || :
apt-get -o Acquire::Retries=3 update
apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
    ca-certificates curl gnupg docker.io docker-buildx docker-compose-v2 \
    git zstd jq libicu74 libatomic1 unzip xz-utils python3 postgresql-client

# Official GitHub CLI repository (used by ui-plan)
install -d -m 755 /etc/apt/keyrings
curl -fsSL --retry 3 https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    | tee /etc/apt/keyrings/githubcli-archive-keyring.gpg >/dev/null
chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
    > /etc/apt/sources.list.d/github-cli.list
apt-get -o Acquire::Retries=3 update
apt-get -o Acquire::Retries=3 install -y --no-install-recommends gh
gh --version

# Google Chrome Stable + marker recognized by scripts/ci/install-browser.sh
curl -fsSL --retry 3 -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
apt-get -o Acquire::Retries=3 install -y --no-install-recommends /tmp/chrome.deb
rm -f /tmp/chrome.deb
touch /etc/clinks-ci-chrome-ready
google-chrome --version

# GitHub Actions runner user and archive
useradd -m -G docker -s /bin/bash runner
mkdir -p /opt/actions /mnt/install
mount -o ro /dev/vdb /mnt/install
tar -xzf /mnt/install/runner.tgz -C /opt/actions
umount /mnt/install

# Pre-warm Node.js 26.13.1 in both the Actions toolcache and /usr/local, plus pnpm 12.21.0
node_version=26.13.1
node_archive="node-v${node_version}-linux-x64.tar.xz"
curl -fsSL --retry 3 -o "/tmp/$node_archive" "https://nodejs.org/dist/v${node_version}/${node_archive}"
tool_dir="/opt/actions/_work/_tool/node/${node_version}/x64"
mkdir -p "$tool_dir"
tar -xJf "/tmp/$node_archive" -C "$tool_dir" --strip-components=1
touch "${tool_dir}.complete"
tar -xJf "/tmp/$node_archive" -C /usr/local --strip-components=1
rm -f "/tmp/$node_archive"
node -v
npm install -g pnpm@12.21.0
pnpm -v

chown -R runner:runner /opt/actions
sudo -u runner /opt/actions/bin/Runner.Listener --version

# Pre-pull Docker images needed by integration and e2e-remote
systemctl enable --now docker
docker version
docker buildx version
docker pull postgres:18.7
docker pull journeyapps/powersync-service:1.29.1
docker pull rustfs/rustfs:1.0.6
docker pull ghcr.io/axllent/mailpit:v1.34.0@sha256:23a2ef85bc50853ab3093645d1d64679afd8887e89da5e48a88940c172591a4e

apt-get clean
rm -rf /var/lib/apt/lists/*
cloud-init clean --logs --machine-id
echo CI-BASE-READY > /dev/ttyS0
EOF

genisoimage -quiet -output setup.iso -volid cidata -joliet -rock user-data meta-data runner.tgz
timeout 25m ./boot ci-base.qcow2 setup.iso 4 6144 >ci-base.log 2>&1
grep -q CI-BASE-READY ci-base.log
echo "CI base image ready: $dest/ci-base.qcow2"
