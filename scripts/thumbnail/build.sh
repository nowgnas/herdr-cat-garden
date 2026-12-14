#!/usr/bin/env bash
# 갤러리 썸네일(preview.png) 빌드: 실제 Herdr 화면을 dark/light 로 캡처 → 합성 → preview.png 교체 → SOURCE_HASH 기록.
#
# 사용법: scripts/thumbnail/build.sh [--out-dir 작업경로]
#   산출물은 작업경로/herdr-thumbnail-build/ 아래에만 만들고 지운다.
#   작업경로 기본값: ${HERDR_THUMB_WORK:-${TMPDIR:-/tmp}/herdr-thumbnail-work}  (레포 밖)
# 실패하면 preview.png 와 SOURCE_HASH 를 건드리지 않는다(임시 파일에 만든 뒤 마지막에 교체).
# 필요한 도구는 capture-hero.sh 상단 주석 참고(herdr-app, hc, Xvfb, xdotool 등) + google-chrome, node.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
WORK="${HERDR_THUMB_WORK:-${TMPDIR:-/tmp}/herdr-thumbnail-work}"
while [ $# -gt 0 ]; do
  case "$1" in
    --out-dir) WORK="${2:?--out-dir 값이 필요합니다}"; shift 2 ;;
    -h|--help) sed -n '2,9p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "알 수 없는 인자: $1" >&2; exit 2 ;;
  esac
done
# 심볼릭 링크와 ..  을 모두 푼 실제 경로로 정규화한 뒤 레포와 겹치는지 본다(문자열 접두사 비교는 우회된다).
REPO="$(realpath -m "$REPO")"
WORK="$(realpath -m "$WORK")"
case "$WORK" in "$REPO"|"$REPO"/*) echo "작업 경로는 레포 밖이어야 합니다: $WORK" >&2; exit 2 ;; esac
case "$REPO" in "$WORK"/*) echo "작업 경로가 레포를 포함하면 안 됩니다: $WORK" >&2; exit 2 ;; esac

log() { printf '[build %s] %s\n' "$(date +%T)" "$*"; }

# 빌드 전체 잠금: 산출물을 지우기 전에, 레포 밖 작업경로의 부모에 있는 lock 으로 동시 빌드를 막는다.
# capture-hero.sh 는 다른 파일(/tmp/herdr-gallery-demo.lock, fd 9)을 쓰므로 서로 교착되지 않는다.
# 잠금 fd(8)는 자식 프로세스(캡처가 띄우는 Xvfb·앱 등)가 상속해 빌드 종료 후에도 잠금을 쥐지 않도록 아래에서 8>&- 로 닫아 호출한다.
BUILD_LOCK="$WORK.lock"
BUILD_LOCK_KIND=""
mkdir -p "$(dirname "$WORK")"
if [ -L "$BUILD_LOCK" ]; then echo "빌드 잠금 파일이 심볼릭 링크입니다: $BUILD_LOCK" >&2; exit 1; fi
if command -v flock >/dev/null; then
  exec 8>>"$BUILD_LOCK"
  flock -n 8 || { echo "다른 빌드가 실행 중입니다($BUILD_LOCK 잠금 사용 중). 아무것도 지우지 않고 종료합니다." >&2; exit 1; }
  BUILD_LOCK_KIND=flock
else
  # flock 이 없으면 mkdir 의 원자성을 쓴다. 비정상 종료로 남은 잠금은 사람이 지워야 한다.
  mkdir "$BUILD_LOCK.d" 2>/dev/null || { echo "다른 빌드가 실행 중이거나 이전 잠금이 남았습니다($BUILD_LOCK.d). 아무것도 지우지 않고 종료합니다." >&2; exit 1; }
  BUILD_LOCK_KIND=mkdir
fi
release_build_lock() { [ "$BUILD_LOCK_KIND" = mkdir ] && rmdir "$BUILD_LOCK.d" 2>/dev/null || true; }
trap release_build_lock EXIT

# 사용자가 준 경로 자체는 지우지 않는다. 그 안의 전용 하위 디렉터리만 비우고 다시 만든다.
OUT="$WORK/herdr-thumbnail-build"
mkdir -p "$WORK"
rm -rf "$OUT"
mkdir -p "$OUT"

# 소스 해시는 빌드 시작 시점의 입력으로 계산한다(빌드 중 파일이 바뀌어도 결과와 해시가 어긋나지 않게).
HASH="$("$HERE/source-hash.sh")"

log "dark 화면 캡처"
"$HERE/capture-hero.sh" --theme dark --out "$OUT/hero_en.png" 8>&-
log "light 화면 캡처"
"$HERE/capture-hero.sh" --theme light --out "$OUT/hero_light.png" 8>&-

log "합성"
node "$HERE/render-preview.mjs" --hero "$OUT/hero_en.png" --light "$OUT/hero_light.png" --out "$OUT/preview.png" 8>&-

# 여기까지 성공했을 때만 레포 파일을 교체한다. 같은 디렉터리의 임시 파일을 만든 뒤 mv 해서 원자적으로 바꾼다.
TMP_PREVIEW="$(mktemp "$REPO/.preview.XXXXXX")"
TMP_HASH="$(mktemp "$REPO/docs/thumbnail/.SOURCE_HASH.XXXXXX")"
trap 'rm -f "$TMP_PREVIEW" "$TMP_HASH"; release_build_lock' EXIT
cp "$OUT/preview.png" "$TMP_PREVIEW"
printf '%s\n' "$HASH" >"$TMP_HASH"
chmod 644 "$TMP_PREVIEW" "$TMP_HASH"
mv -f "$TMP_PREVIEW" "$REPO/preview.png"
mv -f "$TMP_HASH" "$REPO/docs/thumbnail/SOURCE_HASH"
log "완료: preview.png 갱신, SOURCE_HASH=$HASH"
