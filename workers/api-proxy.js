/**
 * gbstatistics.kr 공공 API 게이트웨이(Cloudflare Workers, 무료 플랜)
 *  - 허용 Origin 만 응답(그 밖은 403), OPTIONS 사전 요청 처리
 *  - 허용 기관 호스트(ALLOWED_HOSTS)로만 전달: 임의 주소 전달(SSRF) 차단
 *  - 인증키는 Worker 비밀값(env.*)에서만 넣는다: 브라우저 소스·주소창에 키가 나오지 않음(클라이언트가 보낸 키 이름 값은 지움)
 *  - GET 응답을 엣지에 24시간 저장(Cache-Control: public, max-age=86400, stale-while-revalidate=3600)
 * 호출 예: https://<worker>/ecos/StatisticSearch/json/kr/1/10/722Y001/M/202401/202412/0101000
 *          https://<worker>/kosis/statisticsParameterData.do?method=getList&orgId=101&tblId=DT_1B040A3&...
 *          https://<worker>/datagokr/1160100/service/GetStockSecuritiesInfoService/getStockPriceInfo?basDt=20241203&resultType=json
 * 배포: cd workers && npx wrangler deploy  (비밀값: npx wrangler secret put ECOS_API_KEY 등)
 */
const ALLOWED_ORIGINS = [
  /^https:\/\/gbstatistics\.kr$/,
  /^https:\/\/www\.gbstatistics\.kr$/,
  /^https:\/\/gbstatistics\.pages\.dev$/,          // Cloudflare Pages 미러
  /^http:\/\/localhost:(5173|3000|8765)$/,
  /^http:\/\/127\.0\.0\.1:\d{2,5}$/,
];
/* 서비스 이름 → 기관 주소·키 넣는 방법 */
const ROUTES = {
  ecos: { base: "https://ecos.bok.or.kr/api", secret: "ECOS_API_KEY", mode: "path" },          // /서비스명/{키}/json/…
  kosis: { base: "https://kosis.kr/openapi", secret: "KOSIS_API_KEY", mode: "query", param: "apiKey" },
  datagokr: { base: "https://apis.data.go.kr", secret: "DATA_GO_KR_KEY", mode: "query", param: "serviceKey" },
  dart: { base: "https://opendart.fss.or.kr/api", secret: "DART_API_KEY", mode: "query", param: "crtfc_key" },
};
const ALLOWED_HOSTS = new Set(["ecos.bok.or.kr", "kosis.kr", "apis.data.go.kr", "opendart.fss.or.kr"]);
const KEY_PARAMS = ["apikey", "servicekey", "crtfc_key", "key", "authkey"];
const TIMEOUT_MS = 10000;

function allowOrigin(origin) { return !!origin && ALLOWED_ORIGINS.some((re) => re.test(origin)); }
function cors(origin) {
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400", Vary: "Origin" };
}
function json(status, body, origin) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...(origin ? cors(origin) : {}) } });
}

/* 기관 주소 만들기: 허용 호스트가 아니면 null */
export function target(reqUrl, env) {
  const u = new URL(reqUrl);
  const seg = u.pathname.split("/").filter(Boolean);
  const r = ROUTES[seg.shift()];
  if (!r || seg.some((s) => s === ".." || s.includes("://") || s.includes("@"))) return null;
  const key = env && env[r.secret];
  if (!key) return { error: "서버에 " + r.secret + " 가 등록되지 않았습니다." };
  let path = seg.map(encodeURIComponent).join("/");
  if (r.mode === "path") { const s = seg.slice(); s.splice(1, 0, key); path = s.map(encodeURIComponent).join("/"); }
  const out = new URL(r.base + "/" + path);
  for (const [k, v] of u.searchParams) if (!KEY_PARAMS.includes(k.toLowerCase())) out.searchParams.append(k, v);
  if (r.mode === "query") out.searchParams.set(r.param, key);
  if (out.protocol !== "https:" || !ALLOWED_HOSTS.has(out.hostname)) return null;
  return { url: out.toString() };
}

async function fetchRetry(url) {
  let last;
  for (let i = 0; i < 3; i++) {                 // 첫 시도 + 지수 백오프 2회(1초, 2초)
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(url, { signal: ac.signal, headers: { "User-Agent": "gbstatistics.kr gateway", Accept: "application/json, application/xml, text/plain" } });
      clearTimeout(t);
      if (r.status !== 429 && r.status < 500) return r;
      last = new Error("기관 응답 " + r.status);
    } catch (e) { clearTimeout(t); last = e; }
    if (i < 2) await new Promise((ok) => setTimeout(ok, 1000 * 2 ** i));
  }
  throw last;
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    if (!allowOrigin(origin)) return json(403, { error: "허용되지 않은 출처(Origin)입니다." });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== "GET") return json(405, { error: "GET 만 허용합니다." }, origin);
    const t = target(request.url, env);
    if (!t) return json(403, { error: "허용되지 않은 대상입니다." }, origin);
    if (t.error) return json(500, { error: t.error }, origin);
    const cache = caches.default, ck = new Request(new URL(request.url).toString(), { method: "GET" });
    const hit = await cache.match(ck);
    if (hit) { const h = new Headers(hit.headers); Object.entries(cors(origin)).forEach(([k, v]) => h.set(k, v)); h.set("X-Cache", "HIT"); return new Response(hit.body, { status: hit.status, headers: h }); }
    let res;
    try { res = await fetchRetry(t.url); } catch (e) { return json(502, { error: "기관 서버 응답 지연·장애", detail: String(e && e.message || e) }, origin); }
    const h = new Headers({ "Content-Type": res.headers.get("Content-Type") || "application/json; charset=utf-8", "Cache-Control": "public, max-age=86400, stale-while-revalidate=3600", "X-Content-Type-Options": "nosniff" });
    const body = await res.arrayBuffer();
    if (res.ok) ctx.waitUntil(cache.put(ck, new Response(body, { status: 200, headers: h })));
    Object.entries(cors(origin)).forEach(([k, v]) => h.set(k, v)); h.set("X-Cache", "MISS");
    return new Response(body, { status: res.status, headers: h });
  },
};
