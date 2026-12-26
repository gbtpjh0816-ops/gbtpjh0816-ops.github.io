#!/usr/bin/env bash
# Cloudflare Workers Builds 의 빌드 명령: 저장소에서 화면·자료 파일만 골라 배포용 사본(_site)을 만든다.
# 빼는 것: 자동 갱신·관리용 폴더, 파이썬 파일, 25MiB 넘는 영상(video/*.mp4 는 Worker 가 R2에서 내줌)
set -euo pipefail
rm -rf _site && mkdir -p _site
git ls-files -z \
  | grep -zvE '^(\.github|scripts|tools|android|workers|site-worker|deploy|node_modules)/|^(wrangler\.jsonc|package(-lock)?\.json|\.gitignore|\.env\.example|OVERHAUL_REPORT\.md)$|\.pyc?$|(^|/)__pycache__/|^video/.*\.mp4$' \
  | tar --null -T - -cf - | tar -xf - -C _site
echo "배포용 사본: $(find _site -type f | wc -l)개 파일, $(du -sh _site | cut -f1)"
big=$(find _site -type f -size +25M)
if [ -n "$big" ]; then echo "25MiB 넘는 파일(정적 자산 불가):"; echo "$big"; exit 1; fi
