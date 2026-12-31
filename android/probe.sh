#!/usr/bin/env bash
mkdir -p shots; A="timeout 25 adb"; adb install -r WARSTRIKE.apk || exit 1
$A shell settings put secure immersive_mode_confirmations confirmed; $A shell settings put global hide_error_dialogs 1
$A shell settings put system accelerometer_rotation 0; $A shell wm size 432x960; $A shell wm density 160; sleep 5; $A logcat -c
(adb logcat -s WARSTRIKE:V > shots/log.txt 2>&1) &
S=$(date +%s); $A shell am start -W -n com.warstrike.game/.MainActivity --ez debug true --es hide "$HIDE"
for i in $(seq 1 60); do sleep 4; [ "$($A get-state 2>/dev/null)" = device ] || { echo "RESULT $HIDE DIED after $(( $(date +%s) - S ))s frames=$(grep -c FRAME shots/log.txt)"; tail -3 shots/log.txt | cut -c1-200; exit 0; }
  [ $(( i % 5 )) = 0 ] && ! grep -q "MODE play" shots/log.txt && grep -q "FRAME menu" shots/log.txt && $A shell input tap 845 238; done
echo "RESULT $HIDE SURVIVED 240s frames=$(grep -c FRAME shots/log.txt)"; tail -2 shots/log.txt | cut -c1-200; exit 0
