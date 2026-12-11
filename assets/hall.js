/* 증시·상장기업 분석 특별관 공통 머리띠: <script src="assets/hall.js" data-page="market" data-title="..." data-desc="..."></script> 를 body 맨 앞에 둔다 */
(function () {
  var s = document.currentScript, page = s.getAttribute("data-page") || "", RE = s.getAttribute("data-hall") === "realty"; // RE: 부동산 분석 특별관(관리자 전용)
  var items = [["home", "한눈에", "overview.html"], ["market", "오늘의 시황", "market.html"], ["rank", "종목 순위", "market.html#rank"], ["map", "시가총액 지도", "map.html"], ["hqmap", "본사 위치 지도", "hq-map.html"], ["facmap", "공장 지도", "fac-map.html"], ["flow", "업종·지역 흐름", "sector-region.html"], ["stock", "종목 정보", "stock-lookup.html"], ["diag", "종목 진단서", "diagnosis.html"], ["flowinv", "수급·공매도", "investor.html"], ["compare", "비교 차트", "compare.html"],
    ["tech", "기술적 분석", "tech-analysis.html"], ["value", "재무·가치 분석", "value-analysis.html"], ["deepfin", "심층 재무", "deep-fin.html"], ["guru", "대가 기준 우량주", "guru.html"], ["mock", "모의투자", "mock-invest.html"], ["world", "해외 증시", "world.html"], ["theory", "투자 이론·대가", "theory.html"]];
  if (RE) items = [["rlab", "부동산 정밀분석", "realty-lab.html"], ["rinv", "재테크 점검·급지 판정", "index.html#realty/invest"], ["rapt", "실거래 조회", "index.html#realty/apt"]];
  function esc(t) { return String(t || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  /* 관리자 전용 화면(한국거래소 시세 사용: 공공누리 제4유형·제3자 재배포 금지) — 로그인해야 보이고, 메뉴에도 로그인했을 때만 나온다 */
  var ADMIN = { home: 1, market: 1, rank: 1, map: 1, hqmap: 1, facmap: 1, flow: 1, compare: 1, stock: 1, diag: 1, tech: 1, value: 1, theory: 1, flowinv: 1, world: 1, deepfin: 1, guru: 1, mock: 1, rlab: 1, rinv: 1, rapt: 1 }; // 상장기업 분석 특별관 전체가 관리자 전용
  var UNLOCKED = !!(window.GB && GB.vault && GB.vault.unlocked());
  if (ADMIN[page] && window.GB && GB.adminGate) GB.adminGate();
  var nav = items.filter(function (it) { return UNLOCKED || !ADMIN[it[0]]; }).map(function (it) {
    var on = it[0] === page || (page === "market" && it[0] === "rank" && false);
    return '<a href="' + it[2] + '"' + (on ? ' class="on" aria-current="page"' : "") + ">" + it[1] + "</a>"; // 특별관 메뉴는 모두 관리자 전용이라 칸마다 붙이던 표시는 끝에 한 번만
  }).join("") + (UNLOCKED ? '<span class="hall-me"><i class="hall-adm" title="이 메뉴는 모두 관리자 전용입니다">관리자 전용</i><button type="button" class="hall-auth" data-adm="out">로그아웃</button></span>' : '<span class="hall-me"><button type="button" class="hall-auth" data-adm="in">관리자 로그인</button></span>');
  s.insertAdjacentHTML("beforebegin",
    '<header class="hall-top"><div class="hall-in">' +
    '<div class="hall-brand"><a href="index.html">박종혁의 지역산업·공간정보 스마트 분석</a><span aria-hidden="true">›</span><span class="hall-badge">특별관</span><span>' + (RE ? "부동산 분석" : "증시·상장기업 분석") + '</span><button type="button" class="hall-qn" aria-label="빠른 이동: 메뉴·지표 찾기(Ctrl+K)">빠른 이동 <kbd>Ctrl K</kbd></button><button type="button" class="hall-qn hall-copy" data-copylink aria-label="현재 분석 링크 복사">현재 분석 링크 복사</button>' + (UNLOCKED ? '<button type="button" class="hall-qn hall-xl" data-hallxl aria-label="이 화면의 모든 결과를 엑셀로 받기">엑셀로 받기</button>' : "") + '</div>' +
    "<h1>" + esc(s.getAttribute("data-title")) + '</h1><p class="hall-desc">' + esc(s.getAttribute("data-desc")) + '</p><p class="hall-asof" id="hall-asof"></p>' +
    '<p class="hall-notice" role="note"><b>투자 권유 아님</b><span class="hn-l">이 특별관은 관리자 개인의 학습·연구용 기록으로, 공개 자료를 정리해 보여 드리는 정보 제공용입니다. 특정 ' + (RE ? "부동산" : "종목") + '의 매수·매도를 권하지 않으며, 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다.</span><span class="hn-s">학습·연구용 정보이며 매수·매도를 권하지 않습니다</span><button type="button" class="hall-notice-more">자세히</button></p>' +
    '<nav class="hall-nav" aria-label="특별관 메뉴">' + nav + "</nav></div></header>");
  document.body.classList.add("hall");
  if (window.GB && GB.setPageMeta) GB.setPageMeta({ title: document.title, description: s.getAttribute("data-desc") || "", canonicalPath: location.pathname });
  /* 메뉴가 한 줄에 다 안 들어가면 오른쪽을 흐리게 하고, 지금 메뉴가 보이게 가로로 옮겨 둔다 */
  (function () {
    var nv = document.querySelector(".hall-nav"); if (!nv) return;
    function chk() { var o = nv.scrollWidth > nv.clientWidth + 2; nv.classList.toggle("ovf", o); nv.classList.toggle("end", o && nv.scrollLeft + nv.clientWidth >= nv.scrollWidth - 4); }
    var on = nv.querySelector("a.on"); if (on && nv.scrollWidth > nv.clientWidth) nv.scrollLeft = Math.max(0, on.offsetLeft - (nv.clientWidth - on.offsetWidth) / 2);
    chk(); nv.addEventListener("scroll", chk, { passive: true }); window.addEventListener("resize", chk);
  })();
  /* 이용 안내창: 페이지를 열 때 자동으로 띄우지 않는다(2026-12-08 사용자 요청) — 위쪽 '투자 권유 아님' 안내 줄을 누를 때만 연다 */
  function notice(force) {
    var seen = false; try { seen = sessionStorage.getItem("gbs.notice") === "1"; } catch (e) {}
    if (seen && !force) return;
    var ov = document.createElement("div"); ov.className = "hn-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "hn-t");
    ov.innerHTML = RE ? '<div class="hn-box"><div class="hn-body"><p class="hn-k">부동산 분석 특별관 이용 안내</p><h2 id="hn-t">투자 권유가 아닌 <br>학습·연구용 정보입니다</h2>' +
      '<ul><li>국토교통부 실거래가·한국부동산원·행정안전부 등의 <b>공공데이터로 계산한 정보</b>입니다.</li>' +
      '<li>특정 부동산의 <b>매수·매도를 권하지 않으며</b>, 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다.</li>' +
      '<li>실거래 신고(계약 뒤 30일 안)를 모아 다시 계산하므로 <b>시세·호가가 아닙니다</b>.</li></ul>' +
      '<details class="hn-more"><summary>운영 안내 더 보기</summary><ul>' +
      '<li>유형 점수(가치형·성장형 등)는 공개한 산식으로 매긴 연구용 조건 점수이며 종합 판정이 아닙니다.</li>' +
      '<li>중요한 결정 전에는 등기사항증명서·건축물대장과 현장을 확인하십시오.</li></ul></details></div>' +
      '<div class="hn-foot"><button type="button" class="hn-ok">확인했습니다</button></div></div>' : '<div class="hn-box"><div class="hn-body"><p class="hn-k">증시·상장기업 분석 특별관 이용 안내</p><h2 id="hn-t">투자 권유가 아닌 <br>학습·연구용 정보입니다</h2>' +
      '<ul><li>금융위원회·한국은행·금융감독원 등의 <b>공공데이터로 계산한 정보</b>입니다.</li>' +
      '<li>특정 종목의 <b>매수·매도·보유를 권하지 않으며</b>, 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다.</li>' +
      '<li>거래일 종가로 하루 한 번 갱신하며 <b>실시간 시세가 아닙니다</b>.</li></ul>' +
      '<details class="hn-more"><summary>운영 안내 더 보기</summary><ul>' +
      '<li>투자 대가들의 기준과 견주어 보여 줄 뿐 종합 판정을 하지 않습니다.</li>' +
      '<li>운영자 박종혁의 전공 분야(경제금융학, 지역개발 및 부동산학) 연구의 연장선에서 공개 데이터베이스를 활용해 운영합니다. 비영리이며 운영비는 개발자가 자부담하고, 모든 정보는 공개정보를 바탕으로 제작했습니다.</li>' +
      '<li>중요한 결정 전에는 원자료와 공시(DART)를 확인하십시오.</li></ul></details></div>' +
      '<div class="hn-foot"><button type="button" class="hn-ok">확인했습니다</button></div></div>';
    document.body.appendChild(ov); document.body.classList.add("hz-open");
    var ok = ov.querySelector(".hn-ok"); ok.focus();
    function close() { ov.remove(); document.body.classList.remove("hz-open"); try { sessionStorage.setItem("gbs.notice", "1"); } catch (e) {} document.removeEventListener("keydown", key); }
    function key(e) { if (e.key === "Escape" || (e.key === "Enter" && !(e.target.closest && e.target.closest("summary")))) close(); }
    ok.onclick = close; document.addEventListener("keydown", key);
  }
  document.addEventListener("click", function (e) { var ad = e.target.closest && e.target.closest(".hall-auth"); if (ad && window.GB) { if (ad.getAttribute("data-adm") === "out") GB.adminLogout(); else GB.adminLogin(); return; } if (e.target.closest && e.target.closest(".hall-notice-more")) notice(true); if (e.target.closest && e.target.closest(".hall-qn") && window.GB && GB.QuickNav) GB.QuickNav.open(); });
  if (page !== "theory") { var ts = document.createElement("script"); ts.src = "assets/tsort.js?v=20261205s1"; document.head.appendChild(ts); }
  /* 표·그림 카드 아래 출처 줄(assets/gb-core.js GB.DataSourceFooter): 카드 안에 출처 표시가 따로 없을 때만 붙인다 */
  var SRC = { rlab: "국토교통부 실거래가 공개시스템(아파트 매매·전월세), 한국부동산원, 행정안전부 주민등록인구", hqmap: "금융감독원 전자공시시스템 상장기업 개황", facmap: "한국산업단지공단 「전국등록공장현황」, 금융감독원 전자공시시스템",
    value: "금융감독원 전자공시시스템 재무제표, 금융위원회 「주식시세정보」(원자료 한국거래소)" }[page] || "금융위원회 「주식시세정보」(원자료 한국거래소), 한국은행 경제통계시스템, 금융감독원 전자공시시스템";
  var ASOF = "";
  function srcFeet() {
    if (page === "theory" || !window.GB || !GB.DataSourceFooter) return;
    Array.prototype.forEach.call(document.querySelectorAll(".card:not(.foot)"), function (c) {
      if (!c.querySelector("table, svg, canvas") || c.closest(".hn-ov")) return;
      var own = c.querySelector(":scope > .gb-src");
      if (own) { own.parentNode.removeChild(own); }
      else if (/자료:|출처/.test(c.textContent)) return;
      var ds = (c.textContent.match(/20\d\d\.\d\d\.\d\d/g) || []).filter(function (d) { return ASOF.indexOf(d) < 0; });
      if (ds.length) return; // 카드에 다른 기준일(예: 한국은행 지수 날짜)이 따로 적혀 있으면 공통 기준일을 붙이지 않는다
      c.appendChild(GB.DataSourceFooter({ source: SRC, period: ASOF || "화면 위 기준일", stale: !!GB.staleUsed }));
    });
  }
  /* 자료가 오기 전 빈 표·지도 칸에 자리 표시(assets/gb-core.js GB.Skeleton) — 화면 코드가 내용을 채우면 저절로 사라지고, 늦어도 기준일이 표시되면 걷는다 */
  function skeletons() {
    if (!window.GB || !GB.Skeleton) return;
    Array.prototype.forEach.call(document.querySelectorAll(".card [id]"), function (c) {
      if (c.tagName !== "DIV" || c.children.length || c.textContent.trim() || c.offsetParent === null) return;
      if (!/tbl|tab|table|map|list|grid|rank|chart|sect|heat|plot|cv|treemap|box/i.test(c.id) || /warn|msg|note|err|tip|drop|hits|sel|quick|chip/i.test(c.id)) return;
      var isMap = /map/i.test(c.id), h = c.clientHeight;
      GB.Skeleton(c, { variant: isMap ? "map" : "table", height: h > 60 ? h - 16 : isMap ? 420 : 180, replace: false });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", skeletons); else setTimeout(skeletons, 0);
  /* 첫 자료를 못 받았을 때: 머리띠 아래에 안내 + 다시 시도(assets/gb-core.js GB.ErrorFallback) */
  window.hallFail = function (e) {
    if (e) console.error(e);
    window.hallAsof("자료를 불러오지 못했습니다.");
    var top = document.querySelector(".hall-top"); if (!top || !window.GB || !GB.ErrorFallback || document.querySelector(".hall-fail")) return;
    var box = document.createElement("div"); box.className = "hall-fail"; box.style.cssText = "max-width:1180px;margin:12px auto;padding:0 16px";
    top.parentNode.insertBefore(box, top.nextSibling);
    GB.ErrorFallback(box, { onRetry: function () { location.reload(); } });
  };
  if (window.GB && GB.on) GB.on("stale", function () { setTimeout(srcFeet, 0); });
  window.hallAsof = function (t) { var e = document.getElementById("hall-asof"); if (e) e.textContent = t; ASOF = String(t || "").split(" · ")[0]; srcFeet(); setTimeout(srcFeet, 2500); setTimeout(function () { if (window.GB && GB.unskeleton) GB.unskeleton(); }, 4000); };

  /* 크게 보기: el을 화면 전체 창으로 옮겨 다시 그리고, 닫으면 제자리로 */
  window.hallZoom = function (btnHost, el, title, onChange) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "hz-btn";
    b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>크게 보기';
    btnHost.appendChild(b);
    b.addEventListener("click", function () {
      var ph = document.createComment("hz"), ov = document.createElement("div");
      ov.className = "hz-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", title);
      ov.innerHTML = '<div class="hz-bar"><b></b><span>Esc 또는 닫기로 돌아갑니다</span><button type="button" class="hz-x">닫기 ✕</button></div><div class="hz-body"></div>';
      ov.querySelector("b").textContent = title;
      el.parentNode.insertBefore(ph, el); ov.querySelector(".hz-body").appendChild(el);
      document.body.appendChild(ov); document.body.classList.add("hz-open");
      function close() { ph.parentNode.insertBefore(el, ph); ph.remove(); ov.remove(); document.body.classList.remove("hz-open"); document.removeEventListener("keydown", esc); if (onChange) onChange(false); }
      function esc(e) { if (e.key === "Escape") close(); }
      ov.querySelector(".hz-x").onclick = close; document.addEventListener("keydown", esc);
      if (onChange) onChange(true, ov.querySelector(".hz-body"));
    });
  };

  /* ── 관리자: 화면의 모든 결과(표·지표 카드·해석·그래프 자료)를 서식 있는 엑셀로 ── */
  window.HALL_EXTRA = window.HALL_EXTRA || {};
  function txt(e) { return (e.innerText || e.textContent || "").replace(/\s+/g, " ").trim(); }
  function vis(e) { return !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length); }
  var UN = /^([+\-−]?\d[\d,]*(?:\.\d+)?)\s*(%p|%|배|조 원|억 원|억|백만 원|원|점|개 연도|개|번|거래일|일|주|회)?$/;
  function num(t) { var m = UN.exec(String(t).replace(/−/g, "-").trim()); if (!m) return null; return { v: Number(m[1].replace(/,/g, "")), u: m[2] || "", t: String(t).trim() }; }
  function cellVal(td) {
    var b = td.querySelector(".bar b, .upb b, .sb b"); if (b) return num(txt(b)) || txt(b);
    var pb = td.querySelector(".pb i"); if (pb) return { v: parseFloat(pb.style.left) || 0, u: "%" };
    var cb = td.querySelector("input[type=checkbox]"); if (cb && !txt(td)) return "";
    var t = txt(td); return num(t) || t;
  }
  function sheetName(n, used) { n = String(n || "표").replace(/[\[\]:*?\/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "표"; var k = n, i = 2; while (used[k]) k = n.slice(0, 25) + " " + i++; used[k] = 1; return k; }
  function tableRows(tb) {
    var trs = Array.prototype.filter.call(tb.querySelectorAll("tr"), vis), head = null, body = [];
    trs.forEach(function (tr) {
      var cs = Array.prototype.slice.call(tr.children);
      if (!head && cs.some(function (c) { return c.tagName === "TH"; }) && !tr.classList.contains("grp")) { head = cs.map(function (c) { return txt(c).replace(/\s*[⇕▲▼↕]$/, ""); }); return; }
      if (tr.classList.contains("grp")) { body.push([txt(tr)]); return; }
      body.push(cs.map(cellVal));
    });
    if (!head) head = (body[0] || []).map(function (_, i) { return "열" + (i + 1); });
    var mixed = [], units = head.map(function (_, ci) { var c = {}, k = 0; body.forEach(function (r) { var v = r[ci]; if (v && typeof v === "object") c[v.u] = (c[v.u] || 0) + 1; }); var best = "", n = 0; for (var u in c) { k++; if (c[u] > n) { n = c[u]; best = u; } } mixed[ci] = k > 1; return mixed[ci] ? "" : best; });
    var keep = head.map(function (h, ci) { return h !== "" || body.some(function (r) { return r[ci] !== "" && r[ci] !== undefined; }); });
    var H = head.map(function (h, ci) { return units[ci] && h.indexOf("(" + units[ci]) < 0 ? h + " (" + units[ci] + ")" : h; }).filter(function (_, ci) { return keep[ci]; });
    var R = body.map(function (r) { return r.map(function (v, ci) { return v && typeof v === "object" ? (mixed[ci] ? v.t : v.v) : v; }).filter(function (_, ci) { return keep[ci]; }); }); // 행마다 단위가 다른 표(재무 추이 등)는 글자 그대로
    return [H].concat(R);
  }
  function headText(h) { if (!h) return ""; var t = ""; Array.prototype.forEach.call(h.childNodes, function (n) { if (n.nodeType === 3 || (n.nodeType === 1 && /^(B|EM|STRONG)$/.test(n.tagName))) t += n.textContent; }); return t.replace(/\s+/g, " ").trim(); } // 작은 설명(small)·단추·번호(span)는 빼고
  function widths(rows) { var w = []; rows.forEach(function (r) { r.forEach(function (v, i) { var l = String(v == null ? "" : v).length; w[i] = Math.min(60, Math.max(w[i] || 8, l + 2)); }); }); return w; }
  function sheet(name, title, rows, opt) { var r = [[title]].concat(rows); return Object.assign({ name: name, rows: r, head: 1, widths: widths(rows) }, opt || {}); }
  function collect() {
    var used = { "개요": 1, "출처·방법": 1 }, out = [], title = s.getAttribute("data-title") || document.title;
    var subj = ["nm", "stH", "dTitle"].map(function (i) { var e = document.getElementById(i); return e && vis(e) ? txt(e) : ""; }).filter(Boolean)[0] || "";
    var asof = ["px", "when", "asof", "base", "stInfo", "rankN"].map(function (i) { var e = document.getElementById(i); return e && vis(e) ? txt(e) : ""; }).filter(Boolean).join(" · ");
    var seenT = [];
    function near(e) { var p = e.closest(".dbox, .panel, section, .card, details") || document.body, h = p.querySelector("h2, h3, summary"); if (!h) { var x = e; while (x && x !== document.body) { var pv = x.previousElementSibling; while (pv) { if (/^H[1-4]$/.test(pv.tagName)) return headText(pv) || txt(pv); var hh = pv.querySelector && pv.querySelector("h2, h3"); if (hh) return headText(hh) || txt(hh); pv = pv.previousElementSibling; } x = x.parentElement; } } return h ? (headText(h) || txt(h)) : title; }
    Array.prototype.forEach.call(document.querySelectorAll("body table"), function (tb) {
      if (!vis(tb) || tb.classList.contains("noxl") || tb.closest(".hall-top, .gb-adm, .hn-ov")) return;
      var hd = tb.closest("div") && tb.closest("div").querySelector(":scope > h3"), nm = hd ? txt(hd) : near(tb);
      var rows = tableRows(tb); if (rows.length > 1) { out.push(sheet(sheetName(nm, used), nm + (subj ? " — " + subj : ""), rows)); seenT.push(tb); }
    });
    var kc = Array.prototype.filter.call(document.querySelectorAll(".kc"), vis);
    if (kc.length) { var rr = [["묶음", "지표", "값", "업종 비교", "뜻", "읽는 법"]]; kc.forEach(function (c) { var g = c.closest(".kg"), gh = g && g.querySelector("h3"); var q = function (sel) { var e = c.querySelector(sel); return e ? txt(e) : ""; }; var v = q(".kn"), n = num(v.split(" · ")[0]); rr.push([gh ? headText(gh) : "", q(".kt"), n ? n.v : v, q(".km"), q(".kd"), q(".kh").replace(/^읽는 법/, "")]); }); out.splice(0, 0, sheet(sheetName("지표 카드", used), "지표 카드" + (subj ? " — " + subj : ""), rr, { viz: false })); }
    var tl = Array.prototype.filter.call(document.querySelectorAll(".tile"), vis);
    if (tl.length) { var tr = [["관점", "원래 이름·상태", "지금 상태", "쉬운 설명"]]; tl.forEach(function (c) { var q = function (sel) { var e = c.querySelector(sel); return e ? txt(e) : ""; }; tr.push([q(".tq"), q(".tn"), q(".ts"), q(".tp")]); }); var sm = document.getElementById("boardSum"); if (sm) tr.push(["한 줄 요약", "", "", txt(sm)]); out.splice(0, 0, sheet(sheetName("현황판", used), "이론별 현황판" + (subj ? " — " + subj : ""), tr, { viz: false })); }
    var kv = Array.prototype.filter.call(document.querySelectorAll(".kv"), function (e) { return !e.closest(".hall-top") && (e.closest("details") || vis(e)); });
    if (kv.length) { var kr = [["항목", "값"]]; kv.forEach(function (e) { var b = e.querySelector("b"), k = b ? txt(b) : "", v = txt(e).slice(k.length).trim(), n = num(v); kr.push([k, n ? n.v : v]); }); out.push(sheet(sheetName("지표 값", used), "지표 값" + (subj ? " — " + subj : ""), kr, { viz: false })); }
    Array.prototype.forEach.call(document.querySelectorAll(".dbox"), function (pn) {
      if (!vis(pn)) return; var pt = headText(pn.querySelector("h3")) || title;
      var li = Array.prototype.filter.call(pn.querySelectorAll("li, p.ezq, .terms p, p.d5x"), vis);
      if (li.length) { var dr = window.__hallDet = window.__hallDet || []; li.forEach(function (e) { dr.push([pt, txt(e)]); }); }
    });
    if (window.__hallDet && window.__hallDet.length) { out.push(sheet(sheetName("해석", used), "상세 해석" + (subj ? " — " + subj : ""), [["구분", "내용"]].concat(window.__hallDet), { viz: false, widths: [24, 120] })); window.__hallDet = null; }
    Object.keys(window.HALL_EXTRA).forEach(function (k) { try { var x = window.HALL_EXTRA[k](); if (x && x.rows && x.rows.length > 1) out.push(sheet(sheetName(x.name, used), x.title || x.name, x.rows, x.opt)); } catch (e) { /* 그 묶음만 건너뜀 */ } });
    var ft = document.querySelector(".hall-wrap .foot"), src = ft ? txt(ft) : "";
    var ov = sheet("개요", title + " — 결과 모음", [["항목", "내용"], ["화면", title], ["대상", subj || "-"], ["기준", asof || "-"], ["받은 때", new Date().toLocaleString("ko-KR")], ["화면 주소", location.href], ["담긴 시트", out.map(function (x) { return x.name; }).join(", ")], ["이용", "관리자 내부 연구용입니다. 한국거래소 원자료(공공누리 제4유형)·증권사 고객용 자료가 포함되어 있어 제3자에게 제공하거나 재배포하지 않습니다. 투자 권유가 아닙니다."]], { viz: false, widths: [14, 110] });
    var sr = sheet("출처·방법", "출처와 계산 방법", [["항목", "내용"]].concat(src ? src.split(/\s*·\s+/).filter(Boolean).map(function (l, i) { return [i ? "" : "설명", l]; }) : []).concat([["출처", (src.match(/출처\s*(.*)$/) || [0, ""])[1] || "화면 아래 ‘자료와 계산’ 참조"]]), { viz: false, widths: [12, 120] });
    return [ov].concat(out, [sr]);
  }
  function needXlsx() {
    if (window.XLSX_LITE) return Promise.resolve();
    return new Promise(function (ok, no) { var sc = document.createElement("script"); sc.src = (window.GB && GB.vault && GB.vault.base || "") + "assets/xlsx-lite.js?v=20261207a1"; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-hallxl]"); if (!b) return;
    b.disabled = true; var t0 = b.textContent; b.textContent = "만드는 중…";
    needXlsx().then(function () {
      var sh = collect(), subj = (sh[0].rows[3] && sh[0].rows[3][1]) || "", d = new Date();
      var fn = ((s.getAttribute("data-title") || "결과") + (subj && subj !== "-" ? "_" + subj.split(" ")[0] : "") + "_" + d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2)).replace(/[^0-9A-Za-z가-힣._ -]/g, "") + ".xlsx";
      XLSX_LITE.download(fn, sh);
    }).catch(function () { if (window.GB && GB.toast) GB.toast("엑셀 도구를 불러오지 못했습니다."); }).then(function () { setTimeout(function () { b.disabled = false; b.textContent = t0; }, 900); });
  });
})();
