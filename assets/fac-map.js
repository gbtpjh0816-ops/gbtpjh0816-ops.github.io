/* 상장사 공장 지도(카카오맵)
 * 공장: data/market/fac.json(한국산업단지공단 전국등록공장현황 + 사업보고서 검증), 기업 규모: data/market/firm_size.json(사업보고서 회사의 개요),
 * 종목: data/market/stocks.json, 본사 좌표: data/market/hq.json */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SHORT = { "10": "식료품", "11": "음료", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var SZ = { L: { n: "대기업", c: "#1b3561" }, M: { n: "중견기업", c: "#2a8c7a" }, S: { n: "중소기업", c: "#e0942a" }, U: { n: "규모 미확인", c: "#a3abb8" } }, SZK = ["L", "M", "S", "U"];
  var SDN = { "서울특별시": "11", "부산광역시": "21", "대구광역시": "22", "인천광역시": "23", "광주광역시": "24", "대전광역시": "25", "울산광역시": "26", "세종특별자치시": "29", "경기도": "31", "강원특별자치도": "32", "충청북도": "33", "충청남도": "34", "전북특별자치도": "35", "전라남도": "36", "경상북도": "37", "경상남도": "38", "제주특별자치도": "39" };
  var WHY = { 1: "사업보고서에 소재지 기재", 2: "본사와 같은 시군구", 3: "생산품·사업 내용 대조" };
  var S, H, FM = {}, ZM = {}, F = [], BY = {}, map, ov = [], LN = [], st = { z: "all", m: "all", ind: "", v: "auto", tu: "next" }, lsSort = { k: "cap", d: -1 };

  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 ? "-" : "") + s.join("."); }
  function eok(v) { if (v === null || !isFinite(v)) return "-"; return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function J(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function dartUrl(c) { return "https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm=" + c; }
  function sgg0(sd, s) { return sd === "29" ? "" : String(s || "").replace(/^(.+?[시군])(.+[구])$/, "$1"); }
  function shortAd(a) { return String(a || "").replace(/^(\S+(특별시|광역시|특별자치시|특별자치도|도)) /, function (m, x) { return (KW53.sido[SDN[x]] || x) + " "; }); }
  function xlBtn(host, fn) { var b = document.createElement("button"); b.type = "button"; b.className = "xl"; b.innerHTML = "<b>X</b>엑셀"; b.title = "엑셀 파일로 내려받기"; b.style.marginLeft = "auto"; b.onclick = fn; $(host).appendChild(b); }

  Promise.all([J("data/market/fac.json"), J("data/market/stocks.json"), J("data/market/hq.json").catch(function () { return { p: {} }; }), J("data/market/firm_size.json").catch(function () { return { s: {}, meta: {} }; }), window.KAKAO_SDK]).then(function (a) {
    FM = a[0].meta || {}; S = a[1]; H = a[2]; ZM = a[3] || { s: {}, meta: {} };
    var C = function (n) { return S.cols.indexOf(n); };
    S.rows.forEach(function (r) { BY[r[C("종목코드")]] = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), cap: r[C("시가총액(억 원)")] || 0, sido: String(r[C("본사 시도 코드")] || ""), sgg: r[C("본사 시군구")] || "", ind2: String(r[C("업종 코드(한국표준산업분류)")] || "").slice(0, 2) }; });
    (a[0].f || []).forEach(function (f) {
      var o = BY[f[0]]; if (!o) return; var sd = SDN[f[3]] || "";
      F.push({ code: o.code, name: o.name, m: o.m, cap: o.cap, ind2: o.ind2, z: (ZM.s || {})[o.code] || "U", lat: f[1], lng: f[2], sido: sd, sgg: sgg0(sd, f[4]), sgg1: f[4], dj: f[5], pr: f[6], ad: f[7], why: f[8], hs: o.sido, hg: o.sgg });
    });
    var ic = {}; F.forEach(function (f) { if (f.ind2) ic[f.ind2] = (ic[f.ind2] || 0) + 1; });
    $("ind").innerHTML = '<option value="">전체 업종</option>' + Object.keys(ic).sort(function (x, y) { return ic[y] - ic[x]; }).map(function (k) { return '<option value="' + k + '">' + (SHORT[k] || k) + " (" + ic[k] + ")</option>"; }).join("");
    $("ind").onchange = function () { st.ind = this.value; all(true); };
    hallAsof("공장 " + fmt(F.length) + "곳 · 상장기업 " + fmt(Object.keys(F.reduce(function (s, f) { s[f.code] = 1; return s; }, {})).length) + "곳 · 등록공장 " + (FM.base || "").replace(/-/g, ".") + " 기준");
    if (!a[4] || !window.kakao) { $("map").innerHTML = '<p class="warn" style="margin:20px">지도를 불러오지 못했습니다. 이 화면은 gbstatistics.kr 주소에서 열어야 지도가 보입니다.</p>'; return; }
    kakao.maps.load(init);
  }).catch(function (e) { hallAsof("자료를 불러오지 못했습니다."); console.error(e); });

  function init() {
    map = new kakao.maps.Map($("map"), { center: new kakao.maps.LatLng(36.3, 127.8), level: 13 });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    map.addControl(new kakao.maps.MapTypeControl(), kakao.maps.ControlPosition.TOPRIGHT);
    kakao.maps.event.addListener(map, "idle", draw);
    seg("zSeg", "z"); seg("mSeg", "m"); seg("vSeg", "v"); seg("tSeg", "tu");
    RegionFilter.mount("rf", F, function () { all(true); }, { unit: "공장", suf: "곳" });
    if (window.hallZoom) hallZoom($("mH"), $("mapBox"), "상장사 공장 지도", function () { setTimeout(function () { map.relayout(); fit(); }, 60); });
    xlBtn("tH", tXlsx); xlBtn("fH", fXlsx);
    legend(); all(true); foot();
  }
  function seg(id, key) { Array.prototype.forEach.call($(id).children, function (b) { b.onclick = function () { Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle("on", x === b); }); st[key] = b.getAttribute("data-v"); all(key !== "v" && key !== "tu"); }; }); }
  function base() { return F.filter(function (f) { return (st.m === "all" || f.m === st.m) && (!st.ind || f.ind2 === st.ind); }); }
  function pts() { return base().filter(function (f) { return RegionFilter.test(f) && (st.z === "all" || f.z === st.z); }); }
  function all(refit) { if (refit) fit(); else draw(); table(); flist(); }
  function fit() {
    if (!map) return; var L = pts();
    if (!L.length || (RegionFilter.level() === "all" && !st.ind)) { map.setCenter(new kakao.maps.LatLng(36.3, 127.8)); map.setLevel(13); draw(); return; }
    var b = new kakao.maps.LatLngBounds(); L.forEach(function (o) { b.extend(new kakao.maps.LatLng(o.lat, o.lng)); }); map.setBounds(b, 40, 40, 40, 40); draw();
  }
  function clear() { ov.forEach(function (o) { o.setMap(null); }); ov = []; }
  function mix(l) { var c = { L: 0, M: 0, S: 0, U: 0 }; l.forEach(function (f) { c[f.z]++; }); return c; }
  function pie(c, n) { var a = 0, s = []; SZK.forEach(function (k) { if (!c[k]) return; var b = a + c[k] / n * 360; s.push(SZ[k].c + " " + a.toFixed(1) + "deg " + b.toFixed(1) + "deg"); a = b; }); return "conic-gradient(" + s.join(",") + ")"; }
  function firms(l) { var s = {}; l.forEach(function (f) { s[f.code] = 1; }); return Object.keys(s).length; }

  function draw() {
    if (!map) return; clear();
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
    $("lN").textContent = fmt(L.length) + "곳 · 시가총액 큰 기업 순";
    var A = L.slice().sort(function (a, b) { return b.cap - a.cap || (a.ad < b.ad ? -1 : 1); }).slice(0, 80);
    $("lst").innerHTML = A.length ? "<table><tr><th class=\"l\">기업 · 공장 소재지</th><th>규모</th></tr>" + A.map(function (f, i) { return '<tr><td class="l"><a data-i="' + i + '">' + esc(f.name) + '</a><br><small style="color:#6b7587">' + esc(KW53.sido[f.sido] + " " + (f.sgg1 || "")) + (f.dj ? " · " + esc(f.dj) : "") + '</small></td><td><span class="zt" style="background:' + SZ[f.z].c + '">' + SZ[f.z].n.replace("규모 ", "") + "</span></td></tr>"; }).join("") + "</table>" : '<p class="stat">화면 안에 공장이 없습니다.</p>';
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
    $("info").innerHTML = '<div class="nm">' + esc(f.name) + ' <small style="font-size:12px;color:#6b7587">' + f.code + " · " + (f.m === "0" ? "코스피" : "코스닥") + "</small></div>" +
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
  function legend() {
    $("lg").innerHTML = SZK.map(function (k) { return '<span><i class="sw" style="background:' + SZ[k].c + '"></i>' + SZ[k].n + "</span>"; }).join("") + '<span style="margin-left:10px">원 크기 = 공장 수, 원 안의 색 = 기업 규모 구성</span>' + (function () { var a = {}, k = {}; F.forEach(function (f) { a[f.code] = 1; if (f.z !== "U") k[f.code] = 1; }); var n = Object.keys(a).length, m = Object.keys(k).length; return m < n ? '<span style="margin-left:10px;color:#8a5a00">기업 규모는 사업보고서를 차례로 확인하는 중입니다(' + fmt(m) + " / " + fmt(n) + "개사)</span>" : ""; })();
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
    var L = fRows();
    $("fT").firstChild.nodeValue = RegionFilter.label(true) + " 공장 목록 ";
    $("fSub").textContent = fmt(L.length) + "곳 · " + fmt(firms(L)) + "개사 · 머리글을 누르면 정렬";
    $("fBox").innerHTML = "<table><tr>" + FCOL.map(function (c) { return '<th class="' + c[2] + '" data-s="' + c[0] + '">' + c[1] + (lsSort.k === c[0] ? (lsSort.d > 0 ? " ▲" : " ▼") : "") + "</th>"; }).join("") + "</tr>" +
      L.slice(0, fLim).map(function (f) { return '<tr><td class="l"><a href="stock-lookup.html?code=' + f.code + '">' + esc(f.name) + '</a></td><td><span class="zt" style="background:' + SZ[f.z].c + '">' + SZ[f.z].n.replace("규모 ", "") + "</span></td><td>" + (f.m === "0" ? "코스피" : "코스닥") + '</td><td class="l">' + esc(SHORT[f.ind2] || "") + '</td><td class="l">' + esc(KW53.sido[f.sido] + " " + (f.sgg1 || "")) + '</td><td class="l">' + esc(f.dj || "") + '</td><td class="l w">' + esc(f.pr || "") + '</td><td class="l w">' + esc(f.ad) + "</td><td>" + eok(f.cap) + "</td></tr>"; }).join("") + "</table>" +
      (L.length > fLim ? '<p class="stat" style="text-align:center;margin:8px 0"><a href="#" id="fMore">' + fmt(L.length - fLim) + "곳 더 보기</a> · 전체는 엑셀로 받을 수 있습니다</p>" : "");
    Array.prototype.forEach.call($("fBox").querySelectorAll("th[data-s]"), function (th) { th.onclick = function () { var k = th.getAttribute("data-s"); lsSort = { k: k, d: lsSort.k === k ? -lsSort.d : (k === "cap" ? -1 : 1) }; flist(); }; });
    var mo = $("fMore"); if (mo) mo.onclick = function (e) { e.preventDefault(); fLim += 500; flist(); };
  }

  function cond() { return [RegionFilter.label(true), st.z === "all" ? "기업 규모 전체" : SZ[st.z].n, st.m === "all" ? "시장 전체" : (st.m === "0" ? "코스피" : "코스닥"), st.ind ? SHORT[st.ind] || st.ind : "업종 전체"].join(" · "); }
  function fname(t) { return (RegionFilter.label(false) + "_" + t + "_" + (FM.base || "").replace(/-/g, "") + ".xlsx").replace(/[ ›·\/]+/g, "_"); }
  function srcSheet() {
    return { name: "출처·방법", head: 0, widths: [16, 120], rows: [["항목", "내용"], ["공장", "한국산업단지공단 「전국등록공장현황」(공공데이터포털, " + (FM.base || "") + " 기준) 공장주소·산업단지·생산품"], ["공장 선정", FM.method || ""], ["기업 규모", (ZM.meta && ZM.meta.method) || "사업보고서 회사의 개요 기준"], ["좌표", "카카오 지도 주소 검색"], ["종목", "금융위원회 「주식시세정보」(원자료 한국거래소) " + (S.meta && S.meta.date ? dt(S.meta.date) : "") + " 종가 기준 시가총액, 업종: 금융감독원 전자공시 기업개황"], ["한계", "상장사 법인 명의로 등록된 공장만 포함(자회사·협력사 명의 공장, 연구소·지사 제외). 등록공장은 공장등록 대상(제조시설 500㎡ 이상 등)만 포함"], ["작성", "박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr) — 비영리, 투자 권유 아님"]] };
  }
  function tXlsx() {
    var T = tRows(), zs = SZK, rows = [[RegionFilter.label(true) + " 지역별 상장사 공장 현황"], ["조건: " + cond()], [], ["지역", "공장", "대기업", "중견기업", "중소기업", "규모 미확인", "대기업 비중(%)", "기업 수", "공장이 많은 기업"]];
    T.forEach(function (o) { var l = st.z === "all" ? o.l : o.l.filter(function (f) { return f.z === st.z; }); if (!l.length) return; var c = mix(l); rows.push([o.nm, l.length].concat(zs.map(function (k) { return c[k]; })).concat([Math.round(c.L / l.length * 1000) / 10, firms(l), topNames(l, 5).map(function (x) { return x.nm + " " + x.n; }).join(", ")])); });
    XLSX_LITE.download(fname("지역별_공장"), [{ name: "지역별 공장", head: 3, freeze: 4, widths: [22, 8, 8, 9, 9, 10, 12, 8, 60], rows: rows }, srcSheet()]);
  }
  function fXlsx() {
    var L = fRows(), rows = [[RegionFilter.label(true) + " 상장사 공장 목록"], ["조건: " + cond()], [], ["종목코드", "기업", "기업 규모", "시장", "업종", "공장 시도", "공장 시군구", "산업단지", "생산품", "공장주소", "확인 근거", "본사 시도", "본사 시군구", "시가총액(억 원)", "위도", "경도"]];
    L.forEach(function (f) { rows.push([f.code, f.name, SZ[f.z].n, f.m === "0" ? "코스피" : "코스닥", SHORT[f.ind2] || "", KW53.sido[f.sido], f.sgg1 || "", f.dj || "", f.pr || "", f.ad, WHY[f.why] || "", KW53.sido[f.hs] || "", f.hg, f.cap, f.lat, f.lng]); });
    XLSX_LITE.download(fname("공장목록"), [{ name: "공장 목록", head: 3, freeze: 4, widths: [9, 18, 10, 8, 14, 8, 14, 22, 34, 44, 20, 8, 12, 12, 10, 10], rows: rows }, srcSheet()]);
  }
  function foot() {
    var zn = ZM.meta && ZM.meta.n ? ZM.meta.n : 0;
    $("foot").innerHTML = "공장: 한국산업단지공단 「전국등록공장현황」(" + (FM.base || "").replace(/-/g, ".") + " 기준) 공장주소·산업단지·생산품. 상장사 법인명과 등록공장 회사명이 같은 공장 가운데 그 회사 사업보고서(회사의 개요·사업의 내용)에 공장 소재 시군구가 나오거나 공장 도로명이 나오는 공장, 본사와 같은 시군구에 있는 공장, 대구·경북에서 생산품과 회사 사업 내용을 하나씩 대조해 채택한 공장만 넣었습니다(같은 이름의 다른 회사, 생산품이 '임대'뿐인 공장 제외). " +
      "기업 규모: " + ((ZM.meta && ZM.meta.method) || "금융감독원 전자공시 사업보고서 「회사의 개요」의 중소기업·중견기업 해당 여부") +  + ". 좌표: 카카오 지도 주소 검색. 지도: 카카오맵. 자회사·협력사 명의 공장과 연구소·지사는 포함하지 않습니다. 투자 권유가 아닌 학습·연구용 정보입니다.";
  }
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (map) map.relayout(); }, 150); });
})();
