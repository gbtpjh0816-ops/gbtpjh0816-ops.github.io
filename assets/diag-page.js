/* 종목 진단서(diagnosis.html, 관리자 전용) — data/market/diag.json(scripts/build_diag.py)으로 한 종목의 여섯 갈래 위치와 지표별 백분위를 그린다.
 * 판정·추천은 만들지 않고 값과 위치(백분위)만 보여 준다. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var NS = "http://www.w3.org/2000/svg";
  var SIDO = { "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주" };
  var DG = null, ST = null, IX = null, BY = {}, HC = {};
  /* 초보자용 풀이 */
  var AXD = {
    "수익성": "주주의 돈과 매출로 얼마나 벌고 있나(ROE·영업이익률)",
    "성장성": "매출과 이익이 몇 년 사이 얼마나 늘었나",
    "재무 안정성": "빚 부담이 적고 이익이 꾸준한가",
    "가치": "이익·자산·매출·배당에 비해 주가가 싼 편인가",
    "주가 흐름": "최근 3개월~1년 주가가 얼마나 올랐나",
    "주가 위험": "주가가 얼마나 덜 출렁이고 덜 떨어졌나"
  };
  var MD = {
    roe: "주주의 돈 100원으로 1년에 번 이익", opm: "매출 100원 중 본업으로 남긴 이익", roe3: "최근 3년 ROE의 평균(한 해만 좋은지 확인)",
    sale3: "3년 전보다 매출이 해마다 평균 몇 %씩 늘었나", op3: "3년 전보다 영업이익이 해마다 평균 몇 %씩 늘었나", saleG: "바로 전 해보다 매출이 몇 % 늘었나",
    debt: "빚이 자기 돈(자본)의 몇 %인가", eqr: "전체 자산 중 자기 돈의 비중", loss5: "최근 5년 중 적자였던 해의 수", opv: "영업이익률이 해마다 얼마나 들쭉날쭉했나",
    ey: "주가 100원어치가 1년에 버는 이익(PER을 뒤집은 값, 높을수록 싼 편)", by: "주가 100원어치에 해당하는 장부상 순자산(PBR을 뒤집은 값)", sy: "주가 100원어치에 해당하는 1년 매출(PSR을 뒤집은 값)", dy: "지금 값에 사면 1년에 받는 현금배당 비율",
    r3m: "3개월 전보다 주가가 몇 % 변했나", r6m: "6개월 전보다 주가가 몇 % 변했나", r1y: "1년 전보다 주가가 몇 % 변했나", ma120: "지금 주가가 최근 120거래일(약 6개월) 평균보다 몇 % 위·아래인가",
    vol: "하루하루 등락의 크기를 1년 기준으로 바꾼 값(클수록 많이 출렁임)", mdd: "최근 1년 안에서 고점 대비 가장 크게 떨어졌던 폭", beta: "시장 지수가 1% 움직일 때 이 종목이 평균 몇 % 움직였나(1보다 크면 시장보다 크게 움직임)"
  };
  function grade(p) { return p === null || p === undefined ? "" : p >= 80 ? "매우 좋은 편" : p >= 60 ? "좋은 편" : p >= 40 ? "보통" : p >= 20 ? "낮은 편" : "매우 낮은 편"; }
  function rankTxt(p) { return p >= 50 ? "상위 " + fmt(Math.max(1, 100 - p)) + "%" : "하위 " + fmt(Math.max(1, p)) + "%"; }
  function esc(t) { return window.GB && GB.escapeHtml ? GB.escapeHtml(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function sg(v, d) { return v === null || v === undefined ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function dt(s) { return s ? s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6) + "." : ""; }
  function eok(v) { if (!v) return "-"; return v >= 10000 ? fmt(v / 10000, 1) + "조 원" : fmt(v) + "억 원"; }
  function el(p, n, a, t) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; p.appendChild(e); return e; }
  function clear(s) { while (s.firstChild) s.removeChild(s.firstChild); }

  function load() {
    if (DG) return Promise.resolve();
    return Promise.all([J("data/market/diag.json"), J("data/market/stocks.json"), J("data/market/daily.json").catch(function () { return null; })]).then(function (a) {
      DG = a[0]; ST = a[1]; IX = a[2];
      var C = function (n) { return ST.cols.indexOf(n); };
      ST.rows.forEach(function (r) {
        BY[r[C("종목코드")]] = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), close: r[C("종가(원)")], rate: r[C("등락률(%)")], cap: r[C("시가총액(억 원)")],
          ind: String(r[C("업종 코드(한국표준산업분류)")] || ""), sido: String(r[C("본사 시도 코드")] || ""), sgg: r[C("본사 시군구")] || "", tv: r[C("거래대금(백만 원)")] };
      });
      $("srcLine").textContent = DG.meta.src;
    });
  }

  /* 지표 값 표시 */
  var UNIT = { per: "배", pbr: "배", psr: "배", beta: "", loss5: "개 연도", dps: "원" };
  function show1(k, v) {
    if (v === null || v === undefined) return "-";
    if (k === "loss5") return fmt(v) + "개 연도";
    if (k === "beta") return fmt(v, 2);
    if (/^(r1m|r3m|r6m|r1y|ma20|ma60|ma120|saleG|sale3|op3)$/.test(k)) return '<span class="' + (v > 0 ? "up" : v < 0 ? "dn" : "") + '">' + sg(v, 1) + "%</span>";
    if (k === "mdd") return fmt(v, 1) + "%";
    return fmt(v, k === "opv" ? 1 : (Math.abs(v) < 10 ? 2 : 1)) + (/^(roe|roe3|opm|debt|eqr|ey|by|sy|dy|vol)$/.test(k) ? "%" : k === "opv" ? "%p" : "");
  }
  function bar(p, gray) {
    if (p === null || p === undefined) return '<span class="note">비교 안 함</span>';
    return '<div class="bar' + (gray ? " g" : "") + (p > 82 ? " lt" : "") + '"><i style="width:' + Math.max(1, p).toFixed(1) + '%"></i><b>' + fmt(p) + "</b></div>";
  }

  function radar(am, ai, axes) {
    var s = $("radar"); clear(s);
    var cx = 180, cy = 165, R = 120, n = axes.length;
    function pt(i, v) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; }
    [25, 50, 75, 100].forEach(function (g) {
      var d = ""; for (var i = 0; i < n; i++) { var p = pt(i, g); d += (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }
      el(s, "path", { d: d + "Z", fill: "none", stroke: g === 50 ? "#b9bfc8" : "#e1e4e8", "stroke-dasharray": g === 50 ? "4 3" : "" });
    });
    for (var i = 0; i < n; i++) {
      var p = pt(i, 100), q = pt(i, 116);
      el(s, "line", { x1: cx, y1: cy, x2: p[0], y2: p[1], stroke: "#e1e4e8" });
      el(s, "text", { x: q[0], y: q[1] + 4, "text-anchor": Math.abs(q[0] - cx) < 4 ? "middle" : q[0] > cx ? "start" : "end", "font-size": 12, fill: "#1d3557" }, axes[i]);
    }
    el(s, "text", { x: cx + 3, y: cy - R / 2 - 2, "font-size": 9, fill: "#8d96a3" }, "50");
    [[ai, "#8d96a3", "4 3", 0.0], [am, "#1d3557", "", 0.10]].forEach(function (L) {
      var d = "", ok = 0;
      for (var i = 0; i < n; i++) { var v = L[0][i]; if (v === null) continue; var p = pt(i, v); d += (ok ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); ok++; }
      if (ok >= 3) el(s, "path", { d: d + "Z", fill: L[1], "fill-opacity": L[3], stroke: L[1], "stroke-width": 2, "stroke-dasharray": L[2] });
      for (var j = 0; j < n; j++) { var v2 = L[0][j]; if (v2 === null) continue; var p2 = pt(j, v2); el(s, "circle", { cx: p2[0], cy: p2[1], r: 3, fill: L[1] }); }
    });
  }

  function shard(code) { var s = 0; for (var i = 0; i < code.length; i++) s += (i + 1) * code.charCodeAt(i); return s % (ST.meta.nshard || 50); }
  function hist(code, y0, y1) {
    var ps = [];
    for (var y = y0; y <= y1; y++) { var k = y + "/" + ("0" + shard(code)).slice(-2); if (!HC[k]) HC[k] = J("data/market/hist/" + k + ".json").catch(function () { return null; }); ps.push(HC[k]); }
    var A = window.Adj ? Adj.load() : Promise.resolve(null);
    return Promise.all(ps.concat([A])).then(function (all) {
      var t = [], v = [];
      all.slice(0, ps.length).forEach(function (d) { if (!d || !d.s[code]) return; d.d.forEach(function (x, i) { var c = d.s[code][i]; if (c != null) { t.push(x); v.push(c); } }); });
      return { t: t, v: window.Adj ? Adj.series(code, t, v) : v };
    });
  }
  function monthsAgo(day, k) {
    var y = +day.slice(0, 4), m = +day.slice(4, 6) - k, d = +day.slice(6);
    y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    var last = new Date(y, m, 0).getDate();
    return y + ("0" + m).slice(-2) + ("0" + Math.min(d, last)).slice(-2);
  }
  function chart(o) {
    var s = $("chart"); clear(s);
    var day = DG.meta.date, y1 = monthsAgo(day, 12);
    var key = o.m === "1" ? "kosdaq" : "kospi", ix = IX && IX.s && IX.s[key];
    $("lgS").textContent = o.name; $("lgM").textContent = o.m === "1" ? "코스닥 지수" : "코스피 지수";
    hist(o.code, +y1.slice(0, 4), +day.slice(0, 4)).then(function (h) {
      var i0 = -1; for (var i = 0; i < h.t.length; i++) { if (h.t[i] <= y1) i0 = i; }
      if (i0 < 0) i0 = 0;
      var T = h.t.slice(i0), V = h.v.slice(i0);
      if (T.length < 20) { el(s, "text", { x: 480, y: 150, "text-anchor": "middle", "font-size": 13, fill: "#666" }, "1년치 주가가 없어 그리지 않습니다."); return; }
      var b = V[0], S = V.map(function (v) { return v / b * 100; });
      var IM = {}; if (ix) ix.t.forEach(function (t, k) { IM[t] = ix.v[k]; });
      var ib = null, I = T.map(function (t) { var v = IM[t]; if (v == null) return null; if (ib === null) ib = v; return v / ib * 100; });
      var dd = [], pk = 0; V.forEach(function (v) { pk = Math.max(pk, v); dd.push((v / pk - 1) * 100); });
      window.HALL_EXTRA = window.HALL_EXTRA || {};
      window.HALL_EXTRA.diagChart = function () { return { name: "1년 주가와 지수", title: o.name + " 최근 1년 수정주가와 시장 지수(1년 전=100)", rows: [["날짜", o.name + " 수정주가(원)", o.name + "(1년 전=100)", (o.m === "1" ? "코스닥" : "코스피") + "(1년 전=100)", "고점 대비(%)"]].concat(T.map(function (t, i) { return [t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6), Math.round(V[i] * 100) / 100, Math.round(S[i] * 100) / 100, I[i] === null ? "" : Math.round(I[i] * 100) / 100, Math.round(dd[i] * 100) / 100]; })), opt: { chart: false } }; };
      var W = 960, H = 300, m = { l: 52, r: 16, t: 12, b: 26 }, h1 = 190, h2 = H - m.t - m.b - h1 - 14;
      var all = S.concat(I.filter(function (v) { return v !== null; })), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
      var pad = (hi - lo) * 0.06 || 5; lo -= pad; hi += pad;
      var ddLo = Math.min(-5, Math.min.apply(null, dd));
      var x = function (i) { return m.l + (W - m.l - m.r) * i / (T.length - 1); }, y = function (v) { return m.t + h1 * (hi - v) / (hi - lo); };
      var top2 = m.t + h1 + 14, y2 = function (v) { return top2 + h2 * (v / ddLo); };
      for (var k = 0; k <= 4; k++) { var v = lo + (hi - lo) * k / 4; el(s, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: "#e3e5e9" }); el(s, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#555" }, fmt(v)); }
      el(s, "line", { x1: m.l, x2: W - m.r, y1: y(100), y2: y(100), stroke: "#9aa0aa", "stroke-dasharray": "3 3" });
      var p = ""; I.forEach(function (v, i) { if (v === null) return; p += (p ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); });
      if (p) el(s, "path", { d: p, fill: "none", stroke: "#8d96a3", "stroke-width": 1.6 });
      p = ""; S.forEach(function (v, i) { p += (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); });
      el(s, "path", { d: p, fill: "none", stroke: "#1d3557", "stroke-width": 2 });
      p = "M" + x(0) + " " + top2; dd.forEach(function (v, i) { p += "L" + x(i).toFixed(1) + " " + y2(v).toFixed(1); }); p += "L" + x(dd.length - 1) + " " + top2 + "Z";
      el(s, "path", { d: p, fill: "#c9ced6" });
      el(s, "line", { x1: m.l, x2: W - m.r, y1: top2, y2: top2, stroke: "#9aa0aa" });
      el(s, "text", { x: m.l - 6, y: top2 + 4, "text-anchor": "end", "font-size": 11, fill: "#555" }, "0%");
      el(s, "text", { x: m.l - 6, y: y2(ddLo) + 4, "text-anchor": "end", "font-size": 11, fill: "#555" }, fmt(ddLo, 0) + "%");
      var lastY = ""; T.forEach(function (t, i) { var mm = t.slice(0, 6); if (mm !== lastY && t.slice(6) <= "07") { lastY = mm; el(s, "text", { x: x(i), y: H - 6, "text-anchor": "middle", "font-size": 11, fill: "#555" }, t.slice(2, 4) + "." + t.slice(4, 6)); } });
      el(s, "text", { x: W - m.r, y: m.t + 12, "text-anchor": "end", "font-size": 12, fill: "#1d3557" }, o.name + " " + fmt(S[S.length - 1], 1) + (I[I.length - 1] !== null ? " · 지수 " + fmt(I[I.length - 1], 1) : ""));
    });
  }

  function show(code) {
    $("msg").textContent = "";
    load().then(function () {
      var o = BY[code], d = DG.s[code];
      if (!o || !d) { $("msg").textContent = "진단 자료가 없는 종목입니다."; return; }
      var K = DG.meta.keys, v = {}; K.forEach(function (k, i) { v[k] = d.v[i]; });
      var M = DG.meta.metrics, ind2 = o.ind.slice(0, 2), med = DG.med[ind2] || {};
      var indName = (ST.ind && (ST.ind[ind2] || ST.ind[o.ind])) || "업종 미상";
      $("out").style.display = "";
      $("nm").textContent = o.name;
      $("meta").textContent = o.code + " · " + (o.m === "0" ? "유가증권시장" : "코스닥") + " · " + indName + " · 본사 " + (SIDO[o.sido] || "") + " " + o.sgg;
      $("px").textContent = dt(DG.meta.date) + " 종가 " + fmt(o.close) + "원 (" + sg(o.rate, 2) + "%) · 시가총액 " + eok(o.cap) + " · 거래대금 " + fmt(o.tv) + "백만 원";
      var w = [];
      if (d.v[K.indexOf("fy")] == null) w.push("재무 자료가 없어 수익성·성장성·재무 안정성·가치 지표는 비어 있습니다.");
      else w.push("재무 수치는 " + v.fy + " 사업연도 기준입니다(주가는 " + dt(DG.meta.date) + ").");
      if (/^6[456]/.test(o.ind)) w.push("금융업이라 매출·부채비율 계열 지표는 다른 업종과 비교하지 않았습니다.");
      if (v.nCls > 1) w.push("이 법인은 상장 종목이 " + v.nCls + "개(보통주·우선주 등)라 가치 지표는 시가총액을 합해 계산했습니다.");
      if (v.from && v.from > "20200102") w.push("주가 자료는 " + dt(v.from) + "부터입니다.");
      $("warn").innerHTML = '<div class="warn">' + w.map(esc).join("<br>") + "</div>";
      $("links").innerHTML = '<a href="stock-lookup.html?code=' + o.code + '">종목 정보 →</a><a href="tech-analysis.html?code=' + o.code + '">기술적 분석 →</a><a href="value-analysis.html?code=' + o.code + '">재무·가치 분석 →</a>';
      radar(d.am, d.ai, DG.meta.axes);
      $("axes").innerHTML = "<tr><th class='l'>갈래(무엇을 보나)</th><th>전체 시장 안 위치</th><th>같은 업종 안 위치</th></tr>" + DG.meta.axes.map(function (a, i) {
        return "<tr><td class='l'><b>" + esc(a) + "</b><br><small class='ad'>" + esc(AXD[a] || "") + "</small></td><td>" + bar(d.am[i]) + "<small class='gd'>" + grade(d.am[i]) + "</small></td><td>" + bar(d.ai[i], true) + "<small class='gd'>" + grade(d.ai[i]) + "</small></td></tr>";
      }).join("");
      /* 한눈에 요약: 가장 두드러진 갈래와 가장 약한 갈래 */
      var ax = DG.meta.axes.map(function (a, i) { return [a, d.am[i]]; }).filter(function (x) { return x[1] !== null; });
      if (ax.length) {
        var hi = ax.slice().sort(function (a, b) { return b[1] - a[1]; }), good = hi.filter(function (x) { return x[1] >= 60; }), weak = hi.filter(function (x) { return x[1] < 40; }).reverse();
        $("sum").innerHTML = "<b>" + esc(o.name) + "</b>을(를) 전체 상장사 " + fmt(DG.meta.n) + "곳과 견주면, " +
          (good.length ? "<span class='sg'>" + good.slice(0, 2).map(function (x) { return esc(x[0]) + "(" + rankTxt(x[1]) + ")"; }).join("·") + "</span>" + (good.length > 2 ? " 등" : "") + "이 두드러지고" : "뚜렷하게 앞서는 갈래는 없고") + ", " +
          (weak.length ? "<span class='sw'>" + weak.slice(0, 2).map(function (x) { return esc(x[0]) + "(" + rankTxt(x[1]) + ")"; }).join("·") + "</span>" + (weak.length > 2 ? " 등" : "") + "은 낮은 편입니다." : "크게 처지는 갈래도 없습니다.") +
          " <small>상위 10%는 100곳 중 앞에서 10번째 안쪽이라는 뜻입니다.</small>";
      }
      $("base").textContent = "주가 " + dt(DG.meta.date) + " · 재무 " + (v.fy ? v.fy + "년" : "-") + " · 업종 " + indName;
      var h = "<table><tr><th class='l'>지표</th><th>값</th><th>업종 중앙값</th><th>전체 시장 백분위</th><th>같은 업종 백분위</th></tr>", cur = "";
      M.forEach(function (mt, i) {
        if (mt[2] !== cur) { cur = mt[2]; h += "<tr class='grp'><td colspan='5'>" + esc(cur) + "</td></tr>"; }
        h += "<tr><td class='l'><b>" + esc(mt[1]) + "</b>" + (mt[3] === false ? " <span class='note'>(낮을수록 좋음)</span>" : mt[3] === null ? " <span class='note'>(좋고 나쁨 없이 위치만)</span>" : "") + "<br><small class='ad'>" + esc(MD[mt[0]] || "") + "</small></td><td><b>" + show1(mt[0], v[mt[0]]) + "</b></td><td>" + show1(mt[0], med[mt[0]]) + "</td><td>" + bar(d.pm[i]) + (mt[3] === null ? "" : "<small class='gd'>" + grade(d.pm[i]) + "</small>") + "</td><td>" + bar(d.pi[i], true) + "</td></tr>";
      });
      h += "<tr class='grp'><td colspan='5'>참고 값</td></tr>";
      [["PER(배)", v.per, med.per, 1], ["PBR(배)", v.pbr, med.pbr, 2], ["PSR(배)", v.psr, med.psr, 2], ["주당 현금배당(최근 1년, 원)", v.dps, null, 0], ["1개월 수익률(%)", v.r1m, med.r1m, 1], ["20일 평균 대비(%)", v.ma20, null, 1], ["60일 평균 대비(%)", v.ma60, null, 1], ["RSI(14일)", v.rsi, null, 1], ["52주 가격 위치(최저 0 ~ 최고 100)", v.pos52, null, 0], ["2020년 이후 최대 낙폭(%)", v.mddAll, null, 1], ["시장 지수와의 상관계수(1년)", v.corr, null, 2]].forEach(function (r) {
        h += "<tr><td class='l'>" + esc(r[0]) + "</td><td>" + (r[1] === null || r[1] === undefined ? (r[0].indexOf("PER") === 0 && v.ey !== null && v.ey <= 0 ? "적자" : "-") : fmt(r[1], r[3])) + "</td><td>" + (r[2] == null ? "-" : fmt(r[2], r[3])) + "</td><td colspan='2' class='l note'></td></tr>";
      });
      $("tbl").innerHTML = h + "</table>";
      chart(o);
      if (window.GB && GB.setPageMeta) GB.setPageMeta({ title: o.name + " 종목 진단서" });
    }).catch(function (e) { $("msg").textContent = "자료를 불러오지 못했습니다." + (e && e.status ? " (" + e.status + ")" : ""); });
  }

  $("q").addEventListener("input", function () {
    var q = this.value.trim(); if (!q) { $("hits").innerHTML = ""; return; }
    load().then(function () {
      var hit = []; for (var c in BY) { var o = BY[c]; if (o.name.indexOf(q) >= 0 || c.indexOf(q) >= 0) hit.push(o); if (hit.length >= 20) break; }
      $("hits").innerHTML = hit.map(function (o) { return '<a data-c="' + esc(o.code) + '">' + esc(o.name) + " (" + esc(o.code) + ")</a>"; }).join("") || '<span class="note">검색 결과가 없습니다.</span>';
      Array.prototype.forEach.call($("hits").querySelectorAll("a"), function (a) { a.onclick = function () { $("hits").innerHTML = ""; history.replaceState(null, "", "?code=" + a.getAttribute("data-c")); show(a.getAttribute("data-c")); }; });
    });
  });
  if (window.StockPicker) StockPicker.mount("spk", { onPick: function (c) { $("hits").innerHTML = ""; history.replaceState(null, "", "?code=" + c); show(c); } });
  if (window.SmartFind) SmartFind.attach("q", { onPick: function (c) { history.replaceState(null, "", "?code=" + c); show(c); } });
  var p = new URLSearchParams(location.search).get("code");
  show(p && /^[0-9A-Za-z]{6}$/.test(p) ? p : "005930");
})();
