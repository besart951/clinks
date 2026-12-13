#!/bin/bash
set -euo pipefail
umask 077
mkdir -p "$HOME/.local/share/clinks-ci/kvm"
cd "$HOME/.local/share/clinks-ci/kvm"
img=noble-server-cloudimg-amd64.img
if [[ ! -s "$img" ]]; then
    curl -fsSL --retry 3 -o "$img" "https://cloud-images.ubuntu.com/noble/20261017/$img"
fi
echo "04e8f2461a16a44e78a370284471f29616cdd9baf1893df25807b71f985b6c94  $img" | sha256sum -c -
D=$PWD
test ! -e base.qcow2
curl -fLsS --retry 3 -o runner.tgz https://github.com/actions/runner/releases/download/v2.339.0/actions-runner-linux-x64-2.339.0.tar.gz
echo 'f0838d46be1acab720e7d01fdb60ff7b3b5b6c763c3de9d045aadfcbbb4a1599  runner.tgz'|sha256sum -c -
qemu-img create -f qcow2 -F qcow2 -b "$D/noble-server-cloudimg-amd64.img" base.qcow2 40G
cat > boot <<'EOF'
#!/bin/bash
set -eu
exec qemu-system-x86_64 -nodefaults -machine q35,accel=kvm -cpu host -smp 4 -m 6144 -display none -serial stdio -monitor none -no-reboot -nic user,model=virtio-net-pci,ipv6=off -drive "file=$1,format=qcow2,if=virtio" -drive "file=$2,format=raw,if=virtio,readonly=on" -device virtio-rng-pci -sandbox on,obsolete=deny,elevateprivileges=deny,spawn=deny,resourcecontrol=deny
EOF
chmod 700 boot
echo 'instance-id: clinks-base-1' >meta-data
cat > user-data <<'EOF'
#!/bin/bash
set -euo pipefail
trap 'echo "BASE-EXIT $?" >/dev/ttyS0; systemctl poweroff' EXIT
export DEBIAN_FRONTEND=noninteractive
systemctl disable --now apt-daily.timer apt-daily-upgrade.timer || :
apt-get -o Acquire::Retries=3 update
apt-get -o Acquire::Retries=3 install -y --no-install-recommends docker.io docker-buildx docker-compose-v2 git zstd jq curl libicu74 unzip
useradd -m -G docker -s /bin/bash runner
mkdir /opt/actions;cd /opt/actions
mkdir -p /mnt/install
mount -o ro /dev/vdb /mnt/install
tar -xzf /mnt/install/runner.tgz
umount /mnt/install
chown -R runner:runner /opt/actions
sudo -u runner ./bin/Runner.Listener --version
docker version; docker buildx version
systemctl enable docker
apt-get clean
cloud-init clean --logs --machine-id
echo BASE-READY > /dev/ttyS0
EOF
genisoimage -quiet -output setup.iso -volid cidata -joliet -rock user-data meta-data runner.tgz
timeout 15m ./boot base.qcow2 setup.iso >base.log 2>&1
grep -q BASE-READY base.log
