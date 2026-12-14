#!/usr/bin/env bash
# 썸네일에 영향을 주는 입력만 해시해 한 줄(sha256)로 출력한다.
#   대상(모두 git 추적 파일): layouts/ themes/ keys.json mods/ scripts/thumbnail/ docs/thumbnail/
#                            .github/workflows/gallery-thumbnail.yml
#   제외: docs/thumbnail/SOURCE_HASH 자신, 생성물(hero*.png), 파이썬 캐시
#   해시에는 경로·내용·실행 비트(모드)가 들어간다.
# 정렬된 "모드 내용sha256  경로" 목록을 다시 sha256 으로 접으므로, 같은 입력이면 어디서 돌려도 같은 값이다.
# 추적 파일 기준이므로 새 파일은 git add 한 뒤 계산해야 CI 와 값이 같다. 미추적 파일이 있으면 stderr 로 경고한다.
set -euo pipefail
export LC_ALL=C

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO"

if command -v sha256sum >/dev/null; then SHA=(sha256sum); else SHA=(shasum -a 256); fi

INPUTS=(layouts themes keys.json mods scripts/thumbnail docs/thumbnail .github/workflows/gallery-thumbnail.yml)

# 해시에서 뺄 경로(생성물·캐시). 추적 목록과 미추적 경고에 같은 규칙을 쓴다.
is_excluded() {
  case "$1" in
    docs/thumbnail/SOURCE_HASH | docs/thumbnail/hero*.png | */__pycache__/* | *.pyc) return 0 ;;
    *) return 1 ;;
  esac
}

# 추적되지 않은(ignore 도 아닌) 입력 파일은 해시에 들어가지 않는다. 놓치지 않도록 알린다.
warned=""
while IFS= read -r -d '' f; do
  is_excluded "$f" && continue
  if [ -z "$warned" ]; then
    echo "source-hash: 경고 - 추적되지 않은 입력 파일은 해시에 포함되지 않습니다(git add 필요):" >&2
    warned=1
  fi
  printf '  %s\n' "$f" >&2
done < <(git ls-files -z --others --exclude-standard -- "${INPUTS[@]}")

list_files() {
  local f
  while IFS= read -r -d '' f; do
    is_excluded "$f" || printf '%s\0' "$f"
  done < <(git ls-files -z -- "${INPUTS[@]}")
}

list_files | sort -z -u | while IFS= read -r -d '' f; do
  [ -f "$f" ] || continue   # 삭제 예정 등으로 작업 트리에 없는 파일은 건너뛴다
  if [ -x "$f" ]; then mode=755; else mode=644; fi
  printf '%s %s  %s\n' "$mode" "$("${SHA[@]}" <"$f" | cut -d' ' -f1)" "$f"
done | "${SHA[@]}" | cut -d' ' -f1
