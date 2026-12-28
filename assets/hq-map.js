/* 상장기업 본사 위치 지도(카카오맵)
 * 자료: 종목 시세 data/market/stocks.json, 본사 좌표 data/market/hq.json(주소: 금융위원회 기업기본정보, 좌표: 카카오 주소 검색)
 * 좌표가 아직 없는 기업은 이 화면에서 주소를 검색해 채운다(?geocode=all 이면 전체를 다시 검색해 파일로 내려받는 관리용 모드). */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var SHORT = { "10": "식료품", "11": "음료", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var IPAL = ["#102347", "#c0392b", "#2a9d8f", "#e07b00", "#7b4fa3", "#1f5fbf", "#b58a2a", "#00838f", "#c2185b", "#5d7d2f"];
  var LIM = { rate: 5, r1m: 15, r1y: 50, ytd: 50 };
  var S, H, R = [], BY = {}, map, ov = [], st = { c: "rate", s: "cap", m: "all", ind: "", f: "on" }, FAC = {}, FM = {}, LN = [], SDN = { "서울특별시": "11", "부산광역시": "21", "대구광역시": "22", "인천광역시": "23", "광주광역시": "24", "대전광역시": "25", "울산광역시": "26", "세종특별자치시": "29", "경기도": "31", "강원특별자치도": "32", "충청북도": "33", "충청남도": "34", "전북특별자치도": "35", "전라남도": "36", "경상북도": "37", "경상남도": "38", "제주특별자치도": "39" }, IND = {}, sel = null, admin = /[?&]geocode=all/.test(location.search);
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function cls(v) { return v > 0 ? "up" : v < 0 ? "dn" : ""; }
  function eok(v) { if (v === null || !isFinite(v)) return "-"; return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function dt(s) { return s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8); }
  function J(u) { return (window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function dartUrl(c) { c = String(c); if (/^\d{6}$/.test(c) && c.charAt(5) !== "0") c = c.slice(0, 5) + "0"; return "https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm=" + c; }
  function retW(list, k) { var a = 0, b = 0, n = 0; list.forEach(function (o) { var r = o[k]; if (r === null || r === undefined || !isFinite(r)) return; a += o.cap; b += o.cap / (1 + r / 100); n++; }); return n && b ? (a / b - 1) * 100 : null; }
  function col(v) { if (v === null || v === undefined || !isFinite(v)) return "#9aa3b2"; var a = Math.min(1, Math.abs(v) / LIM[st.c]), base = [138, 146, 160], h = v >= 0 ? [208, 49, 45] : [31, 95, 191]; return "rgb(" + [0, 1, 2].map(function (i) { return Math.round(base[i] + (h[i] - base[i]) * Math.pow(a, 0.7)); }).join(",") + ")"; }
  function colorOf(o) { return st.c === "ind" ? (IND[o.ind2] || "#9aa3b2") : col(o[st.c]); }
  function size(o) { return st.s === "cap" ? o.cap : st.s === "amt" ? o.amt : 1; }

  Promise.all([J("data/market/stocks.json"), J("data/market/hq.json").catch(function () { return { p: {}, addr: {}, meta: {} }; }), window.KAKAO_SDK, J("data/market/fac.json").catch(function () { return { f: [], meta: {} }; })]).then(function (a) {
    S = a[0]; H = a[1]; FM = a[3].meta || {}; (a[3].f || []).forEach(function (f) { var sd = SDN[f[3]] || "", sg = sd === "29" ? "" : String(f[4] || "").replace(/^(.+?[시군])(.+[구])$/, "$1").replace(/^(.+?시)남구$|^(.+?시)북구$/, function (m, a1, a2) { return a1 || a2; }); (FAC[f[0]] = FAC[f[0]] || []).push({ lat: f[1], lng: f[2], sido: sd, sgg: sg, dj: f[5], pr: f[6], ad: f[7], why: f[8] }); });
    var C = function (n) { return S.cols.indexOf(n); };
    R = S.rows.map(function (r) { var o = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), close: r[C("종가(원)")], rate: r[C("등락률(%)")], amt: (r[C("거래대금(백만 원)")] || 0) / 100, cap: r[C("시가총액(억 원)")] || 0, r1m: r[C("1개월 수익률(%)")], r1y: r[C("1년 수익률(%)")], ytd: r[C("올해 수익률(%, 지난해 마지막 거래일 종가 대비)")], sido: String(r[C("본사 시도 코드")] || ""), sgg: r[C("본사 시군구")] || "", ind: String(r[C("업종 코드(한국표준산업분류)")] || "") }; o.ind2 = o.ind.slice(0, 2); var p = H.p[o.code]; if (p) { o.lat = p[0]; o.lng = p[1]; o.q = p[2]; } var ad = (H.addr || {})[o.code]; if (ad) { o.crno = ad[0]; o.addr = ad[1]; } BY[o.code] = o; return o; });
    var capByInd = {}; R.forEach(function (o) { if (o.ind2) capByInd[o.ind2] = (capByInd[o.ind2] || 0) + o.cap; });
    Object.keys(capByInd).sort(function (x, y) { return capByInd[y] - capByInd[x]; }).forEach(function (k, i) { if (i < IPAL.length) IND[k] = IPAL[i]; });
    $("ind").innerHTML = '<option value="">전체 업종</option>' + Object.keys(capByInd).sort(function (x, y) { return capByInd[y] - capByInd[x]; }).map(function (k) { return '<option value="' + k + '">' + (SHORT[k] || k) + "</option>"; }).join("");
    $("ind").onchange = function () { st.ind = this.value; fit(); draw(); };
    hallAsof(dt(S.meta.date) + " 종가 기준 · 본사 좌표 " + fmt(R.filter(function (o) { return o.lat; }).length) + "곳 / 상장 " + fmt(R.length) + "개 종목");
    if (!a[2] || !window.kakao) { $("map").innerHTML = '<p class="warn" style="margin:20px">지도를 불러오지 못했습니다. 이 화면은 gbstatistics.kr 주소에서 열어야 지도가 보입니다.</p>'; return; }
    kakao.maps.load(init);
  }).catch(function (e) { hallAsof("자료를 불러오지 못했습니다."); console.error(e); });

  function seg(id, key) { Array.prototype.forEach.call($(id).children, function (b) { b.onclick = function () { Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle("on", x === b); }); st[key] = b.getAttribute("data-v"); if (key === "m") fit(); draw(); }; }); }
  function pts() { return R.filter(function (o) { return o.lat && RegionFilter.test(o) && (st.m === "all" || o.m === st.m) && (!st.ind || o.ind2 === st.ind); }); }
  function init() {
    map = new kakao.maps.Map($("map"), { center: new kakao.maps.LatLng(36.3, 127.8), level: 13 });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    map.addControl(new kakao.maps.MapTypeControl(), kakao.maps.ControlPosition.TOPRIGHT);
    kakao.maps.event.addListener(map, "idle", draw);
    seg("cSeg", "c"); seg("sSeg", "s"); seg("mSeg", "m"); seg("fSeg", "f"); facSum();
    RegionFilter.mount("rf", R, function () { fit(); draw(); facSum(); });
    if (window.hallZoom) hallZoom($("mH"), $("mapBox"), "상장기업 본사 위치", function () { setTimeout(function () { map.relayout(); fit(); }, 60); });
    fit(); draw(); legend(); foot();
    fill(admin ? R.filter(function (o) { return o.addr; }) : R.filter(function (o) { return o.addr && !o.lat; }));
  }
  function fit() {
    if (!map) return; var L = pts(); if (!L.length) return;
    if (RegionFilter.level() === "all" && !st.ind && st.m === "all") { map.setCenter(new kakao.maps.LatLng(36.3, 127.8)); map.setLevel(13); return; }
    var b = new kakao.maps.LatLngBounds(); L.forEach(function (o) { b.extend(new kakao.maps.LatLng(o.lat, o.lng)); }); map.setBounds(b, 40, 40, 40, 40);
  }
  function clear() { ov.forEach(function (o) { o.setMap(null); }); ov = []; }
  function draw() {
    if (!map) return; clear(); legend();
    var L = pts(), lv = map.getLevel(), bd = map.getBounds(), mode = lv >= 11 ? "sido" : lv >= 8 ? "sgg" : "dot";
    $("mSub").textContent = (RegionFilter.level() === "all" ? "전국" : RegionFilter.label(true)) + " · " + fmt(L.length) + "곳 · " + (mode === "dot" ? "개별 기업" : mode === "sgg" ? "시군구별 묶음" : "시도별 묶음") + " 보기";
    if (mode === "dot") {
      var vis = L.filter(function (o) { return bd.contain(new kakao.maps.LatLng(o.lat, o.lng)); }).sort(function (a, b) { return size(b) - size(a); }), mx = Math.max.apply(null, L.map(size).concat([1]));
      vis.slice(0, 1500).reverse().forEach(function (o, i, arr) {
        var r = st.s === "one" ? 9 : 6 + 26 * Math.sqrt(size(o) / mx), d = document.createElement("div");
        d.className = "dot"; d.style.width = d.style.height = (r * 2) + "px"; d.style.background = colorOf(o); d.title = o.name + " · " + eok(o.cap) + " 원 · " + (st.c === "ind" ? (SHORT[o.ind2] || "") : sg(o[st.c], 1) + "%");
        if (lv <= 5 && i >= arr.length - 25) d.innerHTML = "<b>" + GB.escapeHtml(o.name) + "</b>"; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
        d.onclick = function () { pick(o); };
        var c = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(o.lat, o.lng), content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 2 }); c.setMap(map); ov.push(c);
      });
      list(vis);
    } else {
      var g = {}; L.forEach(function (o) { var k = mode === "sido" ? o.sido : o.sido + "|" + o.sgg; (g[k] = g[k] || []).push(o); });
      var G = Object.keys(g).map(function (k) { var l = g[k], cap = 0, la = 0, ln = 0; l.forEach(function (o) { cap += o.cap; la += o.lat; ln += o.lng; }); return { k: k, l: l, cap: cap, sz: l.reduce(function (s, o) { return s + size(o); }, 0), lat: la / l.length, lng: ln / l.length, v: st.c === "ind" ? null : retW(l, st.c), nm: mode === "sido" ? KW53.sido[k] : KW53.sido[l[0].sido] + " " + l[0].sgg }; });
      var mx2 = Math.max.apply(null, G.map(function (x) { return x.sz; }).concat([1]));
      G.sort(function (a, b) { return a.sz - b.sz; }).forEach(function (x) {
        var r = (mode === "sido" ? 16 : 11) + (mode === "sido" ? 40 : 30) * Math.sqrt(x.sz / mx2), d = document.createElement("div");
        var top = {}; if (st.c === "ind") x.l.forEach(function (o) { top[o.ind2] = (top[o.ind2] || 0) + o.cap; });
        var ti = st.c === "ind" ? Object.keys(top).sort(function (a, b) { return top[b] - top[a]; })[0] : null;
        d.className = "bub"; d.style.width = d.style.height = (r * 2) + "px"; d.style.background = st.c === "ind" ? (IND[ti] || "#7a8494") : col(x.v); d.style.opacity = 0.9;
        if (r < 23) d.className += " sm"; d.innerHTML = '<span class="t"><b>' + (mode === "sgg" ? (x.l[0].sido === "29" ? "세종" : GB.escapeHtml(x.l[0].sgg)) : GB.escapeHtml(x.nm)) + "</b><small>" + x.l.length + "곳" + (st.c === "ind" ? "" : " " + sg(x.v, 1) + "%") + "</small></span>"; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
        d.title = x.nm + " · " + x.l.length + "곳 · 시가총액 " + eok(x.cap) + " 원" + (st.c === "ind" ? " · 최대 업종 " + (SHORT[ti] || "") : " · " + sg(x.v, 1) + "%");
        d.onclick = function () { area(x, mode); };
        var c = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(x.lat, x.lng), content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 1 }); c.setMap(map); ov.push(c);
      });
      list(L.filter(function (o) { return bd.contain(new kakao.maps.LatLng(o.lat, o.lng)); }).sort(function (a, b) { return b.cap - a.cap; }));
    }
    if (st.f === "on" && lv <= 10) facDraw(bd);
  }
  /* 상장사 등록공장: 작은 마름모, 색은 회사와 같게 */
  function facDraw(bd) {
    R.forEach(function (o) {
      var fs = FAC[o.code]; if (!fs || !RegionFilterOkFac(o)) return;
      fs.forEach(function (f) {
        var p = new kakao.maps.LatLng(f.lat, f.lng); if (!bd.contain(p)) return;
        var d = document.createElement("div"); d.className = "fac"; d.style.background = colorOf(o);
        d.title = o.name + " 공장 · " + f.ad + (f.pr ? " · " + f.pr : "");
        d.onclick = function () { pick(o); };
        var c = new kakao.maps.CustomOverlay({ position: p, content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 3 }); c.setMap(map); ov.push(c);
      });
    });
  }
  function RegionFilterOkFac(o) { return (st.m === "all" || o.m === st.m) && (!st.ind || o.ind2 === st.ind); }
  function lines(o) {
    LN.forEach(function (l) { l.setMap(null); }); LN = [];
    var fs = FAC[o.code]; if (!fs || !o.lat) return;
    fs.forEach(function (f) {
      var l = new kakao.maps.Polyline({ path: [new kakao.maps.LatLng(o.lat, o.lng), new kakao.maps.LatLng(f.lat, f.lng)], strokeWeight: 2, strokeColor: "#172033", strokeOpacity: 0.75, strokeStyle: "shortdash" });
      l.setMap(map); LN.push(l);
    });
  }
  /* 요약: 고른 지역(공장 소재 기준)에 공장을 둔 상장사의 본사가 어디인가 */
  function facSum() {
    var box = $("facSum"); if (!box) return;
    var lev = RegionFilter.level(), rs = RegionFilter.state(), scope = lev === "all" ? "전국" : RegionFilter.label(true);
    var inScope = function (f) { return RegionFilter.test({ sido: f.sido, sgg: f.sgg }); };
    var localOf = function (o) { return lev === "all" ? null : lev === "kw" ? KW53.of(o.sido) === rs.kw : o.sido === rs.sido && (lev !== "sgg" || o.sgg === rs.sgg); };
    var byK = {}, byA = {}, nf = 0, nfirm = 0, seen = {};
    R.filter(function (o) { return FAC[o.code]; }).forEach(function (o) {
      var k0 = o.crno || o.code; if (seen[k0]) return; seen[k0] = 1;
      var fs = FAC[o.code].filter(inScope); if (!fs.length) return; nfirm++; nf += fs.length;
      var loc = localOf(o), k = loc ? "같은 지역(" + scope.replace(/^.*› /, "") + ")" : (KW53.name(KW53.of(o.sido)) || "본사 미상");
      var x = byK[k] = byK[k] || { f: 0, n: 0, cap: 0, loc: !!loc }; x.f++; x.n += fs.length; x.cap += o.cap;
      fs.forEach(function (f) { var a = lev === "all" || lev === "kw" ? KW53.sido[f.sido] : (KW53.sido[f.sido] + " " + f.sgg), y = byA[a] = byA[a] || { n: 0, out: 0, firms: {} }; y.n++; if (o.sido !== f.sido) y.out++; y.firms[o.name] = 1; });
    });
    var K = Object.keys(byK).sort(function (a, b) { return (byK[b].loc - byK[a].loc) || byK[b].n - byK[a].n; }), A = Object.keys(byA).sort(function (a, b) { return byA[b].n - byA[a].n; }).slice(0, 25);
    $("facH").firstChild.nodeValue = scope + " 공장과 본사 ";
    box.innerHTML = '<p class="stat">' + scope + '에 등록공장이 있는 상장기업 <b>' + fmt(nfirm) + "곳</b>, 공장 <b>" + fmt(nf) + "곳</b> (" + (FM.base ? FM.base.replace(/-/g, ".") + " 기준" : "") + ") · 위 지역 범위로 공장 소재지를 고릅니다</p>" +
      '<div class="fsg"><div><h3>본사 소재 권역별</h3><table><tr><th class="l">본사</th><th>기업</th><th>공장</th><th>시가총액</th></tr>' + K.map(function (k) { var x = byK[k]; return '<tr><td class="l">' + k + "</td><td>" + x.f + "</td><td>" + x.n + "</td><td>" + eok(x.cap) + "</td></tr>"; }).join("") + "</table></div>" +
      '<div><h3>공장 소재 ' + (lev === "all" || lev === "kw" ? "시도" : "시군구") + '별</h3><table><tr><th class="l">' + (lev === "all" || lev === "kw" ? "시도" : "시군구") + '</th><th>공장</th><th>본사 다른 시도</th><th class="l">기업(일부)</th></tr>' + A.map(function (a) { var y = byA[a], nm = Object.keys(y.firms); return '<tr><td class="l">' + a + "</td><td>" + fmt(y.n) + "</td><td>" + Math.round(y.out / y.n * 100) + '%</td><td class="l" style="white-space:normal;font-size:0.8125rem;color:#5d6778">' + nm.slice(0, 5).join(", ") + (nm.length > 5 ? " 외 " + (nm.length - 5) : "") + "</td></tr>"; }).join("") + "</table></div></div>";
  }

  function list(L) {
    $("lN").textContent = fmt(L.length) + "곳 · 시가총액 순 위 50";
    L = L.slice().sort(function (a, b) { return b.cap - a.cap; }).slice(0, 50);
    $("lst").innerHTML = L.length ? '<table><tr><th class="l">기업</th><th>시가총액</th><th>' + (st.c === "ind" ? "1일" : ({ rate: "1일", r1m: "1개월", r1y: "1년", ytd: "올해" })[st.c]) + '</th></tr>' + L.map(function (o) { var k = st.c === "ind" ? "rate" : st.c; return '<tr><td class="l"><a data-c="' + o.code + '">' + GB.escapeHtml(o.name) + '</a><br><small style="color:#5d6778">' + KW53.sido[o.sido] + " " + GB.escapeHtml(o.sgg) + " · " + (SHORT[o.ind2] || "") + "</small></td><td>" + eok(o.cap) + '</td><td class="' + cls(o[k]) + '">' + sg(o[k], 1) + "%</td></tr>"; }).join("") + "</table>" : '<p class="stat">화면 안에 기업이 없습니다.</p>'; // verify-xss: 확인(자료 글자는 GB.escapeHtml)
    Array.prototype.forEach.call($("lst").querySelectorAll("a[data-c]"), function (a) { a.onclick = function () { var o = BY[a.getAttribute("data-c")]; map.setLevel(Math.min(map.getLevel(), 5)); map.panTo(new kakao.maps.LatLng(o.lat, o.lng)); pick(o); }; });
  }
  function pick(o) {
    lines(o);
    $("info").innerHTML = '<div class="nm">' + GB.escapeHtml(o.name) + ' <small style="font-size:0.8125rem;color:#5d6778">' + o.code + " · " + (o.m === "0" ? "코스피" : "코스닥") + "</small></div>" + // verify-xss: 확인(자료 글자는 GB.escapeHtml)
      [["본사", (o.addr || KW53.sido[o.sido] + " " + o.sgg) + ""], ["권역", KW53.name(KW53.of(o.sido))], ["업종", SHORT[o.ind2] || o.ind], ["종가", fmt(o.close) + "원"], ["등락률", '<b class="' + cls(o.rate) + '">' + sg(o.rate, 2) + "%</b>"], ["시가총액", eok(o.cap) + " 원"], ["1개월 · 1년", '<span class="' + cls(o.r1m) + '">' + sg(o.r1m, 1) + '%</span> · <span class="' + cls(o.r1y) + '">' + sg(o.r1y, 1) + "%</span>"]].map(function (r) { return '<div class="r"><span>' + r[0] + '</span><span style="text-align:right">' + r[1] + "</span></div>"; }).join("") +
      (FAC[o.code] ? '<div class="r" style="display:block"><span>등록공장 ' + FAC[o.code].length + '곳 <small style="color:#5d6778">(점선: 본사와 연결)</small></span>' + FAC[o.code].slice(0, 15).map(function (f) { return '<div style="margin-top:5px;font-size:0.8125rem;line-height:1.5"><b>' + f.ad.replace(/^(\S+(특별시|광역시|특별자치시|특별자치도|도)) /, function (m, a) { return (KW53.sido[SDN[a]] || a) + " "; }) + "</b>" + (f.dj ? ' <span style="color:#5d6778">· ' + f.dj + "</span>" : "") + (f.pr ? '<br><span style="color:#5d6778">' + f.pr + "</span>" : "") + "</div>"; }).join("") + (FAC[o.code].length > 15 ? '<div style="margin-top:5px;font-size:0.8125rem;color:#5d6778">외 ' + (FAC[o.code].length - 15) + "곳</div>" : "") + "</div>" : "") +
      '<div class="go"><a class="p" href="stock-lookup.html?code=' + o.code + '">종목 정보</a><a href="compare.html?codes=' + o.code + '">비교 차트</a><a href="' + dartUrl(o.code) + '" target="_blank" rel="noopener">DART 공시 ↗</a></div>';
  }
  function area(x, mode) {
    var top = x.l.slice().sort(function (a, b) { return b.cap - a.cap; }).slice(0, 6), sd = x.l[0].sido;
    $("info").innerHTML = '<div class="nm">' + GB.escapeHtml(x.nm) + '</div><div class="r"><span>상장기업</span><span>' + x.l.length + '곳</span></div><div class="r"><span>시가총액 합계</span><span>' + eok(x.cap) + ' 원</span></div>' + ["rate", "r1m", "r1y"].map(function (k) { var v = retW(x.l, k); return '<div class="r"><span>' + ({ rate: "오늘", r1m: "1개월", r1y: "1년" })[k] + ' (시가총액 가중)</span><span class="' + cls(v) + '">' + sg(v, 2) + "%</span></div>"; }).join("") + // verify-xss: 확인(자료 글자는 GB.escapeHtml)
      '<div class="r" style="display:block"><span>시가총액 상위</span><div style="margin-top:4px">' + top.map(function (o) { return '<a href="stock-lookup.html?code=' + o.code + '" style="font-weight:700;color:#172033;text-decoration:none">' + o.name + "</a> " + eok(o.cap); }).join(" · ") + "</div></div>" +
      '<div class="go"><a class="p" href="#" id="zIn">확대해서 보기</a><a href="#" id="rIn">이 지역으로 범위 좁히기</a><a href="market.html?r=' + (mode === "sido" ? "sido." + sd : encodeURIComponent("sgg." + sd + "." + x.l[0].sgg)) + '#region">지역 시황 →</a></div>';
    $("zIn").onclick = function (e) { e.preventDefault(); map.setLevel(mode === "sido" ? 9 : 7); map.panTo(new kakao.maps.LatLng(x.lat, x.lng)); };
    $("rIn").onclick = function (e) { e.preventDefault(); if (mode === "sido") RegionFilter.set({ sido: sd }); else RegionFilter.set({ sido: sd, sgg: x.l[0].sgg }); };
  }
  function legend() {
    var h = "";
    if (st.c === "ind") h = Object.keys(IND).map(function (k) { return '<span><i style="display:inline-block;width:11px;height:11px;border-radius:50%;background:' + IND[k] + ';margin-right:4px;vertical-align:-1px"></i>' + (SHORT[k] || k) + "</span>"; }).join("") + '<span><i style="display:inline-block;width:11px;height:11px;border-radius:50%;background:#9aa3b2;margin-right:4px;vertical-align:-1px"></i>그 밖의 업종</span>';
    else { var lim = LIM[st.c]; h = "<span>-" + lim + '% 이하</span><span class="sc">' + [-1, -0.6, -0.25, 0, 0.25, 0.6, 1].map(function (t) { return '<i style="background:' + col(t * lim) + '"></i>'; }).join("") + "</span><span>+" + lim + "% 이상</span><span style=\"margin-left:10px\">원 크기 = " + ({ cap: "시가총액", amt: "거래대금", one: "같게" })[st.s] + "</span>"; }
    $("lg").innerHTML = h;
  }
  function foot() {
    var fo = R.filter(function (o) { return !o.lat && !o.sido; }), no = R.filter(function (o) { return !o.lat && o.sido; });
    $("foot").textContent = "지도에 없는 종목: 국외 법인 " + fmt(fo.length) + "개(본사가 해외에 있음)" + (no.length ? ", 주소를 확인하지 못한 " + fmt(no.length) + "개(" + no.map(function (o) { return o.name; }).join("·") + ")" : "") + ". " +
      "자료: 금융위원회 「주식시세정보」(원자료 한국거래소) " + dt(S.meta.date) + " 종가, 본사 주소: 금융위원회 「기업기본정보」 기업개요(공공데이터포털), 좌표: 카카오 지도 주소 검색(주소가 맞지 않는 " + fmt((H.meta && H.meta.fix) || 0) + "개 종목은 카카오 지도 장소 검색으로 본사·사업장을 찾아 공시상 본사 시도와 맞는지 확인), 업종·시군구: 금융감독원 전자공시 기업개황. " + KW53.src + ". 투자 권유가 아닌 학습·연구용 정보입니다."; }

  /* 좌표가 없는 기업 주소 검색(카카오): 시도가 본사 시도와 같을 때만 쓴다 */
  function fill(todo) {
    if (!todo.length || !kakao.maps.services) return;
    var seen = {}, Q = []; todo.forEach(function (o) { var k = o.crno || o.code; if (!seen[k]) { seen[k] = []; Q.push(k); } seen[k].push(o); });
    if (!admin && Q.length > 120) return;
    var gc = new kakao.maps.services.Geocoder(), out = {}, i = 0, ok = 0, bad = 0, box = null;
    if (admin) { box = document.createElement("div"); box.className = "card"; box.innerHTML = '<h2>관리: 본사 주소 전체 좌표 검색</h2><p class="stat" id="gP"></p><textarea id="gOut" style="width:100%;height:120px;font-size:0.8125rem"></textarea>'; document.querySelector(".hall-wrap").insertBefore(box, document.querySelector(".lay")); }
    function sidoOk(o, n1) { var s = KW53.sido[o.sido] || ""; if (!n1) return true; if (n1.indexOf(s) === 0) return true; var full = { "충북": "충청북", "충남": "충청남", "전북": "전", "전남": "전라남", "경북": "경상북", "경남": "경상남" }[s]; if (full && n1.indexOf(full) === 0) return true; return (o.sido === "24" || o.sido === "36") && /광주|전남|전라남/.test(n1); }
    function next() {
      if (i >= Q.length) { done(); return; }
      var k = Q[i++], os = seen[k], o = os[0], a = o.addr;
      gc.addressSearch(a, function (r, s) {
        var hit = s === kakao.maps.services.Status.OK && r && r[0] ? r[0] : null, n1 = hit ? ((hit.road_address && hit.road_address.region_1depth_name) || (hit.address && hit.address.region_1depth_name) || "") : "";
        if (hit && sidoOk(o, n1)) { ok++; out[o.crno || o.code] = [+(+hit.y).toFixed(6), +(+hit.x).toFixed(6), hit.road_address ? 1 : 2, a, n1]; os.forEach(function (x) { x.lat = +hit.y; x.lng = +hit.x; x.q = hit.road_address ? 1 : 2; }); }
        else bad++;
        if (box) $("gP").textContent = i + " / " + Q.length + " · 찾음 " + ok + " · 못 찾음·시도 불일치 " + bad;
        setTimeout(next, admin ? 60 : 30);
      });
    }
    function done() { if (box) { $("gOut").value = JSON.stringify({ meta: { built: new Date().toISOString().slice(0, 16).replace("T", " "), note: "카카오 지도 주소 검색으로 만든 본사 좌표: 법인등록번호 → [위도, 경도, 1 도로명·2 지번, 검색한 주소, 시도]", ok: ok, bad: bad }, g: out }); $("gP").textContent += " · 끝"; window.__geo = out; } draw(); }
    next();
  }
  var rz = 0; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (map) map.relayout(); }, 150); });
})();
