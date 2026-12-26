# gbstatistics.kr 종합 개편 보고서 (v3.0)

- 작업 공간: 브랜치 `overhaul/v3-ultimate` (기준 `origin/main` 0bb9b738). 승인 전에는 사이트(main)에 반영되지 않음
- 작업일: 2026-12-06
- 실제 구조: 번들러 없는 정적 사이트(표준 자바스크립트 53개 파일, 화면 17개). `npm run build` 는 이 구조에 맞춘 점검 빌드(`scripts/build.mjs`)
- 보호 자산(25종 지표 수식, 한글·엑셀 보고서 엔진, 카카오맵 지도)은 계산·조판 로직을 바꾸지 않았고, 개편 뒤 전수 검증을 다시 돌려 같은 결과를 확인함(아래 1절)

---

## 1. Before vs After 정량 비교

| 항목 | 개편 전(main) | 개편 후 | 비고 |
|---|---|---|---|
| 배포 JS 전체 | 49개 · 3,294KB | 53개 · 3,369KB(+2.3%) | 공통 모듈 `gb-core.js` 등 추가, 외부 라이브러리 추가 0 |
| 메인 첫 화면에서 실행되는 JS | 2,267KB | **507KB(−78%)** | 지역분석·경제·부동산·산학연 등 11개 모듈은 그 화면을 열 때(나머지는 첫 화면 뒤 한가할 때) 불러옴 |
| 가장 큰 JS 파일 | explore.js 733KB | explore.js 735KB | 지연 로딩으로 첫 화면에서 빠짐 |
| 소스맵(.map) | 0 | 0 | 빌드·검증·CI 에서 강제 |
| 보안 정책(CSP) 적용 화면 | 5/16 | **16/16** | 특별관 11개 추가, 인라인 실행 스크립트 0 |
| Trusted Types(HTML 주입 정제) | 없음 | 메인 + 특별관 9개 = 10개 화면 | 카카오 지도 화면 4개(부동산 지도·입지·본사 위치·공장 지도)는 지도 SDK 호환 때문에 제외 |
| 끼워 넣기(iframe) 차단 | 없음 | `_headers`(Cloudflare) + 화면 자체 차단(GitHub Pages) | |
| HTML 주입 지점 전수 조사 | 없음 | 183곳 조사 · 자료 글자가 들어가는 21곳 이스케이프 추가 · 검토 대상 0 | `tools/check/xss_audit.mjs` |
| 자료 불러오기 | fetch 그대로 | 10초 제한·재시도 2회·중복 합치기·3단 저장·만료 자료 대체 | `GB.fetchWithCache` |
| 오류 대체 화면·오프라인 배너 | 없음 | 있음 | |
| 법적 고지 바닥글 | 메인만(다른 문구) | 모든 화면(지시서 문구 그대로) | |
| 한글·엑셀 파일 끝 줄 [출처·생성 일시·면책] | 없음 | 있음(엑셀 문서 속성 포함) | |
| 빠른 시작·빠른 이동(Ctrl+K)·지표 찾기 | 없음 | 있음 | |
| 링크 공유(주소 상태) | 일부 화면 | 모든 화면 '현재 분석 링크 복사' | |
| SEO | 정적 메타 | 화면별 동적 메타·JSON-LD(WebSite·WebApplication·Dataset)·사이트맵 16개 주소 | |
| CI 품질 게이트 | 없음 | `.github/workflows/ci-quality-gate.yml` | |

### 보호 자산 회귀 검증(개편 후 다시 돌린 전수 검증, 2026-12-06 16:20 기준 — 틀림 0)

