/* 해외 증시(world.html, 관리자 전용) — data/market/world/summary.json(scripts/build_admin_summaries.py)과 지수·종목별 파일(scripts/fetch_world_kis.py).
 * 판정·추천 없이 값과 기간 수익률만 보여 준다. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var NS = "http://www.w3.org/2000/svg";
  var S = null, FC = {}, SEL = [], PI = "1y", PS = "1y", GRP = "US", CUR = null, SORT = { k: "cap", d: -1 };
  var GN = { US: "미국(나스닥·뉴욕·아멕스)", TSE: "일본(도쿄)", HKS: "홍콩", SHS: "중국(상해)", SZS: "중국(심천)", HSX: "베트남(호치민)" };
  var EXN = { NAS: "나스닥", NYS: "뉴욕", AMS: "아멕스", TSE: "도쿄", HKS: "홍콩", SHS: "상해", SZS: "심천", HSX: "호치민", HNX: "하노이" };
  var CCY = { US: "달러", TSE: "엔", HKS: "홍콩달러", SHS: "위안", SZS: "위안", HSX: "동" };
  var DEC = { US: 2, TSE: 0, HKS: 2, SHS: 2, SZS: 2, HSX: 0 };
  var DEF = ["SPX", "COMP", "JP#NI225", "HK#HS", "SHANG", "KOSPI"];
  var COL = ["#1d3557", "#8d96a3", "#4f6d8f", "#b07a2a", "#2f6b4f", "#6b3f6b", "#a3a9b3", "#0f1f3a"];
  function esc(t) { return window.GB && GB.escapeHtml ? GB.escapeHtml(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function sg(v, d) { return v === null || v === undefined ? "-" : (v > 0 ? "+" : "") + fmt(v, d === undefined ? 1 : d); }
  function pc(v) { return v === null || v === undefined ? "<td>-</td>" : '<td class="' + (v > 0 ? "up" : v < 0 ? "dn" : "") + '">' + sg(v) + "%</td>"; }
  function dt(s) { return s ? s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6) + "." : ""; }
  function pos(o) { if (o.hi52 === null || o.lo52 === null || o.hi52 <= o.lo52) return "<td>-</td>"; var p = (o.close - o.lo52) / (o.hi52 - o.lo52) * 100; return '<td><div class="pb"><i style="left:' + Math.max(0, Math.min(100, p)).toFixed(0) + '%"></i></div></td>'; }
  function el(p, n, a, t) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; p.appendChild(e); return e; }
  function file(f) { if (!FC[f]) FC[f] = J("data/market/" + f); return FC[f]; }
  function back(day, p) {
    var y = +day.slice(0, 4), m = +day.slice(4, 6), d = day.slice(6);
    var k = { "1y": 12, "3y": 36, "5y": 60, "10y": 120 }[p]; if (!k) return "00000000";
    m -= k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    return y + ("0" + m).slice(-2) + d;
  }

  /* ── 지수 표 ── */
  function idxTable() {
    var L = S.idx.slice().sort(function (a, b) { return (b.r1y == null ? -1e9 : b.r1y) - (a.r1y == null ? -1e9 : a.r1y); });
    var h = '<table class="wt"><tr><th></th><th class="l">지수</th><th>기준일</th><th>종가</th><th>하루</th><th>1개월</th><th>올해</th><th>1년</th><th>3년</th><th>5년</th><th>1년 가격대 위치<br><small>최저 ← → 최고</small></th></tr>';
    L.forEach(function (o) {
      h += '<tr><td><input type="checkbox" data-c="' + esc(o.code) + '"' + (SEL.indexOf(o.code) >= 0 ? " checked" : "") + ' aria-label="' + esc(o.name) + ' 그래프에 넣기"></td><td class="l"><b>' + esc(o.name) + '</b> <small class="cd">' + esc(o.code) + "</small></td><td>" + dt(o.last) + "</td><td>" + fmt(o.close, 2) + "</td>" + pc(o.r1d) + pc(o.r1m) + pc(o.ytd) + pc(o.r1y) + pc(o.r3y) + pc(o.r5y) + pos(o) + "</tr>";
    });
    $("idxT").innerHTML = h + "</table>";
    Array.prototype.forEach.call($("idxT").querySelectorAll("input"), function (c) {
      c.onchange = function () { var k = c.getAttribute("data-c"); if (c.checked) { if (SEL.indexOf(k) < 0) SEL.push(k); } else SEL = SEL.filter(function (x) { return x !== k; }); idxChart(); };
    });
  }

  /* ── 여러 선을 같은 출발점 100으로 ── */
  function lines(svg, series, opt) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var W = 960, H = opt.h || 300, m = { l: 56, r: 16, t: 14, b: 26 };
    series = series.filter(function (s) { return s.t.length > 1; });
    if (!series.length) { el(svg, "text", { x: W / 2, y: H / 2, "text-anchor": "middle", "font-size": 13, fill: "#666" }, opt.empty || "고른 기간에 자료가 없습니다."); return; }
    var t0 = series.reduce(function (a, s) { return a < s.t[0] ? s.t[0] : a; }, "00000000"), tAll = {};
    series.forEach(function (s) { s.t.forEach(function (t) { if (t >= t0) tAll[t] = 1; }); });
    var T = Object.keys(tAll).sort(), xi = {}; T.forEach(function (t, i) { xi[t] = i; });
    var lo = Infinity, hi = -Infinity;
    series.forEach(function (s) { var b = null; s.p = []; s.t.forEach(function (t, i) { if (t < t0 || s.v[i] == null) return; if (b === null) b = s.v[i]; var v = opt.raw ? s.v[i] : s.v[i] / b * 100; s.p.push([xi[t], v]); lo = Math.min(lo, v); hi = Math.max(hi, v); }); });
    var pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
    var x = function (i) { return m.l + (W - m.l - m.r) * i / Math.max(1, T.length - 1); }, y = function (v) { return m.t + (H - m.t - m.b) * (hi - v) / (hi - lo); };
    for (var k = 0; k <= 4; k++) { var v = lo + (hi - lo) * k / 4; el(svg, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: "#e3e5e9" }); el(svg, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#555" }, fmt(v, opt.raw && v < 100 ? 2 : 0)); }
    if (!opt.raw && lo < 100 && hi > 100) el(svg, "line", { x1: m.l, x2: W - m.r, y1: y(100), y2: y(100), stroke: "#9aa0aa", "stroke-dasharray": "3 3" });
    var step = Math.max(1, Math.round(T.length / 8)), last = "";
    T.forEach(function (t, i) { if (i % step === 0 && t.slice(0, 6) !== last) { last = t.slice(0, 6); el(svg, "text", { x: x(i), y: H - 6, "text-anchor": "middle", "font-size": 11, fill: "#555" }, t.slice(2, 4) + "." + t.slice(4, 6)); } });
    series.forEach(function (s, j) {
      var d = ""; s.p.forEach(function (p, i) { d += (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1); });
      el(svg, "path", { d: d, fill: "none", stroke: s.c || COL[j % COL.length], "stroke-width": j === 0 ? 2.2 : 1.6 });
    });
    return { T: T, x: x, y: y, m: m, W: W, H: H };
  }
  function idxChart() {
    var L = SEL.map(function (c) { return S.idx.filter(function (o) { return o.code === c; })[0]; }).filter(Boolean);
    $("idxLg").innerHTML = L.map(function (o, j) { return '<span><i style="background:' + COL[j % COL.length] + '"></i>' + esc(o.name) + "</span>"; }).join("");
    Promise.all(L.map(function (o) { return file(o.f); })).then(function (all) {
      var day = L.length ? L[0].last : "", from = back(day, PI);
      var ser = all.map(function (a, j) { var t = [], v = []; a.d.forEach(function (d, i) { if (d >= from && a.v[i]) { t.push(d); v.push(a.v[i][3]); } }); return { t: t, v: v, c: COL[j % COL.length] }; });
      lines($("idxC"), ser, { empty: "표에서 지수를 골라 주세요." });
      window.HALL_EXTRA = window.HALL_EXTRA || {};
      window.HALL_EXTRA.idx = function () {
        var dset = {}; ser.forEach(function (x) { x.t.forEach(function (t) { dset[t] = 1; }); });
        var D = Object.keys(dset).sort(), maps = ser.map(function (x) { var m = {}; x.t.forEach(function (t, i) { m[t] = x.v[i]; }); return m; });
        return { name: "지수 비교 그래프 자료", title: "지수 종가(고른 기간)", rows: [["날짜"].concat(L.map(function (o) { return o.name + " 종가"; }))].concat(D.map(function (t) { return [t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6)].concat(maps.map(function (m) { return m[t] == null ? "" : m[t]; })); })), opt: { chart: false } };
      };
      var res = ser.map(function (s, j) { var a = s.v.filter(function (x) { return x != null; }); return a.length > 1 ? L[j].name + " " + sg((a[a.length - 1] / a[0] - 1) * 100) + "%" : ""; }).filter(Boolean);
      $("idxRes").textContent = res.length ? "고른 기간 수익률: " + res.join(" · ") : "";
    });
  }

  /* ── 종목 표 ── */
  function stkTable() {
    var q = ($("q").value || "").trim().toLowerCase();
    var L = S.stk.filter(function (o) { return o.grp === GRP && (!q || (o.name || "").toLowerCase().indexOf(q) >= 0 || (o.en || "").toLowerCase().indexOf(q) >= 0 || o.sym.toLowerCase().indexOf(q) >= 0); });
    L.sort(function (a, b) { var x = a[SORT.k], y = b[SORT.k]; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * SORT.d; });
    $("stkN").textContent = GN[GRP] + " · " + fmt(L.length) + "종목" + (q ? " (검색 결과)" : " · 시가총액 큰 순") + " · 값의 단위는 현지 통화(" + CCY[GRP] + ")";
    var H = [["cap", "순위·종목", "l"], ["ex", "거래소", ""], ["close", "종가", ""], ["r1d", "하루", ""], ["r1m", "1개월", ""], ["ytd", "올해", ""], ["r1y", "1년", ""], ["r3y", "3년", ""]];
    var h = "<table class='wt'><tr>" + H.map(function (c) { return '<th class="' + c[2] + '" data-k="' + c[0] + '">' + c[1] + (SORT.k === c[0] ? (SORT.d < 0 ? " ▼" : " ▲") : "") + "</th>"; }).join("") + "<th>1년 가격대 위치</th></tr>";
    L.slice(0, 300).forEach(function (o, i) {
      h += '<tr class="rw' + (CUR && CUR.sym === o.sym && CUR.ex === o.ex ? " on" : "") + '" data-i="' + esc(o.ex + ":" + o.sym) + '"><td class="l"><small class="rk">' + (i + 1) + "</small> <b>" + esc(o.name || o.sym) + '</b> <small class="cd">' + esc(o.sym) + "</small></td><td>" + esc(EXN[o.ex] || o.ex) + "</td><td>" + fmt(o.close, DEC[o.grp]) + "</td>" + pc(o.r1d) + pc(o.r1m) + pc(o.ytd) + pc(o.r1y) + pc(o.r3y) + pos(o) + "</tr>";
    });
    $("stkT").innerHTML = h + "</table>" + (L.length > 300 ? '<p class="note">앞의 300종목만 보입니다. 검색으로 좁혀 보세요.</p>' : "");
    Array.prototype.forEach.call($("stkT").querySelectorAll("th[data-k]"), function (th) { th.onclick = function () { var k = th.getAttribute("data-k"); SORT = { k: k, d: SORT.k === k ? -SORT.d : (k === "cap" ? -1 : -1) }; stkTable(); }; });
    Array.prototype.forEach.call($("stkT").querySelectorAll("tr.rw"), function (tr) { tr.onclick = function () { var k = tr.getAttribute("data-i").split(":"); CUR = S.stk.filter(function (o) { return o.ex === k[0] && o.sym === k[1]; })[0]; stkTable(); stkChart(); $("stkBox").scrollIntoView({ behavior: "smooth", block: "start" }); }; });
  }
  function stkChart() {
    if (!CUR) { $("stkBox").hidden = true; return; }
    $("stkBox").hidden = false;
    $("stkH").textContent = (CUR.name || CUR.sym) + " (" + CUR.sym + " · " + (EXN[CUR.ex] || CUR.ex) + ")";
    $("stkInfo").innerHTML = "기준일 " + dt(CUR.last) + " 종가 <b>" + fmt(CUR.close, 2) + "</b> " + CCY[CUR.grp] + " · 1년 최고 " + fmt(CUR.hi52, 2) + " / 최저 " + fmt(CUR.lo52, 2) + " · 최근 20거래일 평균 거래량 " + fmt(CUR.vol20) + "주";
    file(CUR.f).then(function (a) {
      var from = back(CUR.last, PS), t = [], v = [], vol = [];
      a.d.forEach(function (d, i) { if (d >= from && a.v[i]) { t.push(d); v.push(a.v[i][3]); vol.push(a.v[i][4]); } });
      var G = lines($("stkC"), [{ t: t, v: v, c: "#1d3557" }], { raw: true, h: 300 });
      window.HALL_EXTRA = window.HALL_EXTRA || {};
      window.HALL_EXTRA.stk = function () { return { name: (CUR.name || CUR.sym) + " 일별", title: (CUR.name || CUR.sym) + " (" + CUR.sym + ") 일별 수정주가·거래량", rows: [["날짜", "종가(" + CCY[CUR.grp] + ")", "거래량(주)"]].concat(t.map(function (d, i) { return [d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6), v[i], vol[i]]; })), opt: { chart: false } }; };
      var s2 = $("volC"); while (s2.firstChild) s2.removeChild(s2.firstChild);
      if (!G) return;
      var mx = Math.max.apply(null, vol.filter(function (x) { return x; }).concat([1])), H2 = 90, bw = Math.max(1, (G.W - G.m.l - G.m.r) / t.length - 0.5);
      vol.forEach(function (x, i) { if (!x) return; var h = x / mx * (H2 - 18); el(s2, "rect", { x: G.x(i) - bw / 2, y: H2 - 4 - h, width: bw, height: h, fill: "#a3a9b3" }); });
      el(s2, "text", { x: G.m.l - 6, y: 12, "text-anchor": "end", "font-size": 11, fill: "#555" }, "거래량");
      $("stkRes").textContent = v.length > 1 ? "고른 기간 수익률 " + sg((v[v.length - 1] / v[0] - 1) * 100) + "% (수정주가 기준)" : "";
    });
  }

  function chips(id, cur, set) {
    var b = $(id).querySelectorAll("button");
    Array.prototype.forEach.call(b, function (x) { x.className = x.getAttribute("data-v") === cur ? "on" : ""; x.onclick = function () { set(x.getAttribute("data-v")); chips(id, x.getAttribute("data-v"), set); }; });
  }

  J("data/market/world/summary.json").then(function (d) {
    S = d;
    $("asof").textContent = "지수 " + fmt(S.idx.length) + "개 · 종목 " + fmt(S.stk.length) + "개 · 계산 " + (S.meta.built || "");
    SEL = DEF.filter(function (c) { return S.idx.some(function (o) { return o.code === c; }); });
    if (!SEL.length) SEL = S.idx.slice(0, 4).map(function (o) { return o.code; });
    idxTable(); idxChart();
    $("grp").innerHTML = Object.keys(GN).map(function (g) { return '<button data-v="' + g + '">' + GN[g] + "</button>"; }).join("");
    chips("grp", GRP, function (v) { GRP = v; CUR = null; stkTable(); stkChart(); });
    chips("pI", PI, function (v) { PI = v; idxChart(); });
    chips("pS", PS, function (v) { PS = v; stkChart(); });
    $("q").oninput = stkTable;
    stkTable();
    $("srcLine").textContent = S.meta.src || "";
  }).catch(function (e) {
    $("idxT").innerHTML = '<p class="note">해외 증시 자료를 아직 다 모으지 못했습니다. 자동 수집이 끝나면 이 화면에 나타납니다.' + (e && e.status ? " (" + e.status + ")" : "") + "</p>";
  });
})();
