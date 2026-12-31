/* 비교 차트: 종목·지수·업종 지수·본사 지역 지수를 같은 시간축에 겹쳐 본다.
 * 자료: 종목 일별 종가(data/market/hist), 코스피·코스닥(한국은행 ECOS, data/market/daily_long.json),
 *       업종·지역 지수(이 사이트 산출, 주 마지막 거래일 값), 재무(금융위원회 기업 재무정보, data/market/fin.json). */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SV = "http://www.w3.org/2000/svg", NS = 50, YEARS = [];
  var PAL = ["#102347", "#d0312d", "#2a9d8f", "#e07b00", "#7b4fa3", "#1f5fbf", "#b58a2a", "#5d6778", "#c2185b", "#00838f", "#6d4c41", "#558b2f", "#3949ab", "#ef6c00", "#00695c", "#ad1457", "#4e342e", "#827717", "#283593", "#7f6a00"], MAXS = 20;
  var SHORT = { "10": "식료품", "11": "음료", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var JUMP = 0.305;
  var S, R = [], BY = {}, DL, G0, MAN, FIN = null, finTried = false;
  var list = [], st = { v: "ret", p: null, s: "", e: "", f: "d", b: "auto", a: "lin", m: "sale" }, adj = true;
  var fcache = {};

  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function cls(v) { return v > 0 ? "up" : v < 0 ? "dn" : ""; }
  function eok(v) { if (v === null || !isFinite(v)) return "-"; return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function iso(s) { return s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8); }
  function J(u) { if (!fcache[u]) fcache[u] = window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); fcache[u].catch(function () { delete fcache[u]; }); return fcache[u]; }
  function shard(c) { var s = 0; for (var i = 0; i < c.length; i++) s += (i + 1) * c.charCodeAt(i); return s % NS; }
  function tms(d) { return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)); }
  function el(p, n, a, t) { var e = document.createElementNS(SV, n); for (var k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; p.appendChild(e); return e; }
  function idxLE(a, d) { var lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (a[m] <= d) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
  function seg(id, attr, fn) { Array.prototype.forEach.call($(id).children, function (b) { b.onclick = function () { if (b.disabled) return; Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle("on", x === b); }); fn(b.getAttribute(attr)); }; }); }

  Promise.all([J("data/market/stocks.json"), J("data/market/daily_long.json"), J("data/market/groups.json"), J("data/market/grp/index.json")]).then(function (a) {
    S = a[0]; DL = a[1].s; G0 = a[2]; MAN = a[3];
    var C = function (n) { return S.cols.indexOf(n); };
    R = S.rows.map(function (r) { var o = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), close: r[C("종가(원)")], cap: r[C("시가총액(억 원)")], sh: r[C("상장주식수(주)")], sido: String(r[C("본사 시도 코드")] || ""), sgg: r[C("본사 시군구")] || "", ind: String(r[C("업종 코드(한국표준산업분류)")] || "") }; o.ind2 = o.ind.slice(0, 2); BY[o.code] = o; return o; });
    for (var y = 2020; y <= +S.meta.date.slice(0, 4); y++) YEARS.push(y);
    hallAsof(dt(S.meta.date) + " 종가까지 · 2020년 1월 2일부터");
    st.e = S.meta.date;
    var P = Period.presets(S.meta.date);
    $("pSeg").innerHTML = P.map(function (p, i) { return '<button data-i="' + i + '"' + (p[0] === "1년" ? ' class="on"' : "") + ">" + p[0] + "</button>"; }).join("");
    seg("pSeg", "data-i", function (i) { var p = P[+i]; st.s = p[1] < "20200102" ? "20200102" : p[1]; st.e = p[2] && p[2] < S.meta.date ? p[2] : S.meta.date; st.p = p[0]; dates(); draw(); });
    P.forEach(function (p) { if (p[0] === "1년") { st.s = p[1]; st.p = p[0]; } });
    $("dS").min = $("dE").min = "2020-01-02"; $("dS").max = $("dE").max = iso(S.meta.date); dates();
    $("dGo").onclick = function () { var a = $("dS").value.replace(/-/g, ""), b = $("dE").value.replace(/-/g, ""); if (!a || !b) return; if (a > b) { var t = a; a = b; b = t; } st.s = a; st.e = b; st.p = null; Array.prototype.forEach.call($("pSeg").children, function (x) { x.classList.remove("on"); }); draw(); };
    seg("vSeg", "data-v", function (v) { st.v = v; draw(); });
    seg("fSeg", "data-f", function (f) { st.f = f; draw(); });
    seg("bSeg", "data-b", function (b) { st.b = b; draw(); });
    seg("aSeg", "data-a", function (a) { st.a = a; draw(); });
    seg("mSeg", "data-m", function (m) { st.m = m; draw(); });
    if (window.SmartFind) SmartFind.attach("q", { multi: true, groupN: 6, onPick: function (c) { addStock(c); }, onMany: function (cs) { cs.forEach(function (c) { addStock(c); }); } }); else search();
    StockPicker.mount("spk", { multi: true, max: MAXS, has: function (c) { return list.some(function (x) { return x.code === c; }); }, count: function () { return list.filter(function (x) { return x.k === "s"; }).length; }, onMany: function (cs) { Promise.all(cs.map(function (c) { return addStock(c, true); })).then(draw); } });
    if (window.hallZoom) hallZoom($("cH"), $("box"), "비교 차트", function () { setTimeout(draw, 30); });
    $("xBtn").onclick = xlsx;
    var q = new URLSearchParams(location.search), codes = (q.get("codes") || q.get("code") || "").split(",").filter(function (c) { return BY[c]; });
    if (q.get("v")) { st.v = q.get("v"); Array.prototype.forEach.call($("vSeg").children, function (x) { x.classList.toggle("on", x.getAttribute("data-v") === st.v); }); }
    if (!codes.length) codes = ["005930", "000660"];
    Promise.all(codes.slice(0, MAXS).map(function (c) { return addStock(c, true); })).then(function () { if (codes.length === 1) addIndex(BY[codes[0]].m === "1" ? "kosdaq" : "kospi", true).then(draw); else draw(); });
  }).catch(function (e) { hallFail(e); console.error(e); });

  function dates() { $("dS").value = iso(st.s); $("dE").value = iso(st.e); }

  /* ───── 비교 대상 불러오기 ───── */
  function color() { var used = list.map(function (x) { return x.c; }); for (var i = 0; i < PAL.length; i++) if (used.indexOf(PAL[i]) < 0) return PAL[i]; return PAL[list.length % PAL.length]; }
  function addStock(code, quiet) {
    if (list.some(function (x) { return x.id === "s:" + code; })) return Promise.resolve();
    if (list.filter(function (x) { return x.k === "s"; }).length >= MAXS) { alert("종목은 " + MAXS + "개까지 비교할 수 있습니다."); return Promise.resolve(); }
    var o = BY[code], sh = ("0" + shard(code)).slice(-2), item = { id: "s:" + code, k: "s", code: code, n: o.name, sub: (o.m === "0" ? "코스피" : "코스닥"), c: color(), fq: "d", loading: true };
    list.push(item); chips();
    return Promise.all(YEARS.map(function (y) { return J("data/market/hist/" + y + "/" + sh + ".json").catch(function () { return null; }); }).concat([Adj.load()])).then(function (parts) {
      var d = [], v = [];
      parts.slice(0, YEARS.length).forEach(function (j) { if (!j || !j.s[code]) return; for (var i = 0; i < j.d.length; i++) { var x = j.s[code][i]; if (x !== null && x > 0) { d.push(j.d[i]); v.push(x); } } });
      item.d = d; item.raw = v; item.loading = false; adjust(item); chips(); if (!quiet) draw();
    });
  }
  /* 수정주가(켬): 한국거래소 기준가 조정(액면분할·병합·무상증자·감자 등) 비율을 그 전 종가에 곱함(assets/adj.js).
     ev: [날짜, 비율, "a"(기준가 조정) | "j"(조정 뒤에도 ±30.5% 넘는 하루 변동)] */
  function adjust(it) {
    var v = adj ? Adj.series(it.code, it.d, it.raw) : it.raw.slice(), ev = [];
    Adj.list(it.code, it.d[0], it.d[it.d.length - 1]).forEach(function (e) { ev.push([e[0], e[1], "a"]); });
    for (var i = 1; i < v.length; i++) { var r = v[i] / v[i - 1]; if (Math.abs(r - 1) > JUMP) ev.push([it.d[i], r, "j"]); }
    ev.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    it.v = v; it.ev = ev;
  }
  function addIndex(k, quiet) {
    var id = "i:" + k; if (list.some(function (x) { return x.id === id; })) return Promise.resolve();
    var s = DL[k], d = [], v = []; s.t.forEach(function (t, i) { if (s.v[i] !== null && t >= "20200102") { d.push(t); v.push(s.v[i]); } });
    list.push({ id: id, k: "i", n: k === "kospi" ? "코스피" : "코스닥", sub: "한국은행", c: k === "kospi" ? "#8a93a3" : "#6d7f99", d: d, v: v, fq: "d", ev: [] });
    chips(); if (!quiet) draw(); return Promise.resolve();
  }
  function addGroup(file, gid, name, sub) {
    var id = "g:" + (file || "") + ":" + gid; if (list.some(function (x) { return x.id === id; })) return;
    var it = { id: id, k: "g", n: name, sub: sub, c: color(), fq: "w", ev: [], loading: true }; list.push(it); chips();
    (file ? J("data/market/grp/" + file) : Promise.resolve(G0)).then(function (f) { var o = f.g[gid]; if (!o) { list.splice(list.indexOf(it), 1); chips(); return; } it.d = G0.meta.weeks.slice(); it.v = o.w.slice(); it.loading = false; chips(); draw(); });
  }
  function chips() {
    $("sel").innerHTML = list.map(function (x, i) { return '<span><i style="background:' + x.c + '"></i>' + GB.escapeHtml(x.n) + " <small>" + x.sub + (x.loading ? " · 불러오는 중" : "") + '</small><button type="button" data-i="' + i + '" aria-label="빼기">×</button></span>'; }).join("") || '<span style="background:none;border:0;color:#5d6778;font-weight:600">위에서 종목을 찾아 더하십시오.</span>'; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    Array.prototype.forEach.call($("sel").querySelectorAll("button"), function (b) { b.onclick = function () { list.splice(+b.getAttribute("data-i"), 1); chips(); draw(); }; });
    var f = list.filter(function (x) { return x.k === "s"; })[0], h = "<span>빠르게 더하기</span><button data-q='i:kospi'>코스피</button><button data-q='i:kosdaq'>코스닥</button>";
    if (f) {
      var o = BY[f.code], kw = KW53.of(o.sido);
      if (o.ind2) h += "<button data-q='ind'>" + (SHORT[o.ind2] || o.ind2) + " 업종 지수</button>";
      if (kw) { h += "<button data-q='kw'>" + KW53.short(kw) + " 지수</button><button data-q='sido'>" + KW53.sido[o.sido] + " 지수</button>"; if (MAN["sgg." + o.sido + "." + o.sgg]) h += "<button data-q='sgg'>" + KW53.sido[o.sido] + " " + o.sgg + " 지수</button>"; }
      h += "<button data-q='peer'>같은 업종 상위 4개</button>" + (kw ? "<button data-q='rpeer'>같은 " + KW53.short(kw) + " 상위 4개</button>" : "");
      h += "<span style='margin-left:8px'>수정주가</span><button data-q='adj' style='" + (adj ? "background:#102347;color:#fff" : "") + "'>" + (adj ? "켬" : "끔") + "</button>";
    }
    $("quick").innerHTML = h;
    Array.prototype.forEach.call($("quick").querySelectorAll("button"), function (b) {
      b.onclick = function () {
        var q = b.getAttribute("data-q"), o = f && BY[f.code];
        if (q === "i:kospi" || q === "i:kosdaq") addIndex(q.slice(2));
        else if (q === "ind") addGroup(null, "ind-all-" + o.ind2, SHORT[o.ind2], "업종 지수·전국");
        else if (q === "kw") { var kw = KW53.of(o.sido); addGroup(null, "kw-" + kw, KW53.name(kw), "본사 권역"); }
        else if (q === "sido") addGroup(null, "sido-" + o.sido, KW53.sido[o.sido], "본사 시도");
        else if (q === "sgg") addGroup(MAN["sgg." + o.sido + "." + o.sgg].f, "mkt-all", KW53.sido[o.sido] + " " + o.sgg, "본사 시군구");
        else if (q === "peer" || q === "rpeer") { var kw2 = KW53.of(o.sido); R.filter(function (x) { return x.ind2 === o.ind2 && x.code !== o.code && (q === "peer" || KW53.of(x.sido) === kw2) && !list.some(function (y) { return y.code === x.code; }); }).sort(function (a, b) { return b.cap - a.cap; }).slice(0, 4).forEach(function (x) { addStock(x.code); }); }
        else if (q === "adj") { adj = !adj; list.forEach(function (x) { if (x.k === "s" && x.raw) adjust(x); }); chips(); draw(); }
      };
    });
    var cs = list.filter(function (x) { return x.k === "s"; }).map(function (x) { return x.code; }).join(",");
    try { var u = new URL(location.href); if (cs) u.searchParams.set("codes", cs); else u.searchParams.delete("codes"); u.searchParams.delete("code"); history.replaceState(null, "", u); } catch (e) {}
  }
  function search() {
    var hits = [], sel = -1;
    $("q").addEventListener("input", function () {
      var q = this.value.trim(), ql = q.toLowerCase(); if (!q) { $("drop").hidden = true; return; }
      hits = R.filter(function (o) { return o.name.toLowerCase().indexOf(ql) >= 0 || o.code.indexOf(q) >= 0; }).sort(function (a, b) { var x = a.name.toLowerCase().indexOf(ql) === 0 ? 0 : 1, y = b.name.toLowerCase().indexOf(ql) === 0 ? 0 : 1; return x - y || b.cap - a.cap; }).slice(0, 12); sel = -1;
      $("drop").innerHTML = hits.length ? hits.map(function (o, i) { return '<a data-i="' + i + '"><span><b>' + GB.escapeHtml(o.name) + "</b> <small>" + o.code + " · " + (o.m === "0" ? "코스피" : "코스닥") + "</small></span><small>" + (SHORT[o.ind2] || "") + " · " + eok(o.cap) + "</small></a>"; }).join("") : '<a style="cursor:default">찾는 종목이 없습니다</a>'; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
      $("drop").hidden = false;
      Array.prototype.forEach.call($("drop").querySelectorAll("a[data-i]"), function (a) { a.onclick = function () { pick(hits[+a.getAttribute("data-i")]); }; });
    });
    $("q").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (hits.length) pick(hits[Math.max(0, sel)]); }
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; Array.prototype.forEach.call($("drop").children, function (x, i) { x.classList.toggle("act", i === sel); }); }
    });
    document.addEventListener("click", function (e) { if (!e.target.closest(".srch")) $("drop").hidden = true; });
    function pick(o) { $("q").value = ""; $("drop").hidden = true; addStock(o.code); }
  }

  /* ───── 계산 ───── */
  function ymKey(d, f) { if (f === "m") return d.slice(0, 6); var t = new Date(tms(d)), day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3); var y = t.getUTCFullYear(), f4 = new Date(Date.UTC(y, 0, 4)); return y + "-" + Math.round(((t - f4) / 864e5 - 3 + ((f4.getUTCDay() + 6) % 7)) / 7); }
  /* 기간 안 값: 기준점(시작일 직전 관측) + 기간 관측(주기별 마지막) */
  function windowed(it, f) {
    var i0 = idxLE(it.d, prevDay(st.s)), i1 = idxLE(it.d, st.e); if (i1 < 0) return null; if (i0 < 0) i0 = 0;
    var d = [it.d[i0]], v = [it.v[i0]], fq = it.fq === "w" && f === "d" ? "w" : f;
    for (var i = i0 + 1; i <= i1; i++) {
      if (fq === "d" || it.fq === "w" && fq === "w") { d.push(it.d[i]); v.push(it.v[i]); continue; }
      var k = ymKey(it.d[i], fq), nk = i < i1 ? ymKey(it.d[i + 1], fq) : null;
      if (k !== nk) { d.push(it.d[i]); v.push(it.v[i]); }
    }
    return { d: d, v: v, i0: i0, i1: i1 };
  }
  function prevDay(d) { var t = new Date(tms(d) - 864e5); return t.getUTCFullYear() + ("0" + (t.getUTCMonth() + 1)).slice(-2) + ("0" + t.getUTCDate()).slice(-2); }
  function benchOf(it) {
    var b = st.b; if (b === "first") { var f = list[0]; return f && f !== it ? f : null; }
    if (b === "auto") b = it.k === "s" && BY[it.code].m === "1" ? "kosdaq" : "kospi";
    return { id: "i:" + b, n: b === "kospi" ? "코스피" : "코스닥", d: DL[b].t, v: DL[b].v, fq: "d" };
  }
  function valAt(b, d) { var j = idxLE(b.d, d); while (j >= 0 && (b.v[j] === null || b.v[j] === undefined)) j--; return j >= 0 ? b.v[j] : null; }
  function series(it) {
    var W = windowed(it, st.f); if (!W || W.d.length < 2) return null;
    var v0 = W.v[0], out = [];
    if (st.v === "ret") out = W.v.map(function (x) { return (x / v0 - 1) * 100; });
    else if (st.v === "idx") out = W.v.map(function (x) { return x / v0 * 100; });
    else if (st.v === "price") out = W.v.slice();
    else if (st.v === "cap") { if (it.k !== "s") return null; var o = BY[it.code], k = o.close / it.v[it.v.length - 1]; out = W.v.map(function (x) { return x * k * o.sh / 1e8; }); }
    else if (st.v === "dd") { var mx = -Infinity; out = W.v.map(function (x) { mx = Math.max(mx, x); return (x / mx - 1) * 100; }); }
    else if (st.v === "ex") { var b = benchOf(it); if (!b || b.id === it.id) return null; var b0 = valAt(b, W.d[0]); if (!b0) return null; out = W.v.map(function (x, i) { var bv = valAt(b, W.d[i]); return bv ? ((x / v0) / (bv / b0) - 1) * 100 : null; }); }
    else if (st.v === "vol") { var n = it.fq === "w" ? 13 : 60, ann = it.fq === "w" ? 52 : 252, lr = [], vol = {}; for (var i = 1; i < it.v.length; i++) { lr.push(Math.log(it.v[i] / it.v[i - 1])); if (lr.length >= n) { var w = lr.slice(-n), m = w.reduce(function (a, c) { return a + c; }, 0) / n, s2 = w.reduce(function (a, c) { return a + (c - m) * (c - m); }, 0) / (n - 1); vol[it.d[i]] = Math.sqrt(s2 * ann) * 100; } } out = W.d.map(function (d) { return vol[d] === undefined ? null : vol[d]; }); }
    return { d: W.d, y: out, W: W };
  }
  function stats(it) {
    var i0 = idxLE(it.d, prevDay(st.s)), i1 = idxLE(it.d, st.e); if (i0 < 0) i0 = 0; if (i1 <= i0) return null;
    var v = it.v.slice(i0, i1 + 1), d = it.d.slice(i0, i1 + 1), R0 = (v[v.length - 1] / v[0] - 1) * 100, days = (tms(d[d.length - 1]) - tms(d[0])) / 864e5;
    var lr = []; for (var i = 1; i < v.length; i++) lr.push(Math.log(v[i] / v[i - 1]));
    var ann = it.fq === "w" ? 52 : 252, m = lr.reduce(function (a, c) { return a + c; }, 0) / (lr.length || 1), vol = lr.length > 2 ? Math.sqrt(lr.reduce(function (a, c) { return a + (c - m) * (c - m); }, 0) / (lr.length - 1) * ann) * 100 : null;
    var mx = v[0], mdd = 0, mdd_d = d[0], pk = d[0], pkk = d[0]; for (var j = 0; j < v.length; j++) { if (v[j] > mx) { mx = v[j]; pkk = d[j]; } var dd = (v[j] / mx - 1) * 100; if (dd < mdd) { mdd = dd; mdd_d = d[j]; pk = pkk; } }
    var b = benchOf(it), ex = null, beta = null, corr = null;
    if (b && b.id !== it.id) {
      var b0 = valAt(b, d[0]), b1 = valAt(b, d[d.length - 1]); if (b0 && b1) ex = ((v[v.length - 1] / v[0]) / (b1 / b0) - 1) * 100;
      var fq = it.fq === "w" || b.fq === "w" ? "w" : "d", xs = [], ys = [], px = null, pb = null, pd = null;
      for (var k = 0; k < d.length; k++) { if (fq === "w" && k < d.length - 1 && ymKey(d[k], "w") === ymKey(d[k + 1], "w")) continue; var bv = valAt(b, d[k]); if (bv === null) continue; if (px !== null) { xs.push(Math.log(v[k] / px)); ys.push(Math.log(bv / pb)); } px = v[k]; pb = bv; pd = d[k]; }
      if (xs.length > 10) { var mx2 = avg(xs), my = avg(ys), cxy = 0, cxx = 0, cyy = 0; for (var q = 0; q < xs.length; q++) { cxy += (xs[q] - mx2) * (ys[q] - my); cxx += (xs[q] - mx2) * (xs[q] - mx2); cyy += (ys[q] - my) * (ys[q] - my); } beta = cyy ? cxy / cyy : null; corr = cxx && cyy ? cxy / Math.sqrt(cxx * cyy) : null; }
    }
    return { r: R0, cagr: days >= 365 ? (Math.pow(v[v.length - 1] / v[0], 365.25 / days) - 1) * 100 : null, vol: vol, mdd: mdd, mddD: mdd_d, pk: pk, ex: ex, beta: beta, corr: corr, b: b, d0: d[0], d1: d[d.length - 1], n: v.length - 1, ev: (it.ev || []).filter(function (e) { return e[0] > d[0] && e[0] <= d[d.length - 1]; }) };
  }
  function avg(a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; }

  /* ───── 그리기 ───── */
  var VL = { ret: ["누적 수익률", "%"], idx: ["지수화(시작=100)", ""], price: ["주가·지수", ""], cap: ["시가총액(억 원, 현재 상장주식수 기준)", "억"], dd: ["고점 대비 하락률", "%"], ex: ["비교 기준 대비 초과 수익률", "%p"], vol: ["연환산 변동성(종목 60거래일·업종/지역 13주)", "%"], yr: ["연도별 수익률", "%"], mo: ["월별 수익률", "%"], fin: ["재무 추이", ""] };
  function ready() { return list.length && list.every(function (x) { return !x.loading; }); }
  function draw() {
    if (!S) return;
    var fin = st.v === "fin"; $("finL").style.display = $("mSeg").style.display = fin ? "" : "none";
    Array.prototype.forEach.call($("aSeg").children, function (b) { b.disabled = !(st.v === "price" || st.v === "idx" || st.v === "cap"); });
    if (!(st.v === "price" || st.v === "idx" || st.v === "cap")) st.a = "lin";
    Array.prototype.forEach.call($("aSeg").children, function (b) { b.classList.toggle("on", b.getAttribute("data-a") === st.a); });
    $("mo").innerHTML = ""; $("evs").innerHTML = "";
    if (!list.length) { $("svg").innerHTML = ""; $("lgd").innerHTML = ""; $("stats").innerHTML = '<p class="empty">비교할 종목을 더하십시오.</p>'; return; }
    if (!ready()) return;
    $("cSub").textContent = VL[st.v][0] + " · " + (fin ? "사업연도별" : dt(st.s) + "~" + dt(st.e) + " · " + ({ d: "일별", w: "주별", m: "월별" })[st.f]);
    $("box").style.display = st.v === "mo" ? "none" : "";
    if (st.v === "yr") yearBars(); else if (st.v === "mo") monthTable(); else if (fin) finChart(); else lineChart();
    statTable(); method();
  }
  function axisDates(t0, t1) {
    var span = (t1 - t0) / 864e5, out = [], d = new Date(t0), step;
    if (span > 1500) step = 12; else if (span > 700) step = 6; else if (span > 300) step = 3; else if (span > 100) step = 1; else step = 0;
    if (step) { d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); while (d.getTime() <= t1) { if (d.getUTCMonth() % step === 0) out.push(d.getTime()); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); } }
    else { var k = Math.max(7, Math.round(span / 6)); for (var t = t0; t <= t1; t += k * 864e5) out.push(t); }
    return out;
  }
  function dlab(t, span) { var d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1; if (span <= 100) return m + "." + d.getUTCDate(); return m === 1 || span > 1500 ? y + (span > 1500 ? "" : "." + ("0" + m).slice(-2)) : ("0" + m).slice(-2) + "월"; }
  function nice(lo, hi, n) { var r = hi - lo || 1, s = Math.pow(10, Math.floor(Math.log10(r / n))), e = r / n / s; s *= e >= 5 ? 5 : e >= 2 ? 2 : 1; var a = []; for (var v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) a.push(+v.toFixed(10)); return a; }
  function lineChart() {
    var MB = window.innerWidth < 700, svg = $("svg"), VW = MB ? 560 : 1000, VH = MB ? 430 : 460, FS = MB ? 15 : 13, m = { l: MB ? 58 : 74, r: MB ? 112 : 150, t: 16, b: 34 };
    svg.setAttribute("viewBox", "0 0 " + VW + " " + VH); svg.innerHTML = "";
    var SR = list.map(function (it) { var s = series(it); return s ? { it: it, s: s } : null; }).filter(Boolean), skip = list.length - SR.length;
    if (!SR.length) { el(svg, "text", { x: VW / 2, y: VH / 2, "text-anchor": "middle", "font-size": 16, fill: "#5d6778" }, st.v === "cap" ? "시가총액은 종목에만 있습니다." : "보여 줄 값이 없습니다."); $("lgd").innerHTML = ""; return; }
    var t0 = Infinity, t1 = -Infinity, lo = Infinity, hi = -Infinity, log = st.a === "log";
    SR.forEach(function (o) { o.t = o.s.d.map(tms); t0 = Math.min(t0, o.t[0]); t1 = Math.max(t1, o.t[o.t.length - 1]); o.s.y.forEach(function (y) { if (y !== null && isFinite(y) && (!log || y > 0)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }); });
    if (st.v === "ret" || st.v === "ex" || st.v === "dd") { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    var tr = log ? function (y) { return Math.log10(y); } : function (y) { return y; }, L = tr(lo), H = tr(hi), pad = (H - L) * 0.06 || 1; L -= pad; H += pad;
    var X = function (t) { return m.l + (t - t0) / Math.max(1, t1 - t0) * (VW - m.l - m.r); }, Y = function (y) { return m.t + (H - tr(y)) / (H - L) * (VH - m.t - m.b); };
    var ticks = log ? (function () { var a = [], b = Math.floor(L), e = Math.ceil(H); for (var p = b; p <= e; p++)[1, 2, 5].forEach(function (k) { var v = k * Math.pow(10, p); if (Math.log10(v) >= L && Math.log10(v) <= H) a.push(v); }); return a.length > 9 ? a.filter(function (v, i) { return String(v).charAt(0) !== "2" || i % 2; }) : a; })() : nice(L, H, 6);
    var unit = VL[st.v][1];
    ticks.forEach(function (v) { var y = Y(v); el(svg, "line", { x1: m.l, x2: VW - m.r, y1: y, y2: y, stroke: (st.v === "ret" || st.v === "ex" || st.v === "dd") && Math.abs(v) < 1e-9 || st.v === "idx" && v === 100 ? "#8a93a3" : "#e8ecf2", "stroke-width": 1 }); el(svg, "text", { x: m.l - 8, y: y + 4, "text-anchor": "end", "font-size": FS, fill: "#5d6778" }, st.v === "cap" ? eok(v) : fmt(v, Math.abs(H - L) < 6 && !log ? 1 : 0) + (unit === "%" || unit === "%p" ? "%" : "")); });
    var span = (t1 - t0) / 864e5; axisDates(t0, t1).forEach(function (t) { var x = X(t); el(svg, "line", { x1: x, x2: x, y1: m.t, y2: VH - m.b, stroke: "#f0f2f6" }); el(svg, "text", { x: x, y: VH - m.b + FS + 6, "text-anchor": "middle", "font-size": FS, fill: "#5d6778" }, dlab(t, span)); });
    var labs = [];
    SR.forEach(function (o) {
      var p = "", pen = false; o.s.y.forEach(function (y, i) { if (y === null || !isFinite(y) || log && y <= 0) { pen = false; return; } p += (pen ? "L" : "M") + X(o.t[i]).toFixed(1) + " " + Y(y).toFixed(1); pen = true; });
      el(svg, "path", { d: p, fill: "none", stroke: o.it.c, "stroke-width": o.it.k === "s" ? 2.4 : 1.8, "stroke-dasharray": o.it.k === "i" ? "6 4" : o.it.k === "g" ? "2 3" : "", "stroke-linejoin": "round" });
      for (var j = o.s.y.length - 1; j >= 0; j--) if (o.s.y[j] !== null && isFinite(o.s.y[j])) { labs.push({ y: Y(o.s.y[j]), t: o.it.n + " " + vtxt(o.s.y[j]), c: o.it.c }); break; }
    });
    labs.sort(function (a, b) { return a.y - b.y; }); for (var k = 1; k < labs.length; k++) if (labs[k].y - labs[k - 1].y < FS + 2) labs[k].y = labs[k - 1].y + FS + 2;
    labs.forEach(function (l) { var mx = MB ? 11 : 16; el(svg, "text", { x: VW - m.r + 6, y: l.y + 4, "font-size": FS - 1, "font-weight": 700, fill: l.c }, l.t.length > mx ? l.t.slice(0, mx - 1) + "…" : l.t); });
    $("lgd").innerHTML = SR.map(function (o) { return '<span><i style="background:' + o.it.c + (o.it.k !== "s" ? ";opacity:.75" : "") + '"></i>' + GB.escapeHtml(o.it.n) + "</span>"; }).join("") + (skip ? '<span style="color:#5d6778">· ' + skip + "개는 이 지표가 없어 뺐습니다</span>" : ""); // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    var vl = el(svg, "line", { y1: m.t, y2: VH - m.b, stroke: "#102347", "stroke-width": 1, opacity: 0 }), box = $("box"), tip = $("tip");
    box.onpointermove = function (e) {
      var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * VW; if (x < m.l || x > VW - m.r) { tip.hidden = true; vl.setAttribute("opacity", 0); return; }
      var t = t0 + (x - m.l) / (VW - m.l - m.r) * (t1 - t0), best = null;
      var rows = SR.map(function (o) { var j = 0; for (var i = 0; i < o.t.length; i++) if (o.t[i] <= t) j = i; if (!best || Math.abs(o.t[j] - t) < Math.abs(best - t)) best = o.t[j]; return { o: o, y: o.s.y[j], d: o.s.d[j] }; }).filter(function (q) { return q.y !== null && isFinite(q.y); }).sort(function (a, b) { return b.y - a.y; });
      vl.setAttribute("x1", X(best)); vl.setAttribute("x2", X(best)); vl.setAttribute("opacity", 0.5);
      tip.hidden = false; tip.innerHTML = "<b>" + dt(rows.length ? rows[0].d : "") + "</b><br>" + rows.map(function (q) { return '<i style="background:' + q.o.it.c + '"></i>' + GB.escapeHtml(q.o.it.n) + " " + vtxt(q.y); }).join("<br>"); // verify-xss: 확인(자료 글자는 GB.escapeHtml)
      var bx = box.getBoundingClientRect(), lx = e.clientX - bx.left + 16; if (lx + tip.offsetWidth > bx.width) lx = e.clientX - bx.left - tip.offsetWidth - 16; tip.style.left = Math.max(0, lx) + "px";
    };
    box.onpointerleave = function () { tip.hidden = true; vl.setAttribute("opacity", 0); };
    events();
  }
  function vtxt(y) { return st.v === "cap" ? eok(y) + " 원" : st.v === "price" ? fmt(y, y < 100 ? 2 : 0) : st.v === "idx" ? fmt(y, 1) : st.v === "vol" ? fmt(y, 1) + "%" : sg(y, 1) + (st.v === "ex" ? "%p" : "%"); }
  function events() {
    var ev = [], ej = []; list.forEach(function (it) { (it.ev || []).forEach(function (e) { if (e[0] > st.s && e[0] <= st.e) (e[2] === "a" ? ev : ej).push(it.n + " " + dt(e[0]) + (e[2] === "a" ? " ×" + fmt(e[1], e[1] < 1 ? 4 : 2) : " 하루 " + sg((e[1] - 1) * 100, 1) + "%")); }); });
    $("evs").innerHTML = (ev.length ? '<div class="ev">' + (adj ? "수정주가 반영(한국거래소 기준가 조정 비율을 그 전 종가에 곱함): " : "수정주가 끔: 아래 기준가 조정일 전후가 그대로 이어져 꺾임이 생김: ") + ev.join(" · ") + "</div>" : "") +
      (ej.length ? '<div class="ev">하루 ±30%를 넘는 변동(가격제한폭 밖, 기준가 조정 정보가 없는 날): ' + ej.join(" · ") + "</div>" : "");
  }
  function calYear(it, y) { var b = idxLE(it.d, (y - 1) + "1231"), e = idxLE(it.d, y + "1231"); if (e < 0 || e <= Math.max(b, 0)) return null; if (b < 0) b = 0; if (it.d[b].slice(0, 4) > String(y)) return null; return (it.v[e] / it.v[b] - 1) * 100; }
  function yearBars() {
    var MB = window.innerWidth < 700, svg = $("svg"), VW = MB ? 560 : 1000, VH = MB ? 420 : 440, FS = MB ? 15 : 13, m = { l: MB ? 50 : 64, r: 16, t: 20, b: 40 };
    svg.setAttribute("viewBox", "0 0 " + VW + " " + VH); svg.innerHTML = "";
    var ys = YEARS.filter(function (y) { return String(y) >= st.s.slice(0, 4) && String(y) <= st.e.slice(0, 4); }); if (!ys.length) ys = YEARS;
    var D = list.map(function (it) { return ys.map(function (y) { return calYear(it, y); }); }), lo = 0, hi = 0;
    D.forEach(function (r) { r.forEach(function (v) { if (v !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
    var tk = nice(lo, hi, 6); lo = Math.min(lo, tk[0]); hi = Math.max(hi, tk[tk.length - 1]);
    var Y = function (v) { return m.t + (hi - v) / (hi - lo || 1) * (VH - m.t - m.b); }, gw = (VW - m.l - m.r) / ys.length, bw = Math.min(34, gw * 0.8 / list.length);
    tk.forEach(function (v) { el(svg, "line", { x1: m.l, x2: VW - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? "#8a93a3" : "#e8ecf2" }); el(svg, "text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end", "font-size": FS, fill: "#5d6778" }, fmt(v, 0) + "%"); });
    ys.forEach(function (y, i) {
      var cx = m.l + gw * i + gw / 2; el(svg, "text", { x: cx, y: VH - m.b + FS + 8, "text-anchor": "middle", "font-size": FS, "font-weight": 700, fill: "#334155" }, y + (String(y) === S.meta.date.slice(0, 4) ? "(올해)" : y === 2020 ? "*" : ""));
      list.forEach(function (it, k) { var v = D[k][i]; if (v === null) return; var x = cx - bw * list.length / 2 + bw * k, y0 = Y(0), y1 = Y(v);
        var r = el(svg, "rect", { x: x + 1, y: Math.min(y0, y1), width: bw - 2, height: Math.max(1, Math.abs(y1 - y0)), fill: it.c, opacity: it.k === "s" ? 1 : 0.65, rx: 2 });
        r.appendChild(document.createElementNS(SV, "title")).textContent = it.n + " " + y + "년 " + sg(v, 1) + "%";
        if (bw > 22 || list.length <= 3) el(svg, "text", { x: x + bw / 2, y: v >= 0 ? y1 - 4 : y1 + FS, "text-anchor": "middle", "font-size": FS - 3, fill: "#334155" }, sg(v, 0)); });
    });
    $("lgd").innerHTML = list.map(function (it) { return '<span><i style="background:' + it.c + '"></i>' + GB.escapeHtml(it.n) + "</span>"; }).join("") + '<span style="color:#5d6778">· 연도 수익률 = 전해 마지막 거래일 종가 대비 그해 마지막 거래일 종가(2020년*은 1월 2일 종가 기준, 상장 첫해는 첫 거래일 종가 기준, 올해는 최근 거래일까지)</span>'; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    $("box").onpointermove = null; $("tip").hidden = true; events();
  }
  function monthTable() {
    var it = list.filter(function (x) { return x.k === "s"; })[0] || list[0], h = '<p class="note" style="margin:0 0 8px"><b style="color:#102347">' + it.n + "</b>의 월별 수익률(전월 마지막 거래일 종가 대비 그달 마지막 거래일 종가). 다른 대상을 보려면 위에서 첫 번째로 두십시오.</p>";
    h += '<div class="scroll"><table class="st mh"><tr><th class="l">연도</th>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return "<th>" + m + "월</th>"; }).join("") + "<th>연간</th></tr>";
    YEARS.forEach(function (y) {
      h += '<tr><td class="l"><b>' + y + "</b></td>";
      for (var mo = 1; mo <= 12; mo++) { var a = y + ("0" + mo).slice(-2), pe = mo === 1 ? (y - 1) + "1231" : y + ("0" + (mo - 1)).slice(-2) + "31", b = idxLE(it.d, pe), e = idxLE(it.d, a + "31"), v = null; if (e >= 0 && it.d[e].slice(0, 6) === a && b >= 0 && b < e) v = (it.v[e] / it.v[b] - 1) * 100; else if (e >= 0 && it.d[e].slice(0, 6) === a && b < 0) v = (it.v[e] / it.v[0] - 1) * 100; h += "<td>" + (v === null ? "" : '<span style="' + heat(v, 15) + '">' + sg(v, 1) + "</span>") + "</td>"; }
      var yv = calYear(it, y); h += "<td>" + (yv === null ? "" : '<span style="' + heat(yv, 50) + ';font-weight:800">' + sg(yv, 1) + "</span>") + "</td></tr>";
    });
    $("mo").innerHTML = h + "</table></div>"; $("lgd").innerHTML = ""; events();
  }
  function heat(v, lim) { var a = Math.min(1, Math.abs(v) / lim), al = (0.1 + 0.8 * a).toFixed(2); return "background:rgba(" + (v >= 0 ? "208,49,45," : "31,95,191,") + al + ");color:" + (a > 0.55 ? "#fff" : "#1b2333"); }
  var FM = { sale: ["매출액", "eok"], op: ["영업이익", "eok"], ni: ["당기순이익", "eok"], opm: ["영업이익률", "%"], npm: ["순이익률", "%"], roe: ["ROE(자기자본이익률)", "%"], debtRatio: ["부채비율", "%"], saleG: ["매출액 증가율", "%"], eq: ["자본총계", "eok"] };
  function finChart() {
    var svg = $("svg"); svg.innerHTML = ""; $("lgd").innerHTML = ""; $("box").onpointermove = null;
    if (!FIN && !finTried) { finTried = true; J("data/market/fin.json").then(function (f) { FIN = f; draw(); }).catch(function () { draw(); }); el(svg, "text", { x: 500, y: 230, "text-anchor": "middle", "font-size": 16, fill: "#5d6778" }, "재무 자료를 불러오는 중..."); return; }
    if (!FIN) { el(svg, "text", { x: 500, y: 220, "text-anchor": "middle", "font-size": 16, fill: "#5d6778" }, "재무 자료(금융위원회 기업 재무정보)를 받아 정리하는 중입니다."); el(svg, "text", { x: 500, y: 248, "text-anchor": "middle", "font-size": 14, fill: "#8a93a3" }, "정리가 끝나면 이 화면에서 바로 연도별 재무 추이를 볼 수 있습니다."); return; }
    var MB = window.innerWidth < 700, VW = MB ? 560 : 1000, VH = MB ? 420 : 440, FS = MB ? 15 : 13, m = { l: MB ? 62 : 80, r: MB ? 112 : 150, t: 16, b: 36 }, key = st.m, unit = FM[key][1];
    svg.setAttribute("viewBox", "0 0 " + VW + " " + VH);
    var SR = list.filter(function (it) { return it.k === "s" && FIN.code2crno[it.code] && FIN.firms[FIN.code2crno[it.code]]; }).map(function (it) { var rows = FACore.series(FIN.firms[FIN.code2crno[it.code]].y).filter(function (r) { return r.y >= 2015; }); return { it: it, p: rows.map(function (r) { var v = r[key]; return [r.y, v === null || v === undefined ? null : unit === "eok" ? v / 1e8 : v]; }).filter(function (x) { return x[1] !== null && isFinite(x[1]); }) }; }).filter(function (o) { return o.p.length; });
    if (!SR.length) { el(svg, "text", { x: 500, y: 230, "text-anchor": "middle", "font-size": 16, fill: "#5d6778" }, "고른 종목의 재무 자료가 없습니다."); return; }
    var y0 = Infinity, y1 = -Infinity, lo = Infinity, hi = -Infinity; SR.forEach(function (o) { o.p.forEach(function (q) { y0 = Math.min(y0, q[0]); y1 = Math.max(y1, q[0]); lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }); });
    if (unit === "%" || lo > 0) lo = Math.min(lo, 0); var tk = nice(lo, hi, 6); lo = Math.min(lo, tk[0]); hi = Math.max(hi, tk[tk.length - 1]);
    var X = function (y) { return m.l + (y - y0) / Math.max(1, y1 - y0) * (VW - m.l - m.r); }, Y = function (v) { return m.t + (hi - v) / (hi - lo || 1) * (VH - m.t - m.b); };
    tk.forEach(function (v) { el(svg, "line", { x1: m.l, x2: VW - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? "#8a93a3" : "#e8ecf2" }); el(svg, "text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end", "font-size": FS, fill: "#5d6778" }, unit === "eok" ? eok(v) : fmt(v, 0) + "%"); });
    for (var y = y0; y <= y1; y++) el(svg, "text", { x: X(y), y: VH - m.b + FS + 6, "text-anchor": "middle", "font-size": FS, fill: "#5d6778" }, String(y));
    var labs = [];
    SR.forEach(function (o) { var p = ""; o.p.forEach(function (q, i) { p += (i ? "L" : "M") + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1); }); el(svg, "path", { d: p, fill: "none", stroke: o.it.c, "stroke-width": 2.4 });
      o.p.forEach(function (q) { var c = el(svg, "circle", { cx: X(q[0]), cy: Y(q[1]), r: 4, fill: "#fff", stroke: o.it.c, "stroke-width": 2 }); c.appendChild(document.createElementNS(SV, "title")).textContent = o.it.n + " " + q[0] + "년 " + (unit === "eok" ? eok(q[1]) + " 원" : fmt(q[1], 1) + "%"); });
      var l = o.p[o.p.length - 1]; labs.push({ y: Y(l[1]), t: o.it.n + " " + (unit === "eok" ? eok(l[1]) : fmt(l[1], 1) + "%"), c: o.it.c }); });
    labs.sort(function (a, b) { return a.y - b.y; }); for (var k = 1; k < labs.length; k++) if (labs[k].y - labs[k - 1].y < FS + 2) labs[k].y = labs[k - 1].y + FS + 2;
    labs.forEach(function (l) { var mx = MB ? 11 : 16; el(svg, "text", { x: VW - m.r + 6, y: l.y + 4, "font-size": FS - 1, "font-weight": 700, fill: l.c }, l.t.length > mx ? l.t.slice(0, mx - 1) + "…" : l.t); });
    $("lgd").innerHTML = SR.map(function (o) { return '<span><i style="background:' + o.it.c + '"></i>' + GB.escapeHtml(o.it.n) + "</span>"; }).join("") + '<span style="color:#5d6778">· ' + FM[key][0] + " · 사업연도 · 연결 재무제표 우선(없으면 별도)</span>"; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
  }
  function statTable() {
    if (st.v === "fin") { $("sSub").textContent = ""; }
    var rows = list.map(function (it) { return { it: it, s: stats(it) }; }).filter(function (x) { return x.s; });
    if (!rows.length) { $("stats").innerHTML = ""; return; }
    $("sSub").textContent = dt(rows[0].s.d0) + " 종가 → " + dt(rows[0].s.d1) + " 종가 · 비교 기준: " + ({ auto: "종목 소속 시장 지수", kospi: "코스피", kosdaq: "코스닥", first: "첫 번째 대상" })[st.b];
    var h = '<table class="st"><tr><th class="l">대상</th><th>시작 값</th><th>끝 값</th><th>기간 수익률</th><th>연환산 수익률</th><th>연환산 변동성</th><th>최대 낙폭</th><th class="l">최대 낙폭 구간</th><th>기준 대비 초과</th><th>베타</th><th>상관계수</th></tr>';
    rows.forEach(function (x) { var s = x.s, it = x.it, i0 = idxLE(it.d, s.d0), i1 = idxLE(it.d, s.d1);
      h += '<tr><td class="l"><i style="background:' + it.c + '"></i><b>' + it.n + "</b> <small style=\"color:#5d6778\">" + it.sub + "</small></td><td>" + fmt(it.v[i0], it.v[i0] < 100 ? 2 : 0) + "</td><td>" + fmt(it.v[i1], it.v[i1] < 100 ? 2 : 0) + '</td><td class="' + cls(s.r) + '"><b>' + sg(s.r, 2) + '%</b></td><td class="' + cls(s.cagr) + '">' + (s.cagr === null ? "1년 미만" : sg(s.cagr, 2) + "%") + "</td><td>" + (s.vol === null ? "-" : fmt(s.vol, 1) + "%") + '</td><td class="dn">' + fmt(s.mdd, 1) + '%</td><td class="l" style="font-size:0.8125rem;color:#5d6778">' + (s.mdd < 0 ? dt(s.pk) + " → " + dt(s.mddD) : "-") + '</td><td class="' + cls(s.ex) + '">' + (s.ex === null ? "-" : sg(s.ex, 2) + "%p") + "</td><td>" + (s.beta === null ? "-" : fmt(s.beta, 2)) + "</td><td>" + (s.corr === null ? "-" : fmt(s.corr, 2)) + "</td></tr>"; });
    $("stats").innerHTML = h + "</table>";
  }
  function method() {
    $("method").innerHTML = "기간 수익률은 시작일 직전 거래일 종가 대비 끝날 종가의 변화율(배당 제외 가격 수익률, 수정주가를 켜면 기준가 조정 반영)이며, 연환산 수익률은 1년 이상일 때만 표시합니다. 변동성은 일별(업종·지역 지수는 주별) 로그 수익률의 표준편차를 연율화한 값이고, 베타·상관계수는 같은 주기의 비교 기준 수익률로 계산합니다. 시가총액 추이는 현재 상장주식수 × 수정주가입니다(액면분할·병합·무상증자 등은 수정주가로 맞춰지고, 유상증자처럼 기준가 조정이 없는 주식 수 변화는 반영되지 않음). 업종·본사 지역 지수는 이 사이트가 현재 상장주식수 × 수정주가로 연쇄 산출한 주간 지수입니다. " +
      "자료: 금융위원회 「주식시세정보」(원자료 한국거래소, 공공누리 제4유형), 코스피·코스닥 한국은행 ECOS, 재무 금융위원회 「기업 재무정보」, 본사 소재지 금융감독원 전자공시 기업개황. " + KW53.src + ". 정보 제공용이며 투자 권유가 아닙니다.";
  }

  /* ───── 엑셀: 시계열 + 그래프 + 성과 요약 ───── */
  function xlsx() {
    if (!ready() || !list.length) return;
    var sheets = [], lab = VL[st.v][0];
    if (st.v === "yr") {
      var ys = YEARS.filter(function (y) { return String(y) >= st.s.slice(0, 4) && String(y) <= st.e.slice(0, 4); }), rows = [["연도별 수익률(%)"], ["전해 마지막 거래일 종가 대비 그해 마지막 거래일 종가 · 2020년은 1월 2일 종가 기준"], [], ["연도"].concat(list.map(function (it) { return it.n; }))];
      ys.forEach(function (y) { rows.push([String(y)].concat(list.map(function (it) { var v = calYear(it, y); return v === null ? "" : v; }))); });
      sheets.push({ name: "연도별 수익률", head: 3, freeze: 4, widths: [10].concat(list.map(function () { return 14; })), rows: rows, charts: [{ title: "연도별 수익률(%)", cat: 0, val: list.map(function (_, i) { return i + 1; }), from: 4, to: rows.length - 1, type: "col", w: 12 }] });
    } else {
      var v0 = st.v === "mo" || st.v === "fin" ? "ret" : st.v, keep = st.v; st.v = v0;
      var SR = list.map(function (it) { var s = series(it); return s ? { it: it, s: s } : null; }).filter(Boolean), all = {};
      var kf = function (d) { return st.f === "d" ? d : ymKey(d, st.f); }, lab2 = {};
      SR.forEach(function (o) { o.map = {}; o.s.d.forEach(function (d, i) { var k = i === 0 ? "0" : kf(d); o.map[k] = o.s.y[i]; all[k] = 1; if (k !== "0" && (!lab2[k] || d > lab2[k])) lab2[k] = d; }); });
      var ds = Object.keys(all).filter(function (k) { return k !== "0"; }).sort(function (a, b) { return lab2[a] < lab2[b] ? -1 : 1; }), rows2 = [[VL[v0][0] + ": " + dt(st.s) + "~" + dt(st.e) + " · " + ({ d: "일별", w: "주별", m: "월별" })[st.f]], ["이 사이트 계산 · 원자료: 금융위원회 「주식시세정보」(한국거래소), 한국은행 ECOS" + (adj ? " · 분할·병합 추정 보정 적용" : "")], [], [st.f === "d" ? "날짜" : st.f === "w" ? "주(마지막 거래일)" : "월(마지막 거래일)"].concat(SR.map(function (o) { return o.it.n + (v0 === "ret" || v0 === "dd" || v0 === "vol" ? "(%)" : v0 === "ex" ? "(%p)" : v0 === "cap" ? "(억 원)" : ""); }))];
      rows2.push(["시작 기준(" + dt(SR[0].s.d[0]) + " 종가)"].concat(SR.map(function (o) { var v = o.map["0"]; return v === undefined || v === null ? "" : v; })));
      ds.forEach(function (k) { rows2.push([iso(lab2[k])].concat(SR.map(function (o) { var v = o.map[k]; return v === undefined || v === null ? "" : v; }))); });
      st.v = keep;
      sheets.push({ name: "시계열", head: 3, freeze: 4, widths: [16].concat(SR.map(function () { return 16; })), rows: rows2, viz: true, charts: rows2.length > 5 ? [{ title: VL[v0][0], cat: 0, val: SR.map(function (_, i) { return i + 1; }), from: 4, to: rows2.length - 1, type: "line", w: 12, at: { col: SR.length + 2, row: 3 } }] : [] });
    }
    var sr = [["성과 요약"], [dt(st.s) + "~" + dt(st.e)], [], ["대상", "구분", "시작 날짜", "끝 날짜", "시작 값", "끝 값", "기간 수익률(%)", "연환산 수익률(%)", "연환산 변동성(%)", "최대 낙폭(%)", "비교 기준", "기준 대비 초과(%p)", "베타", "상관계수"]];
    list.forEach(function (it) { var s = stats(it); if (!s) return; var i0 = idxLE(it.d, s.d0), i1 = idxLE(it.d, s.d1); sr.push([it.n, it.sub, iso(s.d0), iso(s.d1), it.v[i0], it.v[i1], s.r, s.cagr === null ? "" : s.cagr, s.vol === null ? "" : s.vol, s.mdd, s.b ? s.b.n : "", s.ex === null ? "" : s.ex, s.beta === null ? "" : s.beta, s.corr === null ? "" : s.corr]); });
    sheets.push({ name: "성과 요약", head: 3, freeze: 4, widths: [18, 12, 12, 12, 12, 12, 13, 13, 13, 11, 10, 13, 8, 9], rows: sr });
    sheets.push({ name: "출처·방법", head: 0, viz: false, widths: [16, 110], rows: [["항목", "내용"], ["출처", "금융위원회 「주식시세정보」(공공데이터포털 오픈API, 원자료 한국거래소), 공공누리 제4유형(출처표시·상업적 이용금지·변경금지)"], ["지수", "코스피·코스닥: 한국은행 경제통계시스템(ECOS). 업종·본사 지역 지수: 이 사이트가 현재 상장주식수 × 수정주가로 연쇄 산출한 주간 지수"], ["수정주가", adj ? "한국거래소가 액면분할·병합, 무상증자, 감자 등으로 기준가를 조정한 날의 비율(조정 기준가 ÷ 전 거래일 종가)을 그 전 종가에 곱해 계산(원자료 종가는 바꾸지 않음)" : "조정 없이 원자료 종가 그대로 계산"], ["계산", "기간 수익률 = 끝 종가 ÷ 시작일 직전 거래일 종가 − 1. 변동성 = 로그 수익률 표준편차 × √252(주간은 √52). 베타·상관계수 = 같은 주기의 비교 기준 수익률 기준"], ["권역", KW53.src], ["작성", "박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr): 비영리, 정보 제공용이며 투자 권유가 아님"]] });
    XLSX_LITE.download("비교차트_" + list.filter(function (x) { return x.k === "s"; }).slice(0, 3).map(function (x) { return x.n.replace(/[^가-힣A-Za-z0-9]/g, ""); }).join("_") + "_" + st.s + "_" + st.e + ".xlsx", sheets);
  }
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(draw, 160); });
})();
