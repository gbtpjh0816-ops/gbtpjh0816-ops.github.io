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

## 2. 달밤 스튜디오 홈페이지 dalbamstudio.com — Cloudflare 에 직접 적용

이 저장소 밖의 사이트라 여기서 고칠 수 없다. Cloudflare(Pages 또는 Workers 정적 자산)에서 아래 네 단계를 한다.

### 한 번에 적용(권장): `cloudflare-apply.sh`
Cloudflare API 토큰(해당 존: Zone 읽기·Zone 설정 편집·영역 WAF 편집·Transform Rules 편집·Zone Snippets 편집·Bot Management 편집)만 있으면
아래 (1)~(3)을 API 로 한 번에 적용한다. 배포 폴더를 건드리지 않고 Cloudflare 가 응답을 바꿔 준다(WAF 차단, 헤더 변환 규칙, Snippet 으로 스크립트 삽입·robots.txt 보강).
```
CLOUDFLARE_API_TOKEN=… bash tools/anti-mirror/cloudflare-apply.sh dalbamstudio.com
```
여러 번 실행해도 안전하다(이미 있는 규칙은 건너뜀). Snippets 를 못 쓰는 요금제면 그 단계만 실패로 표시되니 (1)의 파일을 직접 넣는다.

### 수동 적용

### (1) 배포 폴더에 파일 세 개 넣기 — 사이트 루트(index.html 이 있는 곳)
| 넣을 파일 | 이 폴더의 원본 | 하는 일 |
|---|---|---|
| `dalbamstudio-guard.js` | `dalbamstudio-guard.js` | 다른 주소·file: 로 열린 복사본을 원래 사이트로 보내고, iframe 끼워 넣기를 막음 |
| `robots.txt` | `dalbamstudio-robots.txt` | HTTrack·Wget·archive.org 등 통째 내려받기 도구 차단(기존 robots.txt 가 있으면 차단 묶음만 덧붙임) |
| `_headers` | `dalbamstudio-_headers` | X-Frame-Options·frame-ancestors·noarchive 등 서버 헤더(Pages 와 Workers 정적 자산 모두 읽음) |

그리고 **모든 HTML 화면** `<head>` 맨 앞에 한 줄을 넣는다(`/ko/` 같은 하위 화면도 포함, 절대 경로로):
```html
<script src="/dalbamstudio-guard.js"></script>
```
미리보기 주소(`*.pages.dev`)에서도 열어 보려면 `dalbamstudio-guard.js` 의 `HOSTS` 에 그 주소를 넣는다(예: `"dalbamstudio.pages.dev"`).
Git 연동 배포면 저장소에 커밋해 푸시, 직접 업로드(Direct Upload)면 폴더째 다시 올린다.

### (2) WAF 규칙 — 정적 파일(그림·CSS)까지 서버에서 차단
Cloudflare 대시보드 → dalbamstudio.com → 보안(Security) → WAF → 사용자 지정 규칙(Custom rules) → 규칙 만들기
- 이름: `미러링 도구 차단`
- 식(Expression) 편집에 붙여 넣기:
```
(http.user_agent contains "HTTrack") or (http.user_agent contains "WebCopier") or (http.user_agent contains "WebZIP") or (http.user_agent contains "Offline Explorer") or (http.user_agent contains "Teleport") or (http.user_agent contains "SiteSucker") or (http.user_agent contains "WebReaper") or (http.user_agent contains "WebStripper") or (http.user_agent contains "Wget") or (http.user_agent contains "archive.org_bot") or (http.user_agent contains "ia_archiver") or (http.user_agent contains "CCBot")
```
- 동작(Action): 차단(Block) → 배포. 무료 플랜도 사용자 지정 규칙 5개까지 된다.

### (3) 봇 대응 켜기
보안 → 봇(Bots) → **Bot Fight Mode** 켜기(무료). 위장한 자동 수집기의 통째 내려받기를 느리게 만든다.
보안 → 설정에서 **Browser Integrity Check** 도 켠다(User-Agent 가 비정상인 요청 차단).

### (4) 핫링크 방지(선택)
Scrape Shield → **Hotlink Protection** 켜기: 다른 사이트가 달밤 스튜디오 그림을 직접 끌어다 쓰지 못한다.
(카카오톡·인스타그램 공유 미리보기 그림도 막힐 수 있으니, 공유 미리보기를 쓰면 끄거나 og:image 만 예외 폴더에 둔다.)

### 적용 확인
```
curl -I -A "HTTrack 3.0" https://dalbamstudio.com/ko/   # 403 이어야 함
curl -I https://dalbamstudio.com/ko/                     # X-Frame-Options: DENY, X-Robots-Tag: noarchive 보여야 함
```
브라우저에서 dalbamstudio.com 이 평소처럼 열리는지도 확인한다.

## 한계
- 일반 브라우저로 위장한 내려받기는 막지 못한다. 그래도 복사본을 열면 원래 사이트로 이동하므로 미러 사이트로서는 쓸모가 없다.
- 오른쪽 클릭·드래그 금지 같은 조치는 복제를 막지 못하고 이용자만 불편하게 하므로 넣지 않았다.
- archive.org(웨이백 머신) 보관을 다시 허용하려면 `robots.txt` 와 Worker 의 `archive.org_bot`·`ia_archiver` 를 빼면 된다.
