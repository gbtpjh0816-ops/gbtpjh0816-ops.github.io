/* 시가총액 지도 화면 */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SIDO = { "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주" };
  var SHORT = { "10": "식료품", "11": "음료", "12": "담배", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "69": "임대", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var CL = { rate: ["1일", 3, "ret"], r1w: ["1주", 7, "ret"], r1m: ["1개월", 12, "ret"], r3m: ["3개월", 25, "ret"], r1y: ["1년", 60, "ret"], ytd: ["올해", 60, "ret"], hiGap: ["52주 최고 대비", 0, "hi"], pr: ["지정 기간", 30, "ret"], f_opm: ["영업이익률", 0, "fin"], f_roe: ["ROE", 0, "fin"], f_per: ["PER", 0, "finr"], f_dy: ["배당수익률", 0, "fin"] };
  var PRS = null, S, FIN, R = [], st = { m: "all", g: "ind", c: "rate", s: "cap", n: 400 }, path = [], MED = {};
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function eok(v) { if (v === null || v === undefined || !isFinite(v)) return "-"; return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function J(u) { return (window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function indN(c) { return (S.ind[c] || SHORT[c.slice(0, 2)] || c); }

  Promise.all([J("data/market/stocks.json"), J("data/market/fin.json").catch(function () { return null; })]).then(function (a) {
    S = a[0]; FIN = a[1];
    var C = function (n) { return S.cols.indexOf(n); };
    var K = { code: C("종목코드"), name: C("종목명"), m: C("시장(0 유가증권·1 코스닥)"), close: C("종가(원)"), rate: C("등락률(%)"), amt: C("거래대금(백만 원)"), cap: C("시가총액(억 원)"), yh: C("최근 1년 종가 최고(원)"), r1w: C("1주 수익률(%)"), r1m: C("1개월 수익률(%)"), r3m: C("3개월 수익률(%)"), r1y: C("1년 수익률(%)"), ytd: C("올해 수익률(%, 지난해 마지막 거래일 종가 대비)"), sido: C("본사 시도 코드"), sgg: C("본사 시군구"), ind: C("업종 코드(한국표준산업분류)") };
    R = S.rows.map(function (r) { var o = {}; for (var k in K) o[k] = r[K[k]]; o.m = String(o.m); o.ind = String(o.ind || ""); o.ind2 = o.ind.slice(0, 2); o.ind3 = o.ind.slice(0, 3); o.sido = String(o.sido || ""); o.amt = o.amt / 100; o.hiGap = o.yh > 0 ? (o.close / o.yh - 1) * 100 : null; return o; });
    if (FIN && window.FACore) {
      var cc = {}; R.forEach(function (o) { var c = FIN.code2crno[o.code]; if (c) cc[c] = (cc[c] || 0) + o.cap; });
      R.forEach(function (o) { var c = FIN.code2crno[o.code], fm = c && FIN.firms[c]; if (!fm || !Object.keys(fm.y).length) return; var A = FACore.analyze({ fin: fm.y, capEok: cc[c], close: o.close, baseDate: S.meta.date, div: FIN.div[o.code] }), L = A.last; o.f_opm = L.opm; o.f_roe = L.roe; o.f_per = A.per; o.f_dy = A.dy; o.f_sale = L.sale > 0 ? L.sale / 1e8 : null; });
      ["f_opm", "f_roe", "f_per", "f_dy"].forEach(function (k) { var v = R.map(function (o) { return o[k]; }).filter(function (x) { return x !== null && x !== undefined && isFinite(x) && (k !== "f_per" || x > 0); }).sort(function (a, b) { return a - b; }); MED[k] = v.length ? { m: v[Math.floor(v.length / 2)], q1: v[Math.floor(v.length * 0.1)], q9: v[Math.floor(v.length * 0.9)] } : null; });
    } else Array.prototype.forEach.call(document.querySelectorAll("button.fin"), function (b) { b.disabled = true; b.title = "재무 자료를 준비하는 중입니다"; b.style.opacity = 0.45; });
    var q = new URLSearchParams(location.search);
    if (q.get("group")) st.g = q.get("group");
    if (q.get("ind")) path = [{ t: st.g === "sub" ? "ind" : "ind", k: q.get("ind") }];
    if (q.get("sido")) { st.g = "sgg"; path = [{ t: "sido", k: q.get("sido") }]; }
    ["cM", "cG", "cC", "cS", "cN"].forEach(function (id) {
      var key = { cM: "m", cG: "g", cC: "c", cS: "s", cN: "n" }[id];
      Array.prototype.forEach.call($(id).children, function (b) { b.className = (b.getAttribute("data-v") === String(st[key]) ? "on " : "") + (b.classList.contains("fin") ? "fin" : ""); b.onclick = function () { if (b.disabled) return; st[key] = key === "n" ? +b.getAttribute("data-v") : b.getAttribute("data-v"); if (key === "g" && path.length && path[path.length - 1].t !== "ind" && path[path.length - 1].t !== "sido" && path[path.length - 1].t !== "kw") path = []; Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle("on", x === b); }); draw(); }; });
    });
    var last = S.meta.date, iso = function (d) { return d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8); };
    $("pS").min = $("pE").min = "2020-01-02"; $("pS").max = $("pE").max = iso(last); $("pE").value = iso(last); $("pS").value = iso(last.slice(0, 4) + "0101");
    $("pPre").innerHTML = Period.presets(last).map(function (p) { return '<button data-s="' + p[1] + '" data-e="' + (p[2] || last) + '">' + p[0] + "</button>"; }).join("");
    Array.prototype.forEach.call($("pPre").children, function (b) { b.onclick = function () { $("pS").value = iso(b.getAttribute("data-s") < "20200102" ? "20200102" : b.getAttribute("data-s")); $("pE").value = iso(b.getAttribute("data-e") > last ? last : b.getAttribute("data-e")); Array.prototype.forEach.call($("pPre").children, function (x) { x.classList.toggle("on", x === b); }); pApply(); }; });
    $("pGo").onclick = pApply;
    $("cPr").onclick = function () { if (!PRS) { pApply(); return; } st.c = "pr"; Array.prototype.forEach.call($("cC").children, function (x) { x.classList.toggle("on", x.id === "cPr"); }); draw(); };
    RegionFilter.mount("rf", R, function () { path = []; draw(); });
    hallAsof(dt(S.meta.date) + " 종가 기준 · 상장 " + fmt(R.length) + "개 종목");
    draw();
  }).catch(function (e) { hallAsof("자료를 불러오지 못했습니다."); console.error(e); });

  function pApply() {
    var a = $("pS").value.replace(/-/g, ""), b = $("pE").value.replace(/-/g, ""); if (!a || !b) return; if (a > b) { var t = a; a = b; b = t; }
    $("pInfo").textContent = "계산하는 중...";
    Period.returns(a, b).then(function (res) { PRS = res.span; R.forEach(function (o) { var x = res.r[o.code]; o.pr = x && !x.jump ? x.r : null; });
      $("pInfo").textContent = dt(PRS.b) + " 종가 → " + dt(PRS.e) + " 종가 · " + PRS.days + "거래일";
      CL.pr[0] = "지정 기간(" + dt(PRS.b).slice(2) + "~" + dt(PRS.e).slice(2) + ")"; st.c = "pr";
      Array.prototype.forEach.call($("cC").children, function (x) { x.classList.toggle("on", x.id === "cPr"); }); draw(); })
      .catch(function (e) { $("pInfo").textContent = e.message; });
  }
  function groupKey(o, g) {
    if (g === "ind") return [o.ind2, SHORT[o.ind2] || S.ind[o.ind2] || "기타"];
    if (g === "sub") return [o.ind3 || o.ind2, indN(o.ind3 || o.ind2)];
    if (g === "kw") { var w = KW53.of(o.sido); return [w, w ? KW53.name(w) : "미상"]; }
    if (g === "sido") return [o.sido, SIDO[o.sido] || "미상"];
    if (g === "sgg") return [o.sido + "|" + o.sgg, (SIDO[o.sido] || "") + " " + (o.sgg || "")];
    if (g === "mkt") return [o.m, o.m === "0" ? "코스피" : "코스닥"];
    return ["", ""];
  }
  function inPath(o) { return path.every(function (p) { return p.t === "ind" ? o.ind2 === p.k || o.ind3 === p.k : p.t === "sido" ? o.sido === p.k : p.t === "kw" ? KW53.of(o.sido) === p.k : p.t === "sgg" ? o.sido + "|" + o.sgg === p.k : p.t === "mkt" ? o.m === p.k : true; }); }
  function size(o) { var v = o[st.s]; return v && v > 0 ? v : 0; }
  function capW(l, key) { var a = 0, b = 0; l.forEach(function (o) { var r = o[key]; if (r === null || r === undefined || !isFinite(r)) return; a += o.cap; b += o.cap / (1 + r / 100); }); return b ? (a / b - 1) * 100 : null; }
  function wavg(l, key) { var a = 0, b = 0; l.forEach(function (o) { var v = o[key]; if (v === null || v === undefined || !isFinite(v)) return; a += v * o.cap; b += o.cap; }); return b ? a / b : null; }
  function gval(l) { var c = CL[st.c]; return c[2] === "ret" ? capW(l, st.c) : st.c === "f_per" ? (function () { var cap = 0, ni = 0; l.forEach(function (o) { if (o.f_per && o.f_per > 0) { cap += o.cap; ni += o.cap / o.f_per; } }); return ni ? cap / ni : null; })() : wavg(l, st.c); }
  function color(v) {
    if (v === null || v === undefined || !isFinite(v)) return "#3a3f48";
    var c = CL[st.c], t;
    if (c[2] === "ret") t = Math.max(-1, Math.min(1, v / c[1]));
    else if (c[2] === "hi") t = Math.max(-1, Math.min(1, (v + 25) / 25));
    else { var md = MED[st.c]; if (!md) return "#3a3f48"; t = v >= md.m ? Math.min(1, (v - md.m) / ((md.q9 - md.m) || 1)) : -Math.min(1, (md.m - v) / ((md.m - md.q1) || 1)); if (c[2] === "finr") { if (!(v > 0)) return "#3a3f48"; t = -t; } }
    var a = Math.abs(t), base = [64, 68, 76], hi = t >= 0 ? [214, 48, 42] : [36, 94, 186];
    var mix = function (i) { return Math.round(base[i] + (hi[i] - base[i]) * Math.pow(a, 0.8)); };
    return "rgb(" + mix(0) + "," + mix(1) + "," + mix(2) + ")";
  }
  function vtxt(v) { var c = CL[st.c]; if (v === null || v === undefined || !isFinite(v)) return "-"; return c[2] === "ret" || c[2] === "hi" ? sg(v, 2) + "%" : st.c === "f_per" ? fmt(v, 1) + "배" : fmt(v, 1) + "%"; }
  function squarify(items, x, y, w, h, out) {
    if (!items.length || w <= 0 || h <= 0) return; var tot = items.reduce(function (s, i) { return s + i.v; }, 0); if (!tot) return; if (items.length === 1) { out.push({ o: items[0].o, x: x, y: y, w: w, h: h }); return; }
    var short = Math.min(w, h), row = [], rs = 0, best = Infinity, i = 0;
    function worst(r, s) { var side = s / tot * w * h / short, m = 0; r.forEach(function (it) { var l = it.v / tot * w * h / side, q = Math.max(side / l, l / side); if (q > m) m = q; }); return m; }
    for (; i < items.length; i++) { var nr = row.concat([items[i]]), ns = rs + items[i].v, wv = worst(nr, ns); if (wv > best) break; row = nr; rs = ns; best = wv; }
    var side = rs / tot * w * h / short, off = 0;
    row.forEach(function (it) { var l = it.v / rs * short; if (w >= h) out.push({ o: it.o, x: x, y: y + off, w: side, h: l }); else out.push({ o: it.o, x: x + off, y: y, w: l, h: side }); off += l; });
    if (w >= h) squarify(items.slice(i), x + side, y, w - side, h, out); else squarify(items.slice(i), x, y + side, w, h - side, out);
  }
  function draw() {
    var el = $("tm"), W = el.clientWidth, H = Math.max(480, Math.min(900, window.innerHeight - 140));
    el.style.height = H + "px";
    var L = R.filter(function (o) { return RegionFilter.test(o) && (st.m === "all" || o.m === st.m) && inPath(o) && size(o) > 0; }).sort(function (a, b) { return size(b) - size(a); }).slice(0, st.n);
    var g = {}, gn = {};
    L.forEach(function (o) { var k = groupKey(o, st.g); (g[k[0]] = g[k[0]] || []).push(o); gn[k[0]] = k[1]; });
    var gs = Object.keys(g).map(function (k) { return { v: g[k].reduce(function (s, o) { return s + size(o); }, 0), o: { k: k, n: gn[k], list: g[k] } }; }).sort(function (a, b) { return b.v - a.v; });
    var boxes = []; squarify(gs, 0, 0, W, H, boxes);
    var html = "", fs = W < 600 ? 10.5 : 12;
    boxes.forEach(function (b) {
      var hd = st.g !== "none" && b.h > 36 && b.w > 60 ? 17 : 0, inner = [];
      squarify(b.o.list.map(function (o) { return { v: size(o), o: o }; }), b.x, b.y + hd, b.w, b.h - hd, inner);
      inner.forEach(function (c) { var o = c.o, v = o[st.c], big = c.w > 64 && c.h > 34, lab = c.w > 36 && c.h > 18;
        var f2 = Math.max(10, Math.min(22, Math.sqrt(c.w * c.h) / 7));
        html += '<div class="t" data-c="' + o.code + '" style="left:' + c.x + "px;top:" + c.y + "px;width:" + c.w + "px;height:" + c.h + "px;background:" + color(v) + ";font-size:" + f2 + 'px">' + (lab ? "<b>" + o.name + "</b>" + (big ? vtxt(v) : "") : "") + "</div>"; });
      if (st.g !== "none") {
        var gv = gval(b.o.list);
        if (hd) html += '<div class="h" data-g="' + b.o.k + '" style="left:' + b.x + "px;top:" + b.y + "px;width:" + b.w + "px;height:" + hd + 'px;font-size:' + fs + 'px">' + b.o.n + ' <span style="color:' + (CL[st.c][2] === "ret" || CL[st.c][2] === "hi" ? (gv >= 0 ? "#ff9a94" : "#9cc3ff") : "#e7c873") + '">' + vtxt(gv) + "</span></div>";
        html += '<div class="gb" style="left:' + b.x + "px;top:" + b.y + "px;width:" + b.w + "px;height:" + b.h + 'px"></div>';
      }
    });
    el.innerHTML = html;
    var by = {}; L.forEach(function (o) { by[o.code] = o; });
    Array.prototype.forEach.call(el.querySelectorAll(".t"), function (d) {
      var o = by[d.getAttribute("data-c")];
      d.onclick = function () { location.href = "stock-lookup.html?code=" + o.code; };
      d.onmousemove = function (e) { var t = $("tip"); t.hidden = false; t.innerHTML = "<b>" + GB.escapeHtml(o.name) + "</b> " + o.code + " · " + (o.m === "0" ? "코스피" : "코스닥") + "<br>" + (SHORT[o.ind2] || "") + " · 본사 " + (SIDO[o.sido] || "") + " " + (o.sgg || "") + "<br>종가 " + fmt(o.close) + "원 · 1일 " + sg(o.rate, 2) + "%<br>시가총액 " + eok(o.cap) + " 원 · 거래대금 " + eok(o.amt) + " 원<br>" + CL[st.c][0] + " " + vtxt(o[st.c]); t.style.left = Math.min(e.clientX + 14, window.innerWidth - t.offsetWidth - 8) + "px"; t.style.top = Math.min(e.clientY + 14, window.innerHeight - t.offsetHeight - 8) + "px"; }; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
      d.onmouseleave = function () { $("tip").hidden = true; };
    });
    Array.prototype.forEach.call(el.querySelectorAll(".h"), function (d) { d.onclick = function () { var k = d.getAttribute("data-g"); path.push({ t: st.g === "sub" ? "ind" : st.g, k: k, n: gn[k] }); if (st.g === "ind") st.g = "sub"; else if (st.g === "kw") st.g = "sido"; else if (st.g === "sido") st.g = "sgg"; else if (st.g === "sub" || st.g === "sgg" || st.g === "mkt") st.g = st.g === "mkt" ? "ind" : "none"; syncSeg(); draw(); window.scrollTo({ top: $("crumb").offsetTop - 10, behavior: "smooth" }); }; });
    crumb(L); legend(); glist(gs);
  }
  function syncSeg() { Array.prototype.forEach.call($("cG").children, function (x) { x.classList.toggle("on", x.getAttribute("data-v") === st.g); }); }
  function crumb(L) {
    var h = '<a data-i="-1">' + (RegionFilter.level() === "all" ? "전체 시장" : RegionFilter.label(true) + " 본사 전체") + '</a>';
    path.forEach(function (p, i) { h += " › " + (i === path.length - 1 ? "<b>" + (p.n || pname(p)) + "</b>" : '<a data-i="' + i + '">' + (p.n || pname(p)) + "</a>"); });
    var cap = L.reduce(function (s, o) { return s + o.cap; }, 0);
    h += '<span class="sum">' + fmt(L.length) + "개 종목 · 시가총액 " + eok(cap) + " 원 · " + CL[st.c][0] + " " + vtxt(gval(L)) + "</span>";
    $("crumb").innerHTML = h;
    Array.prototype.forEach.call($("crumb").querySelectorAll("a"), function (a) { a.onclick = function () { var i = +a.getAttribute("data-i"); path = path.slice(0, i + 1); if (!path.length) st.g = ({ sub: "ind", sgg: "sido", none: "ind" })[st.g] || st.g; syncSeg(); draw(); }; });
  }
  function pname(p) { return p.t === "kw" ? KW53.name(p.k) : p.t === "ind" ? indN(p.k) : p.t === "sido" ? SIDO[p.k] : p.t === "sgg" ? p.k.replace("|", " ") : p.t === "mkt" ? (p.k === "0" ? "코스피" : "코스닥") : p.k; }
  function legend() {
    var c = CL[st.c], stops = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1], lo, hi;
    if (c[2] === "ret") { lo = "-" + c[1] + "% 이하"; hi = "+" + c[1] + "% 이상"; } else if (c[2] === "hi") { lo = "최고가 대비 -50% 이하"; hi = "최고가 근처"; } else { var md = MED[st.c]; lo = md ? (c[2] === "finr" ? "PER 높음(" + fmt(md.q9, 0) + "배 이상)" : "하위 10%(" + fmt(md.q1, 1) + "%)") : ""; hi = md ? (c[2] === "finr" ? "PER 낮음(" + fmt(md.q1, 1) + "배 이하)" : "상위 10%(" + fmt(md.q9, 1) + "%)") : ""; }
    var cs = stops.map(function (t) { var a = Math.abs(t), base = [64, 68, 76], h = t >= 0 ? [214, 48, 42] : [36, 94, 186]; return "rgb(" + [0, 1, 2].map(function (i) { return Math.round(base[i] + (h[i] - base[i]) * Math.pow(a, 0.8)); }).join(",") + ")"; });
    if (c[2] === "finr") cs.reverse();
    $("leg").innerHTML = "<span>" + lo + '</span><span class="bar">' + cs.map(function (x) { return '<i style="background:' + x + '"></i>'; }).join("") + "</span><span>" + hi + "</span><span style=\"margin-left:12px\">· 묶음 이름을 누르면 안으로 들어가고, 종목을 누르면 종목 정보로 갑니다.</span>";
  }
  function glist(gs) {
    if (st.g === "none") { $("gl").innerHTML = '<p class="note">묶지 않음을 고르면 요약표가 없습니다.</p>'; return; }
    $("glH").textContent = "묶음별 요약 · " + ({ ind: "업종", sub: "세부 업종", kw: "5극3특 권역", sido: "본사 시도", sgg: "본사 시군구", mkt: "시장" })[st.g];
    var tot = gs.reduce(function (s, g) { return s + g.o.list.reduce(function (a, o) { return a + o.cap; }, 0); }, 0);
    $("gl").innerHTML = '<table><tr><th class="l">묶음</th><th>종목</th><th>시가총액</th><th>비중</th><th>1일</th><th>1개월</th><th>1년</th><th>' + CL[st.c][0] + '</th><th class="l">대표 종목</th></tr>' + gs.map(function (g) { var l = g.o.list, cap = l.reduce(function (s, o) { return s + o.cap; }, 0), r1 = capW(l, "rate"), r2 = capW(l, "r1m"), r3 = capW(l, "r1y"), top = l.slice().sort(function (a, b) { return b.cap - a.cap; }).slice(0, 3);
      return '<tr><td class="l"><a data-g="' + g.o.k + '">' + g.o.n + "</a></td><td>" + l.length + "</td><td>" + eok(cap) + "</td><td>" + fmt(cap / tot * 100, 1) + '%</td><td class="' + (r1 >= 0 ? "up" : "dn") + '">' + sg(r1, 2) + '%</td><td class="' + (r2 >= 0 ? "up" : "dn") + '">' + sg(r2, 1) + '%</td><td class="' + (r3 >= 0 ? "up" : "dn") + '">' + sg(r3, 1) + "%</td><td>" + vtxt(gval(l)) + '</td><td class="l">' + top.map(function (o) { return o.name; }).join(", ") + "</td></tr>"; }).join("") + "</table>";
    Array.prototype.forEach.call($("gl").querySelectorAll("a[data-g]"), function (a) { a.onclick = function () { var h = $("tm").querySelector('.h[data-g="' + a.getAttribute("data-g").replace(/"/g, "") + '"]'); if (h) h.click(); else { path.push({ t: st.g === "sub" ? "ind" : st.g, k: a.getAttribute("data-g"), n: a.textContent }); st.g = st.g === "ind" ? "sub" : st.g === "kw" ? "sido" : st.g === "sido" ? "sgg" : "none"; syncSeg(); draw(); } }; });
  }
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (S) draw(); }, 150); });
})();
