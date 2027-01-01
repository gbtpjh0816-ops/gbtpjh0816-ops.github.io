/**
 * gbstatistics.kr 사이트 Worker (Cloudflare Workers 유료 플랜)
 *  - 화면·자료 파일은 정적 자산(assets)으로 먼저 내준다. 이 코드는 자산에 없는 주소일 때만 실행된다.
 *  - 정적 자산 한 파일 한도(25MiB)를 넘거나 자주 바뀌는 큰 자료는 R2 저장소(binding: DATA)에 두고 여기서 내준다.
 *    지금 R2에서 내주는 경로: /video/ (사용 안내 영상), /data/rtms/·/data/mv/·/data/raw/ (큰 자료)
 *  - gbstatistics.kr 은 이 Worker가 내준다. GitHub Pages(백업 사이트)로 열 때는 큰 자료를 이 Worker 주소에서 받으므로(assets/data-origin.js) 교차 출처 읽기를 허락한다.
 *  - 영상 구간 재생(Range)·조건부 요청(If-None-Match 등)을 지원한다.
 */
const R2_PREFIXES = ["video/", "data/rtms/", "data/mv/", "data/raw/"];

// 통째 내려받기(미러링) 도구·사이트 보관 수집기(robots.txt 의 차단 목록과 같음): 화면·자료 요청을 403 으로 막는다.
// 첫 화면(/)과 폴더 화면(/about/ 등)도 wrangler.jsonc 의 run_worker_first 로 이 Worker 가 먼저 받는다.
const MIRROR_UA = /HTTrack|WebCopier|WebZIP|Offline Explorer|Teleport|SiteSucker|WebReaper|WebStripper|\bWget\b|archive\.org_bot|ia_archiver|CCBot/i;
function blockMirror(request) {
  if (!MIRROR_UA.test(request.headers.get("User-Agent") || "")) return null;
  return new Response("이 사이트의 통째 복제(미러링)는 허용하지 않습니다. https://gbstatistics.kr 에서 직접 이용해 주세요.\n", {
    status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}

const TYPES = {
  mp4: "video/mp4", vtt: "text/vtt; charset=utf-8", jpg: "image/jpeg", png: "image/png", webp: "image/webp",
  json: "application/json; charset=utf-8", geojson: "application/geo+json", csv: "text/csv; charset=utf-8",
  gz: "application/gzip", enc: "application/octet-stream", txt: "text/plain; charset=utf-8",
};

const ALLOW_ORIGINS = ["https://gbstatistics.kr", "https://www.gbstatistics.kr", "https://gbtpjh0816-ops.github.io", "http://localhost:8765"];

function cors(request, h) {
  const o = request.headers.get("Origin");
  if (o && ALLOW_ORIGINS.includes(o)) {
    h.set("Access-Control-Allow-Origin", o);
    h.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, ETag");
    h.append("Vary", "Origin");
  }
  return h;
}

function typeOf(key) {
  const ext = key.split(".").pop().toLowerCase();
  return TYPES[ext] || "application/octet-stream";
}

// map.html → /map, land/index.html → /land/ 처럼 정적 자산의 기본 주소로 바꿔 받아 온 뒤, 돌려보내기 없이 200 으로 내준다.
async function serveHtml(request, env, url) {
  const u = new URL(url);
  u.pathname = u.pathname.endsWith("/index.html") ? u.pathname.slice(0, -10) : u.pathname.slice(0, -5);
  if (u.pathname === "") u.pathname = "/";
  const res = await env.ASSETS.fetch(new Request(u.toString(), request));
  if (res.status >= 300 && res.status < 400) return env.ASSETS.fetch(request);
  return res;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const blocked = blockMirror(request);
    if (blocked) return blocked;
    // 이 Worker가 화면과 큰 자료를 같은 주소에서 함께 내주므로, 자료 주소를 바꾸는 스크립트는 빈 스크립트로 대신한다.
    // (GitHub 백업 사이트에서는 원래 파일이 그대로 쓰여 큰 자료를 이 Worker 주소에서 받는다.)
    if (url.pathname === "/assets/data-origin.js") {
      return new Response("/* Cloudflare에서 화면과 큰 자료를 같은 주소로 내줌 */\nwindow.gbDataUrl=function(u){return u};\n", {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
      });
    }
    if (url.pathname.endsWith(".html") && (request.method === "GET" || request.method === "HEAD")) {
      return serveHtml(request, env, url);
    }
    let key;
    try { key = decodeURIComponent(url.pathname.replace(/^\/+/, "")); } catch { key = ""; }
    const fromR2 = env.DATA && key && !key.includes("..") && R2_PREFIXES.some((p) => key.startsWith(p));

    if (fromR2 && request.method === "OPTIONS") {
      const h = cors(request, new Headers());
      h.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      h.set("Access-Control-Allow-Headers", request.headers.get("Access-Control-Request-Headers") || "*");
      h.set("Access-Control-Max-Age", "86400");
      return new Response(null, { status: 204, headers: h });
    }

    if (fromR2 && (request.method === "GET" || request.method === "HEAD")) {
      const obj = await env.DATA.get(key, { range: request.headers, onlyIf: request.headers });
      if (obj) {
        const h = new Headers();
        obj.writeHttpMetadata(h);
        h.set("Content-Type", typeOf(key));
        h.set("ETag", obj.httpEtag);
        h.set("Accept-Ranges", "bytes");
        h.set("X-Content-Type-Options", "nosniff");
        h.set("Cache-Control", key.startsWith("video/") ? "public, max-age=86400" : "public, max-age=600, stale-while-revalidate=3600");
        if (key.startsWith("data/")) cors(request, h);
        if (!("body" in obj)) return new Response(null, { status: 304, headers: h });
        let status = 200;
        if (obj.range && request.headers.has("Range")) {
          const { offset = 0, length = obj.size - offset } = obj.range;
          h.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
          h.set("Content-Length", String(length));
          status = 206;
        } else {
          h.set("Content-Length", String(obj.size));
        }
        return new Response(request.method === "HEAD" ? null : obj.body, { status, headers: h });
      }
    }
    // 자산에도 R2에도 없으면 정적 자산의 기본 응답(404)을 돌려준다. 큰 자료 경로는 화면이 404를 알아보게 교차 출처 허락을 붙인다.
    const res = await env.ASSETS.fetch(request);
    if (!fromR2) return res;
    const h = cors(request, new Headers(res.headers));
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  },
};
