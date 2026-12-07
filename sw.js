/* 박종혁의 지역산업·공간정보 스마트 분석: 오프라인에서도 마지막으로 본 화면을 열 수 있게 하는 서비스 워커 */
const CACHE = "gbstat-v217";
const CORE = ["./", "index.html", "manifest.json", "profile.jpg", "data/tax/rules.json?v=20261205s1", "data/region/ind.json", "data/region/index.json", "data/region/ksic.json", "data/region/r/00.json", "data/gb-industry-2024.json", "covers/report-strategy.jpg", "covers/report-daegyeong.jpg", "covers/report-dxax.jpg", "covers/report-motherfactory.jpg", "covers/report-fabless.jpg", "covers/book-gyeongju-auto.jpg", "covers/book-auto-stats.jpg", "covers/book-food.jpg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png", "icons/favicon-32.png", "assets/gb-core.js?v=20261207h1", "assets/site.css?v=20261207f1", "assets/notice.css?v=20261207f1", "assets/explorer.css?v=20261205s1", "assets/masthead.css?v=20261207k4", "assets/hero-ai.js?v=20261207k3", "assets/theme.js?v=20261205s1", "assets/insight.js?v=20261205s1", "assets/share.js?v=20261205s1", "assets/site.js?v=20261207a1", "assets/notice.js?v=20261206m1", "assets/numinfo.js?v=20261205s1", "assets/finder.js?v=20261205s1", "assets/calcs.js?v=20261205s1", "assets/explain5g.js?v=20261205s1", "assets/explore.js?v=20261207a1", "assets/indicators.js?v=20261207a1", "assets/adj.js?v=20261207a1", "assets/market.js?v=20261207a1", "assets/econ.js?v=20261207a1", "assets/realty.js?v=20261206g1", "assets/sanhak.js?v=20261207a1", "assets/taxcalc.js?v=20261205s1", "assets/auction.js?v=20261205s1", "assets/bunyang.js?v=20261205s1", "assets/rmarket.js?v=20261205s1", "assets/explorer.js?v=20261206g1"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 매뉴얼 PDF는 서비스 워커를 거치지 않고 바로 받는다(용량이 커서 저장해 두지 않음).
  if (url.pathname.startsWith("/manual/") && url.pathname.endsWith(".pdf")) return;
  // 소개 영상은 용량이 크고 구간 요청(Range)을 쓰므로 서비스 워커를 거치지 않는다(저장하지 않음).
  if (url.pathname.startsWith("/video/")) return;
  // 부동산 지도(land/)가 읽는 큰 자료(시군구별 실거래·생활정보·공매·지수)는 저장하지 않고 늘 새로 받는다.
  // 원자료(자료 출처의 CSV·정리된 엑셀)는 크고 자주 바뀌므로 저장하지 않고 늘 새로 받는다.
  if (url.pathname.startsWith("/data/raw/")) return;
  if (url.pathname.startsWith("/data/rtms/geo/") || url.pathname.startsWith("/data/poi/") || /^\/data\/rtms\/(hpi|auction_items|bunyang)\.json$/.test(url.pathname) || url.pathname.startsWith("/data/rtms/bunyang/")) return;
  // 증시·환율·금리·종목 시세(하루 네 번 갱신)는 저장하지 않고 늘 새로 받는다.
  if (url.pathname.startsWith("/data/market/")) return;
  // 화면(HTML)은 늘 새로 받아 오고, 연결이 끊겼을 때만 저장본을 보여 준다.
  // 첫 화면(/ 또는 /index.html)만 저장한다. 개인정보처리방침 같은 다른 문서가 첫 화면 저장본을 덮어쓰지 않게 한다.
  if (req.mode === "navigate") {
    const home = url.pathname === "/" || url.pathname === "/index.html";
    event.respondWith(
      fetch(req).then((res) => {
        if (home && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("index.html", copy)); }
        return res;
      }).catch(() => (home ? caches.match("index.html") : caches.match(req).then((hit) => hit || caches.match("index.html"))))
    );
    return;
  }
  // 그림·데이터 파일은 저장본을 먼저 쓰고 뒤에서 새로 받아 둔다.
  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
