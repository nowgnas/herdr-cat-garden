#!/usr/bin/env bash
# Herdr 갤러리 썸네일용 "데모 화면 자동 캡처".
#
# 실제 herdr-app(Linux)을 가상 디스플레이(Xvfb)에서 띄워, 이 레포의 레이아웃·모드·테마를
# 데모 데이터로 렌더하고 창 캡처(1600x1000 PNG)를 저장한다. 사용자 홈(~/.claude, ~/.codex 등)은
# 읽지 않는다: HOME·HERDR_APP_HOME·XDG_* 를 모두 임시 디렉터리로 돌려서 실행한다.
#
# 사용법: scripts/thumbnail/capture-hero.sh [--theme dark|light] [--out 경로.png]
#   --theme  dark(기본) | light.  환경변수 HERDR_THUMB_THEME 로도 지정할 수 있다.
#   --out    저장 경로(기본 docs/thumbnail/hero_en.png).
#   환경변수 HERDR_THUMB_DISPLAY_START(기본 77): Xvfb 디스플레이 번호 탐색 시작값.
#
# 설치(우분투/GitHub Actions ubuntu-latest):
#   curl -fsSL https://releases.herdr.dev/app/install.sh | sh     # herdr-app, hc 가 ~/.local/bin 에 설치됨
#   sudo apt-get install -y xvfb xdotool python3 git fonts-dejavu-core \
#     libxkbcommon-x11-0 libxcb-xkb1 libxcb-xinput0 libx11-xcb1 libvulkan1 mesa-vulkan-drivers libgl1-mesa-dri
#   (xdotool 은 창 크기 보정용 보조 도구이고, 나머지는 렌더링에 필요한 라이브러리다.)
#
# 이 스크립트가 만드는 프로세스(Xvfb, herdr-app, 임시 홈의 herdr-core 와 그 터미널)만 종료 시 정리한다.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
DEMO="$HERE/demo"
W=1600 H=1000

THEME="${HERDR_THUMB_THEME:-dark}"
OUT="$REPO/docs/thumbnail/hero_en.png"
while [ $# -gt 0 ]; do
  case "$1" in
    --theme) THEME="${2:?--theme 값이 필요합니다}"; shift 2 ;;
    --out)   OUT="${2:?--out 값이 필요합니다}"; shift 2 ;;
    -h|--help) sed -n '2,22p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "알 수 없는 인자: $1" >&2; exit 2 ;;
  esac
