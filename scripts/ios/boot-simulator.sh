#!/usr/bin/env bash
# Boots the simulator every iOS job uses, and prints its id.
#
#   udid="$(scripts/ios/boot-simulator.sh start)"   # starts booting, returns
#   scripts/ios/boot-simulator.sh ready "$udid"      # waits, then pins its look
#   udid="$(scripts/ios/boot-simulator.sh)"          # both, one after the other
#
# A fresh runner's first boot takes 4 to 9 minutes, most of it the system
# migrating its data, so a job starts it first and builds meanwhile
# (MEL-424); "ready" then waits only for what is left.
#
# The newest "iPhone N Pro Max" on the newest iOS the runner has. One model
# everywhere, because the widget snapshot references are only comparable
# with images drawn on the same one - and that model's screenshots are the
# 6.9" size the App Store asks for.
#
# Light appearance, and a status bar pinned to 9:41 with full signal and
# battery, so screenshots differ only where the app does.

set -euo pipefail

mode="${1:-both}"

# The newest Pro Max on the newest runtime. Its name, model and runtime go to
# stderr for the log.
pick() {
  xcrun simctl list devices available -j | python3 -c '
import json, re, sys
best = None
for runtime, devices in json.load(sys.stdin)["devices"].items():
    version = re.search(r"iOS-(\d+)-(\d+)", runtime)
    if not version:
        continue
    for device in devices:
        model = re.fullmatch(r"iPhone (\d+) Pro Max", device["name"])
        if model:
            key = (int(version[1]), int(version[2]), int(model[1]))
            if best is None or key > best[0]:
                best = (key, device["udid"], device["name"], runtime)
if best is None:
    sys.exit("No iPhone Pro Max simulator on this runner")
print(best[1])
print("Using", best[2], "on", best[3], file=sys.stderr)
'
}

start() {
  local udid
  udid="$(pick)"
  # In the background: simctl boot itself can take two minutes on a fresh
  # runner. "ready" boots it anyway if this has not. "Unable to boot device
  # in current state: Booted" is fine: the device is already up.
  nohup xcrun simctl boot "$udid" >/dev/null 2>&1 &
  echo "$udid"
}

ready() {
  local udid="$1"
  xcrun simctl bootstatus "$udid" -b >&2
  xcrun simctl ui "$udid" appearance light
  xcrun simctl status_bar "$udid" override \
    --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 \
    --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100
}

case "$mode" in
  start) start ;;
  ready) ready "${2:?usage: boot-simulator.sh ready <udid>}" ;;
  both)
    udid="$(start)"
    ready "$udid"
    echo "$udid"
    ;;
  *)
    echo "usage: boot-simulator.sh [start | ready <udid>]" >&2
    exit 2
    ;;
esac
