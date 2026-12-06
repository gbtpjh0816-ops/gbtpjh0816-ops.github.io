/* 증시·상장기업 분석 특별관 공통 머리띠: <script src="assets/hall.js" data-page="market" data-title="..." data-desc="..."></script> 를 body 맨 앞에 둔다 */
(function () {
  var s = document.currentScript, page = s.getAttribute("data-page") || "";
  var items = [["home", "한눈에", "overview.html"], ["market", "오늘의 시황", "market.html"], ["rank", "종목 순위", "market.html#rank"], ["map", "시가총액 지도", "map.html"], ["hqmap", "본사 위치 지도", "hq-map.html"], ["facmap", "공장 지도", "fac-map.html"], ["flow", "업종·지역 흐름", "sector-region.html"], ["stock", "종목 정보", "stock-lookup.html"], ["diag", "종목 진단서", "diagnosis.html"], ["flowinv", "수급·공매도", "investor.html"], ["compare", "비교 차트", "compare.html"],
    ["tech", "기술적 분석", "tech-analysis.html"], ["value", "재무·가치 분석", "value-analysis.html"], ["world", "해외 증시", "world.html"], ["theory", "투자 이론·대가", "theory.html"]];
  function esc(t) { return String(t || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  /* 관리자 전용 화면(한국거래소 시세 사용: 공공누리 제4유형·제3자 재배포 금지) — 로그인해야 보이고, 메뉴에도 로그인했을 때만 나온다 */
  var ADMIN = { home: 1, market: 1, rank: 1, map: 1, hqmap: 1, facmap: 1, flow: 1, compare: 1, stock: 1, diag: 1, tech: 1, value: 1, theory: 1, flowinv: 1, world: 1 }; // 상장기업 분석 특별관 전체가 관리자 전용
  var UNLOCKED = !!(window.GB && GB.vault && GB.vault.unlocked());
  if (ADMIN[page] && window.GB && GB.adminGate) GB.adminGate();
  var nav = items.filter(function (it) { return UNLOCKED || !ADMIN[it[0]]; }).map(function (it) {
    var on = it[0] === page || (page === "market" && it[0] === "rank" && false);
    return '<a href="' + it[2] + '"' + (on ? ' class="on" aria-current="page"' : "") + ">" + it[1] + (ADMIN[it[0]] ? '<i class="hall-adm" title="관리자 전용">관리자</i>' : "") + "</a>";
  }).join("") + (UNLOCKED ? '<button type="button" class="hall-auth" data-adm="out">로그아웃</button>' : '<button type="button" class="hall-auth" data-adm="in">관리자 로그인</button>');
  s.insertAdjacentHTML("beforebegin",
    '<header class="hall-top"><div class="hall-in">' +
    '<div class="hall-brand"><a href="index.html">박종혁의 지역산업·공간정보 스마트 분석</a><span aria-hidden="true">›</span><span class="hall-badge">특별관</span><span>증시·상장기업 분석</span><button type="button" class="hall-qn" aria-label="빠른 이동: 메뉴·지표 찾기(Ctrl+K)">빠른 이동 <kbd>Ctrl K</kbd></button><button type="button" class="hall-qn hall-copy" data-copylink aria-label="현재 분석 링크 복사">현재 분석 링크 복사</button></div>' +
    "<h1>" + esc(s.getAttribute("data-title")) + '</h1><p class="hall-desc">' + esc(s.getAttribute("data-desc")) + '</p><p class="hall-asof" id="hall-asof"></p>' +
    '<p class="hall-notice" role="note"><b>투자 권유 아님</b><span class="hn-l">이 특별관은 관리자 개인의 학습·연구용 기록으로, 공개 자료를 정리해 보여 드리는 정보 제공용입니다. 특정 종목의 매수·매도를 권하지 않으며, 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다.</span><span class="hn-s">학습·연구용 정보이며 매수·매도를 권하지 않습니다</span><button type="button" class="hall-notice-more">자세히</button></p>' +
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
  /* 처음 열 때(브라우저 세션마다 한 번) 이용 안내창 */
  function notice(force) {
    var seen = false; try { seen = sessionStorage.getItem("gbs.notice") === "1"; } catch (e) {}
    if (seen && !force) return;
    var ov = document.createElement("div"); ov.className = "hn-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "hn-t");
    ov.innerHTML = '<div class="hn-box"><div class="hn-body"><p class="hn-k">증시·상장기업 분석 특별관 이용 안내</p><h2 id="hn-t">투자 권유가 아닌 <br>학습·연구용 정보입니다</h2>' +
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
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { notice(false); }); else notice(false);
  if (page !== "theory") { var ts = document.createElement("script"); ts.src = "assets/tsort.js?v=20261205s1"; document.head.appendChild(ts); }
  /* 표·그림 카드 아래 출처 줄(assets/gb-core.js GB.DataSourceFooter): 카드 안에 출처 표시가 따로 없을 때만 붙인다 */
  var SRC = { hqmap: "금융감독원 전자공시시스템 상장기업 개황", facmap: "한국산업단지공단 「전국등록공장현황」, 금융감독원 전자공시시스템",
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
})();