done
case "$THEME" in dark|light) ;; *) echo "--theme 은 dark 또는 light" >&2; exit 2 ;; esac
case "$OUT" in /*) ;; *) OUT="$PWD/$OUT" ;; esac

log() { printf '[capture %s] %s\n' "$(date +%T)" "$*"; }

# 설치된 실행 파일은 HOME 을 바꾸기 전에 찾아 둔다(설치 위치는 ~/.local/bin).
REAL_HOME="$HOME"
export PATH="$REAL_HOME/.local/bin:$PATH"
for tool in herdr-app hc Xvfb python3 git; do
  command -v "$tool" >/dev/null || { echo "필요한 도구가 없습니다: $tool" >&2; exit 1; }
done

# ── 임시 작업 공간: 홈·앱 홈·런타임(소켓)·XDG 를 모두 여기로 격리 ─────────────────
# 사이드바에 폴더 경로가 보이므로, 실행마다 같은 화면이 나오도록 고정 경로를 쓴다.
# 동시 실행은 작업 디렉터리 밖의 lock 으로 막는다. 디렉터리를 지우기 전에 잠금을 얻고 종료까지 유지한다.
WORK=/tmp/herdr-gallery-demo
LOCK=/tmp/herdr-gallery-demo.lock
LOCK_KIND=""
if [ -L "$WORK" ] || [ -L "$LOCK" ]; then echo "$WORK 또는 $LOCK 가 심볼릭 링크입니다" >&2; exit 1; fi
if command -v flock >/dev/null; then
  exec 9>>"$LOCK"
  flock -n 9 || { echo "다른 캡처가 실행 중입니다($LOCK 잠금 사용 중). 다른 캡처는 건드리지 않고 종료합니다." >&2; exit 1; }
  LOCK_KIND=flock
else
  # flock 이 없으면 mkdir 이 원자적이라는 점을 이용한다. 비정상 종료로 남은 잠금은 사람이 지워야 한다.
  mkdir "$LOCK.d" 2>/dev/null || { echo "다른 캡처가 실행 중이거나 이전 잠금이 남았습니다($LOCK.d). 다른 캡처는 건드리지 않고 종료합니다." >&2; exit 1; }
  LOCK_KIND=mkdir
fi
rm -rf "$WORK"; mkdir -p "$WORK"
export HOME="$WORK/home" HERDR_APP_HOME="$WORK/home/app" XDG_RUNTIME_DIR="$WORK/run"
export XDG_CONFIG_HOME="$HOME/.config" XDG_STATE_HOME="$HOME/.local/state" XDG_CACHE_HOME="$HOME/.cache" XDG_DATA_HOME="$HOME/.local/share"
# 모드가 읽는 캐시 경로 오버라이드(board-usage/usage.py)는 사용자 실제 캐시를 건드리지 못하게 임시 홈 안으로 고정한다.
export HERDR_AGENT_BOARD_CACHE="$HOME/.cache/herdr-agent-board/usage-demo.json"
export HERDR_TELEMETRY=0 DO_NOT_TRACK=1 HERDR_APP_NO_UPDATE=1 GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
unset DBUS_SESSION_BUS_ADDRESS HC_SOCKET HC_TERMINAL_ID
mkdir -p "$HOME" "$HERDR_APP_HOME" "$XDG_RUNTIME_DIR"
chmod 700 "$XDG_RUNTIME_DIR"
DEMO_ROOT="$WORK/projects"

XVFB_PID="" APP_PID=""
cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  # 앱 → 임시 홈의 core(터미널 포함) → Xvfb 순서로, 이 스크립트가 띄운 것만 종료한다.
  [ -n "$APP_PID" ] && kill "$APP_PID" 2>/dev/null || true
  local core_pid
  core_pid="$(hc server status 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("pid",""))' 2>/dev/null || true)"
  hc server stop >/dev/null 2>&1 || true
  [ -n "$core_pid" ] && kill "$core_pid" 2>/dev/null || true
  [ -n "$XVFB_PID" ] && kill "$XVFB_PID" 2>/dev/null || true
  sleep 0.5
  rm -rf "$WORK"
  # 잠금은 마지막에 푼다(flock 은 fd 9 를 닫는 종료 시점에 풀린다).
  [ "$LOCK_KIND" = mkdir ] && rmdir "$LOCK.d" 2>/dev/null || true
  exit "$rc"
}
trap cleanup EXIT INT TERM

# ── 새 Xvfb: 이미 쓰는 번호(다른 에이전트 것)는 건드리지 않고 비어 있는 번호를 고른다 ─────
n="${HERDR_THUMB_DISPLAY_START:-77}"
while [ -e "/tmp/.X${n}-lock" ] || [ -e "/tmp/.X11-unix/X${n}" ]; do n=$((n + 1)); done
export DISPLAY=":$n"
Xvfb "$DISPLAY" -screen 0 "${W}x${H}x24" -nolisten tcp >"$WORK/xvfb.log" 2>&1 &
XVFB_PID=$!
for _ in $(seq 1 50); do [ -e "/tmp/.X11-unix/X${n}" ] && break; sleep 0.1; done
[ -e "/tmp/.X11-unix/X${n}" ] || { echo "Xvfb 가 시작되지 않았습니다" >&2; cat "$WORK/xvfb.log" >&2; exit 1; }
log "Xvfb $DISPLAY (pid $XVFB_PID)"

# ── 레포의 레이아웃·테마·모드를 앱 홈에 설치하고 데모 데이터를 시드 ────────────────
mkdir -p "$HERDR_APP_HOME/layouts" "$HERDR_APP_HOME/themes" "$HERDR_APP_HOME/mods"
cp "$REPO/layouts/board.json" "$HERDR_APP_HOME/layouts/"
cp "$REPO"/themes/*.json "$HERDR_APP_HOME/themes/"
for mod in "$REPO"/mods/board*/; do cp -R "$mod" "$HERDR_APP_HOME/mods/$(basename "$mod")"; done
REPO_DEMO="$(python3 "$DEMO/seed.py" --home "$HOME" --app "$HERDR_APP_HOME" --root "$DEMO_ROOT" --theme "$THEME")"
log "데모 데이터 시드 완료: theme=$THEME, 프로젝트 $REPO_DEMO"

