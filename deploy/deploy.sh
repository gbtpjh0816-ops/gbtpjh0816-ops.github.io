#!/usr/bin/env bash
# Cloudflare Workers Builds 의 배포 명령: R2 저장소 확인 → 사용 안내 영상(바뀐 것만) R2에 올리기 → Worker 배포
# 영상 올리기가 권한 문제로 실패해도 배포는 계속한다(Worker 가 GitHub 원본에서 영상을 받아 R2를 스스로 채움).
set -uo pipefail
BUCKET=gbstatistics-data
W="npx --yes wrangler@4"
$W r2 bucket create "$BUCKET" >/dev/null 2>&1 || true
for f in video/*.mp4; do
  [ -e "$f" ] || continue
  sum=$(sha256sum "$f" | cut -d' ' -f1)
  old=$($W r2 object get "$BUCKET/$f.sha256" --remote --pipe 2>/dev/null | tr -d '\r\n ' || true)
  if [ "$sum" = "$old" ]; then echo "영상 그대로: $f"; continue; fi
  if $W r2 object put "$BUCKET/$f" --file "$f" --content-type video/mp4 --remote >/dev/null 2>&1; then
    printf %s "$sum" > /tmp/sum && $W r2 object put "$BUCKET/$f.sha256" --file /tmp/sum --content-type text/plain --remote >/dev/null 2>&1
    echo "영상 올림: $f"
  else
    echo "영상 올리기 건너뜀(권한 확인 필요): $f"
  fi
done
set -e
$W deploy
