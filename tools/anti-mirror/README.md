# 미러링(무단 복제 사이트) 방지 — 적용 안내

"미러링"은 ① 사이트를 통째로 내려받아 다른 도메인에 올리는 것, ② 중간 서버가 원본을 받아다 자기 주소로 내주는 프록시 미러,
③ 다른 사이트가 `<iframe>` 으로 끼워 넣는 것, ④ 검색 엔진·보관 사이트의 저장 사본을 말한다. 정적 사이트는 내려받기 자체를
완전히 막을 수는 없으므로, **복사본이 쓸모없게 만드는 것**(원래 주소로 되돌려 보내기)과 **도구·수집기 차단**을 함께 쓴다.

## 1. 개인 홈페이지 gbstatistics.kr — 이 저장소에 적용됨

| 층 | 파일 | 내용 |
|---|---|---|
| 화면 | `assets/gb-core.js` | `GB.HOSTS` 에 없는 주소나 `file:` 로 열리면 내용을 숨기고 `https://gbstatistics.kr` 같은 경로로 이동(기존 iframe 차단과 함께) |
| 화면 | 모든 `*.html` | `<meta name="robots" … noarchive>` — 검색 엔진 저장 사본 금지. `profile/index.html` 에 `gb-core.js` 추가 |
| 서버 | `site-worker/index.js`, `wrangler.jsonc` | HTTrack·Wget·archive.org 등 미러링 도구 User-Agent 는 403. 첫 화면(`/`)과 폴더 화면(`/about/` 등)도 Worker 가 먼저 받도록 `run_worker_first` 확장 |
| 서버 | `_headers` | `X-Robots-Tag: noarchive` 추가(`X-Frame-Options: DENY`·`frame-ancestors 'none'` 은 이미 있음) |
| 크롤러 | `robots.txt` | 같은 도구 목록 `Disallow: /` |

허용 주소: gbstatistics.kr · www · GitHub 백업(gbtpjh0816-ops.github.io) · Cloudflare Pages 미러(*.gbstatistics.pages.dev) · workers.dev · localhost/127.0.0.1.
새 미리보기 주소가 생기면 `GB.HOSTS` 에 넣는다. 로컬에서 파일을 두 번 눌러(`file:`) 열면 운영 사이트로 이동하므로 `localhost` 서버로 연다.

## 2. 달밤 스튜디오 홈페이지 dalbamstudio.com — 직접 적용 필요

이 저장소 밖의 사이트라 여기서 고칠 수 없다. 두 파일을 그 사이트에 넣는다.

1. `dalbamstudio-guard.js` — 모든 화면 `<head>` 맨 앞에 `<script src="/dalbamstudio-guard.js"></script>` (또는 내용을 인라인 `<script>` 로).
   허용 주소가 더 있으면(미리보기·스테이징) 파일 안 `HOSTS` 에 추가.
2. `dalbamstudio-robots.txt` — 사이트 루트의 `robots.txt` 로(기존 파일이 있으면 차단 묶음만 덧붙임).
3. 서버 헤더를 넣을 수 있는 호스팅이면 추가: `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Robots-Tag: noarchive`.
   - Cloudflare Pages/Workers: 루트에 `_headers` 파일(이 저장소의 `_headers` 참고).
   - Netlify: `_headers` 동일. Vercel: `vercel.json` 의 `headers`. GitHub Pages: 헤더 불가 → 1번 스크립트와 `<meta name="robots" content="noarchive">` 로 대신.
   - Wix·아임웹 등 빌더: 설정의 "사용자 정의 코드(head)" 에 1번 스크립트를 붙여 넣고, SEO 설정에서 robots.txt 편집.
4. Cloudflare 를 쓰면 대시보드 보안 → WAF 사용자 규칙에 `http.user_agent contains "HTTrack"` 등으로 같은 목록을 차단하면 정적 파일까지 막힌다.

## 한계
- 일반 브라우저로 위장한 내려받기는 막지 못한다. 그래도 복사본을 열면 원래 사이트로 이동하므로 미러 사이트로서는 쓸모가 없다.
- 오른쪽 클릭·드래그 금지 같은 조치는 복제를 막지 못하고 이용자만 불편하게 하므로 넣지 않았다.
- archive.org(웨이백 머신) 보관을 다시 허용하려면 `robots.txt` 와 Worker 의 `archive.org_bot`·`ia_archiver` 를 빼면 된다.
