#!/usr/bin/env bash
# dalbamstudio.com 미러링 방지 설정을 Cloudflare API 로 한 번에 적용한다(여러 번 실행해도 안전: 있는 것은 건너뜀).
#   사용: CLOUDFLARE_API_TOKEN=… bash tools/anti-mirror/cloudflare-apply.sh [도메인]   (기본 도메인 dalbamstudio.com)
#   토큰 권한(해당 존): Zone 읽기, Zone 설정 편집, 영역 WAF 편집, Transform Rules 편집, Zone Snippets 편집, Bot Management 편집
# 하는 일
#   1) WAF 사용자 지정 규칙: HTTrack·Wget·archive.org 등 미러링 도구 User-Agent 차단
#   2) 응답 헤더 변환 규칙: X-Frame-Options DENY, X-Robots-Tag noarchive, nosniff, Referrer-Policy
#   3) 브라우저 무결성 검사 켜기, Bot Fight Mode 켜기
#   4) Snippet: 모든 HTML <head> 맨 앞에 /dalbamstudio-guard.js 삽입, /dalbamstudio-guard.js 와 /robots.txt 차단 묶음 내주기
set -uo pipefail
DOMAIN="${1:-dalbamstudio.com}"
API=https://api.cloudflare.com/client/v4
TOKEN="${CLOUDFLARE_API_TOKEN:-proxy-injected}"
HERE="$(cd "$(dirname "$0")" && pwd)"
cf() { curl -sS -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" "$@"; }
ok() { python3 -c 'import sys,json; d=json.load(sys.stdin); print("1" if d.get("success") else "0:"+json.dumps(d.get("errors"),ensure_ascii=False))'; }
j() { python3 -c "import sys,json; d=json.load(sys.stdin); $1"; }
RESULT=()
note() { RESULT+=("$1"); echo "• $1"; }

ZONE=$(cf "$API/zones?name=$DOMAIN&status=active" | j 'r=d.get("result") or []; print(r[0]["id"] if r else "")')
[ -n "$ZONE" ] || { echo "존을 찾지 못함: $DOMAIN (토큰 권한 또는 도메인 확인)"; cf "$API/zones?name=$DOMAIN" | head -c 600; echo; exit 1; }
echo "존: $DOMAIN ($ZONE)"

UA_EXPR='(http.user_agent contains "HTTrack") or (http.user_agent contains "WebCopier") or (http.user_agent contains "WebZIP") or (http.user_agent contains "Offline Explorer") or (http.user_agent contains "Teleport") or (http.user_agent contains "SiteSucker") or (http.user_agent contains "WebReaper") or (http.user_agent contains "WebStripper") or (http.user_agent contains "Wget") or (http.user_agent contains "archive.org_bot") or (http.user_agent contains "ia_archiver") or (http.user_agent contains "CCBot")'

# 같은 설명의 규칙이 이미 있으면 건너뛰고, 없으면 해당 단계(phase) 진입점 규칙집에 넣는다.
add_rule() { # $1 phase, $2 description, $3 rule json
  local phase="$1" desc="$2" rule="$3" ep rs
  ep=$(cf "$API/zones/$ZONE/rulesets/phases/$phase/entrypoint")
  if [ "$(echo "$ep" | j 'print("1" if d.get("success") else "0")')" = "1" ]; then
    if [ "$(echo "$ep" | j "print('1' if any(r.get('description')=='$desc' for r in d['result'].get('rules',[])) else '0')")" = "1" ]; then note "$desc: 이미 있음"; return; fi
    rs=$(echo "$ep" | j 'print(d["result"]["id"])')
    r=$(cf -X POST "$API/zones/$ZONE/rulesets/$rs/rules" --data "$rule")
  else
    r=$(cf -X POST "$API/zones/$ZONE/rulesets" --data "{\"name\":\"$desc\",\"kind\":\"zone\",\"phase\":\"$phase\",\"rules\":[$rule]}")
  fi
  s=$(echo "$r" | ok); [ "$s" = "1" ] && note "$desc: 적용" || note "$desc: 실패 $s"
}

add_rule http_request_firewall_custom "미러링 도구 차단" \
  "$(python3 -c 'import json,sys; print(json.dumps({"action":"block","description":"미러링 도구 차단","enabled":True,"expression":sys.argv[1]},ensure_ascii=False))' "$UA_EXPR")"

add_rule http_response_headers_transform "미러링 방지 보안 헤더" \
  '{"action":"rewrite","description":"미러링 방지 보안 헤더","enabled":true,"expression":"true","action_parameters":{"headers":{"X-Frame-Options":{"operation":"set","value":"DENY"},"X-Robots-Tag":{"operation":"set","value":"noarchive"},"X-Content-Type-Options":{"operation":"set","value":"nosniff"},"Referrer-Policy":{"operation":"set","value":"strict-origin-when-cross-origin"}}}}'

s=$(cf -X PATCH "$API/zones/$ZONE/settings/browser_check" --data '{"value":"on"}' | ok); [ "$s" = "1" ] && note "브라우저 무결성 검사: 켬" || note "브라우저 무결성 검사: 실패 $s"
s=$(cf -X PUT "$API/zones/$ZONE/bot_management" --data '{"fight_mode":true}' | ok); [ "$s" = "1" ] && note "Bot Fight Mode: 켬" || note "Bot Fight Mode: 실패 $s (대시보드 보안→봇에서 직접 켜기)"

# Snippet: 화면에 스크립트 삽입 + guard.js·robots.txt 내주기
SNIP=/tmp/anti_mirror_snippet.js
GUARD_B64=$(base64 -w0 "$HERE/dalbamstudio-guard.js")
cat > "$SNIP" <<JS
// dalbamstudio.com 미러링 방지 Snippet (tools/anti-mirror/cloudflare-apply.sh 가 올림)
const GUARD = atob("$GUARD_B64");
const ROBOTS_BLOCK = "\\n# 통째 내려받기 도구·보관 수집기 차단(미러링 방지)\\nUser-agent: HTTrack\\nUser-agent: WebCopier\\nUser-agent: WebZIP\\nUser-agent: Offline Explorer\\nUser-agent: Teleport\\nUser-agent: TeleportPro\\nUser-agent: SiteSucker\\nUser-agent: WebReaper\\nUser-agent: WebStripper\\nUser-agent: Wget\\nUser-agent: archive.org_bot\\nUser-agent: ia_archiver\\nUser-agent: CCBot\\nDisallow: /\\n";
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/dalbamstudio-guard.js") {
      return new Response(GUARD, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    const res = await fetch(request);
    if (url.pathname === "/robots.txt") {
      let body = res.ok ? await res.text() : "User-agent: *\\nAllow: /\\n";
      if (!/HTTrack/.test(body)) body += ROBOTS_BLOCK;
      return new Response(body, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    const ct = res.headers.get("Content-Type") || "";
    if (!ct.includes("text/html")) return res;
    return new HTMLRewriter().on("head", { element(e) { e.prepend('<script src="/dalbamstudio-guard.js"></script>', { html: true }); } }).transform(res);
  },
};
JS
r=$(curl -sS -X PUT -H "Authorization: Bearer $TOKEN" "$API/zones/$ZONE/snippets/anti_mirror" \
  -F "files=@$SNIP;filename=anti_mirror.js;type=application/javascript" -F 'metadata={"main_module":"anti_mirror.js"}')
s=$(echo "$r" | ok)
if [ "$s" = "1" ]; then
  note "Snippet anti_mirror: 올림"
  rules=$(cf "$API/zones/$ZONE/snippets/snippet_rules" | j 'import json; rs=[r for r in (d.get("result") or {}).get("rules", d.get("result") or []) if isinstance(r,dict) and r.get("snippet_name")!="anti_mirror"]; rs.append({"expression":"http.request.method eq \"GET\"","snippet_name":"anti_mirror","enabled":True,"description":"미러링 방지 스크립트 삽입"}); print(json.dumps({"rules":rs}))' 2>/dev/null || echo '{"rules":[{"expression":"http.request.method eq \"GET\"","snippet_name":"anti_mirror","enabled":true,"description":"미러링 방지 스크립트 삽입"}]}')
  s=$(cf -X PUT "$API/zones/$ZONE/snippets/snippet_rules" --data "$rules" | ok); [ "$s" = "1" ] && note "Snippet 규칙: 적용" || note "Snippet 규칙: 실패 $s"
else
  note "Snippet: 실패 $s (요금제에서 Snippets 를 못 쓰면 배포 폴더에 dalbamstudio-guard.js·robots.txt 를 직접 넣는다)"
fi

echo; echo "끝. 확인: curl -I -A 'HTTrack 3.0' https://$DOMAIN/ → 403 / curl -I https://$DOMAIN/ → X-Frame-Options: DENY"
