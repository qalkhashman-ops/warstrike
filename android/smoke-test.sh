#!/usr/bin/env bash
# Runs inside the CI emulator: install, launch, deploy, fly, pause. Every step must show up in the game's own log.
# The emulator draws 3D on the CPU, so the screen is shrunk and only correctness is checked, not speed.
mkdir -p shots; A="timeout 25 adb"; adb install -r WARSTRIKE.apk || exit 1
$A shell settings put secure immersive_mode_confirmations confirmed; $A shell settings put global hide_error_dialogs 1
$A shell pm disable-user --user 0 com.google.android.apps.nexuslauncher # it freezes on this slow machine, and its pop-up covers the game
$A shell settings put system accelerometer_rotation 0; $A shell wm size 432x960; $A shell wm density 160; sleep 5; $A logcat -c; $A logcat -G 8M
(adb logcat -s WARSTRIKE:V AndroidRuntime:E ActivityManager:E chromium:V libc:F DEBUG:F lowmemorykiller:V > shots/log.txt 2>&1) & # streamed, so the log survives if the emulator dies
shot() { $A exec-out screencap -p > "shots/$1.png"; }
alive() { [ "$($A get-state 2>/dev/null)" = device ]; }
fail() { shot failed; echo "FAIL: $1"; grep -vE "chromium.*(Skipping|variations)" shots/log.txt | tail -70 | cut -c1-300; free -m; exit 1; }
wait_for() { for _ in $(seq 1 "$2"); do grep -qE "$1" shots/log.txt && return 0; alive || fail "the emulator died while waiting for: $1"; sleep 5; done; return 1; }
$A shell am start -W -n com.warstrike.game/.MainActivity --ez debug true
wait_for "READY" 60 || fail "never finished loading"
wait_for "FRAME menu .*light=([4-9]|[1-9][0-9]|1[0-9][0-9]|2[0-3][0-9]) gl=0" 40 || fail "the hangar scene is not being drawn"
shot menu
unblock() { $A shell dumpsys window | grep -q "Not Responding" && $A shell input tap 537 333; } # another app's "not responding" pop-up: press Wait
tap_until() { for _ in 1 2 3 4; do unblock; $A shell input tap "$1" "$2"; wait_for "$3" 8 && return 0; done; return 1; }
count() { grep -cE "$1" shots/log.txt; }
# first from the runway: standing there with the engine idling
tap_until 841 388 "MODE play" || fail "FLY did not start the game"
wait_for "FRAME play .*light=([4-9]|[1-9][0-9]|1[0-9][0-9]|2[0-3][0-9]) gl=0 speed=0 .*alive=true" 40 || fail "not standing on the runway"
sleep 20; shot runway
$A shell input keyevent KEYCODE_BACK; wait_for "MODE pause" 14 || fail "Back did not pause"; sleep 4; shot pause
$A shell input keyevent KEYCODE_BACK; sleep 12; n=$(count "MODE menu"); [ "$n" -ge 2 ] || { sleep 20; n=$(count "MODE menu"); }; [ "$n" -ge 2 ] || fail "Back did not return to the hangar"
# then in the air
sleep 10; tap_until 696 398 "START air" || fail "could not pick a start in the air"; sleep 10
for _ in 1 2 3 4; do unblock; $A shell input tap 841 388; for _ in $(seq 1 8); do [ "$(count 'MODE play')" -ge 2 ] && break 2; sleep 5; done; done; [ "$(count 'MODE play')" -ge 2 ] || fail "second start failed"
wait_for "FRAME play .*light=([4-9]|[1-9][0-9]|1[0-9][0-9]|2[0-3][0-9]) gl=0 speed=[1-9][0-9]+ .*alive=true" 40 || fail "not flying"
sleep 25; shot flying
$A shell pidof com.warstrike.game || fail "the app died"; grep -E "ERROR|FATAL|ANR in" shots/log.txt | grep -v chromium && fail "errors in the log"
grep -E "READY|MODE|FRAME" shots/log.txt | tail -40; echo "PASS"
