#!/usr/bin/env bash
# Run inside the terminal opened by record_terminal.py.
set -euo pipefail

if [[ $# -lt 4 ]]; then
    echo "Usage: $0 <work_dir> <cloud> <vm_name> <repo_dir> [log_file]" >&2
    exit 1
fi
: "${DEMO_IMAGE:?ERROR: DEMO_IMAGE environment variable must be set}"

work=$1
cloud=$2
vm_name=$3
repo=$4
log_file=${5:-}

if [[ -n "$log_file" ]]; then
    exec > >(tee "$log_file") 2>&1
fi

export PATH="$repo/.venv/bin:$PATH" OPENSTACK_MODE=real OPENSTACK_CLOUD="$cloud"
export DATABASE_URL="sqlite:///$work/billing.db"
cd "$HOME"
say_cmd() {
    printf '\n\033[1;32m%s@%s\033[0m:\033[1;34m%s\033[0m$ ' "$(id -un)" "$(hostname)" "${PWD/#$HOME/\~}"
    printf '%q ' "$@"
    printf '\n'
    sleep 0.7
}
run() { say_cmd "$@"; "$@"; }
chapter() {
    touch "$work/ready-$1"
    while [[ ! -f "$work/go-$1" ]]; do sleep .25; done
    clear
}
done_chapter() {
    sleep 2
    touch "$work/done-$1"
}
wait_status() {
    local status
    for _ in {1..90}; do
        status=$(openstack --os-cloud "$cloud" server show "$vm_name" -f value -c status)
        [[ $status == "$1" ]] && return 0
        [[ $status != ERROR ]] || return 1
        sleep 4
    done
    return 1
}
chapter 1
run cd "$repo"
run openstack --os-cloud "$cloud" token issue -f value -c expires
run openstack --os-cloud "$cloud" image list -c ID -c Name -c Status
run openstack --os-cloud "$cloud" flavor show m1.tiny -c name -c vcpus -c ram -c disk
run openstack --os-cloud "$cloud" network list -c Name
done_chapter 1

chapter 2
run openstack --os-cloud "$cloud" server create "$vm_name" --image "$DEMO_IMAGE" --flavor m1.tiny --network private -c id -c status
wait_status ACTIVE
run openstack --os-cloud "$cloud" server show "$vm_name" -c id -c status -c addresses
done_chapter 2

chapter 3
run python -m billing.worker
run python -m billing.worker
run python -c 'import os, sqlite3; db = sqlite3.connect(os.environ["DATABASE_URL"].removeprefix("sqlite:///")); print(db.execute("SELECT name, status, compute, storage, network FROM ledger").fetchall())'
done_chapter 3

chapter 4
run openstack --os-cloud "$cloud" server stop "$vm_name"
wait_status SHUTOFF
run openstack --os-cloud "$cloud" server show "$vm_name" -c name -c status
run openstack --os-cloud "$cloud" server start "$vm_name"
wait_status ACTIVE
run openstack --os-cloud "$cloud" server show "$vm_name" -c name -c status
done_chapter 4

chapter 5
run openstack --os-cloud "$cloud" server delete --wait "$vm_name"
run openstack --os-cloud "$cloud" server list -f yaml -c ID -c Name
run python -m pytest -q
done_chapter 5
sleep 8