| 검증 | 대상 | 결과 |
|---|---|---|
| 스마트 분석 보고서 문장·숫자 독립 재계산(verify.py) | 91,113건 | 불일치 0 |
| 수출·생산성·지역 분포 독립 재계산(verify2.py) | 31,586항목 | 불일치 0 |
| 원자료 ↔ 사이트 값(raw_vs_site.py) | 749,988칸 | 다름 0 |
| 지역 화면 요약 수치·분석지표 표(screen_check.py) | 59개 지역 | 다름 0 |
| 지역 핵심 지표 칸(tile_check.js) | 2,527칸 | 다름 0 |
| 업종·지역·기간 조합(combo_check.py) | 12,000개 + 견줄 지역 1,200개 | 틀림 0 |
| 묶음 업종 값(gsim·gverify) | 5,490묶음 | 불일치 0 |
| 검색어 해석(qsim.js) | 38,016개 | 실패 0 |
| 그래프 읽기 문장(verify_readings.py) | 8,740문장(재계산 대조 7,594) | 틀림 0 · 주의 0 |
| 한글·엑셀 내려받기(export_check.py) | 25건 | 문제 0 |
| 의사결정자용 요약(brief_check.py) | 8건 | 모두 A4 두 쪽, 문제 0 |
| 증시 화면 표(page_stock_check.py) | 한눈에 64칸 · 업종별 등락 60줄 | 다름 0 |
| 증시 자료 전수(stock_check.py) | 종가 5,370,539 · 지수 주별 468,790 · 수익률 16,632 등 | 다름 0(수정주가 목록은 받는 중) |
| 공장 지도(fac_check.py) | 2,524항목 | 다름 0 |
| 부동산 세금 계산기(taxcalc_test.js) | 379건 | 틀림 0 |
| 개편 기능 시험(cache·ux·link·smoke) | 12 · 17 · 9 · 화면 40개(PC·휴대폰) | 실패 0 |

---

## 2. TASK-00 ~ TASK-10 실행 결과

| TASK | 결과 | 커밋 | 주요 변경 파일 |
|---|---|---|---|
| 00 기준선·검증 하네스 | 성공 | 29b51c91 | package.json, scripts/build.mjs, scripts/verify-overhaul.mjs, tools/check/smoke.py |
| 01 법적 고지·출처·내려받기 끝 줄 | 성공 | b54e3fc2 | assets/gb-core.js(신규), explore.js(한글·엑셀 끝 줄·문서 속성), xlsx-lite.js, hall.js(출처 줄), 화면 15개 |
| 02 보안 헤더·CSP·XSS 정제 | 성공 | f9540654 | _headers(신규), 특별관 11개 CSP, picker-init.js·value-page.js(인라인 스크립트 이동), gb-core.js(Trusted Types·끼워 넣기 차단), 자료 글자 이스케이프 9개 파일, tools/check/xss_audit.mjs |
| 03 Workers 게이트웨이 | 성공 | e5895aca | workers/api-proxy.js·wrangler.toml·package.json, .env.example, gb-core.js(GB.apiUrl) |
| 04 캐싱·장애 격리 | 성공 | 82e8eeac | gb-core.js(fetchWithCache·ErrorFallback·전역 오류·오프라인), 자료 불러오기 15개 파일 연결, hall.js(hallFail) |
| 05 지연 로딩·스켈레톤·내려받기 잠금 | 성공 | 83977960 | gb-core.js(GB.need·Skeleton·exportRun), index.html(text/gb-lazy 11개), site.js, explore.js(busy·인쇄 창), xlsx-lite.js |
| 06 빠른 시작·빠른 이동·지표 찾기 | 성공 | 6d6cc84e | index.html, site.css, indicators.js, gb-core.js(QuickNav·초성 검색), hall.js·hall.css |
| 07 링크 공유 | 성공 | e3f22e9e | gb-core.js(urlState·copyLink), hall.js, index.html, market-page.js(?ps·pe) |
| 08 SEO·JSON-LD·PWA | 성공 | 7336c017 | gb-core.js(setPageMeta), site.js, hall.js, index.html(JSON-LD), manifest.json(신규), sitemap.xml, sw.js |
| 09 CI 품질 게이트 | 성공 | 7ac5b22e | .github/workflows/ci-quality-gate.yml |
| 10 최종 검증·보고서 | 성공 | (이 보고서 커밋) | OVERHAUL_REPORT.md, scripts/verify-overhaul.mjs |

롤백한 TASK: 없음. 자가 복구로 고친 것: 시험 도구가 새 보안 정책(eval 금지)에 막힌 것(bypass 설정), 지연 로딩 때 보고서 단추를 그리는 공용 모듈이 늦게 오던 것(의존 화면 목록에 추가), 의사결정자용 요약 창이 Trusted Types 에 막힌 것(blob 주소로 열기), 빠른 이동 검색 순서(이름 앞부분 일치 우선).

### 지시서와 다르게 적용한 부분(이유)

