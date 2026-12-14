#!/usr/bin/env bash
# 썸네일에 영향을 주는 입력만 해시해 한 줄(sha256)로 출력한다.
#   대상: layouts/ themes/ keys.json mods/ (git 추적 파일), scripts/thumbnail/ , docs/thumbnail/ (작업 트리 파일)
#   제외: docs/thumbnail/SOURCE_HASH 자신, 생성물(hero_*.png), 파이썬 캐시
# 정렬된 "파일 내용 sha256  경로" 목록을 다시 sha256 으로 접으므로, 같은 입력이면 어디서 돌려도 같은 값이다.
set -euo pipefail
export LC_ALL=C

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO"

if command -v sha256sum >/dev/null; then SHA=(sha256sum); else SHA=(shasum -a 256); fi

list_files() {
  git ls-files -z -- layouts themes keys.json mods
  find scripts/thumbnail docs/thumbnail -type f \
    ! -path 'docs/thumbnail/SOURCE_HASH' ! -name 'hero_*.png' \
    ! -path '*/__pycache__/*' ! -name '*.pyc' -print0
}

list_files | sort -z -u | while IFS= read -r -d '' f; do
  [ -f "$f" ] || continue   # 삭제 예정 등으로 작업 트리에 없는 파일은 건너뛴다
  printf '%s  %s\n' "$("${SHA[@]}" <"$f" | cut -d' ' -f1)" "$f"
done | "${SHA[@]}" | cut -d' ' -f1
