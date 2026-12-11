/* 대가 기준 우량주(guru.html, 관리자 전용) — data/market/guru.json(요약·선별)과 guru/<끝 두 자리>.json(기준별 근거), scripts/build_guru.py.
 * 책에 적힌 공개 기준을 재무제표에 대입한 연구용 분류이며 매수·매도 판단을 하지 않는다. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var NS = "http://www.w3.org/2000/svg";
  var D = null, SC = {}, MK = "all", GK = "avg", GR = "all", CUR = null, ALL = false, BH = "1y";
  var GO = ["buf", "lyn", "gra", "grb", "nef", "fis", "tem", "dre", "one", "pio"];
  var SHORT = { buf: "버핏", lyn: "린치", gra: "그레이엄", grb: "그린블라트", nef: "네프", fis: "피셔", tem: "템플턴", dre: "드레먼", one: "오닐", pio: "피오트로스키" };
  var GD = {
    buf: "오래 꾸준히 높은 자기자본이익률을 내고, 빚이 적고, 남긴 이익을 잘 굴리는 ‘좋은 사업’을 채권보다 나은 값에 사는가",
    lyn: "이익 성장에 비해 PER이 낮은가(PEG), 빚과 재고가 건전한가",
    gra: "크고 튼튼하며 오래 흑자·배당을 이어 온 회사를 이익·자산 대비 싸게 사는가(방어적 투자자 기준)",
    grb: "좋은 사업(높은 투하자본수익률)을 싼 값(높은 이익수익률)에 사는가 — 두 순위의 합",
    nef: "시장보다 PER이 크게 낮으면서 적당히 성장하고 배당도 주는가(저PER 총수익 전략)",
    fis: "매출 대비 시가총액(PSR)이 낮은 성장 기업인가",
    tem: "비관이 클 때, 자기 과거·시장·5년 뒤 이익에 비해 싼 좋은 회사를 사는가",
    dre: "시장에서 인기 없는 저PER 종목 가운데 재무가 튼튼하고 수익성·배당·성장이 시장 이상인 중견 이상 회사인가",
    one: "이익이 빠르게 늘고(C·A) 주가가 신고가 근처에서 시장을 이끄는(N·L) 성장 주도주인가",
    pio: "흑자·현금·개선 9개 항목으로 본 재무 상태가 좋아지는 중인가"
  };
  function esc(t) { return window.GB && GB.escapeHtml ? GB.escapeHtml(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function eok(v) { if (v === null || v === undefined) return "-"; return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v, 0) + "억"; }
  function gs(v) { if (v === null || v === undefined) return '<span class="gs g0">-</span>'; return '<span class="gs ' + (v >= 85 ? "g9" : v >= 70 ? "g7" : v >= 50 ? "g5" : "g3") + '">' + v + "</span>"; }
  function gd(g) { return g ? '<span class="gd ' + ({ "우수": "a", "양호": "b", "보통": "c", "취약": "d" }[g] || "") + '">' + esc(g) + "</span>" : '<span class="note">-</span>'; }
  function zn(z, gap) { if (!z) return "-"; return '<span class="zn ' + (z === "저평가 구간" ? "lo" : z === "고평가 구간" ? "hi" : "mid") + '">' + esc(z) + "</span>" + (gap !== null && gap !== undefined ? ' <small class="rk">' + (gap > 0 ? "+" : "") + fmt(gap, 0) + "%</small>" : ""); }
  function indn(k) { return (D.meta.ind && D.meta.ind[k]) || ("산업분류 " + k); }
  function irk(s, nm) { return s.ir ? (nm ? '<small class="cd">' + esc(indn(s.ind)) + "</small><br>" : "") + s.ir + " / " + s.in : "-"; }
  function mkt(m) { return m === "0" ? "코스피" : m === "1" ? "코스닥" : ""; }
  function el(p, n, a, t) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; p.appendChild(e); return e; }
  function gname(k) { var g = D.meta.gurus.filter(function (x) { return x.k === k; })[0]; return g ? g.name : k; }
  function list() { return Object.keys(D.s).map(function (c) { var s = D.s[c]; s.code = c; return s; }); }
  function bind(box) { Array.prototype.forEach.call($(box).querySelectorAll("tr.rw"), function (tr) { tr.onclick = function () { show(tr.getAttribute("data-c")); $("out").scrollIntoView({ behavior: "smooth" }); }; }); }

  function selTable() {
    var L = list().filter(function (s) { return s.sel && (MK === "all" || s.m === MK); }).sort(function (a, b) { return a.sel - b.sel; });
    $("selt").textContent = fmt(L.length) + "곳 · 재무 품질·대가 점수·현재 가격 세 관문을 모두 통과";
    var h = '<table class="wt"><tr><th>순번</th><th class="l">종목</th><th>품질</th>' + GO.map(function (k) { return "<th>" + (k === "pio" ? "피오트<br>로스키" : k === "grb" ? "그린<br>블라트" : SHORT[k]) + "</th>"; }).join("") + "<th>대가<br>평균</th><th>70점<br>이상</th><th>업종<br>순위</th><th>현재 가격 위치<br><small>적정가치 중심 대비</small></th><th>시가총액</th><th>적정가치<br>중심</th><th>ROE<br><small>3년 평균</small></th><th>PER</th></tr>";
    h += (ALL ? L : L.slice(0, 30)).map(function (s) {
      return '<tr class="rw" data-c="' + esc(s.code) + '"><td>' + s.sel + '</td><td class="l"><b>' + esc(s.name) + '</b><br><small class="cd">' + esc(s.code) + " · " + mkt(s.m) + " · " + esc(s.type) + "</small></td><td>" + gd(s.grade) + "</td>" +
        GO.map(function (k) { return "<td>" + gs(s.sc[k]) + "</td>"; }).join("") + "<td><b>" + fmt(s.avg, 1) + "</b></td><td>" + s.n70 + "명</td><td>" + irk(s) + "</td><td>" + zn(s.zone, s.gap) + "</td><td>" + eok(s.cap) + "</td><td>" + eok(s.fc) + "</td><td>" + fmt(s.roe, 1) + "%</td><td>" + fmt(s.per, 1) + "배</td></tr>";
    }).join("") + "</table>";
    $("sel").innerHTML = (L.length ? h : '<p class="note">지금 기준으로 세 관문을 모두 통과한 회사가 없습니다.</p>') + (L.length > 30 ? '<div class="chips" style="margin-top:8px"><button type="button" id="selAll">' + (ALL ? "앞의 30곳만 보기" : "전체 " + fmt(L.length) + "곳 보기") + "</button></div>" : ""); // verify-xss: 확인(이스케이프된 값·숫자)
    bind("sel");
    if ($("selAll")) $("selAll").onclick = function () { ALL = !ALL; selTable(); };
  }
  function rankTable() {
    var key = GK, L = list().filter(function (s) { return !s.fin && (MK === "all" || s.m === MK) && (GR === "all" || (GR === "우수" ? s.grade === "우수" : s.grade === "우수" || s.grade === "양호")); });
    var gv = function (s) { return key === "avg" ? s.avg : s.sc[key]; };
    L = L.filter(function (s) { return gv(s) !== null && gv(s) !== undefined; }).sort(function (a, b) { return gv(b) - gv(a) || (b.avg || 0) - (a.avg || 0); });
    $("rkt").textContent = (key === "avg" ? GO.length + "명 평균" : gname(key)) + " 점수 상위 100 · 대상 " + fmt(L.length) + "곳";
    var h = '<table class="wt"><tr><th>순위</th><th class="l">종목</th><th>' + esc(key === "avg" ? "대가 평균" : SHORT[key] + " 점수") + "</th>" + (key === "avg" ? "" : "<th>대가 평균</th>") + "<th>품질</th><th>업종 안 순위</th><th>린치 유형</th><th>현재 가격 위치</th><th>PER</th><th>PBR</th><th>이익 성장률<br><small>연평균</small></th><th>배당수익률</th></tr>";
    h += L.slice(0, 100).map(function (s, i) {
      return '<tr class="rw" data-c="' + esc(s.code) + '"><td>' + (i + 1) + '</td><td class="l"><b>' + esc(s.name) + '</b> <small class="cd">' + esc(s.code) + " · " + mkt(s.m) + "</small></td><td>" + (key === "avg" ? "<b>" + fmt(s.avg, 1) + "</b>" : gs(gv(s))) + "</td>" + (key === "avg" ? "" : "<td>" + fmt(s.avg, 1) + "</td>") + "<td>" + gd(s.grade) + "</td><td>" + irk(s, 1) + "</td><td>" + esc(s.type) + "</td><td>" + zn(s.zone, s.gap) + "</td><td>" + fmt(s.per, 1) + "</td><td>" + fmt(s.pbr, 2) + "</td><td>" + (s.ge === null ? "-" : fmt(s.ge, 1) + "%") + "</td><td>" + (s.dy === null ? "-" : fmt(s.dy, 2) + "%") + "</td></tr>";
    }).join("") + "</table>";
    $("rk").innerHTML = h; // verify-xss: 확인(이스케이프된 값·숫자)
    bind("rk");
  }
  function criteria() {
    var h = '<table class="wt nosort"><tr><th class="l">대가 · 원전</th><th class="l">무엇을 보나</th><th class="l">기준</th><th>배점</th><th>근거</th></tr>';
    D.meta.gurus.forEach(function (g) {
      g.items.forEach(function (it, i) {
        h += (i === 0 ? '<tr class="gtop">' : "<tr>") + '<td class="l">' + (i === 0 ? "<b>" + esc(g.name) + '</b><br><small class="ad">' + esc(g.book) + "</small>" : "") + '</td><td class="l">' + esc(it[0]) + '</td><td class="l">' + esc(it[1]) + "</td><td>" + (it[2] ? it[2] + "점" : "-") + "</td><td>" + esc(it[3]) + "</td></tr>";
      });
    });
    h += '<tr class="grp"><td colspan="5">재무 품질 등급(7개 중 통과 비율: 6개 이상 우수 · 5개 양호 · 3~4개 보통 · 2개 이하 취약, 계산 가능한 점검이 5개 미만이면 등급 없음)</td></tr>';
    D.meta.qual.forEach(function (q, i) { h += '<tr><td class="l">' + (i === 0 ? "<b>재무 품질</b>" : "") + '</td><td class="l">' + esc(q[0]) + '</td><td class="l">' + esc(q[1]) + "</td><td>-</td><td>적용</td></tr>"; });
    $("crt").innerHTML = h + "</table>"; // verify-xss: 확인(이스케이프된 값)
  }
  function card(k, items, s) {
    var g = D.meta.gurus.filter(function (x) { return x.k === k; })[0], v = s.sc[k];
    var h = '<div class="gc"><div class="gt"><b>' + esc(g.name) + "</b><span>" + (v === null || v === undefined ? "-" : v) + "<small> / 100</small></span></div>" + '<div class="bk">' + esc(GD[k]) + "</div><ul>";
    (items || []).forEach(function (it, i) {
      var d = g.items[i] || ["", "", 0, ""], c = it[0] === true ? "y" : it[0] === false ? "n" : "u";
      h += '<li class="' + c + '"><b class="m">' + (it[0] === true ? "✓" : it[0] === false ? "✗" : "–") + "</b><span>" + esc(d[0]) + '<span class="tg">' + esc(d[3]) + '</span><span class="rl">' + esc(d[1]) + '</span><span class="vv">' + esc(it[1]) + '</span></span><span class="pt">' + (d[2] ? d[2] + "점" : "") + "</span></li>";
    });
    h += "</ul>";
    if (k === "grb") h += '<p class="note" style="margin:6px 0 0">점수는 마법공식 순위의 백분위입니다(1위 100점, 꼴찌 0점, 대상 ' + fmt(D.meta.n_mf) + "곳).</p>";
    if (k === "one") h += '<p class="note" style="margin:6px 0 0">CAN SLIM 일곱 글자 중 기관 보유(I)·시장 방향(M)은 자료가 없어 뺐고, 최근 분기 이익(C)은 연간 이익으로 대신했습니다.</p>';
    if (k === "tem") h += '<p class="note" style="margin:6px 0 0">템플턴은 책에 정해진 숫자 기준을 두지 않아, 원칙(최대 비관·과거·시장·미래 이익 대비 싼 가격)을 이 사이트가 숫자로 옮겼습니다(모두 ‘적용’).</p>';
    if (k === "pio") h += '<p class="note" style="margin:6px 0 0">점수는 F점수 ÷ 계산된 항목 수 × 100입니다. 9개 항목 하나하나는 ‘심층 재무’ 화면에 있습니다.</p>';
    return h + "</div>";
  }
  function fvBox(S, s) {
    var fv = S.fv || [];
    if (!fv.length || s.fc === null || s.fc === undefined) {
      var t = '<p class="res">적정가치 중심: 산정 불가</p><p class="note">' + esc(s.fvx || "이익이 적자이거나 자본이 마이너스라 추정하지 않았습니다.") + "</p>";
      if (fv.length) t += '<table class="mini noxl"><tr><td class="l"><b>방식</b></td><td><b>추정 시가총액</b></td></tr>' + fv.map(function (f) { return '<tr><td class="l">' + esc(f[0]) + "</td><td>" + (f[2] === null ? "추정 불가(0 이하)" : eok(f[2])) + "</td></tr>"; }).join("") + "</table>";
      $("fv").innerHTML = t; // verify-xss: 확인(이스케이프된 값·숫자)
      return;
    }
    var h = '<table class="mini noxl"><tr><td class="l"><b>방식</b></td><td><b>추정 시가총액</b></td><td><b>현재 위치</b></td></tr>' + fv.map(function (f) { var d = s.cap && f[2] ? (s.cap / f[2] - 1) * 100 : null; return '<tr><td class="l">' + esc(f[0]) + '<br><small class="ad">' + esc(f[1]) + "</small></td><td>" + (f[2] === null ? "추정 불가(0 이하)" : eok(f[2])) + '</td><td class="' + (d > 0 ? "up" : "dn") + '">' + (d === null ? "-" : (d > 0 ? "+" : "−") + fmt(Math.abs(d), 0) + "%") + "</td></tr>"; }).join("") + "</table>";
    h += '<svg id="fvC" viewBox="0 0 520 120" role="img" aria-label="적정가치 추정과 현재 시가총액"></svg>';
    h += '<p class="res">현재 시가총액 ' + eok(s.cap) + " · 추정 중심 " + eok(s.fc) + " → " + (s.zone ? esc(s.zone) : "-") + (s.gap !== null ? "(" + (s.gap > 0 ? "+" : "") + fmt(s.gap, 0) + "%)" : "") + "</p>";
    h += '<p class="note">주가로 바꾸면 추정 중심은 1주 약 ' + fmt(s.fpx) + "원(현재 " + fmt(s.px) + "원)입니다. 가정(요구수익률·업종 PER·이익 지속 기간)에 따라 크게 달라지는 모형 값이며 목표가가 아닙니다. 요구수익률은 회사채 3년(BBB-) " + fmt(D.meta.rate.bbb, 2) + "%입니다.</p>";
    $("fv").innerHTML = h; // verify-xss: 확인(이스케이프된 값·숫자)
    var g = $("fvC"), vals = fv.map(function (f) { return f[2]; }).concat([s.cap]).filter(function (v) { return v !== null; });
    var lo = 0, hi = Math.max.apply(null, vals) * 1.08, W = 520, m = { l: 12, r: 12 }, x = function (v) { return m.l + (W - m.l - m.r) * (v - lo) / (hi - lo); };
    if (s.flo !== null && s.fhi !== null) el(g, "rect", { x: x(s.flo), y: 44, width: Math.max(2, x(s.fhi) - x(s.flo)), height: 14, fill: "#dfe5ee" });
    if (s.fc) { var c0 = x(s.fc * 0.8), c1 = x(s.fc * 1.2); el(g, "rect", { x: c0, y: 44, width: c1 - c0, height: 14, fill: "#a9b8cf" }); }
    el(g, "line", { x1: m.l, x2: W - m.r, y1: 66, y2: 66, stroke: "#999" });
    fv.forEach(function (f, i) { if (f[2] === null) return; el(g, "circle", { cx: x(f[2]), cy: 51, r: 3.5, fill: "#1d3557" }); });
    el(g, "line", { x1: x(s.cap), x2: x(s.cap), y1: 30, y2: 72, stroke: "#c0392b", "stroke-width": 2.5 });
    el(g, "text", { x: Math.min(W - 60, Math.max(40, x(s.cap))), y: 24, "text-anchor": "middle", "font-size": 12, fill: "#c0392b", "font-weight": "bold" }, "현재 " + eok(s.cap));
    for (var k = 0; k <= 4; k++) { var v = lo + (hi - lo) * k / 4; el(g, "text", { x: x(v), y: 84, "text-anchor": k === 0 ? "start" : k === 4 ? "end" : "middle", "font-size": 11, fill: "#666" }, eok(v)); }
    el(g, "rect", { x: m.l, y: 96, width: 14, height: 9, fill: "#a9b8cf" }); el(g, "text", { x: m.l + 18, y: 104, "font-size": 11, fill: "#444" }, "적정 구간(중심 ±20%)");
    el(g, "rect", { x: m.l + 150, y: 96, width: 14, height: 9, fill: "#dfe5ee" }); el(g, "text", { x: m.l + 168, y: 104, "font-size": 11, fill: "#444" }, "추정값 전체 범위");
    el(g, "circle", { cx: m.l + 290, cy: 100.5, r: 3.5, fill: "#1d3557" }); el(g, "text", { x: m.l + 298, y: 104, "font-size": 11, fill: "#444" }, "방식별 추정");
  }
  function histBox(S, s) {
    var h = S.hist || [];
    if (h.length < 2 || s.fin) { $("hist").innerHTML = '<p class="note">' + (s.fin ? "금융업은 대가 점수를 매기지 않습니다." : "비교할 과거 시점 자료가 아직 없습니다.") + "</p>"; return; }
    var t = '<svg id="hC" viewBox="0 0 960 170" style="width:100%;height:auto;max-width:960px" role="img" aria-label="대가 평균 점수 추이"></svg>';
    t += '<table class="wt nosort"><tr><th class="l">기준 시점</th><th>재무</th><th>대가 평균</th><th>품질</th>' + GO.map(function (k) { return "<th>" + esc(SHORT[k]) + "</th>"; }).join("") + "<th>업종 안 순위</th><th>가격 위치</th><th>최종 선별</th></tr>";
    t += h.map(function (x, i) {
      var last = i === h.length - 1;
      return "<tr" + (last ? ' class="on"' : "") + '><td class="l">' + (last ? "현재(" : "") + x[0].slice(0, 4) + "." + x[0].slice(4, 6) + "." + x[0].slice(6) + (last ? ")" : "") + "</td><td>" + x[1] + "년</td><td><b>" + fmt(x[2], 1) + "</b></td><td>" + gd(x[3]) + "</td>" +
        GO.map(function (k) { return "<td>" + gs(x[4][k] === undefined ? null : x[4][k]) + "</td>"; }).join("") + "<td>" + (x[8] ? x[8] + " / " + x[9] : "-") + "</td><td>" + zn(x[5], x[6]) + "</td><td>" + (x[7] ? x[7] + "번" : "-") + "</td></tr>";
    }).join("") + "</table>";
    t += '<p class="note">과거 시점은 그해 4월 첫 거래일까지 공시된 재무와 그날 시가총액·금리로 다시 매긴 점수입니다(지금 기준을 소급 적용). 대가 평균은 점수가 매겨진 대가가 6명 이상일 때만 냅니다.</p>';
    $("hist").innerHTML = t; // verify-xss: 확인(이스케이프된 값·숫자)
    var g = $("hC"), W = 960, H = 170, m = { l: 34, r: 30, t: 16, b: 26 }, n = h.length;
    var x = function (i) { return m.l + (W - m.l - m.r) * (n === 1 ? 0.5 : i / (n - 1)); }, y = function (v) { return m.t + (H - m.t - m.b) * (1 - v / 100); };
    [0, 25, 50, 70, 100].forEach(function (v) { el(g, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: v === 70 ? "#c9ced6" : "#eceef1", "stroke-dasharray": v === 70 ? "4 3" : "" }); el(g, "text", { x: m.l - 5, y: y(v) + 4, "text-anchor": "end", "font-size": 11.5, fill: "#666" }, v); });
    var pts = h.map(function (p, i) { return p[2] === null ? null : [x(i), y(p[2])]; });
    var d = ""; pts.forEach(function (p) { if (p) d += (d ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); });
    if (d) el(g, "path", { d: d, fill: "none", stroke: "#1d3557", "stroke-width": 2 });
    pts.forEach(function (p, i) { if (!p) return; el(g, "circle", { cx: p[0], cy: p[1], r: 3.5, fill: i === n - 1 ? "#c0392b" : "#1d3557" }); el(g, "text", { x: p[0], y: p[1] - 8, "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "#1d3557" }, fmt(h[i][2], 1)); });
    h.forEach(function (p, i) { el(g, "text", { x: x(i), y: H - 6, "text-anchor": "middle", "font-size": 11.5, fill: "#666" }, i === n - 1 ? "현재" : p[1] + "년 재무"); });
  }
  function btBox() {
    var bt = D.meta.bt;
    if (!bt || !bt.rows || !bt.rows.length) { $("bt").innerHTML = '<p class="note">과거 시점 시가총액 자료를 받은 뒤 계산됩니다.</p>'; return; }
    var HZ = { "1y": "1년 뒤", "3y": "3년 뒤", now: "지금까지" }, rows = bt.rows;
    $("btt").textContent = rows.length + "개 시점 · " + rows[0].day.slice(0, 4) + "~" + rows[rows.length - 1].day.slice(0, 4) + "년 4월 · 수정주가, 배당 제외";
    var pc = function (v) { return v === null || v === undefined ? "-" : '<span class="' + (v > 0 ? "up" : v < 0 ? "dn" : "") + '">' + (v > 0 ? "+" : "") + fmt(v, 1) + "%</span>"; };
    var h = '<table class="wt nosort"><tr><th class="l">고른 시점</th><th>재무</th><th>' + HZ[BH] + " 기준일</th><th>최종 선별<br><small>평균(종목 수)</small></th><th>비교 기준: 전체<br><small>평균(종목 수)</small></th><th>차이<br><small>%p</small></th><th>전체보다 오른 비율<br><small>최종 선별 중</small></th><th>코스피 지수</th><th class=\"l\">그때 고른 종목(대가 평균)</th></tr>";
    h += rows.map(function (r) {
      var a = (r.g.sel || {})[BH], b = (r.g.all || {})[BH], e = (r.end || {})[BH];
      var dd = a && b ? a.avg - b.avg : null;
      return '<tr><td class="l">' + r.day.slice(0, 4) + "." + r.day.slice(4, 6) + "." + r.day.slice(6) + "</td><td>" + r.fy + "년</td><td>" + (e ? e.slice(0, 4) + "." + e.slice(4, 6) + "." + e.slice(6) : "아직") + "</td><td>" + (a ? pc(a.avg) + " <small>(" + a.n + ")</small>" : "-") + "</td><td>" + (b ? pc(b.avg) + " <small>(" + b.n + ")</small>" : "-") + "</td><td>" + (dd === null ? "-" : "<b>" + pc(Math.round(dd * 10) / 10) + "</b>") + "</td><td>" + (a && a.win !== null ? fmt(a.win, 0) + "%" : "-") + "</td><td>" + pc((r.kospi || {})[BH]) + '</td><td class="l"><small>' + (r.sel || []).slice(0, 12).map(function (x) { return esc(x[1]) + "(" + fmt(x[2], 1) + ")"; }).join(" · ") + ((r.sel || []).length > 12 ? " 외 " + ((r.sel || []).length - 12) + "곳" : "") + (r.sel && r.sel.length ? "" : "고른 종목 없음") + "</small></td></tr>";
    }).join("") + "</table>";
    $("bt").innerHTML = h; // verify-xss: 확인(이스케이프된 값·숫자)
    // 묶음별 요약: 시점 평균(그 시점에 종목이 있는 경우만)과 전체 대비 차이, 이긴 시점 수
    var g2 = '<table class="wt nosort"><tr><th class="l">묶음(' + HZ[BH] + ")</th><th>시점 수</th><th>평균 종목 수</th><th>시점 평균 수익률</th><th>같은 시점 전체 평균</th><th>차이(%p)</th><th>전체보다 나았던 시점</th></tr>";
    bt.groups.forEach(function (gp) {
      var xs = rows.map(function (r) { var a = (r.g[gp[0]] || {})[BH], b = (r.g.all || {})[BH]; return a && b ? [a.avg, b.avg, a.n] : null; }).filter(Boolean);
      if (!xs.length) return;
      var av = xs.reduce(function (t, v) { return t + v[0]; }, 0) / xs.length, bv = xs.reduce(function (t, v) { return t + v[1]; }, 0) / xs.length, nn = xs.reduce(function (t, v) { return t + v[2]; }, 0) / xs.length;
      var w = xs.filter(function (v) { return v[0] > v[1]; }).length;
      g2 += "<tr" + (gp[0] === "sel" ? ' class="on"' : "") + '><td class="l">' + esc(gp[1]) + "</td><td>" + xs.length + "</td><td>" + fmt(nn, 0) + "</td><td>" + pc(av) + "</td><td>" + pc(bv) + "</td><td><b>" + (gp[0] === "all" ? "-" : pc(Math.round((av - bv) * 10) / 10)) + "</b></td><td>" + (gp[0] === "all" ? "-" : w + " / " + xs.length) + "</td></tr>";
    });
    $("btg").innerHTML = g2 + "</table>"; // verify-xss: 확인(이스케이프된 값·숫자)
    $("btn").textContent = "‘지금까지’는 고른 날부터 가격 기준일까지입니다. 시점이 적어 우연의 영향이 크고, 지금 상장된 회사만으로 계산해 상장폐지 회사가 빠져 있습니다(생존 편향). 과거 결과가 앞으로를 보장하지 않습니다.";
  }
  function show(code) {
    var s = D.s[code]; if (!s) { $("msg").textContent = "이 종목은 아직 계산된 자료가 없습니다."; return; }
    var sh = code.slice(-2);
    if (!SC[sh]) SC[sh] = J("data/market/guru/" + sh + ".json");
    SC[sh].then(function (o) {
      var S = o.s[code]; if (!S) return;
      CUR = code; $("msg").textContent = ""; $("out").hidden = false;
      $("nm").textContent = s.name;
      $("meta").textContent = code + " · " + (s.m === "0" ? "유가증권시장" : "코스닥") + " · 재무 " + s.fy + "년 사업보고서 · 자료 기간 " + S.years[0] + "~" + S.years[1] + "년 · 린치 유형: " + s.type;
      var sm = '<div class="sumbar">' + GO.map(function (k) { var v = s.sc[k]; return "<span>" + esc(gname(k)) + '</span><div class="sb"><i style="width:' + (v || 0) + '%;background:' + (v >= 70 ? "#1d3557" : "#8d96a3") + '"></i></div><b>' + (v === null || v === undefined ? "-" : v) + "</b>"; }).join("") + "</div>";
      sm += '<p class="res">' + (s.fin ? "금융업은 대가 점수·품질 등급을 매기지 않습니다." : "대가 평균 " + fmt(s.avg, 1) + "점 · 70점 이상 " + s.n70 + "명 · 재무 품질 " + (s.grade || "판정 불가") + "(" + s.qp + "/" + s.qn + ") · " + (s.zone || "적정가치 산정 불가") + (s.ir ? " · " + esc(indn(s.ind)) + " 안 " + s.ir + "위 / " + s.in + "곳" : "")) + (s.sel ? " → 최종 선별 " + s.sel + "번" : "") + "</p>";
      $("sum").innerHTML = sm; // verify-xss: 확인(이스케이프된 값·숫자)
      $("cards").innerHTML = s.fin ? '<p class="note">금융업(은행·보험·증권 등)은 예금·보험부채가 차입금처럼 잡혀 대가들의 부채·유동성 기준이 맞지 않아 채점하지 않습니다.</p>' : GO.map(function (k) { return card(k, S.items[k], s); }).join(""); // verify-xss: 확인(이스케이프된 값)
      $("qual").innerHTML = s.fin ? '<p class="note">금융업은 매기지 않습니다.</p>' : '<p class="res">' + gd(s.grade) + " 7개 중 " + s.qp + "개 통과(계산된 점검 " + s.qn + "개)</p>" + '<ul class="ck">' + S.q.map(function (q, i) { return '<li class="' + (q[0] === true ? "y" : q[0] === false ? "n" : "u") + '"><b>' + (q[0] === true ? "✓" : q[0] === false ? "✗" : "–") + "</b>" + esc(D.meta.qual[i][0]) + ' <small class="rk">' + esc(q[1]) + "</small></li>"; }).join("") + "</ul>"; // verify-xss: 확인(이스케이프된 값)
      fvBox(S, s);
      histBox(S, s);
      history.replaceState(null, "", "?code=" + code);
      if (window.GB && GB.setPageMeta) GB.setPageMeta({ title: s.name + " 대가 기준 점수" });
      window.HALL_EXTRA = window.HALL_EXTRA || {};
      window.HALL_EXTRA.detail = function () {
        var R = [["구분", "항목", "기준", "판정", "근거 값", "배점", "근거"]];
        if (!s.fin) GO.forEach(function (k) {
          var g = D.meta.gurus.filter(function (x) { return x.k === k; })[0];
          R.push([g.name + " " + (s.sc[k] === null || s.sc[k] === undefined ? "-" : s.sc[k] + "점"), "", "", "", "", "", ""]);
          (S.items[k] || []).forEach(function (it, i) { var d = g.items[i] || []; R.push(["", d[0], d[1], it[0] === true ? "충족" : it[0] === false ? "미충족" : "자료 없음", it[1], d[2] || "", d[3]]); });
        });
        (S.q || []).forEach(function (q, i) { R.push([i === 0 ? "재무 품질 " + (s.grade || "-") : "", D.meta.qual[i][0], D.meta.qual[i][1], q[0] === true ? "충족" : q[0] === false ? "미충족" : "자료 없음", q[1], "", "적용"]); });
        (S.fv || []).forEach(function (f, i) { R.push([i === 0 ? "적정가치(억 원)" : "", f[0], f[1], "", f[2], "", ""]); });
        return { name: "종목 채점 상세", title: s.name + " 대가 기준 채점(" + s.fy + "년 재무)", rows: R, opt: { viz: false, widths: [18, 26, 46, 10, 40, 8, 8] } };
      };
    });
  }
  function chips(id, cur, set) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (x) { x.className = x.getAttribute("data-v") === cur ? "on" : ""; x.onclick = function () { set(x.getAttribute("data-v")); chips(id, x.getAttribute("data-v"), set); }; }); }

  J("data/market/guru.json").then(function (d) {
    D = d;
    var dt = D.meta.date;
    $("asof").textContent = fmt(D.meta.n) + "곳 · 계산 " + D.meta.built + " · 가격 기준일 " + dt.slice(0, 4) + "." + dt.slice(4, 6) + "." + dt.slice(6) + ".";
    var c = D.meta.sel, r = D.meta.rate;
    $("crit").innerHTML = "① 재무 품질 <b>‘" + esc(c.grade) + "’</b> · ② 대가 " + GO.length + "명 평균 <b>" + c.avg + "점 이상</b>, 70점 이상 준 대가 <b>" + c.n70 + "명 이상</b> · ③ 현재 시가총액이 적정가치 중심의 <b>+" + c.gap + "% 이하</b>(저평가·적정 구간) · ④ 시가총액 <b>" + fmt(c.cap) + "억 원 이상</b>(거래가 너무 적은 소형주 제외). 금융업 제외, 대가 평균 높은 순." +
      ' <span class="note">요구수익률(회사채 3년 BBB-) ' + fmt(r.bbb, 2) + "% · 국고채 10년 " + fmt(r.ktb10, 2) + "%</span>"; // verify-xss: 확인(이스케이프된 값·숫자)
    $("gk").innerHTML = '<button data-v="avg">' + GO.length + '명 평균</button>' + GO.map(function (k) { return '<button data-v="' + k + '">' + esc(gname(k)) + "</button>"; }).join(""); // verify-xss: 확인(이스케이프된 값)
    $("src").textContent = D.meta.src;
    chips("mk", MK, function (v) { MK = v; selTable(); rankTable(); });
    chips("gk", GK, function (v) { GK = v; rankTable(); });
    chips("gr", GR, function (v) { GR = v; rankTable(); });
    selTable(); rankTable(); criteria(); btBox();
    chips("bth", BH, function (v) { BH = v; btBox(); });
    window.HALL_EXTRA = window.HALL_EXTRA || {};
    window.HALL_EXTRA.all = function () {
      var R = [["종목코드", "종목명", "시장", "재무 연도", "린치 유형", "재무 품질", "품질 통과", ].concat(GO.map(function (k) { return gname(k); }), ["대가 평균", "70점 이상(명)", "업종", "업종 안 순위", "업종 회사 수", "시가총액(억 원)", "적정가치 중심(억 원)", "추정 하단(억 원)", "추정 상단(억 원)", "중심 대비(%)", "가격 위치", "ROE 3년 평균(%)", "PER(배)", "PBR(배)", "이익 성장률(%)", "배당수익률(%)", "최종 선별 순번"])];
      list().sort(function (a, b) { return (b.avg || -1) - (a.avg || -1); }).forEach(function (s) {
        R.push([s.code, s.name, mkt(s.m) || "-", s.fy, s.type, s.grade || "", s.fin ? "" : s.qp + "/" + s.qn].concat(GO.map(function (k) { return s.sc[k] === undefined ? null : s.sc[k]; }), [s.avg, s.fin ? null : s.n70, indn(s.ind), s.ir || null, s.in || null, s.cap, s.fc, s.flo, s.fhi, s.gap, s.zone || "", s.roe, s.per, s.pbr, s.ge, s.dy, s.sel || null]));
      });
      return { name: "전체 점수", title: "대가 기준 점수 전체(" + fmt(D.meta.n) + "곳, 가격 기준일 " + dt + ")", rows: R, opt: { widths: [9, 18, 7, 8, 10, 8, 8].concat(GO.map(function () { return 8; }), [9, 9, 16, 8, 8, 12, 13, 11, 11, 10, 11, 11, 8, 8, 10, 10, 10]) } };
    };
    var p = new URLSearchParams(location.search).get("code");
    var first = list().filter(function (s) { return s.sel === 1; })[0];
    show(p && D.s[p] ? p : first ? first.code : (D.s["005930"] ? "005930" : Object.keys(D.s)[0]));
    $("q").oninput = function () {
      var q = this.value.trim(); if (!q) { $("hits").innerHTML = ""; return; }
      var hit = Object.keys(D.s).filter(function (c) { return D.s[c].name.indexOf(q) >= 0 || c.indexOf(q) >= 0; }).slice(0, 15);
      $("hits").innerHTML = hit.map(function (c) { return '<a data-c="' + esc(c) + '">' + esc(D.s[c].name) + " (" + esc(c) + ")</a>"; }).join("") || '<span class="note">찾는 종목이 없습니다.</span>'; // verify-xss: 확인(이스케이프된 값)
      Array.prototype.forEach.call($("hits").querySelectorAll("a"), function (a) { a.onclick = function () { $("hits").innerHTML = ""; show(a.getAttribute("data-c")); }; });
    };
  }).catch(function (e) { $("msg").textContent = "대가 기준 자료를 아직 만들지 못했습니다. DART 상세 재무 자동 수집이 끝나면 이 화면에 나타납니다." + (e && e.status ? " (" + e.status + ")" : ""); });
})();
