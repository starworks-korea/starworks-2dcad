#!/bin/sh
# 원본의 새 배포판을 upstream 가지에 넣고 main 에 병합합니다. 밀어 올리기(push)는 하지 않습니다.
# 출력 마지막 줄: UPTODATE | MERGED <태그> | CONFLICT <태그> (종료 코드 2)
set -eu
cd "$(dirname "$0")/.."
SRC=https://github.com/HakanSeven12/OpenCADStudio
now=$(cat starworks/UPSTREAM)
tag=${1:-$(git ls-remote --tags --refs "$SRC" | sed 's#.*refs/tags/##' | grep -E '^v20[0-9]{2}\.[0-9]+(\.[0-9]+)?$' | sort -V | tail -1)}
test -n "$tag"
if [ "$tag" = "$now" ] || [ "$(printf '%s\n%s\n' "$tag" "$now" | sort -V | tail -1)" = "$now" ]; then echo UPTODATE; exit 0; fi
tmp=$(mktemp -d); trap 'git worktree remove --force "$tmp/up" 2>/dev/null || true; rm -rf "$tmp"' EXIT
git clone -q --depth 1 --branch "$tag" "$SRC" "$tmp/src"
sha=$(git -C "$tmp/src" rev-parse HEAD)
git show-ref -q --verify refs/heads/upstream || git branch upstream origin/upstream
git worktree add -q "$tmp/up" upstream
find "$tmp/up" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
git -C "$tmp/src" archive HEAD | tar x -C "$tmp/up"
rm -rf "$tmp/up/.github"
git -C "$tmp/up" add -A -f
git -C "$tmp/up" commit -qm "Open CAD Studio $tag 원본 ($sha, .github 제외)"
git merge -q --no-commit --no-ff upstream || true
# 우리가 통째로 바꾼 파일은 늘 우리 것을 둡니다. 원본 설명서는 docs/README-upstream.md 로 옮깁니다.
for f in README.md web/videos.json web/discussions.json; do git checkout -q HEAD -- "$f"; done
git show upstream:README.md > docs/README-upstream.md
git add docs/README-upstream.md
if [ -n "$(git diff --name-only --diff-filter=U)" ]; then
  git diff --name-only --diff-filter=U
  echo "CONFLICT $tag"; exit 2
fi
echo "$tag" > starworks/UPSTREAM
git add starworks/UPSTREAM
git commit -qm "원본 $tag 병합"
echo "MERGED $tag"
