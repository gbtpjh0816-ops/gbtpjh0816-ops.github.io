/* 종목 정보 화면 */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SIDO = { "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주" };
  var SHORT = { "10": "식료품", "11": "음료", "12": "담배", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var NS = 50, YEARS = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
  var S = null, D = null, R = [], BY = {}, cur = null, H = null, range = "1년", IX = null;
  /* 달력 기준 기간(기간 조회·순위표 수익률과 같은 기준): 시작일 → 그 전 마지막 거래일이 기준 */
  function calStart(last, lab) {
    var y = +last.slice(0, 4), m = +last.slice(4, 6), d = +last.slice(6, 8), iso = function (t) { return t.toISOString().slice(0, 10).replace(/-/g, ""); };
    if (lab === "1주") return iso(new Date(Date.UTC(y, m - 1, d) - 6 * 864e5));
    if (lab === "올해") return y + "0101";
    var k = { "1개월": 1, "3개월": 3, "6개월": 6, "1년": 12, "3년": 36 }[lab]; return k ? iso(new Date(Date.UTC(y, m - 1 - k, Math.min(d, new Date(Date.UTC(y, m - k, 0)).getUTCDate()) + 1))) : "20200101"; // 그달에 없는 날(31일 등)은 그달 말일
  }
  function baseBefore(dates, start) { var lo = 0, hi = dates.length - 1, r = 0; while (lo <= hi) { var md = (lo + hi) >> 1; if (dates[md] < start) { r = md; lo = md + 1; } else hi = md - 1; } return r; }
  function rangeI0(n) { return range === "전체" ? 0 : baseBefore(H.d, calStart(H.d[n - 1], range)); }

  function dartUrl(c){c=String(c);if(/^\d{6}$/.test(c)&&c.charAt(5)!=="0")c=c.slice(0,5)+"0";return"https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm="+c;}
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function cls(v) { return v > 0 ? "up" : v < 0 ? "dn" : "fl"; }
  function eok(v) { if (v === null || !isFinite(v)) return "-"; if (Math.abs(v) >= 10000) return fmt(v / 10000, 2) + "조 원"; return fmt(v) + "억 원"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function J(u) { return (window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function shard(c) { var s = 0; for (var i = 0; i < c.length; i++) s += (i + 1) * c.charCodeAt(i); return s % NS; }
  function sma(a, n) { var o = [], s = 0; for (var i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; o.push(i >= n - 1 ? s / n : null); } return o; }
  function idxAt(dates, d) { var lo = 0, hi = dates.length - 1, r = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (dates[m] <= d) { r = m; lo = m + 1; } else hi = m - 1; } return r; }

  Promise.all([J("data/market/stocks.json"), J("data/market/daily_long.json")]).then(function (a) {
    S = a[0]; D = a[1].s;
    var C = function (n) { return S.cols.indexOf(n); };
    var K = { code: C("종목코드"), name: C("종목명"), m: C("시장(0 유가증권·1 코스닥)"), close: C("종가(원)"), diff: C("전일 대비(원)"), rate: C("등락률(%)"), open: C("시가(원)"), hi: C("고가(원)"), lo: C("저가(원)"), vol: C("거래량(주)"), amt: C("거래대금(백만 원)"), cap: C("시가총액(억 원)"), sh: C("상장주식수(주)"), yh: C("최근 1년 종가 최고(원)"), yl: C("최근 1년 종가 최저(원)"), r1w: C("1주 수익률(%)"), r1m: C("1개월 수익률(%)"), r3m: C("3개월 수익률(%)"), r6m: C("6개월 수익률(%)"), r1y: C("1년 수익률(%)"), ytd: C("올해 수익률(%, 지난해 마지막 거래일 종가 대비)"), sido: C("본사 시도 코드"), sgg: C("본사 시군구"), ind: C("업종 코드(한국표준산업분류)") };
    R = S.rows.map(function (r) { var o = {}; for (var k in K) o[k] = r[K[k]]; o.m = String(o.m); o.ind = String(o.ind || ""); o.ind2 = o.ind.slice(0, 2); o.sido = String(o.sido || ""); o.amt = o.amt / 100; BY[o.code] = o; return o; });
    var tot = { "0": 0, "1": 0 }; R.forEach(function (o) { tot[o.m] += o.cap; });
    ["0", "1"].forEach(function (m) { R.filter(function (o) { return o.m === m; }).sort(function (x, y) { return y.cap - x.cap; }).forEach(function (o, i) { o.mrank = i + 1; o.w = o.cap / tot[m] * 100; }); });
    R.forEach(function (o) { o.mN = R.filter(function (x) { return x.m === o.m; }).length; });
    $("chips").innerHTML = "<span>시가총액 상위</span>" + R.slice().sort(function (x, y) { return y.cap - x.cap; }).slice(0, 10).map(function (o) { return '<a data-c="' + o.code + '">' + GB.escapeHtml(o.name) + "</a>"; }).join(""); // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    Array.prototype.forEach.call($("chips").querySelectorAll("a"), function (a) { a.onclick = function () { go(a.getAttribute("data-c")); }; });
    var p = new URLSearchParams(location.search).get("code");
    if (p && BY[p]) go(p); else hallAsof(dt(S.meta.date) + " 종가 기준 · 상장 " + fmt(R.length) + "개 종목");
  }).catch(function () { hallAsof("자료를 불러오지 못했습니다."); });

  /* 검색 */
  var sel = -1, hits = [];
  $("q").addEventListener("input", function () {
    var q = this.value.trim(); sel = -1;
    if (!q || !S) { $("drop").hidden = true; return; }
    var ql = q.toLowerCase();
    hits = R.filter(function (o) { return o.name.toLowerCase().indexOf(ql) >= 0 || o.code.indexOf(q) >= 0; }).sort(function (x, y) { var a = x.name.toLowerCase().indexOf(ql) === 0 ? 0 : 1, b = y.name.toLowerCase().indexOf(ql) === 0 ? 0 : 1; return a - b || y.cap - x.cap; }).slice(0, 12);
    $("drop").innerHTML = hits.length ? hits.map(function (o, i) { return '<a data-i="' + i + '"><span><b>' + GB.escapeHtml(o.name) + "</b> <small>" + o.code + " · " + (o.m === "0" ? "코스피" : "코스닥") + '</small></span><small class="' + cls(o.rate) + '">' + fmt(o.close) + " " + sg(o.rate, 2) + "%</small></a>"; }).join("") : '<a style="cursor:default"><small>일치하는 종목이 없습니다</small></a>'; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    $("drop").hidden = false;
    Array.prototype.forEach.call($("drop").querySelectorAll("a[data-i]"), function (a) { a.onclick = function () { go(hits[+a.getAttribute("data-i")].code); }; });
  });
  $("q").addEventListener("keydown", function (e) {
    if ($("drop").hidden || !hits.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; Array.prototype.forEach.call($("drop").children, function (a, i) { a.className = i === sel ? "act" : ""; }); }
    if (e.key === "Enter") { e.preventDefault(); go(hits[sel < 0 ? 0 : sel].code); }
    if (e.key === "Escape") $("drop").hidden = true;
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".srch")) $("drop").hidden = true; });

  window.__pick = function (c) { go(c); };
  function go(code) {
    var o = BY[code]; if (!o) return;
    cur = o; $("drop").hidden = true; $("q").value = ""; history.replaceState(null, "", "?code=" + code);
    $("empty").hidden = true; $("out").hidden = false;
    head(o); kpi(o); ranges(o); peers(o); loc(o);
    var ix = o.m === "1" ? "kosdaq" : "kospi"; IX = { name: o.m === "1" ? "코스닥" : "코스피", d: [], c: [] };
    D[ix].t.forEach(function (t, i) { if (D[ix].v[i] !== null) { IX.d.push(t); IX.c.push(D[ix].v[i]); } });
    $("ixName").textContent = IX.name; $("ixName2").textContent = IX.name;
    rets(o);
    var sh = ("0" + shard(code)).slice(-2);
    Promise.all(YEARS.map(function (y) { return J("data/market/hist/" + y + "/" + sh + ".json").catch(function () { return null; }); }).concat([Adj.load()])).then(function (parts) {
      if (cur !== o) return;
      var d = [], c = [];
      parts.slice(0, YEARS.length).forEach(function (j) { if (!j || !j.s[code]) return; for (var i = 0; i < j.d.length; i++) if (j.s[code][i] !== null) { d.push(j.d[i]); c.push(j.s[code][i]); } });
      c = Adj.series(code, d, c); // 수정주가
      CR = null; H = { d: d, c: c, m20: sma(c, 20), m60: sma(c, 60), map: d.map(function (x) { return idxAt(IX.d, x); }) };
      var jumps = []; for (var i = 1; i < c.length; i++) if (Math.abs(c[i] / c[i - 1] - 1) > 0.305) jumps.push(d[i]);
      var ev = Adj.list(code, d[0], d[d.length - 1]);
      $("warn").innerHTML = (ev.length ? '<div class="note" style="margin-top:8px">수정주가로 그렸습니다. 기준가 조정일: ' + ev.map(function (x) { return dt(x[0]) + "(×" + fmt(x[1], x[1] < 1 ? 4 : 2) + ")"; }).join(", ") + " — 그 전 종가에 조정 비율을 곱했습니다.</div>" : "") +
        (jumps.length ? '<div class="warn">' + jumps.map(dt).join(", ") + " 수정주가로도 하루 변동이 ±30%를 넘습니다. 기준가 조정 정보가 빠졌을 수 있어 그 전후 가격과 수익률을 직접 비교할 때 주의하십시오.</div>" : "");
      buildRange(); draw();
    });
  }

  function head(o) {
    $("nm").textContent = o.name;
    $("badges").innerHTML = '<span class="bd k">' + (o.m === "0" ? "코스피" : "코스닥") + '</span><span class="bd">' + o.code + "</span>" + (SHORT[o.ind2] ? '<span class="bd">' + SHORT[o.ind2] + "</span>" : "") + (SIDO[o.sido] ? '<span class="bd">' + KW53.short(KW53.of(o.sido)) + " · 본사 " + SIDO[o.sido] + " " + GB.escapeHtml(o.sgg) + "</span>" : "") + '<span class="bd">' + (o.m === "0" ? "코스피" : "코스닥") + " 시가총액 " + o.mrank + "위</span>"; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    $("px").textContent = fmt(o.close) + "원"; $("px").className = "p " + cls(o.rate);
    $("chg").innerHTML = '<span class="' + cls(o.diff) + '">' + (o.diff > 0 ? "▲ " : o.diff < 0 ? "▼ " : "") + fmt(Math.abs(o.diff)) + "원 (" + sg(o.rate, 2) + "%)</span>";
    $("asof").textContent = dt(S.meta.date) + " 종가 · 실시간 아님";
    hallAsof(dt(S.meta.date) + " 종가 기준 · " + o.name + "(" + o.code + ")");
    $("acts").innerHTML = '<a class="pri" href="compare.html?codes=' + o.code + '">비교 차트(장단기 시계열)</a><a class="pri" href="tech-analysis.html?code=' + o.code + '">기술적 분석</a><a class="pri" href="value-analysis.html?code=' + o.code + '">재무·가치 분석</a><a href="market.html#rank">전 종목 순위</a><a class="pri" style="background:#1d4f91;border-color:#1d4f91" href="' + dartUrl(o.code) + '" target="_blank" rel="noopener">DART 공시·사업보고서 ↗</a><a class="ext" href="https://finance.naver.com/item/main.naver?code=' + o.code + '" target="_blank" rel="noopener">네이버 금융 실시간 ↗</a><a class="ext" href="https://data.krx.co.kr/" target="_blank" rel="noopener">한국거래소 정보데이터시스템 ↗</a>';
  }
  function kpi(o) {
    var turn = o.cap > 0 ? o.amt / o.cap * 100 : null;
    var k = [["시가총액", eok(o.cap), (o.m === "0" ? "코스피 " : "코스닥 ") + o.mrank + "위 / " + fmt(o.mN) + "개"], ["시장 내 비중", fmt(o.w, o.w < 0.1 ? 3 : 2) + "%", "같은 시장 시가총액 대비"], ["거래대금", eok(o.amt), "거래량 " + fmt(o.vol) + "주"], ["회전율", turn === null ? "-" : fmt(turn, 2) + "%", "거래대금 ÷ 시가총액"], ["상장주식수", fmt(o.sh) + "주", ""], ["당일 시가·고가·저가", fmt(o.open) + " · " + fmt(o.hi) + " · " + fmt(o.lo), "원"]];
    $("kpi").innerHTML = k.map(function (x) { return "<div><b>" + x[0] + "</b><span" + (x[0].length > 8 ? ' style="font-size:14px"' : "") + ">" + x[1] + "</span><em>" + x[2] + "</em></div>"; }).join("");
  }
  function bar(t, lo, hi, v, ext, open) {
    if (!(hi > lo)) return '<div class="rng"><div class="t">' + t + '</div><p class="note">범위를 계산할 수 없습니다.</p></div>';
    var p = Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)), op = open !== undefined ? Math.max(0, Math.min(100, (open - lo) / (hi - lo) * 100)) : null;
    return '<div class="rng"><div class="t"><span>' + t + "</span><small>" + ext + '</small></div><div class="bar">' + (op !== null ? '<i class="op" style="left:' + op + '%" title="시가"></i>' : "") + '<span class="mk" style="left:' + p + '%">' + fmt(v) + '</span></div><div class="e"><span>최저 ' + fmt(lo) + "</span><span>" + fmt(p, 1) + "% 지점</span><span>최고 " + fmt(hi) + "</span></div></div>";
  }
  function ranges(o) {
    $("ranges").innerHTML = bar("당일 범위", o.lo, o.hi, o.close, "시가 " + fmt(o.open) + "(회색 선)", o.open) + bar("52주 범위(종가)", o.yl, o.yh, o.close, "최고 대비 " + sg((o.close / o.yh - 1) * 100, 1) + "% · 최저 대비 " + sg((o.close / o.yl - 1) * 100, 1) + "%");
  }
  function ixRet(lab) {
    var i = idxAt(IX.d, S.meta.date); if (i < 0) return null;
    var b = baseBefore(IX.d, calStart(S.meta.date, lab)); return b < i ? (IX.c[i] / IX.c[b] - 1) * 100 : null;
  }
  function rets(o) {
    var P = [["1주", o.r1w], ["1개월", o.r1m], ["3개월", o.r3m], ["6개월", o.r6m], ["1년", o.r1y], ["올해", o.ytd]];
    var rows = P.map(function (p) { return { lb: p[0], s: p[1], m: ixRet(p[0]) }; });
    var mx = 1; rows.forEach(function (r) { [r.s, r.m].forEach(function (v) { if (v !== null && v !== undefined && isFinite(v)) mx = Math.max(mx, Math.abs(v)); }); });
    function seg(v, c2, cl) { if (v === null || v === undefined || !isFinite(v)) return ""; var w = Math.abs(v) / mx * 34; return '<i class="' + cl + '" style="' + (v >= 0 ? "left:50%" : "right:50%") + ";width:" + w + "%;background:" + c2 + '"></i>'; }
    $("rets").innerHTML = rows.map(function (r) {
      var sv = r.s, lab = sv === null || sv === undefined ? "-" : sg(sv, 1) + "%", pos = sv >= 0 ? "left:calc(50% + " + (Math.abs(sv) / mx * 34) + "% + 4px)" : "right:calc(50% + " + (Math.abs(sv) / mx * 34) + "% + 4px)";
      return '<div class="lb">' + r.lb + '</div><div class="ln"><i class="z"></i>' + seg(sv, sv >= 0 ? "#d0312d" : "#1f5fbf", "s") + seg(r.m, "#9aa3b2", "m") + '<span class="' + cls(sv) + '" style="' + pos + '">' + lab + "</span>" + (r.m !== null ? '<span style="top:15px;color:#6b7280;font-weight:600;' + (r.m >= 0 ? "left:calc(50% + " + (Math.abs(r.m) / mx * 34) + "% + 4px)" : "right:calc(50% + " + (Math.abs(r.m) / mx * 34) + "% + 4px)") + '">' + sg(r.m, 1) + "%</span>" : "") + "</div>";
    }).join("");
    var r20 = rows[1];
    $("rNote").textContent = r20.s !== null && r20.m !== null ? "1개월 기준 " + IX.name + " 대비 " + sg(r20.s - r20.m, 1) + "%p" : "";
  }
  var PS = "all";
  function inScope(x, o, sc) { return sc === "all" ? true : sc === "kw" ? KW53.of(x.sido) === KW53.of(o.sido) : sc === "sido" ? x.sido === o.sido : x.sido === o.sido && x.sgg === o.sgg; }
  function scopeNm(o, sc) { return sc === "all" ? "전국" : sc === "kw" ? KW53.name(KW53.of(o.sido)) : sc === "sido" ? SIDO[o.sido] : SIDO[o.sido] + " " + o.sgg; }
  function peers(o) {
    if (!o.ind2) { $("peers").innerHTML = '<p class="note">업종 정보가 없습니다.</p>'; $("peerNote").textContent = ""; return; }
    if (!SIDO[o.sido] && PS !== "all") PS = "all";
    $("peerSc").innerHTML = ["all", "kw", "sido", "sgg"].map(function (k) { return '<button data-s="' + k + '"' + (PS === k ? ' class="on"' : "") + (k !== "all" && !SIDO[o.sido] ? " disabled" : "") + ">" + (k === "all" ? "전국" : SIDO[o.sido] ? scopeNm(o, k) : k) + "</button>"; }).join("");
    Array.prototype.forEach.call($("peerSc").children, function (b) { b.onclick = function () { PS = b.getAttribute("data-s"); peers(o); }; });
    var all = R.filter(function (x) { return x.ind2 === o.ind2 && inScope(x, o, PS); }).sort(function (x, y) { return y.cap - x.cap; }), rk = all.indexOf(o) + 1;
    var list = all.slice(0, 10); if (list.indexOf(o) < 0) list.push(o);
    var tcap = all.reduce(function (s, x) { return s + x.cap; }, 0);
    $("peerNote").textContent = (PS === "all" ? "" : scopeNm(o, PS) + " 본사 · ") + (SHORT[o.ind2] || S.ind[o.ind2] || "") + " · " + all.length + "개 종목 중 시가총액 " + rk + "위 · 업종 내 비중 " + fmt(o.cap / tcap * 100, 1) + "%";
    $("peers").innerHTML = '<table class="pt"><tr><th class="l">순위</th><th class="l">종목</th><th>종가</th><th>등락률</th><th>시가총액</th><th>업종 내 비중</th><th>1개월</th><th>1년</th><th class="l">본사</th></tr>' + list.map(function (x) {
      return '<tr class="' + (x === o ? "me" : "") + '"><td class="l">' + (all.indexOf(x) + 1) + '</td><td class="l"><a href="?code=' + x.code + '" data-c="' + x.code + '">' + x.name + "</a> <small>" + (x.m === "0" ? "코스피" : "코스닥") + "</small></td><td>" + fmt(x.close) + '</td><td class="' + cls(x.rate) + '">' + sg(x.rate, 2) + "%</td><td>" + eok(x.cap) + "</td><td>" + fmt(x.cap / tcap * 100, 1) + '%</td><td class="' + cls(x.r1m) + '">' + sg(x.r1m, 1) + '%</td><td class="' + cls(x.r1y) + '">' + sg(x.r1y, 1) + '%</td><td class="l">' + (SIDO[x.sido] ? SIDO[x.sido] + " " + x.sgg : "-") + "</td></tr>";
    }).join("") + "</table>";
    Array.prototype.forEach.call($("peers").querySelectorAll("a[data-c]"), function (a) { a.onclick = function (e) { e.preventDefault(); go(a.getAttribute("data-c")); window.scrollTo({ top: 0, behavior: "smooth" }); }; });
  }
  function retW(list, k) { var a = 0, b = 0, n = 0; list.forEach(function (x) { var r = x[k]; if (r === null || r === undefined || !isFinite(r)) return; a += x.cap; b += x.cap / (1 + r / 100); n++; }); return n && b ? (a / b - 1) * 100 : null; }
  function loc(o) {
    if (!SIDO[o.sido]) { $("loc").innerHTML = '<p class="note">본사 소재지 정보가 없습니다.</p>'; return; }
    var kw = KW53.of(o.sido), lv = [["sgg", SIDO[o.sido] + " " + o.sgg, "sgg." + o.sido + "." + o.sgg], ["sido", SIDO[o.sido], "sido." + o.sido], ["kw", KW53.name(kw), "kw." + kw], ["all", "전국", ""]];
    var P = [["r1m", "1개월"], ["r3m", "3개월"], ["r1y", "1년"], ["ytd", "올해"]];
    var h = '<div class="pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="2.6" fill="currentColor"/></svg></div><div><b>' + SIDO[o.sido] + " " + o.sgg + '</b><div class="note">' + KW53.name(kw) + " (" + KW53.by[kw].t + ") · 본사 기준(전자공시 기업개황)</div></div>";
    h += '<div class="scroll" style="width:100%"><table class="pt"><tr><th class="l">비교 범위</th><th>상장기업</th><th>시가총액 순위</th><th>범위 안 비중</th>' + P.map(function (p) { return "<th>" + p[1] + "</th>"; }).join("") + '<th class="l">지역 화면</th></tr>';
    h += '<tr class="me"><td class="l">' + o.name + "</td><td>-</td><td>-</td><td>-</td>" + P.map(function (p) { return '<td class="' + cls(o[p[0]]) + '">' + sg(o[p[0]], 1) + "%</td>"; }).join("") + "<td></td></tr>";
    lv.forEach(function (L) {
      var list = R.filter(function (x) { return inScope(x, o, L[0]); }).sort(function (x, y) { return y.cap - x.cap; }), cap = list.reduce(function (a, x) { return a + x.cap; }, 0), q = L[2] ? "?r=" + encodeURIComponent(L[2]) : "?r=";
      h += '<tr><td class="l">' + L[1] + (L[0] === "kw" ? ' <small>' + KW53.by[kw].s.map(function (c) { return SIDO[c]; }).join("·") + "</small>" : "") + "</td><td>" + fmt(list.length) + "</td><td>" + (list.indexOf(o) + 1) + "위</td><td>" + fmt(o.cap / cap * 100, 2) + "%</td>" + P.map(function (p) { var v = retW(list, p[0]); return '<td class="' + cls(v) + '">' + sg(v, 1) + "%</td>"; }).join("") +
        '<td class="l" style="white-space:nowrap"><a href="market.html' + q + '#region">시황</a> · <a href="sector-region.html' + q + '">흐름</a> · <a href="map.html' + q + '">지도</a></td></tr>';
    });
    $("loc").innerHTML = h + '</table></div><p class="note" style="width:100%;margin:4px 0 0">지역 수익률은 범위 안 종목의 기간 수익률을 현재 시가총액으로 가중해 합친 값입니다. ' + KW53.src + ".</p>";
  }

  /* 가격 그래프 */
  var CR = null;
  function buildRange() { var rg = $("rg"); rg.innerHTML = "";
    if (H && H.d.length) { var iso = function (d) { return d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8); }, f = document.createElement("span"); f.className = "cr";
      f.innerHTML = '<input type="date" id="crS"> ~ <input type="date" id="crE"><button type="button" id="crGo">기간 적용</button>';
      rg.appendChild(f); $("crS").min = $("crE").min = iso(H.d[0]); $("crS").max = $("crE").max = iso(H.d[H.d.length - 1]);
      var i0 = CR ? CR[0] : rangeI0(H.d.length), i1 = CR ? CR[1] : H.d.length - 1; $("crS").value = iso(H.d[i0]); $("crE").value = iso(H.d[i1]);
      $("crGo").onclick = function () { var a = $("crS").value.replace(/-/g, ""), b = $("crE").value.replace(/-/g, ""); if (!a || !b) return; if (a > b) { var t = a; a = b; b = t; } var x0 = 0, x1 = H.d.length - 1; H.d.forEach(function (d, i) { if (d < a) x0 = i; if (d <= b) x1 = i; }); if (x1 <= x0) return; CR = [x0, x1]; buildRange(); draw(); }; } [["1개월"], ["3개월"], ["6개월"], ["올해"], ["1년"], ["3년"], ["전체"]].forEach(function (p) { var b = document.createElement("button"); b.textContent = p[0]; if (!CR && p[0] === range) b.className = "on"; b.onclick = function () { range = p[0]; CR = null; buildRange(); draw(); }; rg.insertBefore(b, rg.firstChild && rg.firstChild.className === "cr" ? rg.firstChild : null); }); }
  var SV = "http://www.w3.org/2000/svg", V = null;
  function el(p, n, a, t) { var e = document.createElementNS(SV, n); for (var k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; p.appendChild(e); return e; }
  function nice(lo, hi, n) { var r = hi - lo || 1, st = Math.pow(10, Math.floor(Math.log10(r / n))), e = r / n / st; st *= e >= 5 ? 5 : e >= 2 ? 2 : 1; var a = []; for (var v = Math.ceil(lo / st) * st; v <= hi; v += st) a.push(v); return a; }
  function draw(hover) {
    if (!H || H.c.length < 2) { $("pc").innerHTML = ""; return; }
    var narrow = $("chart").getBoundingClientRect().width < 560, W = narrow ? 460 : 760, HH = 300, FS = narrow ? 15 : 12;
    var s = $("pc"); s.setAttribute("viewBox", "0 0 " + W + " " + HH); s.innerHTML = "";
    var n = H.c.length, i1 = CR ? CR[1] : n - 1, i0 = CR ? CR[0] : rangeI0(n), m = { l: narrow ? 66 : 70, r: 10, t: 12, b: 26 };
    var xf = function (i) { return m.l + (i - i0) / Math.max(1, i1 - i0) * (W - m.l - m.r); };
    var b0 = H.map[i0], ix = b0 >= 0 ? H.c.map(function (_, k) { var j = H.map[k]; return j < 0 ? null : IX.c[j] / IX.c[b0] * H.c[i0]; }) : null;
    var lo = Infinity, hi = -Infinity;
    for (var i = i0; i <= i1; i++) [H.c[i], ix ? ix[i] : null].forEach(function (v) { if (v !== null && v !== undefined) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    var pd = (hi - lo) * 0.08 || 1; lo -= pd; hi += pd;
    var y = function (v) { return m.t + (hi - v) / (hi - lo) * (HH - m.t - m.b); };
    var defs = el(s, "defs", {}), g = el(defs, "linearGradient", { id: "ga", x1: 0, y1: 0, x2: 0, y2: 1 });
    var up = H.c[i1] >= H.c[i0], col = up ? "208,49,45" : "31,95,191";
    el(g, "stop", { offset: "0", "stop-color": "rgba(" + col + ",.22)" }); el(g, "stop", { offset: "1", "stop-color": "rgba(" + col + ",0)" });
    nice(lo, hi, 5).forEach(function (v) { el(s, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: "#e8ecf2" }); el(s, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": FS, fill: "#5d6778" }, fmt(v)); });
    var ns = narrow ? 3 : 5;
    for (var q = 0; q <= ns; q++) { var k = i0 + Math.round((i1 - i0) * q / ns); el(s, "text", { x: xf(k), y: HH - 6, "text-anchor": q === 0 ? "start" : q === ns ? "end" : "middle", "font-size": FS, fill: "#5d6778" }, H.d[k].slice(0, 4) + "." + H.d[k].slice(4, 6)); }
    function line(a, c2, w, dash) { var p = "", on = false; for (var i = i0; i <= i1; i++) { var v = a[i]; if (v === null || v === undefined) { on = false; continue; } p += (on ? "L" : "M") + xf(i).toFixed(1) + " " + y(v).toFixed(1); on = true; } var at = { d: p, fill: "none", stroke: c2, "stroke-width": w }; if (dash) at["stroke-dasharray"] = dash; el(s, "path", at); return p; }
    var p = line(H.c, "none", 0);
    el(s, "path", { d: p + "L" + xf(i1).toFixed(1) + " " + (HH - m.b) + "L" + xf(i0).toFixed(1) + " " + (HH - m.b) + "Z", fill: "url(#ga)" });
    line(H.m60, "#2a9d8f", 1.2); line(H.m20, "#e07b00", 1.2);
    if (ix) line(ix, "#b58a2a", 1.5, "5 4");
    line(H.c, "#102347", 2);
    var h = hover === undefined ? i1 : Math.max(i0, Math.min(i1, hover));
    el(s, "line", { x1: xf(h), x2: xf(h), y1: m.t, y2: HH - m.b, stroke: "#102347", "stroke-width": 1, "stroke-dasharray": "3 3", opacity: hover === undefined ? 0 : 0.8 });
    el(s, "circle", { cx: xf(h), cy: y(H.c[h]), r: 5, fill: "#102347", stroke: "#fff", "stroke-width": 2 });
    V = { i0: i0, i1: i1, m: m, W: W, xf: xf };
    var chg = (H.c[i1] / H.c[i0] - 1) * 100, ichg = ix && ix[i1] !== null ? (ix[i1] / ix[i0] - 1) * 100 : null;
    $("pNote").innerHTML = "보기 기간 " + dt(H.d[i0]) + "~" + dt(H.d[i1]) + " · 종목 <b class=\"" + cls(chg) + "\">" + sg(chg, 1) + "%</b>" + (ichg !== null ? " · " + IX.name + " " + sg(ichg, 1) + "%" : ""); // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    var tip = $("tip");
    if (hover === undefined) { tip.hidden = true; return; }
    var j = H.map[h], prev = h > 0 ? H.c[h - 1] : null;
    tip.hidden = false;
    tip.innerHTML = "<b>" + dt(H.d[h]) + "</b><br>종가 " + fmt(H.c[h]) + (prev ? ' <span style="color:' + (H.c[h] >= prev ? "#ff9a94" : "#9cc3ff") + '">' + sg((H.c[h] / prev - 1) * 100, 2) + "%</span>" : "") + "<br>20일 " + fmt(H.m20[h]) + " · 60일 " + fmt(H.m60[h]) + (j >= 0 ? "<br>" + IX.name + " " + fmt(IX.c[j], 2) : ""); // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    var r = $("pc").getBoundingClientRect(), px = xf(h) / W * r.width;
    tip.style.left = (px > r.width * 0.55 ? Math.max(4, px - tip.offsetWidth - 12) : px + 12) + "px";
  }
  function hIdx(e) { var r = $("pc").getBoundingClientRect(), x = (e.clientX - r.left) / r.width * V.W; return Math.round(V.i0 + (x - V.m.l) / (V.W - V.m.l - V.m.r) * (V.i1 - V.i0)); }
  $("chart").addEventListener("pointermove", function (e) { if (V) draw(hIdx(e)); });
  $("chart").addEventListener("pointerdown", function (e) { if (V) draw(hIdx(e)); });
  $("chart").addEventListener("pointerleave", function () { if (V) draw(); });
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (H) draw(); }, 150); });
  if (window.hallZoom) hallZoom($("pH"), $("chart"), "가격 흐름", function () { setTimeout(function () { if (H) draw(); }, 30); });
})();
