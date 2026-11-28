#!/bin/bash
# Same as Piston's docker-entrypoint.sh, minus `chown -R piston:piston /piston`.
#
# Why: the runtimes are baked into the image (already owned by piston at build time).
# On overlayfs, chown touches every file and forces a "copy-up" of ~2.6 GB into the
# container's writable layer: minutes of startup and gigabytes of disk per container.
set -e

CGROUP_FS="/sys/fs/cgroup"
if [ ! -e "$CGROUP_FS/cgroup.subtree_control" ] || [ -e "$CGROUP_FS/unified" ]; then
  echo "Piston needs a pure cgroup v2 host (Ubuntu 22.04+ / Debian 12+ / Docker Desktop)." >&2
  exit 1
fi

cd /sys/fs/cgroup
mkdir -p isolate
echo 1 > isolate/cgroup.procs
echo '+cpuset +cpu +io +memory +pids' > cgroup.subtree_control
cd isolate
mkdir -p init
echo 1 > init/cgroup.procs
echo '+cpuset +memory' > cgroup.subtree_control
echo "Initialized cgroup"

exec su -- piston -c 'ulimit -n 65536 && node /piston_api/src'
