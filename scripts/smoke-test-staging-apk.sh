#!/usr/bin/env bash
set -euo pipefail
adb wait-for-device
adb shell getprop sys.boot_completed
for attempt in $(seq 1 30); do
  if adb shell service check package 2>/dev/null | grep -q ': found' && adb shell pm path android 2>/dev/null | grep -q '^package:'; then break; fi
  if [ "$attempt" -eq 30 ]; then echo "::error::Android package service not ready"; exit 1; fi
  sleep 5
done
bash scripts/install-staging-apk-on-emulator.sh android/app/build/outputs/apk/debug/app-debug.apk
adb shell pm path com.numyar.totichat.staging
adb logcat -c
adb shell am start -W -n com.numyar.totichat.staging/.MainActivity
sleep 8
echo "=== APP PROCESS ==="
adb shell pidof com.numyar.totichat.staging || true
echo "=== FOREGROUND ACTIVITY ==="
adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity|com.numyar.totichat' | head -n 35 || true
echo "=== ANDROID CRASH LOGS ==="
adb logcat -d -t 2500 | grep -E -A 45 -B 12 'FATAL EXCEPTION|AndroidRuntime|Fatal signal|Process: com.numyar.totichat.staging|com.numyar.totichat.staging' | tail -n 240 || true
echo "=== CHECK APP PROCESS AFTER LAUNCH ==="
adb shell pidof com.numyar.totichat.staging
