#!/usr/bin/env bash
# 자동 갱신으로 바뀐 자료를 main 에 올린다. 그사이 다른 작업이 main 을 바꿔도 충돌 없이 올라가게,
# 이번에 바뀐 파일만 따로 두었다가 최신 main 위에 다시 얹어 올린다(같은 파일은 이번에 받은 새 자료가 이긴다).
# 쓰는 법: bash scripts/push_data.sh "커밋 메시지" 경로1 경로2 ...
set -u
msg="$1"; shift
# 큰 자료(data/rtms·data/mv·data/raw)는 GitHub이 아니라 Cloudflare R2에 올린다(scripts/r2.sh). 나머지만 main 에 올린다.
r2=(); rest=()
for p in "$@"; do
  case "${p#./}" in
    data/rtms|data/rtms/*|data/mv|data/mv/*|data/raw|data/raw/*) r2+=("$p") ;;
    *) rest+=("$p") ;;
  esac
done
if [ ${#r2[@]} -gt 0 ]; then
  bash "$(dirname "$0")/r2.sh" push "${r2[@]}" || { echo "R2에 올리지 못함"; exit 1; }
fi
if [ ${#rest[@]} -eq 0 ]; then echo "GitHub에 올릴 자료 없음"; exit 0; fi
set -- "${rest[@]}"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
keep=$(mktemp -d)
# 없는 경로가 하나 섞여도 나머지는 올라가게 한 경로씩 더한다
addall() { for p in "$@"; do if [ -e "$p" ] || git ls-files --error-unmatch -- "$p" >/dev/null 2>&1; then git add -A -- "$p"; fi; done; }
addall "$@"
git diff --cached --name-only --diff-filter=ACMR -- "$@" > "$keep/list"
git diff --cached --name-only --diff-filter=D -- "$@" > "$keep/gone"
if [ ! -s "$keep/list" ] && [ ! -s "$keep/gone" ]; then echo "변경 없음"; exit 0; fi
while read -r f; do mkdir -p "$keep/files/$(dirname "$f")"; cp "$f" "$keep/files/$f"; done < "$keep/list"
for i in 1 2 3 4 5; do
  git fetch -q origin main
  git reset -q --hard origin/main
  [ -d "$keep/files" ] && cp -r "$keep/files/." .
  [ -s "$keep/gone" ] && xargs -d '\n' -r git rm -q --ignore-unmatch -- < "$keep/gone"
  addall "$@"
  if git diff --cached --quiet; then echo "main 에 이미 같은 자료가 있음"; exit 0; fi
  git commit -q -m "$msg"
  if git push -q origin HEAD:main; then echo "올림: $(wc -l < "$keep/list")개 파일"; exit 0; fi
  sleep $((i * 7))
done
echo "올리지 못함"; exit 1
