#!/usr/bin/env bash
# 갤러리 썸네일(preview.png) 빌드: 실제 Herdr 화면을 dark/light 로 캡처 → 합성 → preview.png 교체 → SOURCE_HASH 기록.
#
# 사용법: scripts/thumbnail/build.sh [--out-dir 작업경로]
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
    -h|--help) sed -n '2,8p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "알 수 없는 인자: $1" >&2; exit 2 ;;
  esac
done
case "$WORK" in /*) ;; *) WORK="$PWD/$WORK" ;; esac
case "$WORK" in "$REPO"|"$REPO"/*) echo "작업 경로는 레포 밖이어야 합니다: $WORK" >&2; exit 2 ;; esac

log() { printf '[build %s] %s\n' "$(date +%T)" "$*"; }

mkdir -p "$WORK"
rm -f "$WORK/hero_en.png" "$WORK/hero_light.png" "$WORK/preview.png"

# 소스 해시는 빌드 시작 시점의 입력으로 계산한다(빌드 중 파일이 바뀌어도 결과와 해시가 어긋나지 않게).
HASH="$("$HERE/source-hash.sh")"

log "dark 화면 캡처"
"$HERE/capture-hero.sh" --theme dark --out "$WORK/hero_en.png"
log "light 화면 캡처"
"$HERE/capture-hero.sh" --theme light --out "$WORK/hero_light.png"

log "합성"
node "$HERE/render-preview.mjs" --hero "$WORK/hero_en.png" --light "$WORK/hero_light.png" --out "$WORK/preview.png"

# 여기까지 성공했을 때만 레포 파일을 교체한다. 같은 디렉터리의 임시 파일을 만든 뒤 mv 해서 원자적으로 바꾼다.
TMP_PREVIEW="$(mktemp "$REPO/.preview.XXXXXX")"
TMP_HASH="$(mktemp "$REPO/docs/thumbnail/.SOURCE_HASH.XXXXXX")"
trap 'rm -f "$TMP_PREVIEW" "$TMP_HASH"' EXIT
cp "$WORK/preview.png" "$TMP_PREVIEW"
printf '%s\n' "$HASH" >"$TMP_HASH"
chmod 644 "$TMP_PREVIEW" "$TMP_HASH"
mv -f "$TMP_PREVIEW" "$REPO/preview.png"
mv -f "$TMP_HASH" "$REPO/docs/thumbnail/SOURCE_HASH"
log "완료: preview.png 갱신, SOURCE_HASH=$HASH"
