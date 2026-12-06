/* 증시·상장기업 분석 한눈에 */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SHORT = { "10": "식료품", "11": "음료", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var S, R = [], LT, DL, FIN;
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function cls(v) { return v > 0 ? "up" : v < 0 ? "dn" : ""; }
  function eok(v) { if (v === null || !isFinite(v)) return "-"; return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function J(u) { return (window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function heat(v, lim) { if (v === null || v === undefined || !isFinite(v)) return ""; return heatCss(v, lim); }
  function heatCss(v, lim) { /* 연한 칸은 진한 글씨, 진한 칸은 흰 글씨(글자·배경 명도 대비 4.5:1 이상) */
    if (v === null || v === undefined || !isFinite(v)) return "background:#f6f7f9;color:#5d6778";
    var a = Math.min(1, Math.abs(v) / lim), up = v >= 0;
    if (a < 0.6) return "background:rgba(" + (up ? "208,49,45," : "31,95,191,") + (0.06 + 0.53 * a).toFixed(2) + ");color:#1b2333";
    var t = (a - 0.6) / 0.4, A = up ? [196, 58, 54] : [47, 99, 184], B = up ? [158, 29, 26] : [24, 64, 140];
    return "background:rgb(" + A.map(function (x, i) { return Math.round(x + (B[i] - x) * t); }).join(",") + ");color:#fff";
  }
  /* 시가총액 가중 기간 수익률: 현재 시가총액 ÷ (1+r) 로 기준 시가총액을 되돌려 합침(오늘의 시황과 같은 식) */
  function retW(list, k) { var a = 0, b = 0, n = 0; list.forEach(function (o) { var r = o[k]; if (r === null || r === undefined || !isFinite(r)) return; a += o.cap; b += o.cap / (1 + r / 100); n++; }); return n && b ? (a / b - 1) * 100 : null; }

  Promise.all([J("data/market/stocks.json"), J("data/market/latest.json"), J("data/market/daily_long.json")]).then(function (a) {
    S = a[0]; LT = a[1].s; DL = a[2].s;
    var C = function (n) { return S.cols.indexOf(n); };
    R = S.rows.map(function (r) { var o = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), close: r[C("종가(원)")], rate: r[C("등락률(%)")], amt: (r[C("거래대금(백만 원)")] || 0) / 100, cap: r[C("시가총액(억 원)")] || 0, sh: r[C("상장주식수(주)")] || 0, hi: r[C("최근 1년 종가 최고(원)")], lo: r[C("최근 1년 종가 최저(원)")], r1m: r[C("1개월 수익률(%)")], r1y: r[C("1년 수익률(%)")], sido: String(r[C("본사 시도 코드")] || ""), ind: String(r[C("업종 코드(한국표준산업분류)")] || "") }; o.ind2 = o.ind.slice(0, 2); return o; });
    hallAsof("지수 " + dt(LT.kospi.t) + " · 종목 " + dt(S.meta.date) + " 종가 기준 · 하루 한 번 갱신(실시간 아님)");
    kpi(); temp(); sectors("rate"); tops("cap"); regions(); periods(); foot();
    seg("sSeg", sectors); seg("tSeg", tops);
    J("data/market/fin.json").then(function (f) { FIN = f; valuation(); }).catch(function () { $("valD").textContent = "재무 자료를 불러오지 못했습니다."; });
  }).catch(function (e) { hallFail(e); console.error(e); });

  function seg(id, fn) { Array.prototype.forEach.call($(id).children, function (b) { b.onclick = function () { Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle("on", x === b); }); fn(b.getAttribute("data-k")); }; }); }
  function spark(k) {
    var s = DL[k], t = [], v = []; s.t.forEach(function (d, i) { if (s.v[i] !== null) { t.push(d); v.push(s.v[i]); } }); v = v.slice(-250);
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), W = 300, H = 46, p = v.map(function (x, i) { return (i ? "L" : "M") + (i / (v.length - 1) * W).toFixed(1) + " " + (H - 3 - (x - lo) / (hi - lo || 1) * (H - 6)).toFixed(1); }).join("");
    return '<svg viewBox="0 0 300 46" preserveAspectRatio="none" aria-hidden="true"><path d="' + p + '" fill="none" stroke="' + (v[v.length - 1] >= v[0] ? "#c8291f" : "#1f5fbf") + '" stroke-width="1.6"/></svg>';
  }
  function kpi() {
    var h = "";
    [["kospi", "코스피", "kospi_val"], ["kosdaq", "코스닥", "kosdaq_val"]].forEach(function (x) {
      var s = LT[x[0]], ch = s.v - s.pv, pc = ch / s.pv * 100, y1 = (s.v / s.y1 - 1) * 100, val = LT[x[2]];
      h += '<div class="card"><div class="nm">' + x[1] + " · " + dt(s.t) + '</div><div class="v">' + fmt(s.v, 2) + '</div><div class="c ' + cls(ch) + '">' + (ch > 0 ? "▲ " : ch < 0 ? "▼ " : "") + fmt(Math.abs(ch), 2) + " (" + sg(pc, 2) + "%)</div>" + spark(x[0]) + '<div class="s"><span>최근 1년</span><span>1년 전 대비 <b class="' + cls(y1) + '">' + sg(y1, 1) + "%</b></span></div>" + '<div class="s"><span>거래대금</span><span>' + (val ? eok(val.v) + " 원" : "-") + "</span></div></div>";
    });
    var c0 = 0, c1 = 0; R.forEach(function (o) { if (o.m === "0") c0 += o.cap; else c1 += o.cap; });
    h += '<div class="card"><div class="nm">상장 시가총액 · ' + dt(S.meta.date) + '</div><div class="v">' + fmt((c0 + c1) / 10000, 1) + '<small style="font-size:15px">조 원</small></div><div class="c" style="color:#5d6778">' + fmt(R.length) + "개 종목</div>" +
      '<div class="s" style="margin-top:12px"><span>유가증권시장</span><span><b>' + eok(c0) + "</b> (" + fmt(c0 / (c0 + c1) * 100, 1) + "%)</span></div>" + '<div class="s"><span>코스닥시장</span><span><b>' + eok(c1) + "</b> (" + fmt(c1 / (c0 + c1) * 100, 1) + "%)</span></div>" +
      '<div class="s"><span>시가총액 상위 10종목 비중</span><span><b>' + fmt(R.slice().sort(function (a, b) { return b.cap - a.cap; }).slice(0, 10).reduce(function (s, o) { return s + o.cap; }, 0) / (c0 + c1) * 100, 1) + "%</b></span></div></div>";
    h += '<div class="card"><div class="nm">환율·금리</div>' + [["usd", "원/달러", 1, "원"], ["ktb3", "국고채 3년", 3, "%"], ["ktb10", "국고채 10년", 3, "%"], ["base", "한국은행 기준금리", 2, "%"]].map(function (z) { var s = LT[z[0]]; if (!s) return ""; var ch = s.v - s.pv; return '<div class="s" style="margin-top:9px;font-size:13px"><span>' + z[1] + ' <small style="color:#5d6778">' + dt(s.t).slice(5) + "</small></span><span><b style=\"color:#172033\">" + fmt(s.v, z[2]) + z[3] + '</b> <span class="' + cls(ch) + '">' + (ch ? sg(ch, z[2]) : "0") + "</span></span></div>"; }).join("") + '<div class="s" style="margin-top:10px"><a href="index.html#econ/market" style="color:#1b3561;font-weight:700;text-decoration:none">긴 기간 그래프 →</a></div></div>';
    $("kp").innerHTML = h;
  }
  function temp() {
    $("tmpD").textContent = dt(S.meta.date) + " 종가";
    var h = "";
    [["0", "유가증권시장"], ["1", "코스닥시장"]].forEach(function (x) {
      var L = R.filter(function (o) { return o.m === x[0]; }), u = 0, d = 0, f = 0, lu = 0, ld = 0, n = L.length;
      L.forEach(function (o) { if (o.rate > 0) u++; else if (o.rate < 0) d++; else f++; if (o.rate >= 29.5) lu++; if (o.rate <= -29.5) ld++; });
      h += '<div class="row"><b>' + x[1] + "</b> <small style=\"color:#5d6778\">" + fmt(n) + "개 · 오른 종목 " + fmt(u / n * 100, 1) + '%</small><div class="bar"><i style="width:' + (u / n * 100) + '%;background:#d0312d"></i><i style="width:' + (f / n * 100) + '%;background:#b5bac2"></i><i style="width:' + (d / n * 100) + '%;background:#1f5fbf"></i></div><div class="lab"><span class="up">상승 ' + fmt(u) + (lu ? " · 상한가 " + lu : "") + "</span><span>보합 " + fmt(f) + '</span><span class="dn">하락 ' + fmt(d) + (ld ? " · 하한가 " + ld : "") + "</span></div></div>";
    });
    var nh = R.filter(function (o) { return o.hi > 0 && o.close >= o.hi; }).length, nl = R.filter(function (o) { return o.lo > 0 && o.close <= o.lo; }).length, amt = R.reduce(function (s, o) { return s + o.amt; }, 0), wr = retW(R, "rate");
    h += '<div class="chips"><div><span>전 종목 시가총액 가중</span><em class="' + cls(wr) + '">' + sg(wr, 2) + '%</em></div><div><span>1년 최고가 종목</span><em class="up">' + fmt(nh) + '</em></div><div><span>1년 최저가 종목</span><em class="dn">' + fmt(nl) + "</em></div><div><span>거래대금 합계</span><em>" + eok(amt) + "</em></div></div>";
    $("tmp").innerHTML = h;
  }
  function sectors(k) {
    var g = {}; R.forEach(function (o) { if (!o.ind2) return; (g[o.ind2] = g[o.ind2] || []).push(o); });
    var L = Object.keys(g).map(function (c) { var l = g[c], cap = l.reduce(function (s, o) { return s + o.cap; }, 0); return { c: c, n: SHORT[c] || (S.ind[c] || c), cap: cap, v: retW(l, k) }; }).filter(function (x) { return x.cap >= 20000 && x.v !== null; }).sort(function (a, b) { return b.v - a.v; });
    var show = L.length > 16 ? L.slice(0, 8).concat([null]).concat(L.slice(-8)) : L, mx = Math.max.apply(null, L.map(function (x) { return Math.abs(x.v); })) || 1;
    $("sec").innerHTML = show.map(function (x) { if (!x) return "<hr>"; var w = Math.abs(x.v) / mx * 48; return '<span class="n" title="' + GB.escapeHtml(x.n) + " · 시가총액 " + eok(x.cap) + ' 원">' + GB.escapeHtml(x.n) + '</span><span class="ln"><i class="z"></i><i style="' + (x.v >= 0 ? "left:50%" : "right:50%") + ";width:" + w + "%;background:" + (x.v >= 0 ? "#d0312d" : "#1f5fbf") + '"></i></span><span class="p ' + cls(x.v) + '">' + sg(x.v, k === "rate" ? 2 : 1) + "%</span>"; }).join(""); // verify-xss: 확인(자료 글자는 GB.escapeHtml)
  }
  function tops(k) {
    $("stD").textContent = dt(S.meta.date) + " 종가";
    var L = R.slice();
    if (k === "up" || k === "dn") L = L.filter(function (o) { return o.amt >= 1; });
    L.sort(function (a, b) { return k === "cap" ? b.cap - a.cap : k === "up" ? b.rate - a.rate : k === "dn" ? a.rate - b.rate : b.amt - a.amt; });
    $("top").innerHTML = '<table class="t"><tr><th class="l">순위</th><th class="l">종목</th><th>종가</th><th>등락률</th><th>' + (k === "amt" ? "거래대금" : "시가총액") + '</th><th>1년</th><th class="l">업종 · 본사 권역</th></tr>' + L.slice(0, 10).map(function (o, i) {
      return '<tr><td class="l">' + (i + 1) + '</td><td class="l"><a href="stock-lookup.html?code=' + o.code + '">' + o.name + '</a> <small style="color:#5d6778">' + (o.m === "0" ? "코스피" : "코스닥") + "</small></td><td>" + fmt(o.close) + '</td><td><span class="h" style="' + heat(o.rate, 10) + '">' + sg(o.rate, 2) + "%</span></td><td>" + eok(k === "amt" ? o.amt : o.cap) + '</td><td class="' + cls(o.r1y) + '">' + sg(o.r1y, 1) + '%</td><td class="l" style="color:#5d6778">' + (SHORT[o.ind2] || "-") + " · " + (KW53.short(KW53.of(o.sido)) || "-") + "</td></tr>";
    }).join("") + "</table>" + (k === "up" || k === "dn" ? '<p class="note">거래대금 1억 원 이상 종목만 셉니다.</p>' : "");
  }
  function regions() {
    var tot = R.reduce(function (s, o) { return s + o.cap; }, 0);
    $("kw").innerHTML = KW53.list.map(function (K) {
      var L = R.filter(function (o) { return K.s.indexOf(o.sido) >= 0; }), cap = L.reduce(function (s, o) { return s + o.cap; }, 0), d1 = retW(L, "rate"), y1 = retW(L, "r1y");
      return '<a href="market.html?r=kw.' + K.k + '#region"' + (K.k === "dg" ? ' class="hl"' : "") + '><div class="k"><b>' + (K.sh || K.nm) + "</b><small>" + K.t + " · " + K.s.map(function (c) { return KW53.sido[c]; }).join("·") + '</small></div><div class="m">상장기업 ' + fmt(L.length) + "개 · 시가총액 " + eok(cap) + " 원 (" + fmt(cap / tot * 100, cap / tot < 0.01 ? 2 : 1) + '%)</div><div class="w"><i style="width:' + Math.max(1, Math.sqrt(cap / tot) * 100) + '%"></i></div><div class="r"><span>오늘 <b class="' + cls(d1) + '">' + sg(d1, 2) + '%</b></span><span>1년 <b class="' + cls(y1) + '">' + sg(y1, 1) + "%</b></span></div></a>";
    }).join("");
  }
  /* 기간 성과: 기간 조회와 같은 기준(시작일 직전 거래일 종가 → 끝날 종가) */
  function periods() {
    var sc = document.createElement("script"); sc.src = "assets/period.js?v=20261206v3h"; sc.onload = go; document.body.appendChild(sc);
    function go() {
      var last = S.meta.date, P = Period.presets(last).filter(function (p) { return ["1주", "1개월", "3개월", "6개월", "올해", "1년", "3년", "2020년 이후"].indexOf(p[0]) >= 0; });
      Period.load().then(function () {
        return Promise.all(P.map(function (p) { var s0 = p[1] < "20200102" ? "20200102" : p[1]; return Period.returns(s0, last).then(function (res) { var L = []; R.forEach(function (o) { var x = res.r[o.code]; if (x && !x.jump) L.push({ cap: o.cap, m: o.m, r: x.r }); }); return { p: p[0], sp: res.span, kp: Period.ixReturn(DL.kospi, res.span.b, res.span.e), kq: Period.ixReturn(DL.kosdaq, res.span.b, res.span.e), all: retW(L, "r"), a0: retW(L.filter(function (x) { return x.m === "0"; }), "r"), a1: retW(L.filter(function (x) { return x.m === "1"; }), "r") }; }); }));
      }).then(function (rows) {
        var lim = { "1주": 6, "1개월": 12, "3개월": 25, "6개월": 35, "올해": 50, "1년": 50, "3년": 80, "2020년 이후": 120 };
        var line = function (lab, key) { return '<tr><td class="l"><b>' + lab + "</b></td>" + rows.map(function (r) { return '<td><span class="h" style="' + heat(r[key], lim[r.p]) + '">' + sg(r[key], 1) + "%</span></td>"; }).join("") + "</tr>"; };
        $("per").innerHTML = '<table class="t"><tr><th class="l">구분</th>' + rows.map(function (r) { return '<th title="' + dt(r.sp.b) + " 종가 → " + dt(r.sp.e) + ' 종가">' + r.p + "</th>"; }).join("") + "</tr>" + line("코스피", "kp") + line("코스닥", "kq") + line("유가증권 전 종목", "a0") + line("코스닥 전 종목", "a1") + line("전체 상장 종목", "all") + "</table>" +
          '<p class="note">' + dt(S.meta.date) + " 종가까지. 전 종목 행은 현재 시가총액으로 가중했으며 수익률은 수정주가(액면분할·병합, 무상증자, 감자 등 기준가 조정 반영)로 계산했고, 그래도 하루 ±30%를 넘게 움직인 종목은 뺐습니다. 지수와의 차이는 산출 방식(지수는 당시 시가총액 기준) 차이입니다.</p>";
      }).catch(function (e) { $("per").innerHTML = '<p class="note">기간 성과를 계산하지 못했습니다.</p>'; console.error(e); });
    }
  }
  /* 시장 전체 이익·자본 대비 가격: 시가총액 합계 ÷ 순이익 합계(가장 최근 사업연도) */
  function valuation() {
    var cap = {}, mk = {}, big = {}, sh = {};
    R.forEach(function (o) { var c = FIN.code2crno[o.code]; if (!c || !FIN.firms[c]) return; cap[c] = (cap[c] || 0) + o.cap; if (!big[c] || o.cap > big[c]) { big[c] = o.cap; mk[c] = o.m; } });
    var yc = {}; Object.keys(cap).forEach(function (c) { var ys = Object.keys(FIN.firms[c].y).sort(); var y = ys[ys.length - 1]; yc[y] = (yc[y] || 0) + 1; });
    var Y = Object.keys(yc).sort(function (a, b) { return yc[b] - yc[a]; })[0];
    var base = S.meta.date, frm = String(+base.slice(0, 4) - 1) + base.slice(4), divs = {};
    R.forEach(function (o) { var dv = (FIN.div || {})[o.code] || [], dps = 0; dv.forEach(function (x) { if (x[0] > frm && x[0] <= base && String(x[2] || "").indexOf("현금") >= 0 && x[1] > 0) dps += x[1]; }); divs[o.code] = dps * o.sh / 1e8; });
    var out = { "0": [], "1": [] };
    [["0", "유가증권시장"], ["1", "코스닥시장"]].forEach(function (m) {
      var c = 0, ni = 0, eq = 0, n = 0, loss = 0, pers = [], dv = 0, capAll = 0;
      R.forEach(function (o) { if (o.m === m[0]) { capAll += o.cap; dv += divs[o.code] || 0; } });
      Object.keys(cap).forEach(function (k) { if (mk[k] !== m[0]) return; var v = FIN.firms[k].y[Y]; if (!v || v[3] === null || v[6] === null) return; c += cap[k]; ni += v[3]; eq += v[6]; n++; if (v[3] < 0) loss++; else if (v[3] > 0) pers.push(cap[k] * 1e8 / v[3]); });
      pers.sort(function (a, b) { return a - b; }); var md = pers.length ? (pers.length % 2 ? pers[(pers.length - 1) / 2] : (pers[pers.length / 2 - 1] + pers[pers.length / 2]) / 2) : null;
      out[m[0]] = { nm: m[1], per: ni > 0 ? c * 1e8 / ni : null, pbr: eq > 0 ? c * 1e8 / eq : null, roe: eq > 0 ? ni / eq * 100 : null, md: md, n: n, loss: loss, cov: c / capAll * 100, dy: dv / capAll * 100 };
    });
    $("valD").textContent = "가격 " + dt(S.meta.date) + " 종가 · 재무 " + Y + " 사업연도(연결 우선) · 배당 최근 1년";
    $("val").innerHTML = ["0", "1"].map(function (m) { var o = out[m]; return '<div class="box"><h3>' + GB.escapeHtml(o.nm) + ' <small style="font-weight:normal;color:#5d6778">' + fmt(o.n) + "개 법인 · 시가총액의 " + fmt(o.cov, 1) + "%</small></h3><dl><div><dt>PER(시가총액 합 ÷ 순이익 합)</dt><dd>" + fmt(o.per, 1) + "배</dd></div><div><dt>PBR(시가총액 합 ÷ 자본 합)</dt><dd>" + fmt(o.pbr, 2) + "배</dd></div><div><dt>ROE(순이익 합 ÷ 자본 합)</dt><dd>" + fmt(o.roe, 1) + "%</dd></div><div><dt>배당수익률(최근 1년 현금배당)</dt><dd>" + fmt(o.dy, 2) + "%</dd></div><div><dt>흑자 기업 PER 중앙값</dt><dd>" + fmt(o.md, 1) + "배</dd></div><div><dt>적자 기업 비율</dt><dd>" + fmt(o.loss / o.n * 100, 1) + "%</dd></div></dl></div>"; }).join(""); // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    $("valN").textContent = "합산 지표는 개별 기업 PER의 평균이 아니라 시장 전체를 한 기업처럼 본 값입니다. 순이익·자본은 비지배지분을 포함한 요약재무제표 값이며, 보통주·우선주가 함께 상장된 법인은 시가총액을 합쳐 계산했습니다. 자료: 금융위원회 「기업 재무정보」·「주식배당정보」·「주식시세정보」(공공데이터포털). 투자 권유가 아닌 학습·연구용 정보입니다.";
    window.__val = out;
  }
  function foot() { $("foot").textContent = "자료: 금융위원회 「주식시세정보」(원자료 한국거래소), 한국은행 경제통계시스템(지수·환율·금리), 금융감독원 전자공시 기업개황(업종·본사). " + KW53.src + ". 지수는 한국은행 공표 기준일, 종목은 금융위원회 공표 기준일이 하루 다를 수 있습니다."; }
})();
