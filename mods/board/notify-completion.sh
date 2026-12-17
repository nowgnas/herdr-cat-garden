#!/bin/sh
set -eu
app_home=$1
message=$2
address=$3
title=$4
case "$address" in *[!a-zA-Z0-9_./-]*|'') exit 2 ;; esac
cli=$(command -v herdr-app || true)
[ -n "$cli" ] || exit 3
notifier=$(command -v terminal-notifier || true)
[ -n "$notifier" ] || exit 4
click=$(python3 -c 'import shlex,sys; print(shlex.join(sys.argv[1:]))' "$app_home/mods/board/open-notified-session.sh" "$app_home" "$address" "$cli")
# macOS의 알림 아이콘은 발신 앱 아이콘입니다. 별도 앱에 고양이 아이콘을 적용합니다.
custom="$app_home/data/Cat Garden Notifications.app"
custom_bin="$custom/Contents/MacOS/terminal-notifier"
if [ ! -x "$custom_bin" ]; then
  prefix=$(brew --prefix terminal-notifier 2>/dev/null || true)
  source_app="$prefix/terminal-notifier.app"
  if [ -x "$source_app/Contents/MacOS/terminal-notifier" ]; then
    mkdir -p "$app_home/data"
    tmp=$(mktemp -d "$app_home/data/.cat-notifier.XXXXXX")
    trap 'rm -rf "$tmp"' EXIT
    if cp -R "$source_app" "$tmp/notifier.app" &&
       cp "$app_home/mods/board/cat-notification.icns" "$tmp/notifier.app/Contents/Resources/Terminal.icns" &&
       /usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier com.herdrcatgarden.notifications' "$tmp/notifier.app/Contents/Info.plist" &&
       /usr/libexec/PlistBuddy -c 'Set :CFBundleName Cat Garden Notifications' "$tmp/notifier.app/Contents/Info.plist" &&
       codesign --force --deep --sign - "$tmp/notifier.app" >/dev/null 2>&1; then
      [ -e "$custom" ] || mv "$tmp/notifier.app" "$custom"
    fi
  fi
fi
if [ -x "$custom_bin" ]; then
  permission=$("$custom_bin" -diagnose 2>/dev/null || true)
  case "$permission" in
    *"authorization       authorized"*) exec "$custom_bin" -title "🐱 $title" -message "$message" -execute "$click" ;;
    *"authorization       not requested yet"*)
      # 실제 알림으로 권한을 요청합니다. 아직 허용되지 않았으면 기존 알림 앱으로 전달합니다.
      "$custom_bin" -title "🐱 $title" -message "$message" -execute "$click" || true
      permission=$("$custom_bin" -diagnose 2>/dev/null || true)
      case "$permission" in *"authorization       authorized"*) exit 0 ;; esac ;;
  esac
fi
exec "$notifier" -title "🐱 $title" -message "$message" -contentImage "$app_home/mods/board/cat-notification.png" -execute "$click"
