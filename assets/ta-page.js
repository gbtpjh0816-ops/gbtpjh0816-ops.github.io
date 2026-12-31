/* 기술적 분석 화면: 현황판·시점 이동·이론별 상세 */
(function () {
  "use strict";
  var T = TACore, LZ = TALens, $ = function (i) { return document.getElementById(i); };
  var NS = 50, YEARS = [2020, 2021, 2022, 2023, 2024, 2025, 2026], LENSES = ["dow", "rsi", "macd", "bb", "pos", "rel"];
  var stocks = null, daily = null, A = null, cur = null, MK = null, range = "1년", pos = 0, lens = "dow", evCache = {}, mCache = {}, raf = 0, VIEW = {};
  function dartUrl(c){c=String(c);if(/^\d{6}$/.test(c)&&c.charAt(5)!=="0")c=c.slice(0,5)+"0";return"https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm="+c;}
  function shard(c) { var s = 0; for (var i = 0; i < c.length; i++) s += (i + 1) * c.charCodeAt(i); return s % NS; }
  function J(u) { return (window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function regTxt(st, row) {
    if (!row || !window.KW53) return ""; var sd = String(row[st.cols.indexOf("본사 시도 코드")] || ""), sgg = row[st.cols.indexOf("본사 시군구")] || "", kw = KW53.of(sd);
    if (!kw) return ""; var r = "sgg." + sd + "." + sgg;
    return ' · 본사 <a href="sector-region.html?r=' + encodeURIComponent(r) + '" title="본사 지역 지수와 업종 흐름">' + KW53.short(kw) + " · " + KW53.sido[sd] + " " + sgg + "</a>";
  }
  function ensureStocks() { return stocks ? Promise.resolve(stocks) : J("data/market/stocks.json").then(function (j) { stocks = j; return j; }); }
  function ensureDaily() { return daily ? Promise.resolve(daily) : J("data/market/daily_long.json").then(function (j) { daily = j.s; return daily; }); }
  function idxSeries(k) { var s = daily[k], d = [], c = []; for (var i = 0; i < s.t.length; i++) if (s.v[i] !== null) { d.push(s.t[i]); c.push(s.v[i]); } return { d: d, c: c }; }
  function cls(v) { return v > 0 ? "up" : v < 0 ? "dn" : "fl"; }
  function li(a) { return a.map(function (t) { return "<li>" + t + "</li>"; }).join(""); }

  function setTarget(a, info, mkKey, mkName) {
    A = a; cur = info; evCache = {}; mCache = {};
    var m = idxSeries(mkKey);
    MK = { name: mkName, d: m.d, c: m.c, map: A.dates.map(function (d) { return LZ.idxAt(m.d, d); }) };
    pos = A.L; $("msg").textContent = "";
    if (!A.ma20) { $("out").style.display = "none"; $("msg").textContent = "자료가 21거래일에 못 미쳐 기술적 지표를 계산하지 않습니다."; return; }
    $("out").style.display = "block";
    $("nm").textContent = cur.name; $("meta").innerHTML = cur.meta + (cur.code ? ' · <a href="stock-lookup.html?code=' + cur.code + '">종목 정보</a> · <a href="value-analysis.html?code=' + cur.code + '">재무</a> · <a href="' + dartUrl(cur.code) + '" target="_blank" rel="noopener">DART 공시 ↗</a>' : "");
    $("warn").innerHTML = A.warn ? '<div class="warn">' + T.dfmt(A.warn.date) + " 종가가 전일 대비 " + T.sfmt(A.warn.ratio * 100, 1) + "% 변동해(수정주가 기준) 기준가 조정 정보가 빠졌을 수 있어, 이 날짜부터의 자료(" + A.n + "거래일)만 씁니다.</div>" : ""; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    $("mkName").textContent = MK.name;
    var s = $("slider"); s.min = 20; s.max = A.L; s.value = pos;
    buildRange(); update();
  }
  function loadIndex(key, label) {
    $("msg").textContent = "불러오는 중...";
    ensureDaily().then(function () {
      var s = idxSeries(key);
      setTarget(T.analyze(s.d, s.c, {}), { name: label, meta: "지수 · 한국은행 ECOS", dec: 2, isIndex: true }, key === "kospi" ? "kosdaq" : "kospi", key === "kospi" ? "코스닥" : "코스피");
    }).catch(function () { $("msg").textContent = "자료를 불러오지 못했습니다."; });
  }
  function loadStock(code) {
    $("msg").textContent = "불러오는 중...";
    Promise.all([ensureStocks(), ensureDaily()]).then(function (r) {
      var st = r[0], ci = st.cols.indexOf("종목코드"), ni = st.cols.indexOf("종목명"), mi = st.cols.indexOf("시장(0 유가증권·1 코스닥)"), row = null;
      for (var i = 0; i < st.rows.length; i++) if (st.rows[i][ci] === code) { row = st.rows[i]; break; }
      var sh = ("0" + shard(code)).slice(-2), kq = row && Number(row[mi]) === 1;
      return Promise.all(YEARS.map(function (y) { return J("data/market/hist/" + y + "/" + sh + ".json").catch(function () { return null; }); }).concat([Adj.load()])).then(function (parts) {
        var d = [], c = [];
        parts.slice(0, YEARS.length).forEach(function (j) { if (!j || !j.s[code]) return; for (var i = 0; i < j.d.length; i++) { d.push(j.d[i]); c.push(j.s[code][i]); } });
        c = Adj.series(code, d, c); // 수정주가(기준가 조정 반영)
        setTarget(T.analyze(d, c, { jump: true }), { code: code, name: row ? row[ni] : code, meta: code + " · " + (kq ? "코스닥시장" : "유가증권시장") + regTxt(st, row) + " · 금융위원회 「주식시세정보」", dec: 0, isIndex: false }, kq ? "kosdaq" : "kospi", kq ? "코스닥" : "코스피");
      });
    }).catch(function () { $("msg").textContent = "자료를 불러오지 못했습니다."; });
  }

  /* 그 날짜까지의 자료만으로 다시 계산 */
  function upto(p) { return T.analyze(A.dates.slice(0, p + 1), A.close.slice(0, p + 1), {}); }
  function mkAt(p) { var mi = MK.map[p]; if (mi < 20) return null; if (mCache[mi]) return mCache[mi]; var r = T.analyze(MK.d.slice(0, mi + 1), MK.c.slice(0, mi + 1), {}); mCache[mi] = r; return r; }
  function events(l) { if (!evCache[l]) evCache[l] = LZ.events(A, l === "rel" ? "pos" : l); return evCache[l]; }
  function relRead(r20, r60) {
    var R = { lines: [] };
    if (!r20) { R.state = "비교 불가"; R.tone = 0; R.val = "-"; return R; }
    R.tone = r20.d > 0 && (!r60 || r60.d > 0) ? 1 : r20.d < 0 && (!r60 || r60.d < 0) ? -1 : 0;
    R.state = R.tone > 0 ? "시장보다 강함" : R.tone < 0 ? "시장보다 약함" : "강약 엇갈림";
    R.val = "20일 차이 " + T.sfmt(r20.d, 1) + "%p";
    R.easy = R.tone > 0 ? "시장보다 더 오름" : R.tone < 0 ? "시장보다 덜 오름" : "시장과 비슷하거나 엇갈림";
    R.plain = "최근 20거래일 이 " + (cur.isIndex ? "지수" : "종목") + "은 " + T.sfmt(r20.s, 1) + "%, 시장(" + MK.name + ")은 " + T.sfmt(r20.m, 1) + "%로 차이는 " + T.sfmt(r20.d, 1) + "%p입니다" + (r60 ? "(60거래일 차이 " + T.sfmt(r60.d, 1) + "%p)." : ".");
    R.gauge = { min: -20, max: 20, v: r20.d, txt: T.sfmt(r20.d, 1) + "%p", zones: [[-20, 0, -1], [0, 20, 1]], lab: ["덜 오름", "같음", "더 오름"] };
    return R;
  }

  /* 칸 안 눈금 막대: 왼쪽(내림·낮음)~오른쪽(오름·높음), 바늘이 지금 위치 */
  function gauge(R) {
    if (R.chips) return '<div class="tch">' + R.chips.map(function (c) { return '<span class="c' + c[2] + '"><i>' + c[0] + "</i>" + c[1] + "</span>"; }).join("") + "</div>";
    var G = R.gauge; if (!G || G.v === null || G.v === undefined || !isFinite(G.v)) return "";
    var W = G.max - G.min, at = function (v) { return Math.max(0, Math.min(100, (v - G.min) / W * 100)); };
    var bg = G.zones.map(function (z) { var col = z[2] > 0 ? "#f3c9c6" : z[2] < 0 ? "#c9d8f1" : "#e3e6eb"; return col + " " + at(z[0]).toFixed(1) + "% " + at(z[1]).toFixed(1) + "%"; }).join(",");
    return '<div class="tg"><div class="tgb" style="background:linear-gradient(90deg,' + bg + ')"><i style="left:' + at(G.v).toFixed(1) + '%"><b>' + G.txt + '</b></i></div><div class="tgl"><span>' + G.lab[0] + "</span><span>" + G.lab[1] + "</span><span>" + G.lab[2] + "</span></div></div>";
  }

  var HZ = 20; // 과거 신호 이후 볼 기간(거래일)
  /* 엑셀로 받기: 그래프에 쓴 지표의 일별 값(고른 시점까지 최근 2년) */
  window.HALL_EXTRA = window.HALL_EXTRA || {};
  window.HALL_EXTRA.ta = function () {
    if (!A || !cur) return null;
    var e = pos, b = Math.max(0, e - 499), r2 = function (v) { return v === null || v === undefined || !isFinite(v) ? "" : Math.round(v * 100) / 100; }, rows = [["날짜", "종가", "20일 평균", "60일 평균", "120일 평균", "200일 평균", "RSI(14)", "MACD", "시그널", "볼린저 상단", "볼린저 하단"]];
    for (var i = b; i <= e; i++) { var t = A.dates[i]; rows.push([t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6), r2(A.close[i]), r2(A.ma20[i]), r2(A.ma60[i]), r2(A.ma120[i]), r2(A.ma200[i]), r2(A.rsi[i]), r2(A.macd[i]), r2(A.sig[i]), r2(A.bbU[i]), r2(A.bbL[i])]); }
    return { name: "지표 일별 값", title: cur.name + " 기술적 지표 일별 값(최근 최대 500거래일)", rows: rows, opt: { chart: false } };
  };
  function update() {
    var B = upto(pos), M = mkAt(pos), dec = cur.dec, L = B.L, mkNm = MK.name;
    var r20 = LZ.rel(B, M, 20), r60 = LZ.rel(B, M, 60);
    var reads = {};
    LENSES.forEach(function (l) { reads[l] = l === "rel" ? relRead(r20, r60) : LZ.read(B, l, dec); });
    $("px").textContent = T.fmt(B.last, dec);
    $("chg").innerHTML = '<span class="' + cls(B.chg) + '">' + T.sfmt(B.chg, dec) + " (" + T.sfmt(B.chgPct, 2) + "%)</span>";
    var latest = pos === A.L;
    $("when").className = "when" + (latest ? "" : " past");
    $("when").innerHTML = T.dfmt(B.dates[L]) + (latest ? " · 최신 거래일" : ' · 과거 시점 <button id="toLatest">최신으로</button>');
    if (!latest) $("toLatest").onclick = function () { setPos(A.L); };
    /* 현황판 */
    $("board").innerHTML = LENSES.map(function (l) {
      var I = LZ.INFO[l], R = reads[l];
      return '<button class="tile t' + (R.tone || 0) + (l === lens ? " on" : "") + '" data-l="' + l + '"><div class="tq">' + I.ez + '</div><div class="tn">' + I.name + " <i>· " + R.state + '</i></div><div class="ts">' + (R.easy || R.state) + "</div>" + gauge(R) + '<div class="tp">' + (R.plain || "") + '</div><a class="tl" href="' + I.anchor + '">원리 →</a></button>'; // verify-xss: 확인(코드 안 상수·숫자로 만든 문장)
    }).join("");
    var cnt = [0, 0, 0]; LENSES.forEach(function (l) { cnt[(reads[l].tone || 0) + 1]++; });
    $("boardSum").innerHTML = '<b>한 줄 요약</b> 여섯 관점 중 <span class="up">오름 쪽 ' + cnt[2] + '개</span> · <span class="dn">내림 쪽 ' + cnt[0] + "개</span> · 중간 " + cnt[1] + "개 → " + (cnt[2] >= 4 ? "전반적으로 오름 쪽 흐름" : cnt[0] >= 4 ? "전반적으로 내림 쪽 흐름" : "관점마다 엇갈리는 흐름") + '입니다. <span class="note">(지금 상태를 설명할 뿐, 사거나 팔라는 뜻이 아닙니다)</span>';
    Array.prototype.forEach.call($("board").children, function (b) { b.onclick = function (e) { if (e.target.tagName === "A") return; lens = b.getAttribute("data-l"); update(); }; });
    /* 상세 */
    var I = LZ.INFO[lens], R = reads[lens];
    $("dTitle").innerHTML = "상세 해석 · " + I.name + " <small>" + T.dfmt(B.dates[L]) + " 기준</small>"; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    $("d1").textContent = I.what; $("d1a").href = I.anchor;
    $("d1q").innerHTML = "<b>이 칸이 답하는 질문</b>" + I.q; // verify-xss: 확인(코드 안 상수·숫자)
    $("d2t").innerHTML = "<b>용어 풀이</b>" + (LZ.TERMS[lens] || []).map(function (t) { return "<p><i>" + t[0] + "</i>" + t[1] + "</p>"; }).join(""); // verify-xss: 확인(코드 안 상수)
    var meLines, baseLens = lens === "rel" ? "dow" : lens;
    if (lens === "rel") meLines = r20 ? [cur.name + "의 최근 20거래일 수익률 " + T.sfmt(r20.s, 1) + "%, 60거래일 " + (r60 ? T.sfmt(r60.s, 1) + "%" : "-") + "."].concat(LZ.read(B, "dow", dec).lines.slice(0, 1)) : ["비교할 시장 자료가 없음."];
    else meLines = R.lines;
    if (R.plain) meLines = ["쉽게 말하면: " + R.plain].concat(meLines);
    $("d2").innerHTML = li(meLines);
    var d3 = [], MR = null;
    if (M) {
      MR = LZ.read(M, baseLens, 2);
      if (MR.easy) d3.push("쉽게 말하면: 같은 날 시장 전체(" + mkNm + ")는 ‘" + MR.easy + "’ 상태였습니다.");
      d3.push(mkNm + " " + T.fmt(M.last, 2) + " (" + T.dfmt(M.dates[M.L]) + ", 전일 대비 " + T.sfmt(M.chgPct, 2) + "%)");
      MR.lines.forEach(function (t) { d3.push(t); });
    } else d3.push("같은 날짜의 " + mkNm + " 자료가 없음.");
    $("d3").innerHTML = li(d3);
    var syn = M ? LZ.synth(baseLens, lens === "rel" ? LZ.read(B, "dow", dec) : R, MR, mkNm, cur.isIndex, r20, r60) : [];
    $("d4").innerHTML = li(syn.length ? syn : ["시장 자료가 없어 종합하지 않음."]);
    var st = LZ.fwdStats(A, events(lens), HZ, pos), hzNm = HZ + "거래일(" + { 5: "약 1주", 20: "약 1개월", 60: "약 3개월", 120: "약 6개월" }[HZ] + ")";
    $("d5h").textContent = "과거에 같은 신호가 나온 뒤 " + hzNm + " 동안 어떻게 됐나";
    $("hz").innerHTML = [5, 20, 60, 120].map(function (h) { return '<button data-h="' + h + '"' + (h === HZ ? ' class="on"' : "") + ">" + h + "거래일 뒤</button>"; }).join("");
    Array.prototype.forEach.call($("hz").children, function (b) { b.onclick = function () { HZ = +b.getAttribute("data-h"); update(); }; });
    if (st.length) {
      var ex = st.slice().sort(function (a, b) { return b.n - a.n; })[0];
      $("d5x").innerHTML = "<b>읽는 법</b> 예를 들어 ‘" + ex.lab + "’ 신호는 이 " + (cur.isIndex ? "지수" : "종목") + "에서 지금까지 <b>" + ex.n + "번</b> 나왔습니다. 그날로부터 " + hzNm + " 뒤 값을 보면 평균 <b class=\"" + cls(ex.mean) + "\">" + T.sfmt(ex.mean, 2) + "%</b> 변했고, " + ex.n + "번 중 <b>" + T.fmt(ex.up, 0) + "%</b>가 올라 있었습니다."; // verify-xss: 확인(코드 안 상수 신호 이름·숫자)
      $("d5").innerHTML = '<table class="st"><tr><th class="l">신호(그날 무슨 일이 있었나)</th><th>나온 횟수</th><th>' + HZ + '거래일 뒤<br>평균 변화</th><th>중앙값<br><small>(한가운데 값)</small></th><th class="l">오른 경우의 비율</th></tr>' + st.map(function (s) {
        return '<tr><td class="l"><b>' + s.lab + '</b><br><small class="sd">' + (LZ.SIGDESC[s.t] || "") + "</small></td><td>" + s.n + "번" + (s.n < 5 ? '<br><small class="few">횟수가 적어 참고만</small>' : "") + '</td><td class="' + cls(s.mean) + '">' + T.sfmt(s.mean, 2) + '%</td><td class="' + cls(s.med) + '">' + T.sfmt(s.med, 2) + '%</td><td class="l"><div class="upb"><i style="width:' + T.fmt(s.up, 0) + '%"></i><b>' + T.fmt(s.up, 0) + "%</b></div></td></tr>";
      }).join("") + "</table>";
    } else { $("d5x").innerHTML = ""; $("d5").innerHTML = '<p class="note">고른 시점 이전에 ' + hzNm + ' 뒤 결과까지 확인된 신호가 없습니다.</p>'; } // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    var F = function (v) { return T.fmt(v, dec); }, rows = [["종가", F(B.last)], ["20일 이동평균", F(B.ma20[L])], ["60일 이동평균", F(B.ma60[L])], ["120일 이동평균", F(B.ma120[L])], ["200일 이동평균", F(B.ma200[L])], ["RSI(14)", T.fmt(B.rsi[L], 1)], ["MACD", T.fmt(B.macd[L], dec ? 2 : 1)], ["시그널", T.fmt(B.sig[L], dec ? 2 : 1)], ["볼린저 상단", F(B.bbU[L])], ["볼린저 하단", F(B.bbL[L])], ["%b", T.fmt(B.pctB, 2)], ["밴드폭(%)", T.fmt(B.bw, 1)], ["변동성 20일(연환산, %)", T.fmt(B.vol20, 1)], ["52주 최고", F(B.wk.hi)], ["52주 최저", F(B.wk.lo)], ["고점 대비(%)", T.sfmt(B.wk.dd, 2)]];
    ["1주", "1개월", "3개월", "6개월", "1년", "올해"].forEach(function (k) { rows.push([k + " 수익률", B.ret[k] === null ? "-" : T.sfmt(B.ret[k], 2) + "%"]); });
    $("tbl").innerHTML = rows.map(function (r) { return '<div class="kv"><b>' + r[0] + "</b>" + r[1] + "</div>"; }).join("");
    $("lensNote").textContent = "· " + I.name + "의 과거 신호 표시 중";
    $("l2").className = "plab" + (lens === "rsi" ? "" : " dim");
    $("l3").className = "plab" + (lens === "macd" ? "" : " dim");
    draw(B);
  }
  function setPos(p) { if (!A) return; pos = Math.max(20, Math.min(A.L, p)); $("slider").value = pos; if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }

  /* 그리기 */
  var SV = "http://www.w3.org/2000/svg";
  function el(p, n, a, t) { var e = document.createElementNS(SV, n); for (var k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; p.appendChild(e); return e; }
  function path(svg, xs, ys, col, w, dash) { var s = "", on = false; for (var i = 0; i < ys.length; i++) { if (ys[i] === null || !isFinite(ys[i])) { on = false; continue; } s += (on ? "L" : "M") + xs[i].toFixed(1) + " " + ys[i].toFixed(1); on = true; } var a = { d: s, fill: "none", stroke: col, "stroke-width": w || 1.2 }; if (dash) a["stroke-dasharray"] = dash; el(svg, "path", a); }
  function nice(lo, hi, n) { var r = hi - lo || 1, st = Math.pow(10, Math.floor(Math.log10(r / n))), e = r / n / st; st *= e >= 5 ? 5 : e >= 2 ? 2 : 1; var a = []; for (var v = Math.ceil(lo / st) * st; v <= hi; v += st) a.push(v); return a; }
  var FSZ = 12;
  function axis(svg, W, H, m, lo, hi, ticks, ff, i0, i1, xf, lab) {
    svg.innerHTML = ""; var y = function (v) { return m.t + (hi - v) / (hi - lo) * (H - m.t - m.b); }; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    ticks.forEach(function (v) { if (y(v) > H - m.b - 4 || y(v) < m.t + 4) return; el(svg, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: "#e6eaf0" }); el(svg, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": FSZ, fill: "#5d6778" }, ff(v)); });
    if (lab) for (var s = 0, ns = W < 960 ? 3 : 6; s <= ns; s++) { var k = i0 + Math.round((i1 - i0) * s / ns); el(svg, "text", { x: xf(k), y: H - 4, "text-anchor": s === 0 ? "start" : s === ns ? "end" : "middle", "font-size": FSZ, fill: "#5d6778" }, A.dates[k].slice(0, 4) + "." + A.dates[k].slice(4, 6)); }
    return y;
  }
  function draw(B) {
    var n = A.n, span = range === "전체" ? A.L + 1 : Math.max(10, A.L - baseBefore(A.dates, calStart(A.dates[A.L], range)) + 1), i1 = A.L, i0 = Math.max(0, i1 - span + 1);
    if (pos < i0 + Math.round(span * 0.08)) { i0 = Math.max(0, pos - Math.round(span * 0.5)); i1 = Math.min(A.L, i0 + span - 1); }
    var narrow = $("charts").getBoundingClientRect().width < 640, W = narrow ? 520 : 960, FS = narrow ? 17 : 12;
    ["c1", "c2", "c3"].forEach(function (id, k) { $(id).setAttribute("viewBox", "0 0 " + W + " " + [330, 120, 130][k]); });
    var m = { l: narrow ? 70 : 66, r: 12, t: 10, b: narrow ? 26 : 22 }, xf = function (i) { return m.l + (i - i0) / Math.max(1, i1 - i0) * (W - m.l - m.r); };
    VIEW = { i0: i0, i1: i1, m: m, W: W }; FSZ = FS;
    var xs = []; for (var i = 0; i < n; i++) xs.push(xf(i));
    var cut = function (a) { return a.map(function (v, k) { return k < i0 || k > i1 ? null : v; }); };
    var mk = null, b0 = MK.map[i0];
    if (b0 >= 0) { var base = MK.c[b0], cb = A.close[i0]; mk = A.close.map(function (_, k) { var j = MK.map[k]; return k < i0 || k > i1 || j < 0 ? null : MK.c[j] / base * cb; }); }
    var lo = Infinity, hi = -Infinity;
    for (i = i0; i <= i1; i++) [A.close[i], A.bbU[i], A.bbL[i], mk ? mk[i] : null].forEach(function (v) { if (v !== null && v !== undefined) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    var pd = (hi - lo) * 0.06; lo -= pd; hi += pd;
    var s1 = $("c1"), y = axis(s1, W, 330, m, lo, hi, nice(lo, hi, 5), function (v) { return T.fmt(v, 0); }, i0, i1, xf, true);
    var sl = function (a) { return cut(a).map(function (v) { return v === null ? null : y(v); }); };
    var bbOn = lens === "bb";
    if (bbOn) { var p = ""; for (i = i0; i <= i1; i++) if (A.bbU[i] !== null) p += (p ? "L" : "M") + xs[i].toFixed(1) + " " + y(A.bbU[i]).toFixed(1); for (i = i1; i >= i0; i--) if (A.bbL[i] !== null) p += "L" + xs[i].toFixed(1) + " " + y(A.bbL[i]).toFixed(1); if (p) el(s1, "path", { d: p + "Z", fill: "rgba(44,90,160,.09)", stroke: "none" }); }
    path(s1, xs, sl(A.bbU), bbOn ? "#7d93b8" : "#c3c8d0", bbOn ? 1.5 : 1); path(s1, xs, sl(A.bbL), bbOn ? "#7d93b8" : "#c3c8d0", bbOn ? 1.5 : 1);
    var dw = lens === "dow" ? 2 : 1.2;
    path(s1, xs, sl(A.ma200), "#8a8f98", dw); path(s1, xs, sl(A.ma120), "#7b4fa3", 1.2); path(s1, xs, sl(A.ma60), "#2a9d8f", dw); path(s1, xs, sl(A.ma20), "#e07b00", dw);
    if (mk) path(s1, xs, mk.map(function (v) { return v === null ? null : y(v); }), "#b58a2a", lens === "rel" ? 2.2 : 1.5, "6 4");
    path(s1, xs, sl(A.close), "#111", 1.9);
    var m2 = { l: m.l, r: 12, t: 6, b: 6 }, s2 = $("c2"), y2 = axis(s2, W, 120, m2, 0, 100, [30, 50, 70], function (v) { return v; }, i0, i1, xf, false);
    el(s2, "rect", { x: m2.l, y: y2(100), width: W - m2.l - m2.r, height: y2(70) - y2(100), fill: lens === "rsi" ? "rgba(208,49,45,.10)" : "rgba(0,0,0,.025)" });
    el(s2, "rect", { x: m2.l, y: y2(30), width: W - m2.l - m2.r, height: y2(0) - y2(30), fill: lens === "rsi" ? "rgba(31,95,191,.10)" : "rgba(0,0,0,.025)" });
    [30, 70].forEach(function (v) { el(s2, "line", { x1: m2.l, x2: W - m2.r, y1: y2(v), y2: y2(v), stroke: "#9aa3b2", "stroke-dasharray": "4 3" }); });
    path(s2, xs, cut(A.rsi).map(function (v) { return v === null ? null : y2(v); }), "#102347", lens === "rsi" ? 2 : 1.2);
    var mlo = Infinity, mhi = -Infinity;
    for (i = i0; i <= i1; i++) [A.macd[i], A.sig[i], A.hist[i]].forEach(function (v) { if (v < mlo) mlo = v; if (v > mhi) mhi = v; });
    var mp = (mhi - mlo) * 0.08; mlo -= mp; mhi += mp;
    var m3 = { l: m.l, r: 12, t: 6, b: m.b }, s3 = $("c3"), y3 = axis(s3, W, 130, m3, mlo, mhi, nice(mlo, mhi, 3), function (v) { return T.fmt(v, Math.abs(mhi - mlo) < 20 ? 1 : 0); }, i0, i1, xf, true);
    var bw = Math.max(0.6, (W - m.l - m.r) / (i1 - i0 + 1) * 0.7);
    el(s3, "line", { x1: m3.l, x2: W - m3.r, y1: y3(0), y2: y3(0), stroke: "#9aa3b2" });
    for (i = i0; i <= i1; i++) { var h = A.hist[i], t = y3(Math.max(h, 0)), bt = y3(Math.min(h, 0)); el(s3, "rect", { x: xs[i] - bw / 2, y: t, width: bw, height: Math.max(0.5, bt - t), fill: h >= 0 ? "#eab0aa" : "#a9c3e6" }); }
    path(s3, xs, cut(A.macd).map(y3), "#102347", lens === "macd" ? 2 : 1.3); path(s3, xs, cut(A.sig).map(y3), "#e07b00", lens === "macd" ? 2 : 1.3);
    events(lens).forEach(function (e) {
      if (e.i < i0 || e.i > i1) return;
      var tg = lens === "rsi" ? [s2, y2(A.rsi[e.i])] : lens === "macd" ? [s3, y3(A.macd[e.i])] : [s1, y(A.close[e.i])];
      var x = xs[e.i], yy = tg[1], col = e.dir > 0 ? "#d0312d" : e.dir < 0 ? "#1f5fbf" : "#b58a2a";
      var d = e.dir === 0 ? "M" + (x - 7) + " " + yy + "L" + x + " " + (yy - 8) + "L" + (x + 7) + " " + yy + "L" + x + " " + (yy + 8) + "Z" : e.dir > 0 ? "M" + x + " " + (yy + 6) + "l-7 13h14z" : "M" + x + " " + (yy - 6) + "l-7 -13h14z";
      el(tg[0], "path", { d: d, fill: col, opacity: e.i > pos ? 0.28 : 0.95, stroke: "#fff", "stroke-width": 1 });
    });
    [[s1, 330 - m.b], [s2, 120], [s3, 130 - m.b]].forEach(function (z) { el(z[0], "line", { x1: xs[pos], x2: xs[pos], y1: 0, y2: z[1], stroke: "#102347", "stroke-width": 2, opacity: 0.85 }); });
    el(s1, "circle", { cx: xs[pos], cy: y(A.close[pos]), r: 5.5, fill: "#111", stroke: "#fff", "stroke-width": 2 });
    var tip = $("tip"), L = B.L, mkv = MK.map[pos] >= 0 ? MK.c[MK.map[pos]] : null;
    tip.hidden = false;
    tip.innerHTML = "<b>" + T.dfmt(B.dates[L]) + "</b><br>종가 " + T.fmt(B.last, cur.dec) + ' <span style="color:' + (B.chg >= 0 ? "#ff9a94" : "#9cc3ff") + '">' + T.sfmt(B.chgPct, 2) + "%</span><br>RSI " + T.fmt(B.rsi[L], 1) + " · MACD " + T.fmt(B.macd[L], cur.dec ? 2 : 1) + (mkv !== null ? "<br>" + MK.name + " " + T.fmt(mkv, 2) : ""); // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    var r = $("c1").getBoundingClientRect(), px = xs[pos] / W * r.width;
    tip.style.left = (px > r.width * 0.6 ? Math.max(4, px - tip.offsetWidth - 14) : px + 14) + "px";
  }
  function buildRange() { var rg = $("rg"); rg.innerHTML = ""; [["3개월"], ["6개월"], ["올해"], ["1년"], ["3년"], ["전체"]].forEach(function (p) { var b = document.createElement("button"); b.textContent = p[0]; if (p[0] === range) b.className = "on"; b.onclick = function () { range = p[0]; buildRange(); update(); }; rg.appendChild(b); }); }
  /* 달력 기준 기간(기간 조회·순위표 수익률과 같은 기준): 시작일 → 그 전 마지막 거래일이 기준 */
  function calStart(last, lab) {
    var y = +last.slice(0, 4), m = +last.slice(4, 6), d = +last.slice(6, 8), iso = function (t) { return t.toISOString().slice(0, 10).replace(/-/g, ""); };
    if (lab === "1주") return iso(new Date(Date.UTC(y, m - 1, d) - 6 * 864e5));
    if (lab === "올해") return y + "0101";
    var k = { "1개월": 1, "3개월": 3, "6개월": 6, "1년": 12, "3년": 36 }[lab]; return k ? iso(new Date(Date.UTC(y, m - 1 - k, Math.min(d, new Date(Date.UTC(y, m - k, 0)).getUTCDate()) + 1))) : "20200101"; // 그달에 없는 날(31일 등)은 그달 말일
  }
  function baseBefore(dates, start) { var lo = 0, hi = dates.length - 1, r = 0; while (lo <= hi) { var md = (lo + hi) >> 1; if (dates[md] < start) { r = md; lo = md + 1; } else hi = md - 1; } return r; }


  function idxFromEvent(ev) { var r = $("c1").getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * VIEW.W; return Math.round(VIEW.i0 + (x - VIEW.m.l) / (VIEW.W - VIEW.m.l - VIEW.m.r) * (VIEW.i1 - VIEW.i0)); }
  var drag = false, ch = $("charts");
  ch.addEventListener("pointerdown", function (e) { if (e.target.tagName === "A") return; drag = true; setPos(idxFromEvent(e)); });
  ch.addEventListener("pointermove", function (e) { if (drag || e.pointerType === "mouse") setPos(idxFromEvent(e)); });
  window.addEventListener("pointerup", function () { drag = false; });
  var rzt = 0; window.addEventListener("resize", function () { clearTimeout(rzt); rzt = setTimeout(function () { if (A) update(); }, 150); });
  $("slider").addEventListener("input", function () { setPos(+this.value); });
  $("prev").onclick = function () { setPos(pos - 1); }; $("next").onclick = function () { setPos(pos + 1); };
  document.addEventListener("keydown", function (e) { if (!A || e.target.tagName === "INPUT") return; if (e.key === "ArrowLeft") setPos(pos - 1); if (e.key === "ArrowRight") setPos(pos + 1); });
  function mark(b) { $("bK").className = $("bQ").className = ""; if (b) b.className = "on"; }
  $("bK").onclick = function () { mark(this); $("q").value = ""; $("hits").innerHTML = ""; loadIndex("kospi", "코스피"); };
  $("bQ").onclick = function () { mark(this); $("q").value = ""; $("hits").innerHTML = ""; loadIndex("kosdaq", "코스닥"); };
  $("q").addEventListener("input", function () {
    var q = this.value.trim(); if (!q) { $("hits").innerHTML = ""; return; }
    ensureStocks().then(function (st) {
      var ci = st.cols.indexOf("종목코드"), ni = st.cols.indexOf("종목명"), hit = [];
      for (var i = 0; i < st.rows.length && hit.length < 20; i++) { var r = st.rows[i]; if (r[ni].indexOf(q) >= 0 || r[ci].indexOf(q) >= 0) hit.push(r); }
      $("hits").innerHTML = hit.map(function (r) { return '<a data-c="' + r[ci] + '">' + r[ni] + " (" + r[ci] + ")</a>"; }).join("") || '<span class="note">검색 결과가 없습니다.</span>';
      Array.prototype.forEach.call($("hits").querySelectorAll("a"), function (a) { a.onclick = function () { mark(null); $("hits").innerHTML = ""; history.replaceState(null, "", "?code=" + a.getAttribute("data-c")); loadStock(a.getAttribute("data-c")); }; });
    });
  });
  if (window.hallZoom) hallZoom($("gH"), $("gWrap"), "기술적 분석 그래프", function () { if (A) setTimeout(update, 30); });
  window.__pick = function (c) { mark(null); $("hits").innerHTML = ""; history.replaceState(null, "", "?code=" + c); loadStock(c); };
  var p = new URLSearchParams(location.search).get("code");
  if (p && /^[0-9A-Za-z]{6}$/.test(p)) { mark(null); loadStock(p); } else loadIndex("kospi", "코스피");
})();
