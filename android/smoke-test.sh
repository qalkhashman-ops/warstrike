#!/usr/bin/env bash
# Runs inside the CI emulator: install, launch, deploy, take screenshots, fail if the game reported an error.
mkdir -p shots; adb install -r WARSTRIKE.apk || exit 1
adb logcat -c; adb shell settings put system accelerometer_rotation 0
adb shell am start -W -n com.warstrike.game/.MainActivity
for i in $(seq 1 14); do sleep 15; adb exec-out screencap -p > shots/menu.png; adb logcat -d -s WARSTRIKE:V chromium:V AndroidRuntime:E > shots/log.txt; grep -q "READY" shots/log.txt && break; done
sleep 10; adb exec-out screencap -p > shots/menu.png
read W H < <(adb shell wm size | tail -1 | sed 's/.*: //; s/\r//; s/x/ /'); [ "$W" -lt "$H" ] && { T=$W; W=$H; H=$T; }
echo "screen ${W}x${H}"; adb shell input tap $((W * 10 / 100)) $((H * 91 / 100)); sleep 40; adb exec-out screencap -p > shots/flying.png
adb shell input keyevent KEYCODE_BACK; sleep 15; adb exec-out screencap -p > shots/back-pauses.png
adb logcat -d -s WARSTRIKE:V chromium:V AndroidRuntime:E > shots/log.txt; adb shell dumpsys package com.warstrike.game | grep -E "versionName|permission" ; adb shell pidof com.warstrike.game || { echo "app is not running"; exit 1; }
grep -E "WARSTRIKE|AndroidRuntime" shots/log.txt | tail -60; grep -q "READY" shots/log.txt || { echo "game never finished loading"; exit 1; }; ! grep -qE "ERROR .*(Uncaught|START-UP|Shader)" shots/log.txt
