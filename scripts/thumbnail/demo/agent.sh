#!/usr/bin/env bash
# 데모용 가짜 에이전트. 실제 에이전트 없이 보드에 상태(고양이)만 보여 주기 위한 스크립트입니다.
# 사용법: agent.sh <이름> <상태: working|blocked|idle|done> [화면에 찍을 한 줄 설명]
# OSC 7501 로 상태를 알리면 Herdr 가 이 터미널을 에이전트로 취급합니다.
set -u
name="${1:?name}"
state="${2:-idle}"
note="${3:-}"

# 상태 알림은 시작 직후와 이후 주기적으로 반복해서, 앱이 늦게 붙어도 놓치지 않게 합니다.
emit() { printf '\033]7501;state=%s:app=claude-code\033\\' "$state"; }

printf '\033[2J\033[H'
printf '\n  Claude Code (demo)  ·  %s\n\n' "$name"
printf '  > %s\n\n' "${note:-demo session for screenshots}"
case "$state" in
  working) printf '  ● Editing files…\n  ● Running tests…\n' ;;
  blocked) printf '  ? Allow this command?  npm test -- --watch=false\n    [y] yes   [n] no\n' ;;
  done)    printf '  ✓ Task finished. 3 files changed.\n' ;;
  *)       printf '  · Waiting for your next instruction.\n' ;;
esac

emit
while true; do
  sleep 1
  emit
done