1. **CSP 허용 범위**: 지시서 예시는 `'unsafe-inline' 'unsafe-eval'`, kosis·ecos·data.go.kr·firebase·workers.dev 를 허용했으나, 브라우저가 실제로 그 주소를 부르지 않으므로 넣지 않음. 더 엄격한 정책이 기존 기능을 막지 않는 것을 화면 40개 실행으로 확인함.
2. **`public/` 폴더**: 이 사이트는 저장소 맨 위가 배포 폴더라 `_headers`·`robots.txt`·`sitemap.xml`·`manifest.json` 을 맨 위에 둠. 코드에 Cloudflare Pages 미러(gbstatistics.pages.dev)용 카카오 키 분기가 있어, 그 미러에는 `_headers` 가 바로 적용됨.
3. **코드 압축(Minify)·console.debug 제거**: 번들러가 없고 사람이 고치는 원본이 곧 배포본이라 압축하지 않음(GitHub Pages 가 전송 때 gzip 압축). console.debug 는 원래 0건.
4. **innerHTML 전부 바꾸기 대신**: 183곳을 하나씩 DOM 조립으로 바꾸면 보고서·지도 화면 회귀 위험이 커서, ① 크롬 계열은 Trusted Types 기본 정책으로 모든 주입을 정제, ② 외부 자료 글자가 들어가는 26곳은 이스케이프, ③ 나머지 157곳은 상수·숫자만 들어가는 것을 조사 도구로 확인(근거 주석)하는 방식으로 처리.
5. **지표 분류 칩**: 지시서의 '거시·부동산'은 25종 지표 안에 해당 지표가 없어, 누르면 경제지표·부동산 경기·세금 계산기·실거래 화면으로 안내함. '산업구조'는 기초 용어·생산성·산업연관·종합평가, '집중도'는 특화·집적 지표를 묶음.
6. **Firebase**: 사이트에서 쓰지 않음(코드 검색 0건). 지시서 체크리스트 4번은 해당 서비스를 쓰게 될 때 적용.

---

## 3. 보안·공급망 점검 요약

- **XSS 정제**: HTML 주입 지점 183곳 전수 조사 — 상수 46 · 이스케이프 거침 32(이번에 21곳 추가) · 상수·숫자만 105 · 검토 대상 0. 크롬·엣지 등에서는 Trusted Types 기본 정책(`GB.sanitizeHtml`)이 `<script>`·`<iframe>`·`on…=` 속성·`javascript:` 주소를 모든 주입에서 지움. `eval`·`new Function`·`document.write` 사용 0건(외부 배포본 JSZip 내부 1곳 제외).
- **CSP 허용 도메인(실제 사용분만)**: dapi.kakao.com · *.kakaocdn.net · *.daumcdn.net · *.kakao.com · *.daum.net(카카오 지도·공유), api.vworld.kr(부동산 지도), gbstatistics.goatcounter.com(방문자 집계), fonts.googleapis.com · fonts.gstatic.com(글꼴). `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`.
- **npm audit**: 고위험(High/Critical) 0건 — 외부 패키지 의존성 0개. 화면에 직접 넣은 외부 배포본: JSZip 3.10.1(최신판), 카카오 JavaScript SDK 2.7.4(무결성 해시 고정), GoatCounter count.js.
- **비밀값**: 저장소·화면 어디에도 기관 인증키 없음(CI 가 매번 검사). 인증키는 GitHub 저장소 비밀값(자동 갱신용)과, 쓸 경우 Cloudflare Worker 비밀값에만 둠.

---

## 4. 해시 라우팅(#) → 클린 URL 전환 설계 메모(이번에는 바꾸지 않음)

- **영향 범위**: 메인 화면 17개(`data-view`)가 해시 경로로 움직임. index.html 안 `href="#…"` 303곳, 자바스크립트 안 해시 경로 글자 143곳, `location.hash` 사용 68곳, `hashchange` 리스너 12곳. 지역·업종 분석 상태도 해시에 담김(예: `#analysis/37050/c=…`).
- **호스팅 제약**: GitHub Pages 는 경로 되돌리기(rewrite)가 없어 `/analysis/37050` 같은 주소를 새로 고치면 404. `404.html` 에서 해시로 바꿔 보내는 우회는 가능하나 검색엔진에는 404 로 보임. Cloudflare Pages 로 옮기면 `_redirects` 한 줄(`/* /index.html 200`)로 해결.
- **권장 순서**: ① Cloudflare Pages 이전 → ② 라우터(site.js `current()`·`render()`)를 `location.pathname` 기준으로 바꾸고 해시 주소는 계속 받아 새 주소로 바꿔 줌(기존 북마크 보존) → ③ 내부 링크 303곳을 `/econ` 꼴로 일괄 치환 → ④ sitemap 에 화면별 주소 추가, canonical 을 화면별로 → ⑤ 서비스 워커 이동(navigate) 처리 수정.
- **예상 공수·위험**: 코드 2~3일 + 전수 검증 1일. 위험은 공유된 옛 주소 깨짐(②로 막음)과 분석 상태 주소 형식 변경.

