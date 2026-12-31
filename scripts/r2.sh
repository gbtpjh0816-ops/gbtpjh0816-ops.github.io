#!/usr/bin/env bash
# 큰 자료(data/rtms·data/mv·data/raw)를 Cloudflare R2 저장소(gbstatistics-data)와 주고받는다.
# 이 세 폴더는 GitHub 저장소에 두지 않는다(용량 한도). 화면은 자료 전달 Worker 주소에서 받는다(assets/data-origin.js).
#
# 쓰는 법
#   bash scripts/r2.sh pull rtms mv raw        R2 → 작업 폴더로 내려받기(자동 갱신 작업 시작 때)
#   bash scripts/r2.sh push 경로1 경로2 ...      작업 폴더 → R2로 올리기(바뀐 파일만, scripts/push_data.sh 가 부름)
#   bash scripts/r2.sh check rtms mv raw       작업 폴더와 R2가 같은지 대조
#
# 필요한 비밀값(GitHub 저장소 Settings → Secrets → Actions): R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
# (Cloudflare R2 → API 토큰, 권한: 이 저장소 한 곳의 객체 읽기·쓰기)
set -euo pipefail

ACCOUNT_ID="${R2_ACCOUNT_ID:-9f7b09279b5c7e311d1e91123a7d59db}"
BUCKET="${R2_BUCKET:-gbstatistics-data}"
: "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID 비밀값이 없습니다}"
: "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY 비밀값이 없습니다}"
# 붙여 넣을 때 섞인 공백·줄바꿈을 지운다.
R2_ACCESS_KEY_ID="$(printf %s "$R2_ACCESS_KEY_ID" | tr -d '[:space:]')"
R2_SECRET_ACCESS_KEY="$(printf %s "$R2_SECRET_ACCESS_KEY" | tr -d '[:space:]')"
# Cloudflare 토큰 값(cfat_… 등)을 넣은 경우: S3 비밀 키는 토큰 값의 SHA-256 이므로 바꿔서 쓴다.
if ! [[ "$R2_SECRET_ACCESS_KEY" =~ ^[0-9a-f]{64}$ ]]; then
  R2_SECRET_ACCESS_KEY="$(printf %s "$R2_SECRET_ACCESS_KEY" | sha256sum | cut -d' ' -f1)"
  echo "참고: 비밀 키가 64자리 형식이 아니어서 토큰 값으로 보고 변환했습니다."
fi
# 값은 찍지 않고 형식만 확인한다.
echo "열쇠 형식 확인: ID ${#R2_ACCESS_KEY_ID}자$([[ "$R2_ACCESS_KEY_ID" =~ ^[0-9a-f]{32}$ ]] && echo '(정상)' || echo '(형식 다름)'), 비밀 키 ${#R2_SECRET_ACCESS_KEY}자"

if ! command -v rclone >/dev/null 2>&1; then
  (sudo apt-get update -qq && sudo apt-get install -y -qq rclone) >/dev/null
fi

export RCLONE_CONFIG_R2_TYPE=s3
export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export RCLONE_CONFIG_R2_ENDPOINT="https://${ACCOUNT_ID}.r2.cloudflarestorage.com"
export RCLONE_CONFIG_R2_ACL=private
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
OPT=(--fast-list --transfers 32 --checkers 32 --retries 5 --low-level-retries 10 --stats-one-line --stats 30s)

R2_ROOTS='^data/(rtms|mv|raw)(/|$)'
norm() { local p="${1#./}"; p="${p%/}"; case "$p" in rtms|mv|raw) p="data/$p";; esac; printf %s "$p"; }

cmd="${1:-}"; shift || true
case "$cmd" in
  pull)
    [ $# -gt 0 ] || set -- rtms mv raw
    for r in "$@"; do
      p=$(norm "$r"); [[ "$p" =~ $R2_ROOTS ]] || { echo "R2 대상 아님: $p"; exit 1; }
      mkdir -p "$p"
      rclone copy "r2:$BUCKET/$p" "$p" "${OPT[@]}"
      echo "R2에서 받음: $p ($(find "$p" -type f | wc -l)개 파일)"
      # 받은 직후 사본: 새 자료가 크게 줄었을 때 되돌리는 안전장치(scripts/guard_raw.py)가 비교에 쓴다.
      base="${R2_BASE:-${RUNNER_TEMP:-/tmp}/r2base}"
      mkdir -p "$base/$(dirname "$p")" && rm -rf "${base:?}/$p" && cp -r "$p" "$base/$p"
    done
    ;;
  push)
    n=0
    for r in "$@"; do
      p=$(norm "$r"); [[ "$p" =~ $R2_ROOTS ]] || { echo "R2 대상 아님(건너뜀): $p"; continue; }
      if [ -d "$p" ]; then
        rclone copy "$p" "r2:$BUCKET/$p" --checksum "${OPT[@]}"
      elif [ -f "$p" ]; then
        rclone copyto "$p" "r2:$BUCKET/$p" --checksum "${OPT[@]}"
      else
        # 와일드카드(예: data/rtms/auction*.json)는 셸이 풀어 주므로 여기 오는 것은 없는 경로뿐이다.
        echo "없는 경로(건너뜀): $p"; continue
      fi
      n=$((n + 1))
    done
    echo "R2에 올림: 경로 ${n}개"
    ;;
  check)
    [ $# -gt 0 ] || set -- rtms mv raw
    for r in "$@"; do
      p=$(norm "$r")
      rclone check "$p" "r2:$BUCKET/$p" --one-way --fast-list --checkers 32
    done
    ;;
  *)
    echo "쓰는 법: bash scripts/r2.sh pull|push|check 경로..." >&2; exit 2
    ;;
esac
