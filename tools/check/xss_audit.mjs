// 화면 HTML 주입 지점 전수 조사: innerHTML·outerHTML·insertAdjacentHTML·document.write 를 모두 찾아
//   상수(글자 그대로) / 이스케이프 거침 / 숫자·서식 함수만 / 검토 필요(외부 자료 글자가 그대로 들어갈 수 있음) 로 나눈다.
// 실행: node tools/check/xss_audit.mjs  → tools/check/sim_out/xss_audit.json
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const dirs = ["assets", "land", "place"];
const files = dirs.flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(".js")).map((f) => path.join(d, f)));
const SINK = /(\.innerHTML\s*\+?=|\.outerHTML\s*=|insertAdjacentHTML\s*\(|document\.write(ln)?\s*\()/;
const ESC = /\b(esc|escHtml|escapeHtml|hx|xesc|E|h|GB\.escapeHtml|safe)\s*\(/;
const NAMEY = /\.(name|nm|n|addr|title|org|use|jibun|road|sgg|dong|corp|prod|label|text|t|q|msg)\b|\[(?:"|')(?:name|종목명|회사명|물건명)/;
const out = { files: files.length, sinks: 0, literal: 0, escaped: 0, review: [] };
for (const f of files) {
  const lines = fs.readFileSync(path.join(ROOT, f), "utf8").split("\n");
  lines.forEach((ln, i) => {
    if (!SINK.test(ln)) return;
    out.sinks++;
    const rhs = ln.slice(ln.search(SINK));
    if (!/\+\s*[A-Za-z_$(]|[A-Za-z_$)\]]\s*\+/.test(rhs.replace(/'[^']*'|"[^"]*"/g, "''")) && !/=\s*[A-Za-z_$]/.test(rhs)) { out.literal++; return; }
    if (ESC.test(rhs)) out.escaped++;
    if (NAMEY.test(rhs) && !ESC.test(rhs) && !/verify-xss: 확인/.test(ln)) out.review.push(`${f}:${i + 1}`);
  });
}
fs.mkdirSync(path.join(ROOT, "tools/check/sim_out"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "tools/check/sim_out/xss_audit.json"), JSON.stringify(out, null, 1));
console.log(`HTML 주입 지점 ${out.sinks}곳 · 상수 ${out.literal} · 이스케이프 거침 ${out.escaped} · 자료 글자 검토 대상 ${out.review.length}`);
if (process.argv.includes("-v")) out.review.forEach((r) => console.log("  " + r));