# ── 앱 시작: 창이 응답할 때까지 폴링 ──────────────────────────────────────────────
# "Updated to …" 알림 토스트가 뜨지 않도록 마지막 실행 버전을 현재 버전으로 기록해 둔다.
app_version="$(herdr-app --version | awk '{print $NF}')"
printf '{"last_run":"%s","presented":[]}\n' "$app_version" >"$HERDR_APP_HOME/update-notes.json"
herdr-app >"$WORK/app.log" 2>&1 &
APP_PID=$!
ready=""
for _ in $(seq 1 60); do
  if herdr-app status >"$WORK/status.json" 2>/dev/null; then ready=1; break; fi
  kill -0 "$APP_PID" 2>/dev/null || { echo "herdr-app 이 종료되었습니다" >&2; cat "$WORK/app.log" >&2; exit 1; }
  sleep 1
done
[ -n "$ready" ] || { echo "창이 응답하지 않습니다" >&2; exit 1; }
log "herdr-app 응답 (pid $APP_PID)"

app() { herdr-app do "$@"; }
# JSON 응답에서 키 하나를 꺼낸다.
field() { python3 -c 'import json,sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1"; }
agent_argv() { printf '["bash","%s","%s","%s","%s"]' "$DEMO/agent.sh" "$1" "$2" "$3"; }

# 창 크기를 맞춘다. 기본 창은 1280x820 이고, 창 관리자가 없어서 X 창을 직접 조정한다.
fit_window() {
  local id
  command -v xdotool >/dev/null || return 0
  for id in $(xdotool search --onlyvisible --name . 2>/dev/null); do
    xdotool windowmove "$id" 0 0 windowsize "$id" "$W" "$H" 2>/dev/null || true
  done
}
fit_window

# board 레이아웃이 선택됐고 환영 화면이 없는지 확인
herdr-app status | python3 -c 'import json,sys; s=json.load(sys.stdin); assert s["layout"]=="board", s["layout"]' \
  || { echo "board 레이아웃이 활성화되지 않았습니다" >&2; herdr-app status >&2; exit 1; }

# ── 스페이스·터미널(에이전트) 만들기. 형식: 탭이름:상태:설명 ────────────────────────
# 첫 스페이스(web-shop)만 포커스를 갖고, 나머지는 --focus false 로 뒤에서 만든다.
make_space() {
  local name="$1" folder="$2" focus="$3"; shift 3
  local first=1 spec tab state note out space
  for spec in "$@"; do
    IFS=: read -r tab state note <<<"$spec"
    if [ -n "$first" ]; then
      out="$(app space.new --name "$name" --folder "$folder" --focus "$focus" --argv "$(agent_argv "$tab" "$state" "$note")")"
      space="$(printf '%s' "$out" | field space)"
      app tab.rename --id "$(printf '%s' "$out" | field tab)" --name "$tab" >/dev/null
      first=""
    else
      app tab.new --space "$space" --name "$tab" --folder "$folder" --focus false --argv "$(agent_argv "$tab" "$state" "$note")" >/dev/null
    fi
  done
}

log "스페이스 생성"
make_space web-shop "$DEMO_ROOT/web-shop" true \
  "search-ui:working:Add fuzzy matching to product search" "checkout-flow:blocked:Wire up the payment step" \
  "cart-api:idle:Waiting for the next task" "search-ui-2:working:Index product names"
make_space api-server "$DEMO_ROOT/api-server" false \
  "rate-limit:working:Add a token bucket limiter" "db-migrate:blocked:Run the orders migration" "auth-tokens:idle:Waiting for the next task"
make_space design-system "$DEMO_ROOT/design-system" false \
  "tokens:idle:Waiting for the next task" "icons:blocked:Publish the icon set" "changelog:done:Draft the release notes"
make_space infra "$DEMO_ROOT/infra" false \
  "terraform-plan:done:Plan the staging cluster"
make_space monorepo "$DEMO_ROOT/monorepo" false \
  "pkg-core:working:Upgrade the build toolchain" "pkg-ui:working:Migrate to the new theme API" "pkg-docs:idle:Waiting for the next task" \
  "pkg-lint:idle:Waiting for the next task" "pkg-auth:blocked:Rotate the signing keys" "pkg-api:working:Generate client types" \
  "pkg-cli:idle:Waiting for the next task" "pkg-test:done:Fix the flaky snapshot test" "pkg-build:working:Cache the bundler output" \
  "pkg-e2e:idle:Waiting for the next task"

# 보여 줄 패널: 변경 파일·Files·최근 커밋·Todo·작업 이력, 가운데 코드 diff
log "패널 열기"
for panel in board-changes board-files board-timeline board-todo board-history board-files-column board-preview; do
  app layout.show --id "$panel" >/dev/null
done
# 패널 크기: Todo·작업 이력에 여유를 주고, 사용량 패널도 키워 스킬·비용 줄이 보이게 한다.
for spec in board-changes:0.8 board-files:0.9 board-timeline:0.9 board-todo:1.6 board-history:1.5; do
  app layout.resize --id "${spec%%:*}" --weight "${spec##*:}" >/dev/null
done
app layout.resize --id board-usage --px 290 >/dev/null
app space.select --index 1 >/dev/null
app tab.select --index 1 >/dev/null

# ── 창 크기 확인·보정 후 캡처(폴링/재시도로 안정화) ───────────────────────────────
mkdir -p "$(dirname "$OUT")"
SHOT="$WORK/shot.png"
captured=""
for attempt in $(seq 1 12); do
  sleep 2  # 데모 터미널·패널(git, 세션 기록)이 채워질 시간
  # 열려 있는 오버레이(환영 화면·알림 토스트 등)가 있으면 사라질 때까지 기다린다.
  if herdr-app status 2>/dev/null | python3 -c 'import json,sys; sys.exit(1 if json.load(sys.stdin).get("overlays") else 0)'; then :; else
    log "시도 $attempt: 오버레이가 열려 있음, 대기"; continue
  fi
  if ! herdr-app shot "$SHOT" >/dev/null 2>&1; then log "시도 $attempt: shot 실패"; continue; fi
  if python3 "$DEMO/check_png.py" "$SHOT" "$W" "$H" 2>"$WORK/check.err"; then
    # 한 번 더 찍어 두 장이 같으면(애니메이션 정착) 채택한다. 고양이 애니메이션 때문에 완전 일치는 요구하지 않는다.
    captured=1; break
  fi
  log "시도 $attempt: $(tail -1 "$WORK/check.err")"
  fit_window
done
[ -n "$captured" ] || { echo "캡처가 검증을 통과하지 못했습니다" >&2; exit 1; }

cp "$SHOT" "$OUT"
python3 "$DEMO/check_png.py" "$OUT" "$W" "$H"
herdr-app status | python3 -c 'import json,sys; s=json.load(sys.stdin); print("errors:", s.get("errors"))'
log "저장: $OUT"
