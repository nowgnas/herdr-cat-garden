#!/bin/sh
set -eu
app_home=$1
message=$2
address=$3
case "$address" in *[!a-zA-Z0-9_./-]*|'') exit 2 ;; esac
cli=$(command -v herdr-app || true)
[ -n "$cli" ] || exit 3
notifier=$(command -v terminal-notifier || true)
[ -n "$notifier" ] || exit 4
click=$(python3 -c 'import shlex,sys; print(shlex.join(sys.argv[1:]))' "$app_home/mods/board/open-notified-session.sh" "$app_home" "$address" "$cli")
exec "$notifier" -title '🐱 작업 완료' -message "$message" -contentImage "$app_home/mods/board/cat-notification.png" -execute "$click"
