// 프로덕션 점검 빌드(번들러 없는 정적 사이트): 저장소 맨 위가 곧 배포 폴더다.
//  1) 배포되는 자바스크립트 전부 문법 검사(node --check)  2) 화면(html)이 부르는 파일이 실제로 있는지
//  3) 소스맵(.map) 0개  4) 용량 기준선(전체 JS·가장 큰 파일)을 scripts/build-stats.json 에 기록
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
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
let fail = 0;
const js = files.filter((f) => f.endsWith(".js") || f.endsWith(".mjs"));
for (const f of js.concat(fs.readdirSync(path.join(ROOT, "workers")).filter((x) => x.endsWith(".js")).map((x) => path.join(ROOT, "workers", x)))) {
  try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); } catch (e) { fail++; console.error("문법 오류:", rel(f), String(e.stderr).split("\n").slice(0, 4).join(" ")); }
}
const html = files.filter((f) => f.endsWith(".html"));
for (const f of html) {
  const t = fs.readFileSync(f, "utf8");
  for (const m of t.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"#?]+)(?:\?[^"]*)?"/g)) {
    const u = m[1];
    if (/^(https?:|data:|mailto:|\/\/)/.test(u)) continue;
    const p = u.startsWith("/") ? path.join(ROOT, u) : path.join(path.dirname(f), u);
    if (!fs.existsSync(p)) { fail++; console.error("없는 파일:", rel(f), "→", u); }
  }
}
// 화면 HTML 주입 지점 전수 조사(tools/check/xss_audit.mjs): 자료 글자가 이스케이프 없이 들어가는 곳 0이어야 통과
try {
  const o = execFileSync(process.execPath, [path.join(ROOT, "tools/check/xss_audit.mjs")], { encoding: "utf8" });
  const m = o.match(/검토 대상 (\d+)/); if (!m || +m[1] > 0) { fail++; console.error("XSS 검토 대상 남음:", o.trim()); } else console.log(o.trim());
} catch (e) { fail++; console.error("XSS 조사 실패", e.message); }
const maps = files.filter((f) => f.endsWith(".map"));
if (maps.length) { fail++; console.error("소스맵이 배포 폴더에 있음:", maps.map(rel).join(", ")); }
const sizes = js.map((f) => [rel(f), fs.statSync(f).size]).sort((a, b) => b[1] - a[1]);
const total = sizes.reduce((s, x) => s + x[1], 0);
// 첫 화면(index.html)에서 바로 실행되는 JS(지연 로딩 자리표시 text/gb-lazy 제외)
const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const eager = [...idx.matchAll(/<script(?![^>]*text\/gb-lazy)[^>]*\ssrc="([^"?]+)/g)].map((m) => m[1]).filter((u) => !/^https?:/.test(u));
const initialJs = eager.reduce((s, u) => s + (fs.existsSync(path.join(ROOT, u)) ? fs.statSync(path.join(ROOT, u)).size : 0), 0);
const lazyJs = [...idx.matchAll(/data-src="([^"?]+)/g)].reduce((s, m) => s + (fs.existsSync(path.join(ROOT, m[1])) ? fs.statSync(path.join(ROOT, m[1])).size : 0), 0);
const stats = { built: new Date().toISOString(), indexInitialJs: initialJs, indexLazyJs: lazyJs, jsFiles: sizes.length, jsBytes: total, largest: sizes[0], top5: sizes.slice(0, 5), maps: maps.length, html: html.length };
fs.writeFileSync(path.join(ROOT, "scripts", "build-stats.json"), JSON.stringify(stats, null, 1));
console.log(`첫 화면 JS ${(initialJs / 1024).toFixed(0)}KB(지연 ${(lazyJs / 1024).toFixed(0)}KB) · 빌드 점검: JS ${sizes.length}개 ${(total / 1024).toFixed(0)}KB · 가장 큰 파일 ${sizes[0][0]} ${(sizes[0][1] / 1024).toFixed(0)}KB · 화면 ${html.length}개 · 소스맵 ${maps.length}개 · 오류 ${fail}건`);
process.exit(fail ? 1 : 0);
