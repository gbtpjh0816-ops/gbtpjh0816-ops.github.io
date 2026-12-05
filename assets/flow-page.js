/* 업종·지역 흐름 화면 */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SIDO = { "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주" };
  var SHORT = { "10": "식료품", "11": "음료", "12": "담배", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "69": "임대", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var PAL = ["#102347", "#d0312d", "#2a9d8f", "#e07b00", "#7b4fa3", "#1f5fbf", "#b58a2a", "#5d6778"];
  var G, S, MAP, W = [], N = 0, mkt = "all", per = 52, sel = [], wkI = 0, regSel = ["37", "22"], regPer = 52, xMode = "share", timer = 0;
  var yrSt = { k: "cap", d: -1 }, regSt = { k: "cap", d: -1 };

  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function eok(v) { return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function J(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function nm(k) { return SHORT[k] || (S && S.ind[k]) || k; }
  function gid(k, m) { return "ind-" + (m || mkt) + "-" + k; }
  function heat(v, lim) { if (v === null || v === undefined || !isFinite(v)) return "background:#f6f7f9;color:#9aa3b2"; var a = Math.min(1, Math.abs(v) / lim), al = (0.1 + 0.8 * a).toFixed(2); return "background:rgba(" + (v >= 0 ? "208,49,45," : "31,95,191,") + al + ");color:" + (a > 0.55 ? "#fff" : "#1b2333"); }
  var SV = "http://www.w3.org/2000/svg";
  function el(p, n, a, t) { var e = document.createElementNS(SV, n); for (var k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; p.appendChild(e); return e; }
  function nice(lo, hi, n) { var r = hi - lo || 1, st = Math.pow(10, Math.floor(Math.log10(r / n))), e = r / n / st; st *= e >= 5 ? 5 : e >= 2 ? 2 : 1; var a = []; for (var v = Math.ceil(lo / st) * st; v <= hi; v += st) a.push(v); return a; }
  function segBind(id, attr, fn) { Array.prototype.forEach.call($(id).children, function (b) { b.onclick = function () { Array.prototype.forEach.call($(id).children, function (x) { x.className = x === b ? "on" : ""; }); fn(b.getAttribute(attr)); }; }); }
  function xlBtn(host, fn) { var b = document.createElement("button"); b.type = "button"; b.className = "xl"; b.innerHTML = "<b>X</b>엑셀"; b.style.marginLeft = "auto"; b.onclick = fn; $(host).appendChild(b); }

  Promise.all([J("data/market/groups.json"), J("data/market/stocks.json"), J("data/region/map/kr.json")]).then(function (a) {
    G = a[0]; S = a[1]; MAP = a[2]; W = G.meta.weeks; N = W.length; wkI = N - 1;
    hallAsof(dt(G.meta.date) + " 종가까지 · 2020년 첫 거래일 = 100 · 매 거래일 갱신");
    segBind("mSeg", "data-m", function (m) { mkt = m; sel = []; initSel(); chips(); line(); rrgInit(); yearTbl(); });
    segBind("pSeg", "data-p", function (p) { per = +p; line(); });
    segBind("rpSeg", "data-p", function (p) { regPer = p; kmap(); regLine(); regTbl(); });
    segBind("xSeg", "data-x", function (x) { xMode = x; matrix(); });
    initSel(); chips(); line(); rrgInit(); yearTbl(); kmap(); regLine(); regTbl(); matrix(); method();
    if (window.hallZoom) { hallZoom($("aH"), $("lineBox"), "업종 지수 비교", function () { setTimeout(line, 30); }); hallZoom($("rH"), $("rrg").parentNode, "업종 상대순환 그래프", null); hallZoom($("mH"), $("mapBox"), "본사 지역별 주가 지도", null); }
    xlBtn("yH", yearXlsx); xlBtn("xH", matrixXlsx);
  }).catch(function (e) { hallAsof("자료를 불러오지 못했습니다."); console.error(e); });

  function secList(m) { return Object.keys(G.g).filter(function (g) { return g.indexOf("ind-" + (m || mkt) + "-") === 0; }).map(function (g) { return { g: g, k: g.split("-")[2], o: G.g[g] }; }).sort(function (a, b) { return b.o.cap - a.o.cap; }); }
  function initSel() { if (!sel.length) sel = secList().slice(0, 6).map(function (x) { return x.k; }); }
  function chips() {
    $("secChips").innerHTML = secList().filter(function (x) { return x.o.n >= 3; }).slice(0, 30).map(function (x) { var i = sel.indexOf(x.k); return '<button data-k="' + x.k + '"' + (i >= 0 ? ' class="on" style="background:' + PAL[i % 8] + '"' : "") + ">" + nm(x.k) + "</button>"; }).join("");
    Array.prototype.forEach.call($("secChips").children, function (b) { b.onclick = function () { var k = b.getAttribute("data-k"), i = sel.indexOf(k); if (i >= 0) sel.splice(i, 1); else if (sel.length < 8) sel.push(k); chips(); line(); }; });
  }

  /* 선 그래프(공통) */
  function lines(svgId, tipId, boxId, series, bench, back, opt) {
    opt = opt || {};
    var svg = $(svgId), narrow = $(boxId).getBoundingClientRect().width < 560, VW = opt.vw || (narrow ? 520 : 960), VH = 330, FS = narrow ? 15 : 12;
    svg.setAttribute("viewBox", "0 0 " + VW + " " + VH); svg.innerHTML = "";
    var i1 = N - 1, i0 = Math.max(0, i1 - back), m = { l: 52, r: narrow ? 120 : 150, t: 12, b: 26 };
    var xf = function (i) { return m.l + (i - i0) / Math.max(1, i1 - i0) * (VW - m.l - m.r); };
    var all = series.concat(bench ? [bench] : []), lo = Infinity, hi = -Infinity;
    all.forEach(function (s) { s.v = s.w.map(function (x) { return x / s.w[i0] * 100; }); for (var i = i0; i <= i1; i++) { lo = Math.min(lo, s.v[i]); hi = Math.max(hi, s.v[i]); } });
    var pd = (hi - lo) * 0.06 || 1; lo -= pd; hi += pd;
    var y = function (v) { return m.t + (hi - v) / (hi - lo) * (VH - m.t - m.b); };
    nice(lo, hi, 5).forEach(function (v) { el(svg, "line", { x1: m.l, x2: VW - m.r, y1: y(v), y2: y(v), stroke: v === 100 ? "#9aa3b2" : "#e8ecf2" }); el(svg, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": FS, fill: "#5d6778" }, fmt(v)); });
    var ns = narrow ? 3 : 6; for (var q = 0; q <= ns; q++) { var k = i0 + Math.round((i1 - i0) * q / ns); el(svg, "text", { x: xf(k), y: VH - 6, "text-anchor": q === 0 ? "start" : q === ns ? "end" : "middle", "font-size": FS, fill: "#5d6778" }, W[k].slice(0, 4) + "." + W[k].slice(4, 6)); }
    var labs = [];
    all.forEach(function (s, si) {
      var p = ""; for (var i = i0; i <= i1; i++) p += (i === i0 ? "M" : "L") + xf(i).toFixed(1) + " " + y(s.v[i]).toFixed(1);
      el(svg, "path", { d: p, fill: "none", stroke: s.c, "stroke-width": s.bench ? 1.6 : 2.2, "stroke-dasharray": s.bench ? "6 4" : "" });
      labs.push({ y: y(s.v[i1]), t: s.n + " " + sg(s.v[i1] - 100, 1) + "%", c: s.c });
    });
    labs.sort(function (a, b) { return a.y - b.y; }); for (var j = 1; j < labs.length; j++) if (labs[j].y - labs[j - 1].y < FS + 2) labs[j].y = labs[j - 1].y + FS + 2;
    labs.forEach(function (l) { el(svg, "text", { x: VW - m.r + 6, y: l.y + 4, "font-size": FS, "font-weight": 700, fill: l.c }, l.t); });
    var vl = el(svg, "line", { x1: 0, x2: 0, y1: m.t, y2: VH - m.b, stroke: "#102347", "stroke-dasharray": "3 3", opacity: 0 });
    var box = $(boxId), tip = $(tipId);
    box.onpointermove = function (e) {
      var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * VW, i = Math.max(i0, Math.min(i1, Math.round(i0 + (x - m.l) / (VW - m.l - m.r) * (i1 - i0))));
      vl.setAttribute("x1", xf(i)); vl.setAttribute("x2", xf(i)); vl.setAttribute("opacity", 0.8);
      tip.hidden = false; tip.innerHTML = "<b>" + dt(W[i]) + " 주</b><br>" + all.slice().sort(function (a, b) { return b.v[i] - a.v[i]; }).map(function (s) { return '<span style="color:' + (s.c === "#102347" ? "#9fb6e0" : s.c) + '">■</span> ' + s.n + " " + sg(s.v[i] - 100, 1) + "%"; }).join("<br>");
      var px = xf(i) / VW * r.width; tip.style.left = (px > r.width * 0.5 ? px - tip.offsetWidth - 12 : px + 12) + "px"; tip.style.top = "8px";
    };
    box.onpointerleave = function () { tip.hidden = true; vl.setAttribute("opacity", 0); };
  }
  function line() {
    var series = sel.filter(function (k) { return G.g[gid(k)]; }).map(function (k, i) { return { n: nm(k), w: G.g[gid(k)].w, c: PAL[sel.indexOf(k) % 8] }; });
    var b = G.g["mkt-" + mkt];
    lines("lc", "ltip", "lineBox", series, { n: mkt === "all" ? "전체 시장" : mkt === "0" ? "코스피(산출)" : "코스닥(산출)", w: b.w, c: "#8a93a3", bench: 1 }, per);
  }

  /* 상대순환 */
  var RR = [];
  function ema(a, n) { var k = 2 / (n + 1), o = []; for (var i = 0; i < a.length; i++) o.push(i ? a[i] * k + o[i - 1] * (1 - k) : a[i]); return o; }
  function emaN(a, n) { var k = 2 / (n + 1), o = [], p = null; for (var i = 0; i < a.length; i++) { if (a[i] === null) { o.push(null); continue; } p = p === null ? a[i] : a[i] * k + p * (1 - k); o.push(p); } return o; }
  function sma(a, n) { var o = [], s = 0; for (var i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; o.push(i >= n - 1 ? s / n : null); } return o; }
  function rrgInit() {
    var b = G.g["mkt-" + mkt].w;
    RR = secList().filter(function (x) { return x.o.n >= 5; }).slice(0, 12).map(function (x, i) {
      var rs = ema(x.o.w.map(function (v, j) { return v / b[j]; }), 5), av = sma(rs, 26), raw = rs.map(function (v, j) { return av[j] === null ? null : 100 * v / av[j]; });
      var ratio = emaN(raw, 3), mom = ratio.map(function (v, j) { return v === null || j < 4 || ratio[j - 4] === null ? null : 100 * v / ratio[j - 4]; });
      return { k: x.k, n: nm(x.k), cap: x.o.cap, w: x.o.w, ratio: ratio, mom: mom, c: PAL[i % 8], dash: i >= 8 };
    });
    var s = $("wk"); s.min = 34; s.max = N - 1; s.value = wkI = N - 1;
    s.oninput = function () { wkI = +this.value; rrg(); };
    $("playB").onclick = function () {
      if (timer) { clearInterval(timer); timer = 0; this.textContent = "▶ 재생"; return; }
      var bt = this; bt.textContent = "■ 멈춤"; wkI = Math.max(34, N - 1 - 52);
      timer = setInterval(function () { wkI++; s.value = wkI; rrg(); if (wkI >= N - 1) { clearInterval(timer); timer = 0; bt.textContent = "▶ 재생"; } }, 260);
    };
    rrg();
  }
  function quad(r, m) { return r >= 100 ? (m >= 100 ? "선도" : "약화") : (m >= 100 ? "개선" : "부진"); }
  var QC = { "선도": "#d0312d", "약화": "#b58a2a", "부진": "#1f5fbf", "개선": "#2a9d8f" };
  function rrg() {
    var svg = $("rrg"), VW = 620, VH = 560, m = { l: 48, r: 14, t: 14, b: 40 }; svg.innerHTML = "";
    var dev = 2;
    RR.forEach(function (s) { for (var j = Math.max(34, N - 160); j < N; j++) { if (s.ratio[j] !== null) dev = Math.max(dev, Math.abs(s.ratio[j] - 100)); if (s.mom[j] !== null) dev = Math.max(dev, Math.abs(s.mom[j] - 100)); } });
    dev = Math.min(dev * 1.05, 20);
    var x = function (v) { return m.l + (Math.max(-dev, Math.min(dev, v - 100)) + dev) / (2 * dev) * (VW - m.l - m.r); }, y = function (v) { return m.t + (dev - Math.max(-dev, Math.min(dev, v - 100))) / (2 * dev) * (VH - m.t - m.b); };
    [["선도", x(100), m.t, "rgba(208,49,45,.06)"], ["약화", x(100), y(100), "rgba(181,138,42,.07)"], ["부진", m.l, y(100), "rgba(31,95,191,.06)"], ["개선", m.l, m.t, "rgba(42,157,143,.07)"]].forEach(function (q) { el(svg, "rect", { x: q[1], y: q[2], width: (VW - m.l - m.r) / 2, height: (VH - m.t - m.b) / 2, fill: q[3] }); });
    [["선도", VW - m.r - 8, m.t + 22, "end"], ["약화", VW - m.r - 8, VH - m.b - 10, "end"], ["부진", m.l + 8, VH - m.b - 10, "start"], ["개선", m.l + 8, m.t + 22, "start"]].forEach(function (q) { el(svg, "text", { x: q[1], y: q[2], "text-anchor": q[3], "font-size": 18, "font-weight": 800, fill: QC[q[0]], opacity: 0.55 }, q[0]); });
    el(svg, "line", { x1: x(100), x2: x(100), y1: m.t, y2: VH - m.b, stroke: "#9aa3b2" }); el(svg, "line", { x1: m.l, x2: VW - m.r, y1: y(100), y2: y(100), stroke: "#9aa3b2" });
    el(svg, "text", { x: (m.l + VW - m.r) / 2, y: VH - 8, "text-anchor": "middle", "font-size": 12.5, fill: "#5d6778" }, "← 시장보다 약함 · 상대강도 수준 · 시장보다 강함 →");
    var yl = el(svg, "text", { x: 14, y: (m.t + VH - m.b) / 2, "text-anchor": "middle", "font-size": 12.5, fill: "#5d6778", transform: "rotate(-90 14 " + (m.t + VH - m.b) / 2 + ")" }, "← 약해지는 중 · 모멘텀 · 강해지는 중 →");
    var mx = Math.max.apply(null, RR.map(function (s) { return s.cap; }));
    RR.forEach(function (s) {
      var p = "", pts = [];
      for (var j = Math.max(34, wkI - 6); j <= wkI; j++) if (s.ratio[j] !== null && s.mom[j] !== null) pts.push([x(s.ratio[j]), y(s.mom[j])]);
      if (pts.length < 1) return;
      pts.forEach(function (q, i) { p += (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); if (i < pts.length - 1) el(svg, "circle", { cx: q[0], cy: q[1], r: 2.2, fill: s.c, opacity: 0.5 }); });
      el(svg, "path", { d: p, fill: "none", stroke: s.c, "stroke-width": 1.8, opacity: 0.7, "stroke-dasharray": s.dash ? "4 3" : "" });
      var last = pts[pts.length - 1], r = 6 + 14 * Math.sqrt(s.cap / mx);
      var c = el(svg, "circle", { cx: last[0], cy: last[1], r: r, fill: s.c, "fill-opacity": 0.82, stroke: "#fff", "stroke-width": 2, style: "cursor:pointer" });
      el(svg, "text", { x: last[0], y: last[1] - r - 4, "text-anchor": "middle", "font-size": 12.5, "font-weight": 800, fill: "#172033", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, s.n);
      c.onclick = function () { var i = sel.indexOf(s.k); if (i < 0 && sel.length < 8) sel.push(s.k); chips(); line(); $("lineBox").scrollIntoView({ behavior: "smooth", block: "center" }); };
    });
    $("wkLab").textContent = dt(W[wkI]) + " 주";
    rTable();
  }
  function rTable() {
    var t = wkI, rows = RR.map(function (s) { var r = s.ratio[t], mm = s.mom[t]; return { n: s.n, k: s.k, q: r === null || mm === null ? "-" : quad(r, mm), r: r, m: mm, r4: t >= 4 ? (s.w[t] / s.w[t - 4] - 1) * 100 : null, r13: t >= 13 ? (s.w[t] / s.w[t - 13] - 1) * 100 : null, ex13: t >= 13 ? ((s.w[t] / s.w[t - 13]) / (G.g["mkt-" + mkt].w[t] / G.g["mkt-" + mkt].w[t - 13]) - 1) * 100 : null }; });
    var ord = { "선도": 0, "약화": 1, "개선": 2, "부진": 3, "-": 4 };
    rows.sort(function (a, b) { return ord[a.q] - ord[b.q] || b.r - a.r; });
    $("rNote").textContent = dt(W[t]) + " 주 기준 · 시가총액 상위 " + RR.length + "개 업종";
    $("rTbl").innerHTML = '<table class="ht"><tr><th class="l">업종</th><th class="l">국면</th><th>상대강도</th><th>모멘텀</th><th>4주</th><th>13주</th><th>13주 시장 대비</th></tr>' + rows.map(function (r) { return '<tr><td class="l"><b>' + r.n + '</b></td><td class="l"><b style="color:' + (QC[r.q] || "#5d6778") + '">' + r.q + '</b></td><td class="l" style="text-align:right">' + fmt(r.r, 1) + '</td><td class="l" style="text-align:right">' + fmt(r.m, 1) + "</td><td><span style=\"" + heat(r.r4, 15) + '">' + sg(r.r4, 1) + '%</span></td><td><span style="' + heat(r.r13, 30) + '">' + sg(r.r13, 1) + '%</span></td><td><span style="' + heat(r.ex13, 20) + '">' + sg(r.ex13, 1) + "%p</span></td></tr>"; }).join("") + "</table>";
  }

  /* 연도 수익률 */
  function sortable(id, cols, rows, st, render) {
    var L = rows.slice(); var c = cols.filter(function (x) { return x.id === st.k; })[0];
    if (c) L.sort(function (a, b) { var x = c.v(a), y = c.v(b); if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1; return (typeof x === "string" ? x.localeCompare(y, "ko") : x - y) * st.d; });
    var h = "<table class=\"ht\"><tr>" + cols.map(function (c) { return '<th data-c="' + c.id + '" class="sk' + (c.l ? " l" : "") + (st.k === c.id ? " on " + (st.d > 0 ? "asc" : "desc") : "") + '">' + c.h + "</th>"; }).join("") + "</tr>";
    L.forEach(function (o) { h += "<tr" + (o.hl ? ' style="font-weight:800"' : "") + ">" + cols.map(function (c) { return c.l ? '<td class="l">' + c.f(o) + "</td>" : "<td>" + c.f(o) + "</td>"; }).join("") + "</tr>"; });
    $(id).innerHTML = h + "</table>";
    Array.prototype.forEach.call($(id).querySelectorAll("th[data-c]"), function (th) { th.onclick = function () { var k = th.getAttribute("data-c"); if (st.k === k) st.d = -st.d; else { st.k = k; st.d = k === "nm" ? 1 : -1; } render(); }; });
  }
  function yearRows() { return secList().filter(function (x) { return x.o.n >= 3; }).map(function (x) { return { nm: nm(x.k), k: x.k, n: x.o.n, cap: x.o.cap, yr: x.o.yr, cum: (x.o.last / 100 - 1) * 100 }; }); }
  function yearTbl() {
    var ys = G.meta.years, bm = G.g["mkt-" + mkt], rows = yearRows();
    rows.unshift({ nm: (mkt === "all" ? "전체 시장" : mkt === "0" ? "코스피 전체(산출)" : "코스닥 전체(산출)"), n: bm.n, cap: bm.cap, yr: bm.yr, cum: (bm.last / 100 - 1) * 100, hl: 1 });
    var cols = [{ id: "nm", h: "업종", l: 1, v: function (o) { return o.nm; }, f: function (o) { return o.nm; } }, { id: "n", h: "종목", v: function (o) { return o.n; }, f: function (o) { return '<span>' + o.n + "</span>"; } }, { id: "cap", h: "시가총액", v: function (o) { return o.cap; }, f: function (o) { return "<span>" + eok(o.cap) + "</span>"; } }];
    ys.forEach(function (y, i) { cols.push({ id: "y" + y, h: y + (i === 0 ? "*" : i === ys.length - 1 ? "(올해)" : ""), v: function (o) { return o.yr[y]; }, f: function (o) { return '<span style="' + heat(o.yr[y], 60) + '">' + sg(o.yr[y], 1) + "%</span>"; } }); });
    cols.push({ id: "cum", h: "2020년~ 누적", v: function (o) { return o.cum; }, f: function (o) { return '<span style="' + heat(o.cum, 150) + ';font-weight:800">' + sg(o.cum, 1) + "%</span>"; } });
    sortable("yTbl", cols, rows, yrSt, yearTbl);
  }
  function yearXlsx() {
    var ys = G.meta.years, hd = ["업종 코드", "업종", "종목 수", "시가총액(억 원)"].concat(ys.map(function (y) { return y + "년 수익률(%)"; })).concat(["2020년 첫 거래일 이후 누적(%)"]);
    var rows = [["업종별 연도 수익률 — " + (mkt === "all" ? "전체" : mkt === "0" ? "코스피" : "코스닥") + " (이 사이트 산출 업종 지수)"], [dt(G.meta.date) + " 종가까지 · " + G.meta.method], [], hd];
    yearRows().forEach(function (o) { rows.push([o.k, o.nm, o.n, o.cap].concat(ys.map(function (y) { return o.yr[y]; })).concat([o.cum])); });
    XLSX_LITE.download("업종별_연도수익률_" + G.meta.date + ".xlsx", [{ name: "업종별 연도 수익률", head: 3, freeze: 4, widths: [9, 24, 8, 14, 11, 11, 11, 11, 11, 11, 11, 14], rows: rows }, srcSheet()]);
  }
  function srcSheet() { return { name: "출처·방법", head: 0, widths: [16, 110], rows: [["항목", "내용"], ["출처", G.meta.src + " (공공데이터포털)"], ["이용허락범위", "주식시세정보: 공공누리 제4유형(출처표시·비영리·변경금지), 한국거래소 권리 포함"], ["산출 방법", G.meta.method + " — 이 사이트가 산출한 값이며 공식 지수가 아님"], ["검증", "유가증권시장 전체 산출 지수와 코스피(한국은행 ECOS) 일별 수익률 상관계수 " + G.meta.check.corr + ", 연간 추적오차 " + G.meta.check.te_annual_pct + "%"], ["한계", "현재 상장 종목만 포함(상장폐지 종목 제외)하여 생존 편향이 있음, 상장주식수는 현재 값"], ["작성", "박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr) — 비영리, 투자 권유 아님"]] }; }

  /* 지역 */
  function regRet(o) {
    var w = o.w, n = w.length;
    if (regPer === "ytd") return o.yr[G.meta.years[G.meta.years.length - 1]];
    if (regPer === "all") return (w[n - 1] / w[0] - 1) * 100;
    var p = +regPer; return n - 1 - p >= 0 ? (w[n - 1] / w[n - 1 - p] - 1) * 100 : null;
  }
  function kmap() {
    var svg = $("kmap"); svg.setAttribute("viewBox", "0 0 " + MAP.w + " " + MAP.h); svg.innerHTML = "";
    var vals = {}, mx = 1; MAP.sido.forEach(function (s) { var o = G.g["sido-" + s.id]; vals[s.id] = o ? regRet(o) : null; if (vals[s.id] !== null) mx = Math.max(mx, Math.abs(vals[s.id])); });
    var base = regRet(G.g["mkt-all"]);
    MAP.sido.forEach(function (s) {
      var v = vals[s.id], d = v === null ? null : v - base, a = v === null ? 0 : Math.min(1, Math.abs(v) / mx);
      var fill = v === null ? "#e5e8ee" : "rgba(" + (v >= 0 ? "208,49,45," : "31,95,191,") + (0.12 + 0.75 * a).toFixed(2) + ")";
      var p = el(svg, "path", { d: s.d, fill: fill, class: regSel.indexOf(s.id) >= 0 ? "sel" : "" });
      p.onclick = function () { var i = regSel.indexOf(s.id); if (i >= 0) regSel.splice(i, 1); else if (regSel.length < 6) regSel.push(s.id); kmap(); regLine(); };
      p.onpointermove = function (e) { var o = G.g["sido-" + s.id], tip = $("mtip"), r = $("mapBox").getBoundingClientRect(); tip.hidden = false; tip.innerHTML = "<b>" + SIDO[s.id] + "</b><br>상장기업 " + (o ? o.n : 0) + "개 · 시가총액 " + (o ? eok(o.cap) : "-") + "<br>수익률 " + sg(v, 1) + "% (전체 대비 " + sg(d, 1) + "%p)"; tip.style.left = (e.clientX - r.left + 14) + "px"; tip.style.top = (e.clientY - r.top + 10) + "px"; };
      p.onpointerleave = function () { $("mtip").hidden = true; };
    });
    var OFF = { "11": [70, -70], "23": [-95, 10], "29": [-110, -55], "25": [-120, 70], "24": [-120, 20], "21": [90, 40], "26": [95, -10], "22": [-5, 0] };
    MAP.sido.forEach(function (s) {
      var v = vals[s.id]; if (v === null) return; var o = OFF[s.id], big = !o, lx = s.x + (o ? o[0] : 0), ly = s.y + (o ? o[1] : 0);
      if (o && (o[0] || o[1])) { el(svg, "line", { x1: s.x, y1: s.y, x2: lx, y2: ly - 8, stroke: "#5d6778", "stroke-width": 1.5, "pointer-events": "none" }); el(svg, "circle", { cx: s.x, cy: s.y, r: 4, fill: "#102347", "pointer-events": "none" }); }
      el(svg, "text", { x: lx, y: ly, "text-anchor": "middle", "font-size": big ? 30 : 23, "font-weight": 800, fill: "#172033", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke", "pointer-events": "none" }, SIDO[s.id]);
      el(svg, "text", { x: lx, y: ly + (big ? 32 : 25), "text-anchor": "middle", "font-size": big ? 26 : 21, "font-weight": 700, fill: v >= 0 ? "#b3221c" : "#1a56b0", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke", "pointer-events": "none" }, sg(v, 1) + "%");
    });
    el(svg, "text", { x: MAP.w - 20, y: MAP.h - 20, "text-anchor": "end", "font-size": 22, fill: "#5d6778" }, "전체 시장 " + sg(base, 1) + "%");
  }
  function regBack() { return regPer === "all" ? 999 : regPer === "ytd" ? (function () { var y = G.meta.years[G.meta.years.length - 1], i = W.length - 1; while (i > 0 && W[i - 1].slice(0, 4) >= y) i--; return W.length - i; })() : +regPer; }
  function regLine() {
    var series = regSel.filter(function (k) { return G.g["sido-" + k]; }).map(function (k, i) { return { n: SIDO[k], w: G.g["sido-" + k].w, c: PAL[i % 8] }; });
    lines("rlc", "rltip", "rlBox", series, { n: "전체 시장", w: G.g["mkt-all"].w, c: "#8a93a3", bench: 1 }, regBack(), { vw: 620 });
  }
  function regTbl() {
    var rows = Object.keys(SIDO).filter(function (k) { return G.g["sido-" + k]; }).map(function (k) { var o = G.g["sido-" + k], w = o.w, n = w.length; return { nm: SIDO[k], k: k, n: o.n, cap: o.cap, r4: (w[n - 1] / w[n - 5] - 1) * 100, r52: (w[n - 1] / w[n - 53] - 1) * 100, ytd: o.yr[G.meta.years[G.meta.years.length - 1]], cum: (o.last / 100 - 1) * 100, hl: k === "37" || k === "22" }; });
    var cols = [{ id: "nm", h: "시도", l: 1, v: function (o) { return o.nm; }, f: function (o) { return o.nm; } }, { id: "n", h: "기업", v: function (o) { return o.n; }, f: function (o) { return "<span>" + o.n + "</span>"; } }, { id: "cap", h: "시가총액", v: function (o) { return o.cap; }, f: function (o) { return "<span>" + eok(o.cap) + "</span>"; } },
      { id: "r4", h: "4주", v: function (o) { return o.r4; }, f: function (o) { return '<span style="' + heat(o.r4, 15) + '">' + sg(o.r4, 1) + "%</span>"; } }, { id: "r52", h: "52주", v: function (o) { return o.r52; }, f: function (o) { return '<span style="' + heat(o.r52, 60) + '">' + sg(o.r52, 1) + "%</span>"; } },
      { id: "ytd", h: "올해", v: function (o) { return o.ytd; }, f: function (o) { return '<span style="' + heat(o.ytd, 60) + '">' + sg(o.ytd, 1) + "%</span>"; } }, { id: "cum", h: "2020년~", v: function (o) { return o.cum; }, f: function (o) { return '<span style="' + heat(o.cum, 150) + '">' + sg(o.cum, 1) + "%</span>"; } }];
    sortable("regTbl", cols, rows, regSt, regTbl);
  }

  /* 지역 × 업종 */
  function matrixData() {
    var C = function (n) { return S.cols.indexOf(n); }, ci = C("본사 시도 코드"), ii = C("업종 코드(한국표준산업분류)"), cc = C("시가총액(억 원)");
    var cell = {}, rowT = {}, colT = {}, tot = 0;
    S.rows.forEach(function (r) { var s = String(r[ci] || ""), k = String(r[ii] || "").slice(0, 2), v = r[cc] || 0; if (!SIDO[s] || !k) return; cell[s + "|" + k] = (cell[s + "|" + k] || 0) + v; rowT[s] = (rowT[s] || 0) + v; colT[k] = (colT[k] || 0) + v; tot += v; });
    var cols = Object.keys(colT).sort(function (a, b) { return colT[b] - colT[a]; }).slice(0, 12), rows = Object.keys(rowT).sort(function (a, b) { return rowT[b] - rowT[a]; });
    return { cell: cell, rowT: rowT, colT: colT, tot: tot, cols: cols, rows: rows };
  }
  function matrix() {
    var M = matrixData(), h = '<table class="ht"><tr><th class="l">시도</th><th>시가총액</th>' + M.cols.map(function (k) { return "<th>" + nm(k) + "</th>"; }).join("") + "</tr>";
    M.rows.forEach(function (s) {
      h += "<tr" + (s === "37" || s === "22" ? ' style="font-weight:800"' : "") + '><td class="l">' + SIDO[s] + "</td><td><span>" + eok(M.rowT[s]) + "</span></td>";
      M.cols.forEach(function (k) {
        var v = M.cell[s + "|" + k] || 0, share = v / M.rowT[s] * 100, lq = v ? (v / M.rowT[s]) / (M.colT[k] / M.tot) : 0, st, tx;
        if (xMode === "share") { st = v ? "background:rgba(16,35,71," + (0.06 + 0.8 * Math.min(1, share / 60)).toFixed(2) + ");color:" + (share > 30 ? "#fff" : "#1b2333") : "color:#c3c8d0"; tx = v ? fmt(share, 1) + "%" : "-"; }
        else if (xMode === "lq") { var a = lq ? Math.min(1, Math.abs(Math.log(lq)) / Math.log(8)) : 0; st = v ? "background:rgba(" + (lq >= 1 ? "208,49,45," : "31,95,191,") + (0.08 + 0.75 * a).toFixed(2) + ");color:" + (a > 0.6 ? "#fff" : "#1b2333") : "color:#c3c8d0"; tx = v ? fmt(lq, 2) : "-"; }
        else { st = v ? "background:rgba(16,35,71," + (0.06 + 0.8 * Math.min(1, Math.sqrt(v / 200000))).toFixed(2) + ");color:" + (v > 60000 ? "#fff" : "#1b2333") : "color:#c3c8d0"; tx = v ? eok(v) : "-"; }
        h += '<td><span style="' + st + '">' + tx + "</span></td>";
      });
      h += "</tr>";
    });
    $("xTbl").innerHTML = h + "</table>";
  }
  function matrixXlsx() {
    var M = matrixData(), hd = ["시도", "시가총액 합계(억 원)"].concat(M.cols.map(nm));
    var a = [["지역별 상장기업의 업종 구성 — 시가총액(억 원)"], [dt(S.meta.date) + " 종가 기준"], [], hd], b = [["지역 안 비중(%)"], [], [], hd], c = [["입지계수(LQ)"], [], [], hd];
    M.rows.forEach(function (s) { var v = M.cols.map(function (k) { return M.cell[s + "|" + k] || 0; }); a.push([SIDO[s], M.rowT[s]].concat(v)); b.push([SIDO[s], M.rowT[s]].concat(v.map(function (x) { return x / M.rowT[s] * 100; }))); c.push([SIDO[s], M.rowT[s]].concat(v.map(function (x, i) { return x ? (x / M.rowT[s]) / (M.colT[M.cols[i]] / M.tot) : 0; }))); });
    var wd = [8, 16].concat(M.cols.map(function () { return 13; }));
    XLSX_LITE.download("지역별_업종구성_" + S.meta.date + ".xlsx", [{ name: "시가총액", head: 3, freeze: 4, widths: wd, rows: a }, { name: "지역 안 비중", head: 3, freeze: 4, widths: wd, rows: b }, { name: "입지계수", head: 3, freeze: 4, widths: wd, rows: c }, srcSheet()]);
  }

  function method() {
    var c = G.meta.check;
    $("method").textContent = G.meta.method + ". 업종은 한국표준산업분류 중분류, 지역은 본사 소재 시도입니다. 날마다 전날과 오늘 모두 종가가 있는 종목만으로 수익률을 계산해 이어 붙이므로 신규 상장 종목은 상장 다음 날부터 들어갑니다.";
    $("check").innerHTML = [["코스피와 일별 수익률 상관계수", fmt(c.corr, 4)], ["연간 추적오차", fmt(c.te_annual_pct, 2) + "%"], ["검증 기간", dt(c.from) + "~" + dt(c.to) + " · " + fmt(c.days) + "일"], ["누적 수익률(산출 / 코스피)", sg(c.cum_mine_pct, 1) + "% / " + sg(c.cum_kospi_pct, 1) + "%"]].map(function (x) { return "<div>" + x[0] + "<b>" + x[1] + "</b></div>"; }).join("");
  }
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (G) { line(); regLine(); } }, 150); });
})();
