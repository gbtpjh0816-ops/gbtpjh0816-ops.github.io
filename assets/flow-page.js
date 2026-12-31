/* 업종·지역 흐름 화면 */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SIDO = { "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주" };
  var SHORT = { "10": "식료품", "11": "음료", "12": "담배", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "69": "임대", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var PAL = ["#102347", "#c0261f", "#1f7a6f", "#b35f00", "#6a3f92", "#1f5fbf", "#8a6a1c", "#5d6778"];
  var G0, RG = null, MAN = null, NM2 = {}, MAPC = {}, regKind = "kw", G, S, MAP, W = [], N = 0, mkt = "all", per = 52, sel = [], wkI = 0, regSel = [], regPer = 52, xMode = "share", timer = 0;
  var yrSt = { k: "cap", d: -1 }, regSt = { k: "cap", d: -1 };

  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function eok(v) { return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function J(u) { return (window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function nm(k) { return SHORT[k] || (S && S.ind[k]) || k; }
  function gid(k, m) { return "ind-" + (m || mkt) + "-" + k; }
  function heat(v, lim) { return heatCss(v, lim); }
  function navyCss(s) { /* 남색 농도: 연한 칸은 진한 글씨, 진한 칸은 흰 글씨(명도 대비 4.5:1 이상) */
    return s < 0.5 ? "background:rgba(16,35,71," + (0.05 + 0.7 * s).toFixed(2) + ");color:#1b2333" : "background:rgba(16,35,71," + (0.72 + 0.46 * (s - 0.5)).toFixed(2) + ");color:#fff";
  }
  function heatCss(v, lim) { /* 연한 칸은 진한 글씨, 진한 칸은 흰 글씨(글자·배경 명도 대비 4.5:1 이상) */
    if (v === null || v === undefined || !isFinite(v)) return "background:#f6f7f9;color:#5d6778";
    var a = Math.min(1, Math.abs(v) / lim), up = v >= 0;
    if (a < 0.6) return "background:rgba(" + (up ? "208,49,45," : "31,95,191,") + (0.06 + 0.53 * a).toFixed(2) + ");color:#1b2333";
    var t = (a - 0.6) / 0.4, A = up ? [196, 58, 54] : [47, 99, 184], B = up ? [158, 29, 26] : [24, 64, 140];
    return "background:rgb(" + A.map(function (x, i) { return Math.round(x + (B[i] - x) * t); }).join(",") + ");color:#fff";
  }
  var SV = "http://www.w3.org/2000/svg";
  function el(p, n, a, t) { var e = document.createElementNS(SV, n); for (var k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; p.appendChild(e); return e; }
  function nice(lo, hi, n) { var r = hi - lo || 1, st = Math.pow(10, Math.floor(Math.log10(r / n))), e = r / n / st; st *= e >= 5 ? 5 : e >= 2 ? 2 : 1; var a = []; for (var v = Math.ceil(lo / st) * st; v <= hi; v += st) a.push(v); return a; }
  function segBind(id, attr, fn) { Array.prototype.forEach.call($(id).children, function (b) { b.onclick = function () { Array.prototype.forEach.call($(id).children, function (x) { x.className = x === b ? "on" : ""; }); fn(b.getAttribute(attr)); }; }); }
  function xlBtn(host, fn) { var b = document.createElement("button"); b.type = "button"; b.className = "xl"; b.innerHTML = "<b>X</b>엑셀"; b.style.marginLeft = "auto"; b.onclick = fn; $(host).appendChild(b); }

  Promise.all([J("data/market/groups.json"), J("data/market/stocks.json"), J("data/region/map/kr.json"), J("data/market/grp/index.json"), J("data/region/index.json")]).then(function (a) {
    G0 = G = a[0]; S = a[1]; MAP = a[2]; MAN = a[3]; W = G.meta.weeks; N = W.length; wkI = N - 1; MAPC.kr = MAP;
    a[4].regions.forEach(function (r) { if (r.level === 2) NM2[r.id] = r.name; });
    var ci = S.cols.indexOf("본사 시도 코드"), cg = S.cols.indexOf("본사 시군구"), cc = S.cols.indexOf("시가총액(억 원)");
    RegionFilter.mount("rf", S.rows.map(function (r) { return { sido: String(r[ci] || ""), sgg: r[cg] || "", cap: r[cc] || 0 }; }), function () { loadScope(true); });
    segBind("rkSeg", "data-k", function (k) { regKind = k; regSel = []; kmap(); regLine(); regTbl(); matrix(); heads(""); });
    hallAsof(dt(G.meta.date) + " 종가까지 · 2020년 첫 거래일 = 100 · 매 거래일 갱신");
    segBind("mSeg", "data-m", function (m) { mkt = m; sel = []; initSel(); chips(); line(); rrgInit(); yearTbl(); });
    segBind("pSeg", "data-p", function (p) { per = p === "ytd" ? "ytd" : +p; line(); });
    (function () { var iso = function (d) { return d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8); }; $("lS").min = $("lE").min = iso(W[0]); $("lS").max = $("lE").max = iso(W[N - 1]); $("lS").value = iso(W[Math.max(0, N - 53)]); $("lE").value = iso(W[N - 1]);
      $("lGo").onclick = function () { var a = $("lS").value.replace(/-/g, ""), b = $("lE").value.replace(/-/g, ""); if (!a || !b) return; if (a > b) { var t = a; a = b; b = t; } per = { s: a, e: b }; Array.prototype.forEach.call($("pSeg").children, function (x) { x.classList.remove("on"); }); line(); }; })();
    segBind("rpSeg", "data-p", function (p) { regPer = p; kmap(); regLine(); regTbl(); });
    segBind("xSeg", "data-x", function (x) { xMode = x; matrix(); });
    loadScope(false); method();
    if (window.hallZoom) { hallZoom($("aH"), $("lineBox"), "업종 지수 비교", function () { setTimeout(line, 30); }); hallZoom($("rH"), $("rrg").parentNode, "업종 상대순환 그래프", null); hallZoom($("mH"), $("mapBox"), "본사 지역별 주가 지도", null); }
    xlBtn("yH", yearXlsx); xlBtn("xH", matrixXlsx); xlBtn("sdH", sdXlsx); (function () { var b = document.createElement("button"); b.type = "button"; b.textContent = "닫기"; b.style.cssText = "margin-left:6px;border:1px solid #cfd7e4;background:#fff;border-radius:7px;padding:3px 10px;font:inherit;font-size:0.8125rem;cursor:pointer"; b.onclick = function () { sdK = null; $("sdCard").hidden = true; }; $("sdH").appendChild(b); })();
  }).catch(function (e) { hallFail(e); console.error(e); });

  function scopeLab() { return RegionFilter.level() === "all" ? "" : RegionFilter.label(true); }
  function loadScope(redraw) {
    var lv = RegionFilter.level(), st = RegionFilter.state(), key = lv === "kw" ? "kw." + st.kw : lv === "sido" ? "sido." + st.sido : lv === "sgg" ? "sgg." + st.sido + "." + st.sgg : "", note = "";
    var go = function (file) {
      RG = file; G = file ? { meta: G0.meta, g: file.g } : G0;
      if (file) { mkt = "all"; } 
      Array.prototype.forEach.call($("mSeg").children, function (b) { b.disabled = !!file && b.getAttribute("data-m") !== "all"; b.classList.toggle("on", b.getAttribute("data-m") === mkt); b.title = b.disabled ? "지역을 고르면 그 지역 전체 기준으로만 봅니다" : ""; });
      sel = []; regSel = []; initSel(); chips(); line(); rrgInit(); yearTbl(); kmap(); regLine(); regTbl(); matrix(); heads(note);
    };
    if (!key) return go(null);
    if (!MAN[key] && lv === "sgg") { note = RegionFilter.label() + "은 상장기업이 3개 미만이라 지수를 만들지 않았습니다. 위 업종 그래프는 " + RegionFilter.kwName(st.kw) + "·" + "시도 기준입니다."; key = "sido." + st.sido; }
    if (!MAN[key]) return go(null);
    J("data/market/grp/" + MAN[key].f).then(go).catch(function () { go(null); });
  }
  function heads(note) {
    var L = scopeLab(), lv = RegionFilter.level();
    $("scopeNote").innerHTML = L ? "<b>지역 범위: " + L + "</b> · 아래 업종 지수·상대순환·연도 수익률은 이 지역 본사 상장기업만으로 같은 방식으로 산출한 값이며, 비교 기준선도 이 지역 전체 지수입니다." + (note ? " " + note : "") : "";
    $("scopeNote").style.display = L ? "" : "none";
    $("rkWrap").style.display = lv === "all" ? "" : "none";
    var kn = kidName();
    $("mH").firstChild.textContent = (L ? RegionFilter.label() + " " : "") + kn + "별 주가 지도"; $("mH").querySelector("small").textContent = "본사 " + kn + "별 상장기업 지수의 수익률" + (lv === "all" ? "" : " · 회색은 상장기업 3개 미만");
    $("rlH").firstChild.textContent = (L ? RegionFilter.label() + " " : "본사 ") + kn + " 지수";
    $("xH").firstChild.textContent = (L ? RegionFilter.label() + " " : "") + kn + "별 상장기업의 업종 구성";
    $("mlgT").textContent = lv === "all" && regKind === "kw" ? "권역을 누르면 그 권역으로 범위가 좁혀집니다" : lv === "sgg" ? "다른 시군구를 누르면 범위가 바뀝니다" : kn + "을 누르면 오른쪽 그래프에 더하거나 뺍니다 · 두 번 누르면 그 " + kn + "으로 범위가 좁혀집니다";
  }
  function secList(m) { return Object.keys(G.g).filter(function (g) { return g.indexOf("ind-" + (m || mkt) + "-") === 0; }).map(function (g) { return { g: g, k: g.split("-")[2], o: G.g[g] }; }).sort(function (a, b) { return b.o.cap - a.o.cap; }); }
  function initSel() { if (!sel.length) sel = secList().slice(0, 6).map(function (x) { return x.k; }); }
  function chips() {
    $("secChips").innerHTML = secList().filter(function (x) { return x.o.n >= 3; }).slice(0, 30).map(function (x) { var i = sel.indexOf(x.k); return '<button data-k="' + x.k + '"' + (i >= 0 ? ' class="on" style="background:' + PAL[i % 8] + '"' : "") + ">" + nm(x.k) + "</button>"; }).join(""); // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    Array.prototype.forEach.call($("secChips").children, function (b) { b.onclick = function () { var k = b.getAttribute("data-k"), i = sel.indexOf(k); if (i >= 0) sel.splice(i, 1); else if (sel.length < 8) sel.push(k); chips(); line(); }; });
  }

  /* 선 그래프(공통) */
  /* 기간 → 주간 지수의 시작·끝 위치. 숫자는 주 수, "ytd"는 올해(지난해 마지막 거래일 종가 = 100), {s,e}는 직접 고른 날짜 */
  function spanOf(p) {
    var i1 = N - 1;
    if (p === "ytd") { var y = G0.meta.years[G0.meta.years.length - 1], i = 0; W.forEach(function (d, k) { if (d < y + "0101") i = k; }); return { i0: i, i1: i1, ytd: y }; }
    if (p && typeof p === "object") { var a = 0, b = i1; W.forEach(function (d, k) { if (d < p.s) a = k; if (d <= p.e) b = k; }); return { i0: a, i1: Math.max(a + 1, b) }; }
    return { i0: Math.max(0, i1 - (+p || 52)), i1: i1 };
  }
  function lines(svgId, tipId, boxId, series, bench, back, opt) {
    opt = opt || {};
    var svg = $(svgId), narrow = $(boxId).getBoundingClientRect().width < 560, VW = opt.vw || (narrow ? 520 : 960), VH = 330, FS = narrow ? 15 : 12;
    svg.setAttribute("viewBox", "0 0 " + VW + " " + VH); svg.innerHTML = "";
    var sp = spanOf(back), i1 = sp.i1, i0 = sp.i0, m = { l: 52, r: narrow ? 120 : 150, t: 12, b: 26 };
    var xf = function (i) { return m.l + (i - i0) / Math.max(1, i1 - i0) * (VW - m.l - m.r); };
    var all = series.concat(bench ? [bench] : []), lo = Infinity, hi = -Infinity;
    all.forEach(function (s) { var b0 = sp.ytd && s.o && s.o.yr && s.o.yr[sp.ytd] !== undefined ? s.o.last / (1 + s.o.yr[sp.ytd] / 100) : s.w[i0]; s.v = s.w.map(function (x) { return x / b0 * 100; }); for (var i = i0; i <= i1; i++) { lo = Math.min(lo, s.v[i]); hi = Math.max(hi, s.v[i]); } });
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
      tip.hidden = false; tip.innerHTML = "<b>" + dt(W[i]) + " 주</b><br>" + all.slice().sort(function (a, b) { return b.v[i] - a.v[i]; }).map(function (s) { return '<span style="color:' + (s.c === "#102347" ? "#9fb6e0" : s.c) + '">■</span> ' + GB.escapeHtml(s.n) + " " + sg(s.v[i] - 100, 1) + "%"; }).join("<br>"); // verify-xss: 확인(자료 글자는 GB.escapeHtml)
      var px = xf(i) / VW * r.width; tip.style.left = (px > r.width * 0.5 ? px - tip.offsetWidth - 12 : px + 12) + "px"; tip.style.top = "8px";
    };
    box.onpointerleave = function () { tip.hidden = true; vl.setAttribute("opacity", 0); };
  }
  function line() {
    var series = sel.filter(function (k) { return G.g[gid(k)]; }).map(function (k, i) { return { n: nm(k), w: G.g[gid(k)].w, o: G.g[gid(k)], c: PAL[sel.indexOf(k) % 8] }; });
    var b = G.g["mkt-" + mkt];
    lines("lc", "ltip", "lineBox", series, { n: RG ? RG.name + " 전체" : mkt === "all" ? "전체 시장" : mkt === "0" ? "코스피(산출)" : "코스닥(산출)", w: b.w, o: b, c: "#8a93a3", bench: 1 }, per);
    var sp = spanOf(per); $("lNote").textContent = (sp.ytd ? "기준: " + sp.ytd.slice(0, 4) + "년 직전 마지막 거래일 종가 = 100" : "기준: " + dt(W[sp.i0]) + " 주 = 100") + " · " + dt(W[sp.i0]) + " ~ " + dt(W[sp.i1]) + " · 주 마지막 거래일 값";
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
  var QC = { "선도": "#c0261f", "약화": "#8a6a1c", "부진": "#1f5fbf", "개선": "#1f7a6f" };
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
    $("rTbl").innerHTML = '<table class="ht"><tr><th class="l">업종</th><th class="l">국면</th><th>상대강도</th><th>모멘텀</th><th>4주</th><th>13주</th><th>13주 시장 대비</th></tr>' + rows.map(function (r) { return '<tr><td class="l"><b>' + GB.escapeHtml(r.n) + '</b></td><td class="l"><b style="color:' + (QC[r.q] || "#5d6778") + '">' + r.q + '</b></td><td class="l" style="text-align:right">' + fmt(r.r, 1) + '</td><td class="l" style="text-align:right">' + fmt(r.m, 1) + "</td><td><span style=\"" + heat(r.r4, 15) + '">' + sg(r.r4, 1) + '%</span></td><td><span style="' + heat(r.r13, 30) + '">' + sg(r.r13, 1) + '%</span></td><td><span style="' + heat(r.ex13, 20) + '">' + sg(r.ex13, 1) + "%p</span></td></tr>"; }).join("") + "</table>"; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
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
    var cols = [{ id: "nm", h: "업종", l: 1, v: function (o) { return o.nm; }, f: function (o) { return o.hl ? o.nm : '<a class="sn" data-k="' + o.k + '" title="이 업종 기업 목록 보기">' + o.nm + "</a>"; } }, { id: "n", h: "종목", v: function (o) { return o.n; }, f: function (o) { return '<span>' + o.n + "</span>"; } }, { id: "cap", h: "시가총액", v: function (o) { return o.cap; }, f: function (o) { return "<span>" + eok(o.cap) + "</span>"; } }];
    ys.forEach(function (y, i) { cols.push({ id: "y" + y, h: y + (i === 0 ? "*" : i === ys.length - 1 ? "(올해)" : ""), v: function (o) { return o.yr[y]; }, f: function (o) { return '<span style="' + heat(o.yr[y], 60) + '">' + sg(o.yr[y], 1) + "%</span>"; } }); });
    cols.push({ id: "cum", h: "2020년~ 누적", v: function (o) { return o.cum; }, f: function (o) { return '<span style="' + heat(o.cum, 150) + ';font-weight:800">' + sg(o.cum, 1) + "%</span>"; } });
    sortable("yTbl", cols, rows, yrSt, yearTbl);
    Array.prototype.forEach.call($("yTbl").querySelectorAll("a.sn"), function (a) { a.onclick = function (e) { e.preventDefault(); sdK = a.getAttribute("data-k"); sdShow(true); }; });
    if (sdK) sdShow(false);
  }

  /* 업종 상세: 업종을 누르면 그 업종 상장기업(지금 고른 시장·지역 범위) 목록 */
  var sdK = null, sdSt = { k: "cap", d: -1 }, SD = null;
  function sdRows() {
    var C = function (n) { return S.cols.indexOf(n); }, ii = C("업종 코드(한국표준산업분류)"), ci = C("본사 시도 코드"), cg = C("본사 시군구"), cm = C("시장(0 유가증권·1 코스닥)");
    var g = function (r, n) { return r[C(n)]; }, out = [];
    S.rows.forEach(function (r) {
      var ind = String(r[ii] || ""), sd = String(r[ci] || ""), sgg = r[cg] || "", m = String(r[cm]);
      if (ind.slice(0, 2) !== sdK || (mkt !== "all" && m !== mkt) || !RegionFilter.test({ sido: sd, sgg: sgg })) return;
      out.push({ code: g(r, "종목코드"), name: g(r, "종목명"), m: m, ind: ind, sub: (S.ind[ind] || S.ind[ind.slice(0, 4)] || S.ind[ind.slice(0, 3)] || ""), s3: ind.slice(0, 3), sd: sd, sgg: sgg,
        close: g(r, "종가(원)"), cap: g(r, "시가총액(억 원)") || 0, amt: (g(r, "거래대금(백만 원)") || 0) / 100, rate: g(r, "등락률(%)"), r1m: g(r, "1개월 수익률(%)"), r3m: g(r, "3개월 수익률(%)"), r1y: g(r, "1년 수익률(%)"), ytd: g(r, "올해 수익률(%, 지난해 마지막 거래일 종가 대비)"),
        hi: g(r, "최근 1년 종가 최고(원)") });
    });
    var tot = out.reduce(function (a, o) { return a + o.cap; }, 0); out.forEach(function (o) { o.w = tot ? o.cap / tot * 100 : 0; o.dd = o.hi ? (o.close / o.hi - 1) * 100 : null; });
    return out;
  }
  function sdShow(scroll) {
    if (!sdK || !S) return;
    SD = sdRows(); var card = $("sdCard"); card.hidden = false;
    var tot = SD.reduce(function (a, o) { return a + o.cap; }, 0), k0 = SD.filter(function (o) { return o.m === "0"; }).length;
    var wr = function (k) { var a = 0, b = 0; SD.forEach(function (o) { var r = o[k]; if (r === null || r === undefined || !isFinite(r)) return; a += o.cap; b += o.cap / (1 + r / 100); }); return b ? (a / b - 1) * 100 : null; };
    var scope = (scopeLab() ? scopeLab() + " 본사 · " : "") + (mkt === "all" ? "전체 시장" : mkt === "0" ? "코스피" : "코스닥");
    $("sdH").firstChild.nodeValue = nm(sdK) + " 업종 기업 현황 ";
    $("sdSub").textContent = scope + " · " + dt(S.meta.date) + " 종가 기준 · 머리글을 누르면 정렬";
    var cnt = function (key, lab) { var m = {}; SD.forEach(function (o) { var k = key(o); m[k] = m[k] || { n: 0, cap: 0 }; m[k].n++; m[k].cap += o.cap; }); return Object.keys(m).sort(function (a, b) { return m[b].cap - m[a].cap; }).slice(0, 8).map(function (k) { return '<span class="chip">' + lab(k) + " <b>" + m[k].n + "</b> · " + eok(m[k].cap) + "</span>"; }).join(""); };
    $("sdSum").innerHTML = '<div class="kp"><div><span>기업</span><b>' + fmt(SD.length) + '곳</b><small>코스피 ' + k0 + " · 코스닥 " + (SD.length - k0) + '</small></div><div><span>시가총액 합계</span><b>' + eok(tot) + ' 원</b></div>' +
      ["rate", "r1m", "r1y", "ytd"].map(function (k) { var v = wr(k); return '<div><span>' + ({ rate: "1일", r1m: "1개월", r1y: "1년", ytd: "올해" })[k] + ' (시가총액 가중)</span><b class="' + (v > 0 ? "up" : v < 0 ? "dn" : "") + '">' + sg(v, 1) + "%</b></div>"; }).join("") + "</div>" +
      '<p class="sdl"><span>세부 업종</span>' + cnt(function (o) { return o.s3; }, function (k) { return S.ind[k] || k; }) + '</p><p class="sdl"><span>본사 권역</span>' + cnt(function (o) { return KW53.of(o.sd) || "-"; }, function (k) { return KW53.name(k) || "미상"; }) + "</p>";
    var cell = function (v, d) { return '<span class="' + (v > 0 ? "up" : v < 0 ? "dn" : "") + '">' + sg(v, d) + "%</span>"; };
    var cols = [{ id: "name", h: "종목", l: 1, v: function (o) { return o.name; }, f: function (o) { return '<a href="stock-lookup.html?code=' + o.code + '">' + o.name + '</a> <small style="color:#8a93a3">' + o.code + "</small>"; } },
      { id: "m", h: "시장", l: 1, v: function (o) { return o.m; }, f: function (o) { return o.m === "0" ? "코스피" : "코스닥"; } },
      { id: "sub", h: "세부 업종", l: 1, v: function (o) { return o.sub; }, f: function (o) { return '<span style="font-size:0.8125rem">' + (o.sub || o.ind) + "</span>"; } },
      { id: "loc", h: "본사", l: 1, v: function (o) { return (SIDO[o.sd] || "") + o.sgg; }, f: function (o) { return (SIDO[o.sd] || "-") + " " + o.sgg; } },
      { id: "close", h: "종가(원)", v: function (o) { return o.close; }, f: function (o) { return fmt(o.close); } },
      { id: "cap", h: "시가총액", v: function (o) { return o.cap; }, f: function (o) { return eok(o.cap); } },
      { id: "w", h: "업종 내 비중", v: function (o) { return o.w; }, f: function (o) { return fmt(o.w, 1) + "%"; } },
      { id: "rate", h: "1일", v: function (o) { return o.rate; }, f: function (o) { return cell(o.rate, 2); } },
      { id: "r1m", h: "1개월", v: function (o) { return o.r1m; }, f: function (o) { return cell(o.r1m, 1); } },
      { id: "r3m", h: "3개월", v: function (o) { return o.r3m; }, f: function (o) { return cell(o.r3m, 1); } },
      { id: "r1y", h: "1년", v: function (o) { return o.r1y; }, f: function (o) { return cell(o.r1y, 1); } },
      { id: "ytd", h: "올해", v: function (o) { return o.ytd; }, f: function (o) { return cell(o.ytd, 1); } },
      { id: "dd", h: "1년 최고가 대비", v: function (o) { return o.dd; }, f: function (o) { return cell(o.dd, 1); } },
      { id: "amt", h: "거래대금", v: function (o) { return o.amt; }, f: function (o) { return eok(o.amt); } }];
    sortable("sdTbl", cols, SD, sdSt, function () { sdShow(false); });
    if (scroll) card.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function sdXlsx() {
    if (!SD) return;
    var hd = ["종목코드", "종목명", "시장", "업종 코드", "세부 업종", "본사 시도", "본사 시군구", "종가(원)", "시가총액(억 원)", "업종 내 비중(%)", "1일(%)", "1개월(%)", "3개월(%)", "1년(%)", "올해(%)", "1년 최고가 대비(%)", "거래대금(억 원)"];
    var rows = [[nm(sdK) + " 업종 상장기업: " + (scopeLab() ? scopeLab() + " 본사 · " : "") + (mkt === "all" ? "전체 시장" : mkt === "0" ? "코스피" : "코스닥")], [dt(S.meta.date) + " 종가 기준 · 업종: 금융감독원 전자공시 기업개황(한국표준산업분류)"], [], hd];
    SD.slice().sort(function (a, b) { return b.cap - a.cap; }).forEach(function (o) { rows.push([o.code, o.name, o.m === "0" ? "코스피" : "코스닥", o.ind, o.sub, SIDO[o.sd] || "", o.sgg, o.close, Math.round(o.cap), o.w, o.rate, o.r1m, o.r3m, o.r1y, o.ytd, o.dd, Math.round(o.amt)].map(function (v) { return v === null || v === undefined ? "" : v; })); });
    XLSX_LITE.download(nm(sdK).replace(/[·\/ ]+/g, "_") + "_업종_기업현황_" + S.meta.date + ".xlsx", [{ name: "업종 기업 현황", head: 3, freeze: 4, widths: [9, 18, 8, 9, 26, 8, 10, 10, 12, 10, 8, 8, 8, 8, 8, 10, 10], rows: rows }, srcSheet()]);
  }
  function yearXlsx() {
    var ys = G.meta.years, hd = ["업종 코드", "업종", "종목 수", "시가총액(억 원)"].concat(ys.map(function (y) { return y + "년 수익률(%)"; })).concat(["2020년 첫 거래일 이후 누적(%)"]);
    var rows = [["업종별 연도 수익률: " + (scopeLab() ? scopeLab() + " 본사 상장기업" : mkt === "all" ? "전체" : mkt === "0" ? "코스피" : "코스닥") + " (이 사이트 산출 업종 지수)"], [dt(G.meta.date) + " 종가까지 · " + G.meta.method], [], hd];
    yearRows().forEach(function (o) { rows.push([o.k, o.nm, o.n, o.cap].concat(ys.map(function (y) { return o.yr[y]; })).concat([o.cum])); });
    XLSX_LITE.download((scopeLab() ? scopeLab().replace(/[ ›]+/g, "_") + "_" : "") + "업종별_연도수익률_" + G.meta.date + ".xlsx", [{ name: "업종별 연도 수익률", head: 3, freeze: 4, widths: [9, 24, 8, 14, 11, 11, 11, 11, 11, 11, 11, 14], rows: rows }, srcSheet()]);
  }
  function srcSheet() { return { name: "출처·방법", head: 0, widths: [16, 110], rows: [["항목", "내용"], ["출처", G.meta.src + " (공공데이터포털)"], ["이용허락범위", "주식시세정보: 공공누리 제4유형(출처표시·비영리·변경금지), 한국거래소 권리 포함"], ["산출 방법", G.meta.method + ": 이 사이트가 산출한 값이며 공식 지수가 아님"], ["검증", "유가증권시장 전체 산출 지수와 코스피(한국은행 ECOS) 일별 수익률 상관계수 " + G.meta.check.corr + ", 연간 추적오차 " + G.meta.check.te_annual_pct + "%"], ["한계", "현재 상장 종목만 포함(상장폐지 종목 제외)하여 생존 편향이 있음, 상장주식수는 현재 값"], ["작성", "박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr): 비영리, 투자 권유 아님"]] }; }

  /* 지역: 범위의 다음 단계(전국→권역 또는 시도, 권역→시도·시군구, 시도→시군구, 시군구→자기·시도·권역) */
  function regRet(o) {
    var w = o.w, n = w.length;
    if (regPer === "ytd") return o.yr[G0.meta.years[G0.meta.years.length - 1]];
    if (regPer === "all") return (w[n - 1] / w[0] - 1) * 100;
    var p = +regPer; return n - 1 - p >= 0 ? (w[n - 1] / w[n - 1 - p] - 1) * 100 : null;
  }
  function kidName() { var lv = RegionFilter.level(); return lv === "all" ? (regKind === "kw" ? "권역" : "시도") : lv === "kw" ? (KW53.by[RegionFilter.state().kw].s.length > 1 ? "시도" : "시군구") : "시군구"; }
  function kids() {
    var lv = RegionFilter.level(), st = RegionFilter.state(), out = [];
    if (lv === "all") Object.keys(G0.g).forEach(function (g) { if (regKind === "kw" ? g.indexOf("kw-") === 0 : g.indexOf("sido-") === 0) { var k = g.slice(g.indexOf("-") + 1); out.push({ id: g, k: k, nm: regKind === "kw" ? KW53.name(k) : SIDO[k], o: G0.g[g], hl: k === "dg" || k === "37" || k === "22" }); } });
    else if (lv === "sgg") {
      if (RG && RG.id && RG.id.indexOf("sgg.") === 0) out.push({ id: "mkt-all", k: "self", nm: RegionFilter.label(), o: RG.g["mkt-all"], hl: true });
      if (G0.g["sido-" + st.sido]) out.push({ id: "sido-" + st.sido, k: st.sido, nm: SIDO[st.sido] + " 전체", o: G0.g["sido-" + st.sido] });
      if (G0.g["kw-" + st.kw] && KW53.by[st.kw].s.length > 1) out.push({ id: "kw-" + st.kw, k: st.kw, nm: KW53.name(st.kw) + " 전체", o: G0.g["kw-" + st.kw] });
    } else if (RG) {
      var want = kidName() === "시도" ? "sido-" : "sgg-";
      Object.keys(RG.g).forEach(function (g) { if (g.indexOf(want) === 0) { var k = g.slice(want.length); out.push({ id: g, k: k, nm: want === "sido-" ? SIDO[k] : RG.g[g].name, o: RG.g[g], hl: k === "37" || k === "22" }); } });
    }
    return lv === "sgg" ? out : out.sort(function (a, b) { return b.o.cap - a.o.cap; });
  }
  function regDefault(K) { if (!regSel.length) regSel = K.slice(0, RegionFilter.level() === "all" && regKind === "sido" ? 4 : 6).map(function (x) { return x.id; }); if (RegionFilter.level() === "all" && regKind === "sido") { ["sido-37", "sido-22"].forEach(function (g) { if (regSel.indexOf(g) < 0) regSel.unshift(g); }); regSel = regSel.slice(0, 6); } }
  function colorOf(v, mx) { if (v === null || v === undefined) return "#e5e8ee"; var a = Math.min(1, Math.abs(v) / mx); return "rgba(" + (v >= 0 ? "208,49,45," : "31,95,191,") + (0.12 + 0.75 * a).toFixed(2) + ")"; }
  var MFILE = { sd: "sudo", dn: "dongnam", dg: "daegyeong", jb: "jungbu", hn: "honam", gw: "32", jn: "35", jj: "39" };
  var ALIAS = { "23|제물포구": ["중구", "동구"], "23|서해구": ["서구"] };
  function kmap() {
    var lv = RegionFilter.level(), st = RegionFilter.state(), K = kids(); regDefault(K);
    if (lv === "all") return kmapNat(K);
    var f = lv === "kw" ? MFILE[st.kw] : st.sido;
    if (!MAPC[f]) { J("data/region/map/" + f + ".json").then(function (m) { MAPC[f] = m; kmap(); }); return; }
    var M = MAPC[f], svg = $("kmap"); svg.setAttribute("viewBox", "0 0 " + M.w + " " + M.h); svg.innerHTML = "";
    var sg2 = {}, src = RG && RG.id && RG.id.indexOf("sgg.") !== 0 ? RG.g : null;
    if (!src && lv === "sgg") { var par = MAN["sido." + st.sido]; if (par && !MAPC["g:" + par.f]) { J("data/market/grp/" + par.f).then(function (x) { MAPC["g:" + par.f] = x; kmap(); }); return; } src = par ? MAPC["g:" + par.f].g : {}; }
    Object.keys(src || {}).forEach(function (g) { if (g.indexOf("sgg-") === 0) { var sd = g.slice(4, 6), nm = g.slice(7); (ALIAS[sd + "|" + nm] || [nm]).forEach(function (n2) { sg2[sd + "|" + n2] = { g: g, nm: nm, o: src[g] }; }); } });
    var vals = {}, mx = 1;
    M.items.forEach(function (it) { var x = sg2[it.id.slice(0, 2) + "|" + NM2[it.id]]; vals[it.id] = x ? regRet(x.o) : null; if (vals[it.id] !== null) mx = Math.max(mx, Math.abs(vals[it.id])); });
    M.items.forEach(function (it) {
      var x = sg2[it.id.slice(0, 2) + "|" + NM2[it.id]], v = vals[it.id], on = lv === "sgg" ? x && x.nm === st.sgg && it.id.slice(0, 2) === st.sido : x && regSel.indexOf(x.g) >= 0;
      var p = el(svg, "path", { d: it.d, fill: colorOf(v, mx), class: on ? "sel" : "", opacity: lv === "sgg" && !(x && x.nm === st.sgg && it.id.slice(0, 2) === st.sido) ? 0.55 : 1 });
      p.onpointermove = function (e) { var tip = $("mtip"), r = $("mapBox").getBoundingClientRect(); tip.hidden = false; tip.innerHTML = "<b>" + SIDO[it.id.slice(0, 2)] + " " + (x ? GB.escapeHtml(x.nm) : NM2[it.id] || "") + "</b><br>" + (x ? "상장기업 " + x.o.n + "개 · 시가총액 " + eok(x.o.cap) + "<br>수익률 " + sg(v, 1) + "%" : "본사 상장기업 3개 미만(지수 없음)"); tip.style.left = (e.clientX - r.left + 14) + "px"; tip.style.top = (e.clientY - r.top + 10) + "px"; }; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
      p.onpointerleave = function () { $("mtip").hidden = true; };
      if (x) { p.onclick = function () { if (lv === "sgg") { RegionFilter.set({ sido: it.id.slice(0, 2), sgg: x.nm }); return; } var i = regSel.indexOf(x.g); if (i >= 0) regSel.splice(i, 1); else if (regSel.length < 8) regSel.push(x.g); kmap(); regLine(); }; p.ondblclick = function () { RegionFilter.set({ sido: it.id.slice(0, 2), sgg: x.nm }); }; }
    });
    var FS = M.w / 34, placed = [];
    M.items.filter(function (it) { return vals[it.id] !== null; }).sort(function (a, b) { return sg2[b.id.slice(0, 2) + "|" + NM2[b.id]].o.cap - sg2[a.id.slice(0, 2) + "|" + NM2[a.id]].o.cap; }).forEach(function (it) { var v = vals[it.id]; var x = sg2[it.id.slice(0, 2) + "|" + NM2[it.id]];
      var bw = Math.max(x.nm.length * FS * 0.95, FS * 3.2) / 2, bx = [it.x - bw, it.y - FS, it.x + bw, it.y + FS * 1.3];
      if (placed.some(function (q) { return bx[0] < q[2] && bx[2] > q[0] && bx[1] < q[3] && bx[3] > q[1]; })) return; placed.push(bx);
      el(svg, "text", { x: it.x, y: it.y, "text-anchor": "middle", "font-size": FS, "font-weight": 800, fill: "#172033", stroke: "#fff", "stroke-width": FS / 5, "paint-order": "stroke", "pointer-events": "none" }, x.nm);
      el(svg, "text", { x: it.x, y: it.y + FS * 1.05, "text-anchor": "middle", "font-size": FS * 0.85, "font-weight": 700, fill: v >= 0 ? "#b3221c" : "#1a56b0", stroke: "#fff", "stroke-width": FS / 5, "paint-order": "stroke", "pointer-events": "none" }, sg(v, 1) + "%"); });
    var base = RG && RG.g["mkt-all"] && RG.id.indexOf("sgg.") !== 0 ? regRet(RG.g["mkt-all"]) : null;
    el(svg, "text", { x: M.w - 20, y: M.h - 20, "text-anchor": "end", "font-size": FS * 0.8, fill: "#5d6778" }, (base !== null ? RG.name + " 전체 " + sg(base, 1) + "% · " : "") + "전체 시장 " + sg(regRet(G0.g["mkt-all"]), 1) + "% · 회색: 상장기업 3개 미만");
  }
  function kmapNat(K) {
    var svg = $("kmap"); svg.setAttribute("viewBox", "0 0 " + MAP.w + " " + MAP.h); svg.innerHTML = "";
    var vals = {}, mx = 1, byK = {}; K.forEach(function (x) { byK[x.k] = x; var v = regRet(x.o); vals[x.k] = v; if (v !== null) mx = Math.max(mx, Math.abs(v)); });
    var base = regRet(G0.g["mkt-all"]);
    MAP.sido.forEach(function (s) {
      var key = regKind === "kw" ? KW53.of(s.id) : s.id, x = byK[key], v = x ? vals[key] : null;
      var p = el(svg, "path", { d: s.d, fill: colorOf(v, mx), class: regKind === "sido" && regSel.indexOf("sido-" + s.id) >= 0 ? "sel" : "", style: regKind === "kw" ? "stroke:rgba(255,255,255,.55);stroke-width:.8" : "" });
      p.onclick = function () { if (regKind === "kw") { RegionFilter.set({ kw: key }); return; } var i = regSel.indexOf("sido-" + s.id); if (i >= 0) regSel.splice(i, 1); else if (regSel.length < 8) regSel.push("sido-" + s.id); kmap(); regLine(); };
      p.ondblclick = function () { RegionFilter.set({ sido: s.id }); };
      p.onpointermove = function (e) { var tip = $("mtip"), r = $("mapBox").getBoundingClientRect(); tip.hidden = false; tip.innerHTML = "<b>" + (regKind === "kw" ? KW53.name(key) + "</b> (" + KW53.by[key].s.map(function (c) { return SIDO[c]; }).join("·") + ")" : SIDO[s.id] + "</b> · " + KW53.short(KW53.of(s.id))) + "<br>상장기업 " + (x ? x.o.n : 0) + "개 · 시가총액 " + (x ? eok(x.o.cap) : "-") + "<br>수익률 " + sg(v, 1) + "% (전체 대비 " + sg(v - base, 1) + "%p)"; tip.style.left = (e.clientX - r.left + 14) + "px"; tip.style.top = (e.clientY - r.top + 10) + "px"; }; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
      p.onpointerleave = function () { $("mtip").hidden = true; };
    });
    (MAP.grp || []).forEach(function (g) { el(svg, "path", { d: g.d, fill: "none", stroke: "#102347", "stroke-width": regKind === "kw" ? 3.2 : 2, "stroke-dasharray": regKind === "kw" ? "" : "7 5", "pointer-events": "none" }); });
    if (regKind === "kw") {
      var GID = { sudo: "sd", dongnam: "dn", daegyeong: "dg", jungbu: "jb", honam: "hn", "32": "gw", "35": "jn", "39": "jj" };
      (MAP.grp || []).forEach(function (g) { var k = GID[g.id], v = vals[k]; if (v === null || v === undefined) return; var big = KW53.by[k].t === "5극";
        el(svg, "text", { x: g.x, y: g.y, "text-anchor": "middle", "font-size": big ? 30 : 24, "font-weight": 800, fill: "#172033", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke", "pointer-events": "none" }, KW53.short(k));
        el(svg, "text", { x: g.x, y: g.y + (big ? 32 : 26), "text-anchor": "middle", "font-size": big ? 26 : 21, "font-weight": 700, fill: v >= 0 ? "#b3221c" : "#1a56b0", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke", "pointer-events": "none" }, sg(v, 1) + "%"); });
    } else {
      var OFF = { "11": [70, -70], "23": [-95, 10], "29": [-110, -55], "25": [-120, 70], "24": [-120, 20], "21": [90, 40], "26": [95, -10], "22": [-5, 0] };
      MAP.sido.forEach(function (s) {
        var v = vals[s.id]; if (v === null || v === undefined) return; var o = OFF[s.id], big = !o, lx = s.x + (o ? o[0] : 0), ly = s.y + (o ? o[1] : 0);
        if (o && (o[0] || o[1])) { el(svg, "line", { x1: s.x, y1: s.y, x2: lx, y2: ly - 8, stroke: "#5d6778", "stroke-width": 1.5, "pointer-events": "none" }); el(svg, "circle", { cx: s.x, cy: s.y, r: 4, fill: "#102347", "pointer-events": "none" }); }
        el(svg, "text", { x: lx, y: ly, "text-anchor": "middle", "font-size": big ? 30 : 23, "font-weight": 800, fill: "#172033", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke", "pointer-events": "none" }, SIDO[s.id]);
        el(svg, "text", { x: lx, y: ly + (big ? 32 : 25), "text-anchor": "middle", "font-size": big ? 26 : 21, "font-weight": 700, fill: v >= 0 ? "#b3221c" : "#1a56b0", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke", "pointer-events": "none" }, sg(v, 1) + "%");
      });
    }
    el(svg, "text", { x: MAP.w - 20, y: MAP.h - 20, "text-anchor": "end", "font-size": 22, fill: "#5d6778" }, "전체 시장 " + sg(base, 1) + "% · 굵은 선: 5극3특 권역 경계");
  }
  function regBack() { return regPer === "all" ? 999 : regPer === "ytd" ? (function () { var y = G0.meta.years[G0.meta.years.length - 1], i = W.length - 1; while (i > 0 && W[i - 1].slice(0, 4) >= y) i--; return W.length - i; })() : +regPer; }
  function regLine() {
    var K = kids(); regDefault(K); var by = {}; K.forEach(function (x) { by[x.id] = x; });
    var series = (RegionFilter.level() === "sgg" ? K.map(function (x) { return x.id; }) : regSel).filter(function (g) { return by[g]; }).map(function (g, i) { return { n: by[g].nm, w: by[g].o.w, o: by[g].o, c: PAL[i % 8] }; });
    lines("rlc", "rltip", "rlBox", series, { n: "전체 시장", w: G0.g["mkt-all"].w, o: G0.g["mkt-all"], c: "#8a93a3", bench: 1 }, regPer === "ytd" ? "ytd" : regBack(), { vw: 620 });
  }
  function regTbl() {
    var lv = RegionFilter.level(), kn = kidName();
    var rows = kids().map(function (x) { var o = x.o, w = o.w, n = w.length; return { id: x.id, nm: x.nm, k: x.k, n: o.n, cap: o.cap, r4: (w[n - 1] / w[n - 5] - 1) * 100, r52: (w[n - 1] / w[n - 53] - 1) * 100, ytd: o.yr[G0.meta.years[G0.meta.years.length - 1]], cum: (o.last / 100 - 1) * 100, hl: x.hl }; });
    var cols = [{ id: "nm", h: lv === "sgg" ? "지역" : kn, l: 1, v: function (o) { return o.nm; }, f: function (o) { return lv === "sgg" || o.id === "mkt-all" ? o.nm : '<a class="rk" data-id="' + o.id + '" style="cursor:pointer;color:#102347;text-decoration:underline">' + o.nm + "</a>"; } }, { id: "n", h: "기업", v: function (o) { return o.n; }, f: function (o) { return "<span>" + o.n + "</span>"; } }, { id: "cap", h: "시가총액", v: function (o) { return o.cap; }, f: function (o) { return "<span>" + eok(o.cap) + "</span>"; } },
      { id: "r4", h: "4주", v: function (o) { return o.r4; }, f: function (o) { return '<span style="' + heat(o.r4, 15) + '">' + sg(o.r4, 1) + "%</span>"; } }, { id: "r52", h: "52주", v: function (o) { return o.r52; }, f: function (o) { return '<span style="' + heat(o.r52, 60) + '">' + sg(o.r52, 1) + "%</span>"; } },
      { id: "ytd", h: "올해", v: function (o) { return o.ytd; }, f: function (o) { return '<span style="' + heat(o.ytd, 60) + '">' + sg(o.ytd, 1) + "%</span>"; } }, { id: "cum", h: "2020년~", v: function (o) { return o.cum; }, f: function (o) { return '<span style="' + heat(o.cum, 150) + '">' + sg(o.cum, 1) + "%</span>"; } }];
    sortable("regTbl", cols, rows, regSt, regTbl);
    Array.prototype.forEach.call($("regTbl").querySelectorAll("a.rk"), function (a) { a.onclick = function () { var id = a.getAttribute("data-id"), k = id.slice(id.indexOf("-") + 1); if (id.indexOf("kw-") === 0) RegionFilter.set({ kw: k }); else if (id.indexOf("sido-") === 0) RegionFilter.set({ sido: k }); else if (id.indexOf("sgg-") === 0) RegionFilter.set({ sido: k.slice(0, 2), sgg: k.slice(3) }); }; });
  }

  /* 지역 × 업종: 행은 범위의 다음 단계 */
  function rowKey(sd, sgg) { var lv = RegionFilter.level(), kn = kidName(); if (lv === "all") return regKind === "kw" ? KW53.of(sd) : (SIDO[sd] ? sd : ""); if (kn === "시도") return sd; return SIDO[sd] ? sd + "|" + (sgg || "(미상)") : ""; }
  function rowName(k) { if (KW53.by[k]) return KW53.name(k); if (SIDO[k]) return SIDO[k]; var a = k.split("|"); return (SIDO[a[0]] || "") + " " + a[1]; }
  function matrixData() {
    var C = function (n) { return S.cols.indexOf(n); }, ci = C("본사 시도 코드"), cg = C("본사 시군구"), ii = C("업종 코드(한국표준산업분류)"), cc = C("시가총액(억 원)");
    var cell = {}, rowT = {}, colT = {}, tot = 0;
    S.rows.forEach(function (r) { var sd = String(r[ci] || ""), sgg = r[cg] || ""; if (!RegionFilter.test({ sido: sd, sgg: sgg })) return; var s = rowKey(sd, sgg), k = String(r[ii] || "").slice(0, 2), v = r[cc] || 0; if (!s || !k) return; cell[s + "#" + k] = (cell[s + "#" + k] || 0) + v; rowT[s] = (rowT[s] || 0) + v; colT[k] = (colT[k] || 0) + v; tot += v; });
    var cols = Object.keys(colT).sort(function (a, b) { return colT[b] - colT[a]; }).slice(0, 12), rows = Object.keys(rowT).sort(function (a, b) { return rowT[b] - rowT[a]; });
    return { cell: cell, rowT: rowT, colT: colT, tot: tot, cols: cols, rows: rows };
  }
  function matrix() {
    var M = matrixData(), h = '<table class="ht"><tr><th class="l">' + kidName() + "</th><th>시가총액</th>" + M.cols.map(function (k) { return "<th>" + nm(k) + "</th>"; }).join("") + "</tr>";
    var big = RegionFilter.level() === "all" ? 200000 : 20000;
    M.rows.forEach(function (s) {
      h += "<tr" + (s === "37" || s === "22" || s === "dg" ? ' style="font-weight:800"' : "") + '><td class="l">' + rowName(s) + "</td><td><span>" + eok(M.rowT[s]) + "</span></td>";
      M.cols.forEach(function (k) {
        var v = M.cell[s + "#" + k] || 0, share = v / M.rowT[s] * 100, lq = v ? (v / M.rowT[s]) / (M.colT[k] / M.tot) : 0, st, tx;
        if (xMode === "share") { st = v ? navyCss(Math.min(1, share / 60)) : "color:#8a93a3"; tx = v ? fmt(share, 1) + "%" : "-"; }
        else if (xMode === "lq") { var a = lq ? Math.min(1, Math.abs(Math.log(lq)) / Math.log(8)) : 0; st = v ? "background:rgba(" + (lq >= 1 ? "208,49,45," : "31,95,191,") + (0.08 + 0.75 * a).toFixed(2) + ");color:" + (a > 0.6 ? "#fff" : "#1b2333") : "color:#c3c8d0"; tx = v ? fmt(lq, 2) : "-"; }
        else { st = v ? navyCss(Math.min(1, Math.sqrt(v / big))) : "color:#8a93a3"; tx = v ? eok(v) : "-"; }
        h += '<td><span style="' + st + '">' + tx + "</span></td>";
      });
      h += "</tr>";
    });
    $("xTbl").innerHTML = h + "</table>" + (RegionFilter.level() !== "all" ? '<p class="note" style="margin-top:6px">입지계수는 ' + RegionFilter.label() + " 전체 업종 구성을 1로 둔 값입니다.</p>" : ""); // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
  }
  function matrixXlsx() {
    var M = matrixData(), kn = kidName(), hd = [kn, "시가총액 합계(억 원)"].concat(M.cols.map(nm)), L = scopeLab();
    var a = [[(L ? L + " " : "") + kn + "별 상장기업의 업종 구성: 시가총액(억 원)"], [dt(S.meta.date) + " 종가 기준" + (L ? " · 지역 범위 " + L : "") + " · " + KW53.src], [], hd], b = [["지역 안 비중(%)"], [], [], hd], c = [["입지계수(LQ)" + (L ? ": " + L + " 전체 = 1" : ": 전국 = 1")], [], [], hd];
    M.rows.forEach(function (s) { var v = M.cols.map(function (k) { return M.cell[s + "#" + k] || 0; }); a.push([rowName(s), M.rowT[s]].concat(v)); b.push([rowName(s), M.rowT[s]].concat(v.map(function (x) { return x / M.rowT[s] * 100; }))); c.push([rowName(s), M.rowT[s]].concat(v.map(function (x, i) { return x ? (x / M.rowT[s]) / (M.colT[M.cols[i]] / M.tot) : 0; }))); });
    var wd = [16, 16].concat(M.cols.map(function () { return 13; }));
    XLSX_LITE.download((L ? L.replace(/[ ›]+/g, "_") + "_" : "") + kn + "별_업종구성_" + S.meta.date + ".xlsx", [{ name: "시가총액", head: 3, freeze: 4, widths: wd, rows: a, heat: { c0: 2, c1: 1 + M.cols.length }, chart: false }, { name: "지역 안 비중", head: 3, freeze: 4, widths: wd, rows: b, heat: { c0: 2, c1: 1 + M.cols.length }, chart: false }, { name: "입지계수", head: 3, freeze: 4, widths: wd, rows: c, heat: { c0: 2, c1: 1 + M.cols.length, mid: 1 }, chart: false }, srcSheet()]);
  }

  function method() {
    var c = G.meta.check;
    $("method").textContent = G.meta.method + ". 업종은 한국표준산업분류 중분류, 지역은 본사 소재 시도입니다. 날마다 전날과 오늘 모두 종가가 있는 종목만으로 수익률을 계산해 이어 붙이므로 신규 상장 종목은 상장 다음 날부터 들어갑니다.";
    $("check").innerHTML = [["코스피와 일별 수익률 상관계수", fmt(c.corr, 4)], ["연간 추적오차", fmt(c.te_annual_pct, 2) + "%"], ["검증 기간", dt(c.from) + "~" + dt(c.to) + " · " + fmt(c.days) + "일"], ["누적 수익률(산출 / 코스피)", sg(c.cum_mine_pct, 1) + "% / " + sg(c.cum_kospi_pct, 1) + "%"]].map(function (x) { return "<div>" + x[0] + "<b>" + x[1] + "</b></div>"; }).join("");
  }
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (G) { line(); regLine(); } }, 150); });
})();
