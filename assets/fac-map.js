/* 상장사 공장 지도(카카오맵)
 * 공장: data/market/fac.json(한국산업단지공단 전국등록공장현황 + 사업보고서 검증), 기업 규모: data/market/firm_size.json(사업보고서 회사의 개요),
 * 종목: data/market/stocks.json, 본사 좌표: data/market/hq.json */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SHORT = { "10": "식료품", "11": "음료", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var SZ = { L: { n: "대기업", c: "#1b3561" }, M: { n: "중견기업", c: "#1f7a6a" }, S: { n: "중소기업", c: "#a0560a" }, U: { n: "규모 미확인", c: "#a3abb8" } }, SZK = ["L", "M", "S", "U"];
  var SDN = { "서울특별시": "11", "부산광역시": "21", "대구광역시": "22", "인천광역시": "23", "광주광역시": "24", "대전광역시": "25", "울산광역시": "26", "세종특별자치시": "29", "경기도": "31", "강원특별자치도": "32", "충청북도": "33", "충청남도": "34", "전북특별자치도": "35", "전라남도": "36", "경상북도": "37", "경상남도": "38", "제주특별자치도": "39" };
  var WHY = { 1: "사업보고서에 소재지 기재", 2: "본사와 같은 시군구", 3: "생산품·사업 내용 대조" };
  var S, H, FM = {}, ZM = {}, F = [], A = [], A0 = [], AM = {}, LC = {}, SG = {}, MODE = "list", P = null, PM = {}, PO = {}, DET = {}, DC = {}, fx = { t: "", c: "", q: "", h: "" }, BY = {}, map, ov = [], LN = [], st = { z: "all", m: "all", ind: "", v: "auto", tu: "next" }, lsSort = { k: "cap", d: -1 };

  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 ? "-" : "") + s.join("."); }
  function eok(v) { if (v === null || !isFinite(v)) return "-"; return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function J(u) { if (window.GB && GB.json) return GB.json(u); /* 저장·재시도·.gz 풀기는 assets/gb-core.js */ return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); if (/\.gz$/.test(u)) { if (typeof DecompressionStream === "undefined") throw new Error("이 브라우저는 압축 풀기를 지원하지 않습니다"); return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json(); } return r.json(); }); }
  function dartUrl(c) { return "https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm=" + c; }
  function sgg0(sd, s) { return sd === "29" ? "" : String(s || "").replace(/^(.+?[시군])(.+[구])$/, "$1"); }
  function shortAd(a) { return String(a || "").replace(/^(\S+(특별시|광역시|특별자치시|특별자치도|도)) /, function (m, x) { return (KW53.sido[SDN[x]] || x) + " "; }); }
  var TY = ["개별입지", "국가산업단지", "일반산업단지", "농공단지", "도시첨단산업단지", "기타 단지"];
  function ctype(dj) { if (!dj) return 0; if (dj.indexOf("국가") >= 0) return 1; if (dj.indexOf("농공") >= 0) return 3; if (dj.indexOf("도시첨단") >= 0) return 4; if (/일반산업|지방산업|일반산단/.test(dj)) return 2; return 5; }
  function tOk(t) { return !fx.t || (fx.t === "cx" ? t > 0 : String(t) === fx.t); }
  function qT() { return fx.q.split(/[,，]/).map(function (x) { return x.replace(/\s+/g, "").toLowerCase(); }).filter(Boolean); }
  function qOk(pr, T) { if (!T.length) return true; var x = String(pr || "").replace(/\s+/g, "").toLowerCase(); for (var i = 0; i < T.length; i++) if (x.indexOf(T[i]) >= 0) return true; return false; }
  function cxShort(n) { return String(n).replace(/(국가|일반|지방|도시첨단)?산업단지$/, "").replace(/농공단지$/, "농공") || n; }
  function xlBtn(host, fn) { var b = document.createElement("button"); b.type = "button"; b.className = "xl"; b.innerHTML = "<b>X</b>엑셀"; b.title = "엑셀 파일로 내려받기"; b.style.marginLeft = "auto"; b.onclick = fn; $(host).appendChild(b); } // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)

  var PX = !!(window.GB && GB.vault && GB.vault.unlocked()); // 관리자면 시세(시가총액) 순, 아니면 기업 규모(대·중견·중소) 순
  Promise.all([J("data/market/fac.json"), J(PX ? "data/market/stocks.json" : "data/market/companies.json"), J("data/market/hq.json").catch(function () { return { p: {} }; }), J("data/market/firm_size.json").catch(function () { return { s: {}, meta: {} }; }), window.KAKAO_SDK, J("data/market/fac_all.json").catch(function () { return { r: [], meta: {} }; })]).then(function (a) {
    FM = a[0].meta || {}; S = a[1]; H = a[2]; ZM = a[3] || { s: {}, meta: {} };
    var C = function (n) { return S.cols.indexOf(n); };
    S.rows.forEach(function (r) { BY[r[C("종목코드")]] = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), cap: r[C("시가총액(억 원)")] || 0, sido: String(r[C("본사 시도 코드")] || ""), sgg: r[C("본사 시군구")] || "", ind2: String(r[C("업종 코드(한국표준산업분류)")] || "").slice(0, 2) }; });
    (a[0].f || []).forEach(function (f) {
      var o = BY[f[0]]; if (!o) return; var sd = SDN[f[3]] || "";
      var zz = (ZM.s || {})[o.code] || "U";
      F.push({ code: o.code, name: o.name, m: o.m, cap: PX ? o.cap : ({ L: 3, M: 2, S: 1 }[zz] || 0), ind2: o.ind2, z: zz, lat: f[1], lng: f[2], sido: sd, sgg: sgg0(sd, f[4]), sgg1: f[4], dj: f[5], pr: f[6], ad: f[7], why: f[8], hs: o.sido, hg: o.sgg });
    });
    AM = a[5].meta || {};
    F.forEach(function (f) { var k = f.sido + "|" + f.sgg; LC[k] = (LC[k] || 0) + 1; });
    F.forEach(function (f) { f.t = ctype(f.dj); });
    (a[5].r || []).forEach(function (x) { var sd = SDN[x[0]] || ""; if (!sd || x[5] === null) return; var g = sd === "29" ? "" : x[1]; SG[x[0] + " " + x[1]] = { sido: sd, sgg: g, nm: sd === "29" ? "세종" : x[1], lat: x[5], lng: x[6] }; A.push({ sido: sd, sgg: g, nm: sd === "29" ? "세종" : x[1], n: x[2], w: x[2], corp: x[3], cx: x[4], lat: x[5], lng: x[6], dj: x[7] || [], pr: x[8] || [], lc: LC[sd + "|" + g] || 0 }); });
    A0 = A.slice();
    if (/[?&]o=all/.test(location.search)) MODE = "all";
    var ic = {}; F.forEach(function (f) { if (f.ind2) ic[f.ind2] = (ic[f.ind2] || 0) + 1; });
    $("ind").innerHTML = '<option value="">전체 업종</option>' + Object.keys(ic).sort(function (x, y) { return ic[y] - ic[x]; }).map(function (k) { return '<option value="' + k + '">' + (SHORT[k] || k) + " (" + ic[k] + ")</option>"; }).join("");
    $("ind").onchange = function () { st.ind = this.value; all(true); };
    hallAsof("공장 " + fmt(F.length) + "곳 · 상장기업 " + fmt(Object.keys(F.reduce(function (s, f) { s[f.code] = 1; return s; }, {})).length) + "곳 · 등록공장 " + (FM.base || "").replace(/-/g, ".") + " 기준");
    if (!a[4] || !window.kakao) { $("map").innerHTML = '<p class="warn" style="margin:20px">지도를 불러오지 못했습니다. 이 화면은 gbstatistics.kr 주소에서 열어야 지도가 보입니다.</p>'; return; }
    kakao.maps.load(init);
  }).catch(function (e) { hallFail(e); console.error(e); });

  function init() {
    map = new kakao.maps.Map($("map"), { center: new kakao.maps.LatLng(36.3, 127.8), level: 13 });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    map.addControl(new kakao.maps.MapTypeControl(), kakao.maps.ControlPosition.TOPRIGHT);
    kakao.maps.event.addListener(map, "idle", draw);
    seg("zSeg", "z"); seg("mSeg", "m"); seg("vSeg", "v"); seg("tSeg", "tu");
    Array.prototype.forEach.call($("oSeg").children, function (b) { b.onclick = function () { setMode(b.getAttribute("data-v")); }; });
    Array.prototype.forEach.call($("cSeg").children, function (b) { b.onclick = function () { Array.prototype.forEach.call($("cSeg").children, function (x) { x.classList.toggle("on", x === b); }); fx.c = b.getAttribute("data-v"); refilter(); }; });
    $("tSel").onchange = function () { fx.t = this.value; refilter(); };
    $("hSel").onchange = function () { fx.h = this.value; refilter(); };
    var go = function () { fx.q = $("qIn").value.trim(); $("qX").style.display = fx.q ? "" : "none"; refilter(); };
    $("qGo").onclick = go; $("qIn").onkeydown = function (e) { if (e.key === "Enter") go(); };
    $("qX").onclick = function () { $("qIn").value = ""; go(); };
    $("fTog").onclick = function () { var o = $("fCtl").classList.toggle("open"); this.lastChild.nodeValue = o ? " ▴" : " ▾"; };
    RegionFilter.mount("rf", MODE === "all" ? A : F, function () { all(true); }, { unit: "공장", suf: "곳" });
    setMode(MODE, true);
    if (window.hallZoom) hallZoom($("mH"), $("mapBox"), "공장 지도", function () { setTimeout(function () { map.relayout(); fit(); }, 60); });
    xlBtn("tH", tXlsx); xlBtn("fH", fXlsx);
    legend(); all(true); foot();
  }
  function seg(id, key) { Array.prototype.forEach.call($(id).children, function (b) { b.onclick = function () { Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle("on", x === b); }); st[key] = b.getAttribute("data-v"); all(key !== "v" && key !== "tu"); }; }); }
  function setMode(m, first) {
    MODE = m;
    Array.prototype.forEach.call($("oSeg").children, function (x) { x.classList.toggle("on", x.getAttribute("data-v") === m); });
    var la = m === "all";
    ["zW", "mW", "iW", "hW"].forEach(function (id) { $(id).style.display = la ? "none" : ""; });
    $("cW").style.display = la ? "" : "none";
    $("vSeg").querySelector('[data-v="dot"]').style.display = la ? "none" : "";
    if (la && st.v === "dot") { st.v = "auto"; Array.prototype.forEach.call($("vSeg").children, function (x) { x.classList.toggle("on", x.getAttribute("data-v") === "auto"); }); }
    $("mT").textContent = la ? "전국 등록공장 분포" : "상장사 공장 위치";
    $("mNote").innerHTML = la ? "전국 등록공장 전체(상장·비상장, 법인·개인)를 시도·시군구별로 센 것입니다. 원 크기는 공장 수이고, 원 안 숫자 아래 괄호는 그중 상장사 공장 수입니다. 원을 누르면 법인·산업단지 입주 비율과 주요 산업단지·생산품이 나옵니다." : "지도를 축소하면 시도·시군구별 묶음(원 크기는 공장 수, 원 안의 색은 기업 규모 구성), 확대하면 공장 하나하나(마름모)가 보입니다. 공장을 누르면 그 회사 본사와 다른 공장이 점선으로 이어집니다.";
    $("info").innerHTML = '<p class="stat">지도에서 지역 원' + (la ? "" : "이나 공장") + "을 누르십시오.</p>";
    LN.forEach(function (l) { l.setMap(null); }); LN = [];
    if (la && !P) { loadP(); }
    if (la && P) rebuildA();
    if (!first || la) { RegionFilter.setRows(la ? A : base()); all(true); }
    legend(); foot();
    try { history.replaceState(null, "", location.pathname + "?" + [RegionFilter.param(), la ? "o=all" : ""].filter(Boolean).join("&")); } catch (e) { }
  }
  function loadP() {
    if (loadP.busy) return; loadP.busy = 1;
    $("mSub").textContent = "전국 등록공장 22만 곳 자료를 불러오는 중입니다…";
    J("data/market/fac_all_p.json.gz").then(function (d) {
      P = d; PM = d.meta || {};
      var cur = "", i;
      for (i = 0; i < d.r.length; i++) { var sd = d.g[d.r[i][0]][0]; if (sd !== cur) { if (PO[cur]) PO[cur].e = i; PO[sd] = { s: i, e: d.r.length }; cur = sd; } }
      d.D = d.d.map(function (x) { var g = d.g[x[1]], o = SG[g[0] + " " + g[1]] || {}; return { nm: x[0], gi: x[1], t: x[2], n0: x[3], lat: x[4], lng: x[5], sido: o.sido || SDN[g[0]], sgg: o.sgg === undefined ? g[1] : o.sgg, snm: o.nm || g[1] }; });
      rebuildA(); if (MODE === "all") { RegionFilter.setRows(A); all(true); }
    }).catch(function (e) { console.error(e); $("mSub").textContent = "자료를 불러오지 못했습니다. 새로고침해 주십시오."; });
  }
  function pOk(r, T) { return tOk(P.d[r[1]] ? P.d[r[1]][2] : 0) && (!fx.c || String(r[2]) === fx.c) && qOk(r[3], T); }
  function rebuildA() {
    if (!P) { A = A0.slice(); return; }
    var T = qT(), g = {}, i, r; DC = {};
    for (i = 0; i < P.r.length; i++) {
      r = P.r[i]; if (r[1] >= 0 ? !tOk(P.d[r[1]][2]) : !tOk(0)) continue; if (fx.c && String(r[2]) !== fx.c) continue; if (T.length && !qOk(r[3], T)) continue;
      var x = g[r[0]] = g[r[0]] || { n: 0, corp: 0, cx: 0, dj: {}, pr: {} }; x.n++; x.corp += r[2];
      if (r[1] >= 0) { x.cx++; x.dj[r[1]] = (x.dj[r[1]] || 0) + 1; var dc = DC[r[1]] = DC[r[1]] || { n: 0, corp: 0 }; dc.n++; dc.corp += r[2]; }
      var pk = String(r[3] || "").split(/[,\/]/)[0].replace(/\s+/g, ""); if (pk) x.pr[pk] = (x.pr[pk] || 0) + 1;
    }
    var lc = {}; F.forEach(function (f) { if (tOk(f.t) && qOk(f.pr, T)) { var k = f.sido + "|" + f.sgg; lc[k] = (lc[k] || 0) + 1; } });
    var top = function (m, f, n) { return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, n).map(function (k) { return [f(k), m[k]]; }); };
    A = [];
    Object.keys(g).forEach(function (gi) { var gg = P.g[gi], o = SG[gg[0] + " " + gg[1]], x = g[gi]; if (!o) return;
      A.push({ sido: o.sido, sgg: o.sgg, nm: o.nm, n: x.n, w: x.n, corp: x.corp, cx: x.cx, lat: o.lat, lng: o.lng, dj: top(x.dj, function (k) { return P.d[k][0]; }, 6), djx: x.dj, pr: top(x.pr, function (k) { return k; }, 6), lc: lc[o.sido + "|" + o.sgg] || 0 }); });
  }
  function togN() { var n = (fx.t ? 1 : 0) + (fx.q ? 1 : 0) + (fx.c ? 1 : 0) + (fx.h ? 1 : 0) + (MODE === "list" ? (st.z !== "all" ? 1 : 0) + (st.m !== "all" ? 1 : 0) + (st.ind ? 1 : 0) : 0); $("fTogN").textContent = n ? "(" + n + "개 적용)" : ""; }
  function refilter() {
    if (MODE === "all") { if (!P) return; rebuildA(); RegionFilter.setRows(A); }
    else RegionFilter.setRows(base());
    all(true); foot();
  }
  function aRows() { return A.filter(function (o) { return RegionFilter.test(o); }); }
  function base() { var T = qT(); return F.filter(function (f) { return (st.m === "all" || f.m === st.m) && (!st.ind || f.ind2 === st.ind) && tOk(f.t) && qOk(f.pr, T) && (!fx.h || (fx.h === "in" ? f.hs === f.sido : f.hs !== f.sido)); }); }
  function pts() { return base().filter(function (f) { return RegionFilter.test(f) && (st.z === "all" || f.z === st.z); }); }
  function all(refit) { if (refit) fit(); else draw(); table(); flist(); togN(); }
  function fit() {
    if (!map) return; var L = MODE === "all" ? aRows() : pts();
    if (!L.length || (RegionFilter.level() === "all" && !st.ind && !fx.q && !fx.t)) { map.setCenter(new kakao.maps.LatLng(36.3, 127.8)); map.setLevel(13); draw(); return; }
    var b = new kakao.maps.LatLngBounds(); L.forEach(function (o) { b.extend(new kakao.maps.LatLng(o.lat, o.lng)); }); map.setBounds(b, 40, 40, 40, 40); draw();
  }
  function clear() { ov.forEach(function (o) { o.setMap(null); }); ov = []; }
  function mix(l) { var c = { L: 0, M: 0, S: 0, U: 0 }; l.forEach(function (f) { c[f.z]++; }); return c; }
  function pie(c, n) { var a = 0, s = []; SZK.forEach(function (k) { if (!c[k]) return; var b = a + c[k] / n * 360; s.push(SZ[k].c + " " + a.toFixed(1) + "deg " + b.toFixed(1) + "deg"); a = b; }); return "conic-gradient(" + s.join(",") + ")"; }
  function firms(l) { var s = {}; l.forEach(function (f) { s[f.code] = 1; }); return Object.keys(s).length; }

  function draw() {
    if (!map) return; clear(); legend();
    if (st.v === "cx") return drawCx();
    if (MODE === "all") return drawAll();
    var L = pts(), lv = map.getLevel(), bd = map.getBounds();
    var mode = st.v === "sido" ? "sido" : st.v === "sgg" ? "sgg" : st.v === "dot" ? "dot" : lv >= 11 && RegionFilter.level() === "all" ? "sido" : lv >= (RegionFilter.level() === "sgg" ? 10 : 8) ? "sgg" : "dot";
    $("mSub").textContent = RegionFilter.label(true) + " · 공장 " + fmt(L.length) + "곳 · " + ({ dot: "개별 공장", sgg: "시군구별 묶음", sido: "시도별 묶음" })[mode] + " 보기";
    if (mode === "dot") {
      var vis = L.filter(function (f) { return bd.contain(new kakao.maps.LatLng(f.lat, f.lng)); });
      vis.sort(function (a, b) { return a.cap - b.cap; }).slice(-2500).forEach(function (f, i, arr) {
        var d = document.createElement("div"); d.className = "fd"; d.style.background = SZ[f.z].c;
        d.title = f.name + " · " + SZ[f.z].n + " · " + shortAd(f.ad) + (f.pr ? " · " + f.pr : "");
        if (lv <= 4 || (lv <= 6 && i >= arr.length - 30)) d.innerHTML = "<b>" + esc(f.name) + "</b>";
        d.onclick = function () { pickF(f); };
        var c = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(f.lat, f.lng), content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 2 }); c.setMap(map); ov.push(c);
      });
      side(vis);
    } else {
      var g = {}; L.forEach(function (f) { var k = mode === "sido" ? f.sido : f.sido + "|" + f.sgg; (g[k] = g[k] || []).push(f); });
      var G = Object.keys(g).map(function (k) { var l = g[k], la = 0, ln = 0; l.forEach(function (f) { la += f.lat; ln += f.lng; }); return { k: k, l: l, lat: la / l.length, lng: ln / l.length, nm: mode === "sido" ? KW53.sido[k] : (l[0].sido === "29" ? "세종" : l[0].sgg), full: mode === "sido" ? KW53.sido[k] : KW53.sido[l[0].sido] + " " + l[0].sgg }; });
      var mx = Math.max.apply(null, G.map(function (x) { return x.l.length; }).concat([1]));
      G.sort(function (a, b) { return b.l.length - a.l.length; }).forEach(function (x, i) {
        var n = x.l.length, r = (mode === "sido" ? 15 : 10) + (mode === "sido" ? 38 : 26) * Math.sqrt(n / mx), c = mix(x.l), d = document.createElement("div");
        d.className = "bub" + (r < 23 ? " sm" : ""); d.style.width = d.style.height = (r * 2) + "px"; d.style.background = pie(c, n);
        var lab = '<span class="t"><b>' + esc(x.nm) + "</b><small>" + fmt(n) + "곳</small></span>";
        d.innerHTML = lab;
        d.title = x.full + " · 공장 " + n + "곳 (" + SZK.filter(function (k) { return c[k]; }).map(function (k) { return SZ[k].n + " " + c[k]; }).join(", ") + ")";
        d.onclick = function () { area(x, mode); };
        var o = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(x.lat, x.lng), content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 100 - Math.min(i, 99) }); o.setMap(map); ov.push(o);
      });
      side(L.filter(function (f) { return bd.contain(new kakao.maps.LatLng(f.lat, f.lng)); }));
    }
  }
  function side(L) {
    $("lN").textContent = fmt(L.length) + "곳 · " + (PX ? "시가총액 큰 기업 순" : "대기업·중견기업·중소기업 순");
    var A = L.slice().sort(function (a, b) { return b.cap - a.cap || (a.ad < b.ad ? -1 : 1); }).slice(0, 80);
    $("lst").innerHTML = A.length ? "<table><tr><th class=\"l\">기업 · 공장 소재지</th><th>규모</th></tr>" + A.map(function (f, i) { return '<tr><td class="l"><a data-i="' + i + '">' + esc(f.name) + '</a><br><small style="color:#5d6778">' + esc(KW53.sido[f.sido] + " " + (f.sgg1 || "")) + (f.dj ? " · " + esc(f.dj) : "") + '</small></td><td><span class="zt" style="background:' + SZ[f.z].c + '">' + SZ[f.z].n.replace("규모 ", "") + "</span></td></tr>"; }).join("") + "</table>" : '<p class="stat">화면 안에 공장이 없습니다.</p>';
    Array.prototype.forEach.call($("lst").querySelectorAll("a[data-i]"), function (a) { a.onclick = function () { var f = A[+a.getAttribute("data-i")]; map.setLevel(Math.min(map.getLevel(), 5)); map.panTo(new kakao.maps.LatLng(f.lat, f.lng)); pickF(f); }; });
  }
  function lines(f) {
    LN.forEach(function (l) { l.setMap(null); }); LN = [];
    var p = (H.p || {})[f.code]; if (!p) return;
    var hq = new kakao.maps.LatLng(p[0], p[1]);
    F.filter(function (x) { return x.code === f.code; }).forEach(function (x) {
      var l = new kakao.maps.Polyline({ path: [hq, new kakao.maps.LatLng(x.lat, x.lng)], strokeWeight: 2, strokeColor: "#172033", strokeOpacity: 0.7, strokeStyle: "shortdash" }); l.setMap(map); LN.push(l);
    });
    var d = document.createElement("div"); d.className = "hq"; d.textContent = "본사"; var c = new kakao.maps.CustomOverlay({ position: hq, content: d, yAnchor: 1.15, zIndex: 9 }); c.setMap(map); LN.push(c);
  }
  function pickF(f) {
    lines(f);
    var mine = F.filter(function (x) { return x.code === f.code; });
    $("info").innerHTML = '<div class="nm">' + esc(f.name) + ' <small style="font-size:0.8125rem;color:#5d6778">' + f.code + " · " + (f.m === "0" ? "코스피" : "코스닥") + "</small></div>" +
      [["기업 규모", '<span class="zt" style="background:' + SZ[f.z].c + '">' + SZ[f.z].n + "</span>"], ["공장 소재지", esc(shortAd(f.ad))], ["산업단지", esc(f.dj || "개별입지")], ["생산품", esc(f.pr || "-")], ["확인 근거", WHY[f.why] || "-"], ["본사", esc((KW53.sido[f.hs] || "") + " " + f.hg)], ["업종", SHORT[f.ind2] || "-"], ["시가총액", eok(f.cap) + " 원"], ["이 회사 등록공장", mine.length + "곳 (점선: 본사와 연결)"]].map(function (r) { return '<div class="r"><span>' + r[0] + '</span><span style="text-align:right">' + r[1] + "</span></div>"; }).join("") +
      '<div class="go"><a class="p" href="stock-lookup.html?code=' + f.code + '">종목 정보</a><a href="hq-map.html">본사 위치 지도</a><a href="' + dartUrl(f.code) + '" target="_blank" rel="noopener">DART 공시 ↗</a></div>';
  }
  function area(x, mode) {
    var c = mix(x.l), n = x.l.length, by = {};
    x.l.forEach(function (f) { var o = by[f.code] = by[f.code] || { f: f, n: 0 }; o.n++; });
    var top = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n || b.f.cap - a.f.cap; }).slice(0, 8);
    $("info").innerHTML = '<div class="nm">' + esc(x.full) + "</div>" + '<div class="r"><span>공장</span><span>' + fmt(n) + "곳 (" + firms(x.l) + "개사)</span></div>" +
      SZK.filter(function (k) { return c[k]; }).map(function (k) { return '<div class="r"><span><i class="sw" style="background:' + SZ[k].c + '"></i>' + SZ[k].n + "</span><span>" + c[k] + "곳 · " + fmt(c[k] / n * 100, 1) + "%</span></div>"; }).join("") +
      '<div class="r" style="display:block"><span>공장이 많은 기업</span><div style="margin-top:4px;line-height:1.7">' + top.map(function (o) { return '<b style="color:' + SZ[o.f.z].c + '">' + esc(o.f.name) + "</b> " + o.n; }).join(" · ") + "</div></div>" +
      '<div class="go"><a class="p" href="#" id="zIn">확대해서 보기</a><a href="#" id="rIn">이 지역으로 범위 좁히기</a></div>';
    $("zIn").onclick = function (e) { e.preventDefault(); map.setLevel(mode === "sido" ? 9 : 7); map.panTo(new kakao.maps.LatLng(x.lat, x.lng)); };
    $("rIn").onclick = function (e) { e.preventDefault(); var sd = x.l[0].sido; if (mode === "sido") RegionFilter.set({ sido: sd }); else RegionFilter.set({ sido: sd, sgg: x.l[0].sgg }); };
  }
  function grpAll(L, mode) {
    var g = {};
    L.forEach(function (o) { var k = mode === "sido" ? o.sido : o.sido + "|" + o.sgg, x = g[k] = g[k] || { k: k, l: [], n: 0, corp: 0, cx: 0, lc: 0, la: 0, ln: 0 }; x.l.push(o); x.n += o.n; x.corp += o.corp; x.cx += o.cx; x.lc += o.lc; x.la += o.lat * o.n; x.ln += o.lng * o.n; });
    return Object.keys(g).map(function (k) { var x = g[k]; x.lat = x.la / x.n; x.lng = x.ln / x.n; x.nm = mode === "sido" ? KW53.sido[x.l[0].sido] : x.l[0].nm; x.full = mode === "sido" ? KW53.sido[x.l[0].sido] : KW53.sido[x.l[0].sido] + " " + x.l[0].nm; return x; });
  }
  function drawAll() {
    var L = aRows(), lv = map.getLevel(), bd = map.getBounds(), tot = L.reduce(function (s, o) { return s + o.n; }, 0);
    var mode = st.v === "sido" ? "sido" : st.v === "sgg" ? "sgg" : lv >= 11 && RegionFilter.level() === "all" ? "sido" : "sgg";
    $("mSub").textContent = RegionFilter.label(true) + " · 등록공장 " + fmt(tot) + "곳" + (fx.t || fx.q || fx.c ? " (" + cond().split(" · ").slice(1).join(" · ") + ")" : "") + " · " + (mode === "sido" ? "시도별" : "시군구별") + " 보기" + (P ? "" : " · 상세 자료 불러오는 중");
    var G = grpAll(L, mode), mx = Math.max.apply(null, G.map(function (x) { return x.n; }).concat([1]));
    G.sort(function (a, b) { return b.n - a.n; }).forEach(function (x, i) {
      var r = (mode === "sido" ? 16 : 9) + (mode === "sido" ? 40 : 30) * Math.sqrt(x.n / mx), d = document.createElement("div");
      d.className = "bub all" + (r < 23 ? " sm" : ""); d.style.width = d.style.height = (r * 2) + "px";
      d.innerHTML = '<span class="t"><b>' + esc(x.nm) + "</b><small>" + fmt(x.n) + "곳" + (x.lc ? " (" + fmt(x.lc) + ")" : "") + "</small></span>";
      d.title = x.full + " · 등록공장 " + fmt(x.n) + "곳 · 상장사 공장 " + fmt(x.lc) + "곳";
      d.onclick = function () { areaAll(x, mode); };
      var o = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(x.lat, x.lng), content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 300 - Math.min(i, 299) }); o.setMap(map); ov.push(o);
    });
    var V = grpAll(L.filter(function (o) { return bd.contain(new kakao.maps.LatLng(o.lat, o.lng)); }), "sgg").sort(function (a, b) { return b.n - a.n; });
    $("lN").textContent = V.length + "개 시군구 · 공장 많은 순";
    $("lst").innerHTML = V.length ? '<table><tr><th class="l">시군구</th><th>등록공장</th><th>상장사</th></tr>' + V.slice(0, 80).map(function (x, i) { return '<tr><td class="l"><a data-i="' + i + '">' + esc(x.full) + "</a></td><td>" + fmt(x.n) + "</td><td>" + (x.lc ? fmt(x.lc) : "-") + "</td></tr>"; }).join("") + "</table>" : '<p class="stat">화면 안에 시군구가 없습니다.</p>';
    Array.prototype.forEach.call($("lst").querySelectorAll("a[data-i]"), function (a) { a.onclick = function () { areaAll(V[+a.getAttribute("data-i")], "sgg"); }; });
  }
  function areaAll(x, mode) {
    var dj = {}, pr = {}; x.l.forEach(function (o) { o.dj.forEach(function (d) { dj[d[0]] = (dj[d[0]] || 0) + d[1]; }); o.pr.forEach(function (d) { pr[d[0]] = (pr[d[0]] || 0) + d[1]; }); });
    var top = function (m, n) { return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, n).map(function (k) { return esc(k) + " " + fmt(m[k]); }).join(" · ") || "-"; };
    $("info").innerHTML = '<div class="nm">' + esc(x.full) + "</div>" +
      [["등록공장", fmt(x.n) + "곳"], ["법인 공장", fmt(x.corp) + "곳 · " + fmt(x.corp / x.n * 100, 1) + "%"], ["산업단지 입주", fmt(x.cx) + "곳 · " + fmt(x.cx / x.n * 100, 1) + "%"], ["개별입지", fmt(x.n - x.cx) + "곳"], ["상장사 공장", fmt(x.lc) + "곳 · " + fmt(x.lc / x.n * 100, 1) + "%"]].map(function (r) { return '<div class="r"><span>' + r[0] + '</span><span style="text-align:right">' + r[1] + "</span></div>"; }).join("") +
      '<div class="r" style="display:block"><span>주요 산업단지' + (mode === "sido" ? "(시군구별 상위 합산)" : "") + '</span><div style="margin-top:4px;line-height:1.7">' + top(dj, 6) + "</div></div>" +
      '<div class="r" style="display:block"><span>많이 등록된 생산품</span><div style="margin-top:4px;line-height:1.7">' + top(pr, 6) + "</div></div>" +
      '<div class="go"><a class="p" href="#" id="zIn">확대해서 보기</a><a href="#" id="rIn">이 지역으로 범위 좁히기</a>' + (x.lc ? '<a href="#" id="lIn">상장사 공장 보기</a>' : "") + "</div>";
    $("zIn").onclick = function (e) { e.preventDefault(); map.setLevel(mode === "sido" ? 10 : 8); map.panTo(new kakao.maps.LatLng(x.lat, x.lng)); };
    $("rIn").onclick = function (e) { e.preventDefault(); var o = x.l[0]; if (mode === "sido") RegionFilter.set({ sido: o.sido }); else RegionFilter.set({ sido: o.sido, sgg: o.sgg }); };
    if ($("lIn")) $("lIn").onclick = function (e) { e.preventDefault(); var o = x.l[0]; if (mode === "sido") RegionFilter.set({ sido: o.sido }); else RegionFilter.set({ sido: o.sido, sgg: o.sgg }); setMode("list"); };
  }
  function tAllRows() {
    var g = {};
    aRows().forEach(function (o) {
      var k, nm;
      if (st.tu === "sgg" || RegionFilter.level() === "sido" || RegionFilter.level() === "sgg") { k = o.sido + "|" + o.sgg; nm = KW53.sido[o.sido] + " " + o.nm; }
      else { var c = RegionFilter.child(o); if (!c) return; k = c[0]; nm = c[1]; }
      var x = g[k] = g[k] || { k: k, nm: nm, n: 0, corp: 0, cx: 0, lc: 0, dj: {} }; x.n += o.n; x.corp += o.corp; x.cx += o.cx; x.lc += o.lc; o.dj.forEach(function (d) { x.dj[d[0]] = (x.dj[d[0]] || 0) + d[1]; });
    });
    return Object.keys(g).map(function (k) { var x = g[k]; x.top = Object.keys(x.dj).sort(function (a, b) { return x.dj[b] - x.dj[a]; }).slice(0, 3).map(function (d) { return d + " " + fmt(x.dj[d]); }).join(", "); return x; }).sort(function (a, b) { return b.n - a.n; });
  }
  function tableAll() {
    var T = tAllRows(), unit = st.tu === "sgg" || RegionFilter.level() === "sido" || RegionFilter.level() === "sgg" ? "시군구" : RegionFilter.childName();
    var tot = T.reduce(function (s, x) { ["n", "corp", "cx", "lc"].forEach(function (k) { s[k] += x[k]; }); return s; }, { n: 0, corp: 0, cx: 0, lc: 0 });
    $("tT").firstChild.nodeValue = RegionFilter.label(true) + " " + unit + "별 등록공장 ";
    $("tSub").textContent = cond().split(" · ").slice(1).join(" · ") + " · 행을 누르면 그 지역으로 좁혀집니다";
    var row = function (x, isTot) { return "<tr" + (isTot ? ' class="tot"' : ' data-k="' + esc(x.k) + '"') + '><td class="l">' + (isTot ? "합계" : "<a>" + esc(x.nm) + "</a>") + "</td><td><b>" + fmt(x.n) + "</b></td><td>" + fmt(x.corp) + "</td><td>" + fmt(x.corp / x.n * 100, 1) + "%</td><td>" + fmt(x.cx) + "</td><td>" + fmt(x.cx / x.n * 100, 1) + "%</td><td>" + fmt(x.n - x.cx) + "</td><td>" + (x.lc ? fmt(x.lc) : "-") + "</td><td>" + fmt(x.lc / x.n * 100, 2) + '%</td><td class="l nm">' + (isTot ? "" : esc(x.top)) + "</td></tr>"; };
    $("tBox").innerHTML = T.length ? '<table><tr><th class="l">' + unit + "</th><th>등록공장</th><th>법인</th><th>법인 비율</th><th>산업단지 입주</th><th>입주 비율</th><th>개별입지</th><th>상장사 공장</th><th>상장사 비중</th><th class=\"l\">주요 산업단지</th></tr>" + (tot.n ? row(tot, true) : "") + T.map(function (x) { return row(x); }).join("") + "</table>" : '<p class="stat">자료가 없습니다.</p>'; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    Array.prototype.forEach.call($("tBox").querySelectorAll("tr[data-k]"), function (tr) { tr.onclick = function () { var k = tr.getAttribute("data-k"); if (k.indexOf("|") > 0) { var a = k.split("|"); RegionFilter.set({ sido: a[0], sgg: a[1] }); } else RegionFilter.pick(k); window.scrollTo({ top: $("rf").getBoundingClientRect().top + window.scrollY - 70, behavior: "smooth" }); }; });
  }
  function tAllXlsx() {
    var T = tAllRows(), rows = [[RegionFilter.label(true) + " 지역별 등록공장 현황"], ["기준: " + (AM.base || "").replace(/-/g, ".") + " · 상장·비상장 전체"], [], ["지역", "등록공장", "법인", "법인 비율(%)", "산업단지 입주", "입주 비율(%)", "개별입지", "상장사 공장", "상장사 비중(%)", "주요 산업단지"]];
    T.forEach(function (x) { rows.push([x.nm, x.n, x.corp, Math.round(x.corp / x.n * 1000) / 10, x.cx, Math.round(x.cx / x.n * 1000) / 10, x.n - x.cx, x.lc, Math.round(x.lc / x.n * 10000) / 100, x.top]); });
    XLSX_LITE.download(fname("지역별_등록공장"), [{ name: "지역별 등록공장", head: 3, freeze: 4, widths: [22, 10, 9, 10, 11, 10, 9, 10, 11, 60], rows: rows }, { name: "출처·방법", head: 0, widths: [16, 120], rows: [["항목", "내용"], ["원자료", AM.src || ""], ["집계 방법", AM.method || ""], ["주소 미상", "공장주소로 시군구를 알 수 없는 " + fmt(AM.noaddr || 0) + "곳은 집계에서 뺌(전체 " + fmt(AM.n || 0) + "곳)"], ["상장사 공장", "이 사이트 상장사 공장 지도 기준(상장사 법인 명의 공장 가운데 사업보고서 등으로 확인한 공장)"], ["작성", "박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr): 비영리"]] }]);
  }

  /* 산업단지별 */
  function cxList() {
    if (MODE === "all") {
      if (!P) return [];
      return Object.keys(DC).map(function (d) { var D = P.D[d]; return { d: +d, nm: D.nm, t: D.t, sido: D.sido, sgg: D.sgg, snm: D.snm, lat: D.lat, lng: D.lng, n: DC[d].n, corp: DC[d].corp }; }).filter(function (x) { return RegionFilter.test(x); });
    }
    var g = {};
    pts().forEach(function (f) { if (!f.dj) return; var k = f.dj + "|" + f.sido + "|" + f.sgg, x = g[k] = g[k] || { nm: f.dj, t: f.t, sido: f.sido, sgg: f.sgg, snm: f.sido === "29" ? "세종" : f.sgg, la: 0, ln: 0, l: [] }; x.l.push(f); x.la += f.lat; x.ln += f.lng; });
    return Object.keys(g).map(function (k) { var x = g[k]; x.n = x.l.length; x.lat = x.la / x.n; x.lng = x.ln / x.n; return x; });
  }
  function lcOf(x) { var T = qT(); return F.filter(function (f) { return f.dj === x.nm && f.sido === x.sido && f.sgg === x.sgg && qOk(f.pr, T); }); }
  function drawCx() {
    if (MODE === "all" && !P) { $("mSub").textContent = "자료를 불러오는 중입니다…"; return; }
    var L = cxList().filter(function (x) { return x.lat; }), bd = map.getBounds(), lv = map.getLevel(), tot = L.reduce(function (s, x) { return s + x.n; }, 0);
    $("mSub").textContent = RegionFilter.label(true) + " · 산업단지 " + fmt(L.length) + "곳 · 입주 " + (MODE === "all" ? "등록공장 " : "상장사 공장 ") + fmt(tot) + "곳";
    var V = L.filter(function (x) { return bd.contain(new kakao.maps.LatLng(x.lat, x.lng)); }).sort(function (a, b) { return b.n - a.n; });
    var mx = Math.max.apply(null, L.map(function (x) { return x.n; }).concat([1])), lab = lv <= 9 ? 400 : lv <= 11 ? 60 : 25;
    V.slice(0, 600).forEach(function (x, i) {
      var r = 7 + 26 * Math.sqrt(x.n / mx), d = document.createElement("div");
      d.className = "bub cx" + (r < 23 ? " sm" : "") + (i >= lab ? " nl" : ""); d.style.width = d.style.height = (r * 2) + "px";
      d.style.background = MODE === "all" ? CXC[x.t] : pie(mix(x.l), x.n);
      d.innerHTML = '<span class="t"><b>' + esc(cxShort(x.nm)) + "</b><small>" + fmt(x.n) + "곳</small></span>";
      d.title = x.nm + " (" + TY[x.t] + ") · " + KW53.sido[x.sido] + " " + x.snm + " · " + fmt(x.n) + "곳";
      d.onclick = function () { areaCx(x); };
      var o = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(x.lat, x.lng), content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 700 - Math.min(i, 600) }); o.setMap(map); ov.push(o);
    });
    $("lN").textContent = fmt(V.length) + "개 단지 · 공장 많은 순";
    $("lst").innerHTML = V.length ? '<table><tr><th class="l">산업단지</th><th>공장</th></tr>' + V.slice(0, 80).map(function (x, i) { return '<tr><td class="l"><a data-i="' + i + '">' + esc(x.nm) + '</a><br><small style="color:#5d6778">' + esc(KW53.sido[x.sido] + " " + x.snm + " · " + TY[x.t]) + "</small></td><td>" + fmt(x.n) + "</td></tr>"; }).join("") + "</table>" : '<p class="stat">화면 안에 산업단지가 없습니다.</p>';
    Array.prototype.forEach.call($("lst").querySelectorAll("a[data-i]"), function (a) { a.onclick = function () { var x = V[+a.getAttribute("data-i")]; map.setLevel(Math.min(map.getLevel(), 7)); map.panTo(new kakao.maps.LatLng(x.lat, x.lng)); areaCx(x); }; });
  }
  var CXC = ["#8a94a6", "#1b3561", "#3d6aa8", "#2a8c7a", "#7a4fa0", "#b07a2a"];
  function areaCx(x) {
    var lc = lcOf(x), rows = [["입지 유형", TY[x.t]], ["소재지", esc(KW53.sido[x.sido] + " " + x.snm)]];
    if (MODE === "all") {
      var T = qT(), pr = {}; for (var i = 0; i < P.r.length; i++) { var r = P.r[i]; if (r[1] !== x.d || (fx.c && String(r[2]) !== fx.c) || !qOk(r[3], T)) continue; var k = String(r[3] || "").split(/[,\/]/)[0].replace(/\s+/g, ""); if (k) pr[k] = (pr[k] || 0) + 1; }
      rows.push(["등록공장", fmt(x.n) + "곳" + (x.n !== P.D[x.d].n0 ? " (조건 없이 " + fmt(P.D[x.d].n0) + "곳)" : "")], ["법인 공장", fmt(x.corp) + "곳 · " + fmt(x.corp / x.n * 100, 1) + "%"], ["상장사 공장", fmt(lc.length) + "곳"]);
      var tp = Object.keys(pr).sort(function (a, b) { return pr[b] - pr[a]; }).slice(0, 8).map(function (k) { return esc(k) + " " + fmt(pr[k]); }).join(" · ");
    } else rows.push(["상장사 공장", fmt(x.n) + "곳 (" + firms(x.l) + "개사)"]);
    var by = {}; lc.forEach(function (f) { var o = by[f.code] = by[f.code] || { f: f, n: 0 }; o.n++; });
    var co = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.f.cap - a.f.cap; }).slice(0, 10).map(function (o) { return '<b style="color:' + SZ[o.f.z].c + '">' + esc(o.f.name) + "</b>" + (o.n > 1 ? " " + o.n : ""); }).join(" · ");
    $("info").innerHTML = '<div class="nm">' + esc(x.nm) + "</div>" + rows.map(function (r) { return '<div class="r"><span>' + r[0] + '</span><span style="text-align:right">' + r[1] + "</span></div>"; }).join("") +
      (tp ? '<div class="r" style="display:block"><span>많이 등록된 생산품</span><div style="margin-top:4px;line-height:1.7">' + tp + "</div></div>" : "") +
      (co ? '<div class="r" style="display:block"><span>입주 상장사</span><div style="margin-top:4px;line-height:1.7">' + co + "</div></div>" : "") +
      '<div class="go"><a class="p" href="#" id="zIn">확대해서 보기</a><a href="#" id="rIn">이 시군구로 좁히기</a></div>';
    $("zIn").onclick = function (e) { e.preventDefault(); map.setLevel(5); map.panTo(new kakao.maps.LatLng(x.lat, x.lng)); };
    $("rIn").onclick = function (e) { e.preventDefault(); RegionFilter.set({ sido: x.sido, sgg: x.sgg }); };
  }
  function cxRows() { return cxList().sort(function (a, b) { return b.n - a.n; }); }
  function tableCx() {
    var T = cxRows(), la = MODE === "all";
    $("tT").firstChild.nodeValue = RegionFilter.label(true) + " 산업단지별 " + (la ? "등록공장 " : "상장사 공장 ");
    $("tSub").textContent = fmt(T.length) + "개 단지 · 이름을 누르면 지도에서 보여 줍니다";
    $("tBox").innerHTML = T.length ? '<table><tr><th class="l">산업단지</th><th class="l">유형</th><th class="l">시군구</th><th>' + (la ? "등록공장" : "상장사 공장") + "</th>" + (la ? "<th>법인</th><th>법인 비율</th><th>상장사 공장</th>" : "<th>기업 수</th>") + '<th class="l">' + (la ? "입주 상장사" : "기업") + "</th></tr>" +
      T.slice(0, 1500).map(function (x, i) { var lc = la ? lcOf(x) : x.l, nm = {}; lc.forEach(function (f) { nm[f.name] = (nm[f.name] || 0) + 1; }); var co = Object.keys(nm).slice(0, 5).join(", ");
        return '<tr data-i="' + i + '"><td class="l"><a>' + esc(x.nm) + '</a></td><td class="l">' + TY[x.t] + '</td><td class="l">' + esc(KW53.sido[x.sido] + " " + x.snm) + "</td><td><b>" + fmt(x.n) + "</b></td>" + (la ? "<td>" + fmt(x.corp) + "</td><td>" + fmt(x.corp / x.n * 100, 1) + "%</td><td>" + (lc.length ? fmt(lc.length) : "-") + "</td>" : "<td>" + firms(x.l) + "</td>") + '<td class="l nm">' + esc(co) + "</td></tr>"; }).join("") + "</table>" : '<p class="stat">조건에 맞는 산업단지가 없습니다.</p>';
    Array.prototype.forEach.call($("tBox").querySelectorAll("tr[data-i]"), function (tr) { tr.onclick = function () { var x = T[+tr.getAttribute("data-i")]; if (!x.lat) return; map.setLevel(7); map.setCenter(new kakao.maps.LatLng(x.lat, x.lng)); areaCx(x); window.scrollTo({ top: $("mapCard").getBoundingClientRect().top + window.scrollY - 70, behavior: "smooth" }); }; });
  }
  function cxXlsx() {
    var T = cxRows(), la = MODE === "all", rows = [[RegionFilter.label(true) + " 산업단지별 " + (la ? "등록공장" : "상장사 공장")], ["조건: " + cond()], [], la ? ["산업단지", "입지 유형", "시도", "시군구", "등록공장", "법인", "법인 비율(%)", "상장사 공장", "입주 상장사"] : ["산업단지", "입지 유형", "시도", "시군구", "상장사 공장", "기업 수", "기업"]];
    T.forEach(function (x) { var lc = la ? lcOf(x) : x.l, nm = {}; lc.forEach(function (f) { nm[f.name] = 1; }); rows.push(la ? [x.nm, TY[x.t], KW53.sido[x.sido], x.snm, x.n, x.corp, Math.round(x.corp / x.n * 1000) / 10, lc.length, Object.keys(nm).join(", ")] : [x.nm, TY[x.t], KW53.sido[x.sido], x.snm, x.n, firms(x.l), Object.keys(nm).join(", ")]); });
    XLSX_LITE.download(fname("산업단지별"), [{ name: "산업단지별", head: 3, freeze: 4, widths: [30, 16, 8, 12, 10, 9, 10, 10, 60], rows: rows }, la ? allSrc() : srcSheet()]);
  }
  /* 전체 등록공장 공장 목록(시도·시군구를 고른 때) */
  var aLim = 300;
  function aList(cb) {
    var lvl = RegionFilter.level(), stt = RegionFilter.state();
    if (!P || (lvl !== "sido" && lvl !== "sgg")) return cb(null);
    var sdn = KW53.sido[stt.sido], full = Object.keys(SDN).filter(function (k) { return SDN[k] === stt.sido; })[0];
    var go = function () { var D = DET[stt.sido], o = PO[full], T = qT(), out = []; if (!o) return cb([]);
      for (var i = o.s; i < o.e; i++) { var r = P.r[i]; if (!pOk(r, T)) continue; var gg = P.g[r[0]], sgo = SG[gg[0] + " " + gg[1]]; if (!sgo || !RegionFilter.test(sgo)) continue; var dd = D[i - o.s] || ["", ""]; out.push({ nm: dd[0], ad: dd[1], dj: r[1] >= 0 ? P.d[r[1]][0] : "", t: r[1] >= 0 ? P.d[r[1]][2] : 0, pr: r[3], corp: r[2], sg: sgo.nm }); }
      cb(out); };
    if (DET[stt.sido]) go(); else { $("fSub").textContent = (sdn || "") + " 공장 목록을 불러오는 중…"; J("data/market/fac_all/" + stt.sido + ".json.gz").then(function (d) { DET[stt.sido] = d.r; go(); }).catch(function () { cb([]); }); }
  }
  function flistAll() {
    $("fT").firstChild.nodeValue = RegionFilter.label(true) + " 등록공장 목록 ";
    aList(function (L) {
      if (!L) { $("fSub").textContent = ""; $("fBox").innerHTML = '<p class="stat" style="padding:10px 4px">위쪽 지역 범위에서 시도나 시군구를 고르면 그 지역 등록공장 목록(회사명·산업단지·생산품·주소)이 나옵니다. 개인사업자는 회사명을 싣지 않고 주소도 도로·읍면동까지만 보입니다.</p>'; return; }
      $("fSub").textContent = fmt(L.length) + "곳";
      $("fBox").innerHTML = '<table><tr><th class="l">회사명</th><th class="l">시군구</th><th class="l">입지 유형</th><th class="l">산업단지</th><th class="l">생산품</th><th class="l">공장주소</th></tr>' + L.slice(0, aLim).map(function (x) { return '<tr><td class="l">' + (x.corp ? "<b>" + esc(x.nm) + "</b>" : '<span style="color:#8a94a6">개인사업자</span>') + '</td><td class="l">' + esc(x.sg) + '</td><td class="l">' + TY[x.t] + '</td><td class="l">' + esc(x.dj) + '</td><td class="l w">' + esc(x.pr) + '</td><td class="l w">' + esc(x.ad) + "</td></tr>"; }).join("") + "</table>" +
        (L.length > aLim ? '<p class="stat" style="text-align:center;margin:8px 0"><a href="#" id="aMore">' + fmt(L.length - aLim) + "곳 더 보기</a> · 전체는 엑셀로 받을 수 있습니다</p>" : "");
      var mo = $("aMore"); if (mo) mo.onclick = function (e) { e.preventDefault(); aLim += 1000; flistAll(); };
    });
  }
  function aXlsx() {
    aList(function (L) {
      if (!L) { alert("시도나 시군구를 먼저 고르십시오."); return; }
      var rows = [[RegionFilter.label(true) + " 등록공장 목록"], ["조건: " + cond()], [], ["회사명", "시군구", "입지 유형", "산업단지", "생산품", "공장주소"]];
      L.forEach(function (x) { rows.push([x.corp ? x.nm : "개인사업자", x.sg, TY[x.t], x.dj, x.pr, x.ad]); });
      XLSX_LITE.download(fname("등록공장목록"), [{ name: "등록공장 목록", head: 3, freeze: 4, widths: [24, 12, 14, 26, 34, 50], rows: rows }, allSrc()]);
    });
  }
  function allSrc() { return { name: "출처·방법", head: 0, widths: [16, 120], rows: [["항목", "내용"], ["원자료", AM.src || ""], ["집계 방법", AM.method || ""], ["입지 유형", "단지명으로 구분: 국가산업단지·일반산업단지(지방산업단지 포함)·농공단지·도시첨단산업단지·기타 단지(연구개발특구·자유무역지역·외국인투자지역 등), 단지명이 없으면 개별입지"], ["개인사업자", "회사명은 싣지 않고 주소는 도로·읍면동까지만 표시"], ["상장사 공장", "이 사이트 상장사 공장 지도 기준(상장사 법인 명의 공장 가운데 사업보고서 등으로 확인한 공장)"], ["작성", "박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr): 비영리"]] }; }
  function legend() {
    if (st.v === "cx" && MODE === "all") { $("lg").innerHTML = [1, 2, 3, 4, 5].map(function (t) { return '<span><i class="sw" style="background:' + CXC[t] + '"></i>' + TY[t] + "</span>"; }).join("") + '<span style="margin-left:10px">원 크기 = 공장 수 · 작은 단지는 원에 마우스를 올리면 이름이 보입니다</span>'; return; }
    if (MODE === "all") { $("lg").innerHTML = '<span><i class="sw" style="background:#1b3561"></i>등록공장(상장·비상장 전체)</span><span style="margin-left:10px">원 크기 = 공장 수 · 괄호 = 그중 상장사 공장</span>'; return; }
    $("lg").innerHTML = SZK.map(function (k) { return '<span><i class="sw" style="background:' + SZ[k].c + '"></i>' + SZ[k].n + "</span>"; }).join("") + '<span style="margin-left:10px">원 크기 = 공장 수, 원 안의 색 = 기업 규모 구성</span>' + (function () { var a = {}, k = {}; F.forEach(function (f) { a[f.code] = 1; if (f.z !== "U") k[f.code] = 1; }); var n = Object.keys(a).length, m = Object.keys(k).length; return m < n ? '<span style="margin-left:10px;color:#5d6778">규모 미확인 ' + fmt(n - m) + "개사는 아직 사업보고서가 없는 회사(신규 상장 등)입니다</span>" : ""; })(); // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
  }

  /* 지역별 표: 지금 범위의 다음 단계(전국→권역, 권역→시도, 시도→시군구) 또는 시군구 */
  function tRows() {
    var L = base().filter(function (f) { return RegionFilter.test(f); }), g = {};
    L.forEach(function (f) {
      var k, nm;
      if (st.tu === "sgg" || RegionFilter.level() === "sido" || RegionFilter.level() === "sgg") { k = f.sido + "|" + f.sgg; nm = KW53.sido[f.sido] + " " + (f.sido === "29" ? "세종" : f.sgg); }
      else { var c = RegionFilter.child(f); if (!c) return; k = c[0]; nm = c[1]; }
      var o = g[k] = g[k] || { k: k, nm: nm, l: [] }; o.l.push(f);
    });
    return Object.keys(g).map(function (k) { var o = g[k]; o.c = mix(o.l); o.n = o.l.length; o.fm = firms(o.l); return o; }).sort(function (a, b) { return b.n - a.n || (a.nm < b.nm ? -1 : 1); });
  }
  function topNames(l, n) { var by = {}; l.forEach(function (f) { var o = by[f.code] = by[f.code] || { nm: f.name, n: 0, cap: f.cap }; o.n++; }); return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n || b.cap - a.cap; }).slice(0, n); }
  function table() {
    if (st.tu === "cx") return tableCx();
    if (MODE === "all") return tableAll();
    var T = tRows(), tot = T.reduce(function (s, o) { SZK.forEach(function (k) { s.c[k] += o.c[k]; }); s.n += o.n; s.l = s.l.concat(o.l); return s; }, { c: { L: 0, M: 0, S: 0, U: 0 }, n: 0, l: [] });
    var unit = st.tu === "sgg" || RegionFilter.level() === "sido" || RegionFilter.level() === "sgg" ? "시군구" : RegionFilter.childName();
    $("tT").firstChild.nodeValue = RegionFilter.label(true) + " " + unit + "별 공장 ";
    $("tSub").textContent = (st.z === "all" ? "" : SZ[st.z].n + "만 · ") + (st.ind ? (SHORT[st.ind] || st.ind) + " · " : "") + (st.m === "all" ? "" : (st.m === "0" ? "코스피" : "코스닥") + " · ") + "행을 누르면 그 지역으로 좁혀집니다";
    var zs = st.z === "all" ? SZK : [st.z];
    var head = '<tr><th class="l">' + unit + "</th><th>공장</th>" + zs.map(function (k) { return '<th><i class="sw" style="background:' + SZ[k].c + '"></i>' + SZ[k].n + "</th>"; }).join("") + (st.z === "all" ? '<th>대기업 비중</th>' : "") + '<th>기업 수</th><th class="l">공장이 많은 기업</th></tr>';
    var row = function (o, isTot) {
      var n = st.z === "all" ? o.n : o.c[st.z]; if (!n && !isTot) return "";
      return "<tr" + (isTot ? ' class="tot"' : ' data-k="' + esc(o.k) + '"') + '><td class="l">' + (isTot ? "합계" : "<a>" + esc(o.nm) + "</a>") + "</td><td><b>" + fmt(n) + "</b></td>" + zs.map(function (k) { return "<td>" + (o.c[k] ? fmt(o.c[k]) : "-") + "</td>"; }).join("") + (st.z === "all" ? "<td>" + (o.n ? fmt(o.c.L / o.n * 100, 1) + "%" : "-") + "</td>" : "") + "<td>" + fmt(isTot ? firms(o.l) : o.fm) + '</td><td class="l nm">' + (isTot ? "" : topNames(st.z === "all" ? o.l : o.l.filter(function (f) { return f.z === st.z; }), 4).map(function (x) { return esc(x.nm) + " " + x.n; }).join(", ")) + "</td></tr>";
    };
    $("tBox").innerHTML = T.length ? "<table>" + head + row(tot, true) + T.map(function (o) { return row(o); }).join("") + "</table>" : '<p class="stat">조건에 맞는 공장이 없습니다.</p>';
    Array.prototype.forEach.call($("tBox").querySelectorAll("tr[data-k]"), function (tr) { tr.onclick = function () { var k = tr.getAttribute("data-k"); if (k.indexOf("|") > 0) { var a = k.split("|"); RegionFilter.set({ sido: a[0], sgg: a[1] }); } else RegionFilter.pick(k); window.scrollTo({ top: $("rf").getBoundingClientRect().top + window.scrollY - 70, behavior: "smooth" }); }; });
  }
  /* 공장 목록 */
  var FCOL = [["name", "기업", "l"], ["z", "규모", ""], ["m", "시장", ""], ["ind2", "업종", "l"], ["sido", "공장 소재 시군구", "l"], ["dj", "산업단지", "l"], ["pr", "생산품", "l"], ["ad", "공장주소", "l"], ["cap", "시가총액", ""]];
  function fRows() {
    var L = pts(), k = lsSort.k, d = lsSort.d, zr = { L: 0, M: 1, S: 2, U: 3 };
    return L.slice().sort(function (a, b) {
      var x = k === "z" ? zr[a.z] : k === "sido" ? KW53.sido[a.sido] + a.sgg1 : k === "ind2" ? (SHORT[a.ind2] || "") : a[k], y = k === "z" ? zr[b.z] : k === "sido" ? KW53.sido[b.sido] + b.sgg1 : k === "ind2" ? (SHORT[b.ind2] || "") : b[k];
      return (x < y ? -1 : x > y ? 1 : 0) * d || b.cap - a.cap || (a.ad < b.ad ? -1 : 1);
    });
  }
  var fLim = 300;
  function flist() {
    if (MODE === "all") return flistAll();
    var L = fRows();
    $("fT").firstChild.nodeValue = RegionFilter.label(true) + " 공장 목록 ";
    $("fSub").textContent = fmt(L.length) + "곳 · " + fmt(firms(L)) + "개사 · 머리글을 누르면 정렬";
    $("fBox").innerHTML = "<table><tr>" + FCOL.map(function (c) { return '<th class="' + c[2] + '" data-s="' + c[0] + '">' + c[1] + (lsSort.k === c[0] ? (lsSort.d > 0 ? " ▲" : " ▼") : "") + "</th>"; }).join("") + "</tr>" +
      L.slice(0, fLim).map(function (f) { return '<tr><td class="l"><a href="stock-lookup.html?code=' + f.code + '">' + esc(f.name) + '</a></td><td><span class="zt" style="background:' + SZ[f.z].c + '">' + SZ[f.z].n.replace("규모 ", "") + "</span></td><td>" + (f.m === "0" ? "코스피" : "코스닥") + '</td><td class="l">' + esc(SHORT[f.ind2] || "") + '</td><td class="l">' + esc(KW53.sido[f.sido] + " " + (f.sgg1 || "")) + '</td><td class="l">' + esc(f.dj || "") + '</td><td class="l w">' + esc(f.pr || "") + '</td><td class="l w">' + esc(f.ad) + "</td><td>" + eok(f.cap) + "</td></tr>"; }).join("") + "</table>" +
      (L.length > fLim ? '<p class="stat" style="text-align:center;margin:8px 0"><a href="#" id="fMore">' + fmt(L.length - fLim) + "곳 더 보기</a> · 전체는 엑셀로 받을 수 있습니다</p>" : "");
    Array.prototype.forEach.call($("fBox").querySelectorAll("th[data-s]"), function (th) { th.onclick = function () { var k = th.getAttribute("data-s"); lsSort = { k: k, d: lsSort.k === k ? -lsSort.d : (k === "cap" ? -1 : 1) }; flist(); }; });
    var mo = $("fMore"); if (mo) mo.onclick = function (e) { e.preventDefault(); fLim += 500; flist(); };
  }

  function cond() {
    var a = [RegionFilter.label(true), fx.t ? (fx.t === "cx" ? "산업단지 입주 전체" : TY[+fx.t]) : "입지 전체"];
    if (fx.q) a.push("생산품 '" + fx.q + "'");
    if (MODE === "all") a.push(fx.c === "1" ? "법인" : fx.c === "0" ? "개인사업자" : "법인·개인 전체");
    else { a.push(st.z === "all" ? "기업 규모 전체" : SZ[st.z].n, st.m === "all" ? "시장 전체" : (st.m === "0" ? "코스피" : "코스닥"), st.ind ? SHORT[st.ind] || st.ind : "업종 전체"); if (fx.h) a.push(fx.h === "in" ? "본사와 같은 시도" : "본사가 다른 시도"); }
    return a.join(" · ");
  }
  function fname(t) { return (RegionFilter.label(false) + "_" + t + "_" + (FM.base || "").replace(/-/g, "") + ".xlsx").replace(/[ ›·\/]+/g, "_"); }
  function srcSheet() {
    return { name: "출처·방법", head: 0, widths: [16, 120], rows: [["항목", "내용"], ["공장", "한국산업단지공단 「전국등록공장현황」(공공데이터포털, " + (FM.base || "") + " 기준) 공장주소·산업단지·생산품"], ["공장 선정", FM.method || ""], ["기업 규모", (ZM.meta && ZM.meta.method) || "사업보고서 회사의 개요 기준"], ["좌표", "카카오 지도 주소 검색"], ["종목", PX ? "금융위원회 「주식시세정보」(원자료 한국거래소) " + (S.meta && S.meta.date ? dt(S.meta.date) : "") + " 종가 기준 시가총액(관리자 전용), 업종: 금융감독원 전자공시 기업개황" : "상장 종목 목록(종목코드·이름·시장), 업종·본사: 금융감독원 전자공시 기업개황"], ["한계", "상장사 법인 명의로 등록된 공장만 포함(자회사·협력사 명의 공장, 연구소·지사 제외). 등록공장은 공장등록 대상(제조시설 500㎡ 이상 등)만 포함"], ["작성", "박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr): 비영리, 투자 권유 아님"]] };
  }
  function tXlsx() {
    if (st.tu === "cx") return cxXlsx();
    if (MODE === "all") return tAllXlsx();
    var T = tRows(), zs = SZK, rows = [[RegionFilter.label(true) + " 지역별 상장사 공장 현황"], ["조건: " + cond()], [], ["지역", "공장", "대기업", "중견기업", "중소기업", "규모 미확인", "대기업 비중(%)", "기업 수", "공장이 많은 기업"]];
    T.forEach(function (o) { var l = st.z === "all" ? o.l : o.l.filter(function (f) { return f.z === st.z; }); if (!l.length) return; var c = mix(l); rows.push([o.nm, l.length].concat(zs.map(function (k) { return c[k]; })).concat([Math.round(c.L / l.length * 1000) / 10, firms(l), topNames(l, 5).map(function (x) { return x.nm + " " + x.n; }).join(", ")])); });
    XLSX_LITE.download(fname("지역별_공장"), [{ name: "지역별 공장", head: 3, freeze: 4, widths: [22, 8, 8, 9, 9, 10, 12, 8, 60], rows: rows }, srcSheet()]);
  }
  function fXlsx() {
    if (MODE === "all") return aXlsx();
    var L = fRows(), rows = [[RegionFilter.label(true) + " 상장사 공장 목록"], ["조건: " + cond()], [], ["종목코드", "기업", "기업 규모", "시장", "업종", "공장 시도", "공장 시군구", "산업단지", "생산품", "공장주소", "확인 근거", "본사 시도", "본사 시군구", "시가총액(억 원)", "위도", "경도"]];
    L.forEach(function (f) { rows.push([f.code, f.name, SZ[f.z].n, f.m === "0" ? "코스피" : "코스닥", SHORT[f.ind2] || "", KW53.sido[f.sido], f.sgg1 || "", f.dj || "", f.pr || "", f.ad, WHY[f.why] || "", KW53.sido[f.hs] || "", f.hg, f.cap, f.lat, f.lng]); });
    XLSX_LITE.download(fname("공장목록"), [{ name: "공장 목록", head: 3, freeze: 4, widths: [9, 18, 10, 8, 14, 8, 14, 22, 34, 44, 20, 8, 12, 12, 10, 10], rows: rows }, srcSheet()]);
  }
  function foot() {
    if (MODE === "all") { $("foot").innerHTML = "등록공장: " + esc(AM.src || "") + ". " + esc(AM.method || "") + ". 공장주소로 시군구를 알 수 없는 " + fmt(AM.noaddr || 0) + "곳은 뺐습니다(전체 " + fmt(AM.n || 0) + "곳). 시군구 원의 위치는 시군구 대표 위치(카카오 지도)이며, 등록공장은 공장등록 대상(제조시설 500㎡ 이상 등)만 포함합니다."; return; }
    var zn = ZM.meta && ZM.meta.n ? ZM.meta.n : 0;
    $("foot").innerHTML = "공장: 한국산업단지공단 「전국등록공장현황」(" + (FM.base || "").replace(/-/g, ".") + " 기준) 공장주소·산업단지·생산품. 상장사 법인명과 등록공장 회사명이 같은 공장 가운데 그 회사 사업보고서(회사의 개요·사업의 내용)에 공장 소재 시군구가 나오거나 공장 도로명이 나오는 공장, 본사와 같은 시군구에 있는 공장, 대구·경북에서 생산품과 회사 사업 내용을 하나씩 대조해 채택한 공장만 넣었습니다(같은 이름의 다른 회사, 생산품이 '임대'뿐인 공장 제외). " +
      "기업 규모: " + ((ZM.meta && ZM.meta.method) || "금융감독원 전자공시 사업보고서 「회사의 개요」의 중소기업·중견기업 해당 여부") +  + ". 좌표: 카카오 지도 주소 검색. 지도: 카카오맵. 자회사·협력사 명의 공장과 연구소·지사는 포함하지 않습니다. 투자 권유가 아닌 학습·연구용 정보입니다.";
  }
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (map) map.relayout(); }, 150); });
})();
