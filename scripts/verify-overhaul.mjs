// 개편 자동 검증(표준 모듈만: fs·path, escapeXml 시험에 vm). 실패하면 종료 코드 1.
//   OVERHAUL_STAGE(기본 10)까지 끝난 TASK의 기준만 강제한다.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const STAGE = Number(process.env.OVERHAUL_STAGE ?? 10);
const errs = [], oks = [];
const ok = (m) => oks.push(m), bad = (m) => errs.push(m);
const SKIP = new Set([".git", "node_modules", "data", "tools", "android", "scripts", ".github"]);
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (SKIP.has(e.name) && d === ROOT) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else files.push(p);
  }
})(ROOT);
const rel = (p) => path.relative(ROOT, p);
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const has = (p) => fs.existsSync(path.join(ROOT, p));

// 1) 소스맵 0개
const maps = files.filter((f) => f.endsWith(".map"));
maps.length ? bad("소스맵 파일: " + maps.map(rel).join(", ")) : ok("소스맵 0개");

// 2) 금지 구문: eval( · new Function( · document.write( (같은 줄에 'verify-overhaul: 허용' 근거가 있으면 통과)
const src = files.filter((f) => /\.(js|mjs|html)$/.test(f) && !rel(f).startsWith("assets/vendor/")); // 외부 배포본(JSZip, 무결성 고정)은 고치지 않는다
let banned = 0;
for (const f of src) {
  fs.readFileSync(f, "utf8").split("\n").forEach((ln, i) => {
    if (/(^|[^\w.])eval\s*\(|new Function\s*\(|document\.write(ln)?\s*\(/.test(ln) && !/verify-overhaul: 허용/.test(ln)) { banned++; bad(`금지 구문 ${rel(f)}:${i + 1}`); }
  });
}
if (!banned) ok("eval·document.write 미검증 사용 0건");

// 3) escapeXml 단위 시험(TASK-01부터)
if (STAGE >= 1) {
  const ctx = { document: undefined, window: {} }; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(read("assets/gb-core.js"), ctx);
  const E = ctx.GB && ctx.GB.escapeXml;
  const cases = [["a&b", "a&amp;b"], ["<t>", "&lt;t&gt;"], ['"q"', "&quot;q&quot;"], ["it's", "it&apos;s"], ["x\u0001y\u000bz", "xyz"], [null, ""], [12, "12"], ["가&<>\"'", "가&amp;&lt;&gt;&quot;&apos;"]];
  const f = cases.filter(([i, o]) => !E || E(i) !== o);
  f.length ? bad("escapeXml 시험 실패: " + JSON.stringify(f)) : ok("escapeXml 시험 " + cases.length + "건 통과");
  const ft = ctx.GB.exportFooter("기관 A & B");
  /^출처: 기관 A & B \| 생성 일시: \d{4}-\d\d-\d\d \d\d:\d\d \| /.test(ft) ? ok("내려받기 끝 줄 형식") : bad("내려받기 끝 줄 형식: " + ft);
  const legal = read("assets/gb-core.js");
  ["본 사이트(gbstatistics.kr)는 비영리 연구·분석 목적으로 개인이 운영하는 플랫폼이며", "데이터의 정확성·최신성이나 이를 활용한 정책·투자·부동산 의사결정의 최종 책임은 이용자 본인에게 있습니다.", "© 2026 gbstatistics.kr. 무단 복제 및 상업적 재배포 금지."]
    .forEach((t) => legal.includes(t) ? ok("고지 문구: " + t.slice(0, 18)) : bad("고지 문구 없음: " + t.slice(0, 30)));
  const pages = files.filter((f) => f.endsWith(".html") && !/google[0-9a-f]+\.html$|preview\//.test(rel(f)));
  const miss = pages.filter((f) => !/gb-core\.js/.test(fs.readFileSync(f, "utf8")));
  miss.length ? bad("공통 모듈(gb-core.js)을 안 읽는 화면: " + miss.map(rel).join(", ")) : ok("모든 화면이 공통 모듈을 읽음(" + pages.length + ")");
}

// 4) 보안 헤더·CSP(TASK-02부터)
if (STAGE >= 2) {
  if (!has("_headers")) bad("_headers 없음");
  else {
    const h = read("_headers");
    ["X-Frame-Options: DENY", "X-Content-Type-Options: nosniff", "Referrer-Policy:", "Permissions-Policy:", "frame-ancestors 'none'"].forEach((k) => h.includes(k) ? ok("_headers " + k.split(":")[0]) : bad("_headers 에 " + k + " 없음"));
    if (/unsafe-eval/.test(h)) bad("_headers CSP 에 unsafe-eval");
  }
  const pages = files.filter((f) => f.endsWith(".html") && !/google[0-9a-f]+\.html$/.test(rel(f)));
  const noCsp = pages.filter((f) => !/http-equiv="Content-Security-Policy"/.test(fs.readFileSync(f, "utf8")));
  noCsp.length ? bad("CSP 없는 화면: " + noCsp.map(rel).join(", ")) : ok("모든 화면 CSP");
  const inl = pages.filter((f) => /<script(?![^>]*\bsrc=)[^>]*>(?!\s*<\/script>)/.test(fs.readFileSync(f, "utf8").replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")));
  inl.length ? bad("인라인 스크립트가 남은 화면: " + inl.map(rel).join(", ")) : ok("인라인 실행 스크립트 0개");
}

// 5) 프록시(TASK-03부터)
if (STAGE >= 3) {
  ["workers/api-proxy.js", "workers/wrangler.toml", ".env.example"].forEach((p) => has(p) ? ok(p) : bad(p + " 없음"));
  if (has("workers/api-proxy.js")) {
    const w = read("workers/api-proxy.js");
    ["403", "OPTIONS", "caches.default", "max-age=86400", "stale-while-revalidate=3600", "ALLOWED_HOSTS"].forEach((k) => w.includes(k) ? ok("프록시 " + k) : bad("프록시에 " + k + " 없음"));
  }
}

// 6) 캐싱·장애 격리(TASK-04부터), 스켈레톤·내려받기 잠금(TASK-05부터)
if (STAGE >= 4) {
  const c = read("assets/gb-core.js");
  ["fetchWithCache", "indexedDB", "localStorage", "AbortController", "inflight", "isStale", "ErrorFallback", "unhandledrejection", "navigator.onLine"].forEach((k) => c.includes(k) ? ok("캐싱·장애 " + k) : bad("gb-core.js 에 " + k + " 없음"));
}
if (STAGE >= 5) {
  const c = read("assets/gb-core.js");
  ["@keyframes gb-shimmer", "GB.Skeleton", "isExporting", "1/3 데이터 집계", "2/3 문서 조판", "3/3 다운로드 완료"].forEach((k) => c.includes(k) ? ok("스켈레톤·잠금 " + k) : bad("gb-core.js 에 " + k + " 없음"));
}
// 7) 빠른 시작·빠른 이동(TASK-06), 링크 복사(TASK-07)
if (STAGE >= 6) {
  const i = read("index.html");
  ["gb-qs", "우리 동네는 어떤가요?", "data-town", "업무·연구용 분석", "스마트 분석 보고서", "산업 경쟁력 지표 25종", "home-q.js"].forEach((k) => i.includes(k) ? ok("빠른 시작 " + k) : bad("index.html 에 " + k + " 없음"));
  const c = read("assets/gb-core.js");
  ["GB.QuickNav", "ctrlKey", "metaKey", "Escape", "ArrowDown"].forEach((k) => c.includes(k) ? ok("빠른 이동 " + k) : bad("빠른 이동 " + k + " 없음"));
  const ind = read("assets/indicators.js");
  ["ia-search", "ia-chips", "초성"].forEach((k) => ind.includes(k) ? ok("지표 검색 " + k) : bad("indicators.js 에 " + k + " 없음"));
}
if (STAGE >= 7) {
  const c = read("assets/gb-core.js");
  ["GB.urlState", "현재 분석 링크 복사", "execCommand"].forEach((k) => c.includes(k) ? ok("링크 공유 " + k) : bad("링크 공유 " + k + " 없음"));
}
// 8) SEO·JSON-LD·PWA(TASK-08부터)
if (STAGE >= 8) {
  ["robots.txt", "sitemap.xml", "manifest.json"].forEach((p) => has(p) ? ok(p) : bad(p + " 없음"));
  if (has("robots.txt")) { const r = read("robots.txt"); /Allow: \//.test(r) && /Sitemap: https:\/\/gbstatistics\.kr\/sitemap\.xml/.test(r) ? ok("robots.txt 내용") : bad("robots.txt 내용"); }
  if (has("sitemap.xml")) { const s = read("sitemap.xml"); const n = (s.match(/<loc>/g) || []).length; /* 관리자 전용 증시 화면 9개는 검색 제외라 공개 주소만 */ /^<\?xml/.test(s) && s.includes("</urlset>") && n >= 4 ? ok("sitemap.xml 주소 " + n + "개") : bad("sitemap.xml 형식·주소 수 " + n); }
  for (const p of ["manifest.json", "manifest.webmanifest"]) if (has(p)) { try { const m = JSON.parse(read(p)); m.display === "standalone" && m.icons && m.icons.length ? ok(p + " 형식") : bad(p + " display·icons"); } catch (e) { bad(p + " JSON 오류 " + e.message); } }
  const i = read("index.html"), lds = [...i.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!lds.length) bad("JSON-LD 없음");
  lds.forEach((m, k) => { try { const j = JSON.parse(m[1]); const types = [].concat(j["@graph"] || j).map((x) => x["@type"]); types.includes("WebApplication") && types.includes("Dataset") ? ok("JSON-LD " + types.join("·")) : bad("JSON-LD 형식 " + types); } catch (e) { bad("JSON-LD JSON 오류 " + e.message); } });
  /GB\.setPageMeta/.test(read("assets/gb-core.js")) ? ok("setPageMeta") : bad("setPageMeta 없음");
}
// 9) 품질 게이트(TASK-09부터)
if (STAGE >= 9) {
  const p = ".github/workflows/ci-quality-gate.yml";
  if (!has(p)) bad(p + " 없음");
  else { const y = read(p); ["npm ci", "npm run build", "node scripts/verify-overhaul.mjs", "overhaul/**"].forEach((k) => y.includes(k) ? ok("CI " + k) : bad("CI 에 " + k + " 없음")); if (/\t/.test(y)) bad("CI YAML 에 탭 문자"); }
  has("package-lock.json") ? ok("package-lock.json") : bad("package-lock.json 없음(npm ci 불가)");
}

// 10) 최종 보고서(TASK-10)
if (STAGE >= 10) {
  if (!has("OVERHAUL_REPORT.md")) bad("OVERHAUL_REPORT.md 없음");
  else { const r = read("OVERHAUL_REPORT.md"); ["## 1. Before vs After", "## 2. TASK-00 ~ TASK-10", "## 3. 보안·공급망", "## 4. 해시 라우팅", "## 5. Cloudflare Workers", "## 6. 관리자 콘솔"].forEach((k) => r.includes(k) ? ok("보고서 " + k.slice(3, 12)) : bad("보고서 절 없음: " + k)); }
}

console.log(`검증 단계 ${STAGE}: 통과 ${oks.length} · 실패 ${errs.length}`);
errs.forEach((e) => console.log("  ✗ " + e));
if (process.argv.includes("-v")) oks.forEach((e) => console.log("  ✓ " + e));
process.exit(errs.length ? 1 : 0);