---

## 5. Cloudflare Workers 배포 명령어와 등록할 환경변수

```bash
cd workers
npx wrangler login                     # Cloudflare 계정으로 한 번 로그인
npx wrangler secret put ECOS_API_KEY   # 한국은행 경제통계시스템
npx wrangler secret put KOSIS_API_KEY  # 국가통계포털(쓸 때만)
npx wrangler secret put DATA_GO_KR_KEY # 공공데이터포털 '일반 인증키(Decoding)'
npx wrangler secret put DART_API_KEY   # 전자공시(쓸 때만)
npx wrangler deploy                    # → https://gbstatistics-api.<계정>.workers.dev
```

- 화면에서 켜기: 프록시를 쓸 화면 `<head>` 에 `<meta name="gb-api-proxy" content="https://gbstatistics-api.<계정>.workers.dev">` 를 넣으면 `GB.apiUrl()` 이 프록시 주소를 씀. 넣지 않으면 지금과 똑같이 동작.
- 현재 사이트는 통계를 서버 쪽 자동 갱신(GitHub Actions)이 미리 받아 두므로 **배포하지 않아도 기능에는 영향 없음**. 브라우저에서 기관 API 를 직접 불러야 하는 기능을 만들 때 씀.
- 허용 Origin: https://gbstatistics.kr, https://www.gbstatistics.kr, https://gbstatistics.pages.dev, http://localhost:5173·3000·8765, http://127.0.0.1:(포트). 허용 대상: ecos.bok.or.kr, kosis.kr, apis.data.go.kr, opendart.fss.or.kr.

---

## 6. 관리자 콘솔 직접 조치 체크리스트(사람만 할 수 있음)

- [ ] **GitHub 저장소 Private 전환 및 Cloudflare Pages 이전**: GitHub Pages 무료 플랜(Public 필수)에서 Cloudflare Pages(Private 저장소 무료 배포)로 이전해 원본 소스코드 및 커밋 이력 노출 원천 차단.
  - 이 사이트 사정: 자료 자동 갱신(GitHub Actions)은 Private 저장소에서도 돌지만 무료 실행 시간이 월 2,000분으로 줄어듦(지금은 Public 이라 무제한). 이전 전에 갱신 횟수 조정이 필요함. 이전하면 `_headers`(보안 헤더)가 바로 적용됨.
- [ ] **계정 2단계 인증(2FA) 활성화**: GitHub 및 Cloudflare 관리자 계정에 앱 기반 OTP(Google Authenticator 등) 활성화 + Cloudflare `Always Use HTTPS` 및 `Bot Fight Mode` 활성화.
- [ ] **카카오 개발자 콘솔 도메인 제한**: 내 애플리케이션 - 플랫폼 - Web 도메인에 `https://gbstatistics.kr`만 등록하여 API 키 무단 도용 차단.
  - 이 사이트 사정: 앱 키가 두 개임 — gbstatistics.kr 지도용(d5b3…), Cloudflare Pages 미러(gbstatistics.pages.dev) 지도·카카오톡 공유용(b0d7…). 두 앱 모두 등록 도메인을 실제 쓰는 주소로만 좁힐 것.
- [ ] **Firebase 보안 규칙 및 예산 알림**: Firestore/Realtime Database의 쓰기 권한을 비허용(`allow write: if false;`) 또는 관리자 UID 전용으로 제한하고, Google Cloud 결제 메뉴에 소액(1만 원) 예산 알림 설정.
  - 이 사이트 사정: 현재 코드에서 Firebase 를 쓰지 않음. 예전에 만든 프로젝트가 있으면 위 규칙을 적용하거나 지움.

---

## 부록: 다시 점검하는 법

```bash
npm ci && npm run build && node scripts/verify-overhaul.mjs   # CI 와 같은 순서
python3 -m http.server 8765 &                                   # 화면 시험용
python3 tools/check/smoke.py                                    # 화면 40개 실행(PC·휴대폰)
python3 tools/check/cache_test.py && python3 tools/check/ux_test.py && python3 tools/check/link_test.py
```
