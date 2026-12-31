#!/usr/bin/env bash
# Runs inside the CI emulator: install, launch, deploy, fly, pause. Every step must show up in the game's own log.
# The emulator draws 3D on the CPU, so the screen is shrunk and only correctness is checked, not speed.
mkdir -p shots; adb install -r WARSTRIKE.apk || exit 1
adb shell settings put secure immersive_mode_confirmations confirmed; adb shell settings put global hide_error_dialogs 1
adb shell settings put system accelerometer_rotation 0; adb shell wm size 432x960; adb shell wm density 160; sleep 5; adb logcat -c; adb logcat -G 8M
log() { adb logcat -d -s WARSTRIKE:V AndroidRuntime:E ActivityManager:E > shots/log.txt; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
fail() { log; shot failed; echo "FAIL: $1"; tail -60 shots/log.txt; exit 1; }
wait_for() { for _ in $(seq 1 "$2"); do log; grep -qE "$1" shots/log.txt && return 0; sleep 5; done; return 1; }
adb shell am start -W -n com.warstrike.game/.MainActivity --ez debug true
wait_for "READY" 60 || fail "never finished loading"
wait_for "FRAME menu .*light=([2-9][0-9]|1[0-9][0-9]|2[0-3][0-9]) gl=0" 40 || fail "the hangar scene is not being drawn"
shot menu
for _ in 1 2 3 4; do adb shell input tap 845 238; wait_for "MODE play" 6 && break; done; grep -q "MODE play" shots/log.txt || fail "DEPLOY did not start the game"
wait_for "FRAME play .*light=([2-9][0-9]|1[0-9][0-9]|2[0-3][0-9]) gl=0 speed=[1-9][0-9]+ .*alive=true" 40 || fail "not flying"
sleep 25; shot flying
adb shell input keyevent KEYCODE_BACK; wait_for "MODE pause" 12 || fail "Back did not pause"; sleep 4; shot back-pauses
log; adb shell pidof com.warstrike.game || fail "the app died"; grep -E "ERROR|FATAL|ANR in" shots/log.txt && fail "errors in the log"
grep -E "READY|MODE|FRAME" shots/log.txt | tail -40; echo "PASS"
