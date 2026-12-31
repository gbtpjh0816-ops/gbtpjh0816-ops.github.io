/* 종목 스마트 검색: 이름 일부·초성(ㅅㅅㅈㅈ)·종목코드·줄임말(삼전·현차)·오타 한 글자·업종(자동차)·지역(포항, 대경권)으로 찾는다.
 * SmartFind.attach("q", { onPick: function (code) {}, multi: false, onMany: function (codes) {} })
 * 업종·지역으로 찾으면 그 묶음을 'StockPicker' 목록으로 펼치거나(한 종목 화면), 시가총액 상위를 한 번에 넣는다(비교 차트). */
(function (root) {
  "use strict";
  var SHORT = { "10": "식료품", "11": "음료", "12": "담배", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  /* 업종 찾기 말(사람들이 흔히 부르는 이름 → 중분류) */
  var IKW = { "반도체": ["26"], "전자": ["26"], "디스플레이": ["26"], "바이오": ["21", "70"], "제약": ["21"], "의약": ["21"], "자동차": ["30"], "부품": ["30", "26"], "배터리": ["28", "20"], "이차전지": ["28", "20"], "2차전지": ["28", "20"], "철강": ["24"], "조선": ["31"], "방산": ["31", "25"], "항공": ["31", "51"], "건설": ["41", "42"], "은행": ["64"], "증권": ["66"], "보험": ["65"], "게임": ["58"], "소프트웨어": ["58", "62"], "통신": ["61", "26"], "화장품": ["20"], "식품": ["10"], "엔터": ["59", "90"], "로봇": ["29"], "기계": ["29"], "화학": ["20"], "유통": ["46", "47"], "운송": ["49", "50", "52"], "해운": ["50"], "의료기기": ["27"], "에너지": ["35", "19"], "전력": ["35", "28"], "원전": ["28", "25", "29"] };
  var ALIAS = { "삼전": "삼성전자", "하닉": "sk하이닉스", "현차": "현대차", "기아차": "기아", "엘지": "lg", "에스케이": "sk", "포스코": "posco", "엘에스": "ls", "씨제이": "cj", "케이티": "kt", "한전": "한국전력", "카뱅": "카카오뱅크", "삼바": "삼성바이오로직스", "셀트": "셀트리온" };
  var SIDO = { "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주" };
  var KW = [["sd", "수도권", ["11", "23", "31"]], ["dn", "동남권", ["21", "26", "38"]], ["dg", "대경권", ["22", "37"]], ["jb", "중부권", ["25", "29", "33", "34"]], ["hn", "호남권", ["24", "36"]], ["gw", "강원", ["32"]], ["jn", "전북", ["35"]], ["jj", "제주", ["39"]]];
  var CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  function cho(s) { var o = ""; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); o += c >= 0xAC00 && c <= 0xD7A3 ? CHO.charAt(Math.floor((c - 0xAC00) / 588)) : s.charAt(i).toLowerCase(); } return o; }
  function norm(s) { return String(s || "").toLowerCase().replace(/\(주\)|㈜|주식회사|\s+/g, ""); }
  function lev(a, b) { if (Math.abs(a.length - b.length) > 1) return 9; var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j; for (i = 1; i <= a.length; i++) { var q = [i]; for (j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); p = q; } return p[b.length]; }
  var DATA = null;
  function load() {
    if (DATA) return DATA;
    var ADM = window.GB && GB.vault && GB.vault.unlocked(); // 관리자: 시세 포함 목록(금고), 일반: 시세 없는 상장기업 목록
    DATA = (ADM && GB.json ? GB.json("data/market/stocks.json") : fetch("data/market/companies.json").then(function (r) { return r.json(); })).then(function (S) {
      var C = function (n) { return S.cols.indexOf(n); };
      var rows = S.rows.map(function (r) { var o = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), close: r[C("종가(원)")], rate: r[C("등락률(%)")], cap: r[C("시가총액(억 원)")] || 0, sido: String(r[C("본사 시도 코드")] || ""), sgg: r[C("본사 시군구")] || "", ind: String(r[C("업종 코드(한국표준산업분류)")] || "") }; o.ind2 = o.ind.slice(0, 2); o.n = norm(o.name); o.c = cho(o.n); return o; });
      return { rows: rows, ind: S.ind || {}, by: rows.reduce(function (m, o) { m[o.code] = o; return m; }, {}) };
    });
    return DATA;
  }
  function score(o, q, qn, qc, isCho, al) {
    if (/^\d{1,6}$/.test(q) || /^[0-9][0-9a-z]{5}$/i.test(q)) { if (o.code === q.toUpperCase() || o.code === q) return 100; if (o.code.indexOf(q) === 0) return 80; if (o.code.indexOf(q) >= 0) return 40; }
    var s = 0;
    if (o.n === qn) s = 98; else if (o.n.indexOf(qn) === 0) s = 88; else if (o.n.indexOf(qn) >= 0) s = 72;
    if (!s && al) { if (o.n === al) s = 96; else if (o.n.indexOf(al) === 0) s = 86; else if (o.n.indexOf(al) >= 0) s = 70; }
    if (!s && isCho) { if (o.c.indexOf(qc) === 0) s = 66; else if (o.c.indexOf(qc) >= 0) s = 55; }
    if (!s && qn.length >= 3) { var d = lev(o.n.slice(0, qn.length), qn); if (d <= 1) s = 45; }
    return s ? s + Math.min(9, Math.log10(1 + o.cap) * 1.5) : 0;
  }
  function find(D, q) {
    q = String(q || "").trim(); if (!q) return { st: [], ind: [], reg: [] };
    var qn = norm(q), qc = cho(qn), isCho = /^[ㄱ-ㅎ]+$/.test(qn), al = ALIAS[qn] ? norm(ALIAS[qn]) : null;
    var st = D.rows.map(function (o) { return { o: o, s: score(o, q, qn, qc, isCho, al) }; }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 12).map(function (x) { return x.o; });
    var ind = [], reg = [], seen = {};
    if (qn.length >= 2 && !isCho && !/^\d+$/.test(qn)) {
      (IKW[qn] || []).forEach(function (k) { if (!seen["i" + k]) { seen["i" + k] = 1; ind.push(k); } });
      Object.keys(SHORT).forEach(function (k) { if (!seen["i" + k] && (norm(SHORT[k]).indexOf(qn) >= 0 || norm(D.ind[k] || "").indexOf(qn) >= 0)) { seen["i" + k] = 1; ind.push(k); } });
      var qs = qn.replace(/(특별시|광역시|특별자치시|특별자치도|도|시|군|구)$/, "");
      KW.forEach(function (k) { if (norm(k[1]).indexOf(qn) === 0) reg.push({ t: "kw", k: k[0], nm: k[1], f: function (o) { return k[2].indexOf(o.sido) >= 0; } }); });
      Object.keys(SIDO).forEach(function (k) { if (SIDO[k] === qs || SIDO[k] === qn) reg.push({ t: "sido", k: k, nm: SIDO[k], f: function (o) { return o.sido === k; } }); });
      var sg = {}; D.rows.forEach(function (o) { var b = norm(o.sgg).replace(/(시|군|구)$/, ""); if (o.sgg && qs.length >= 2 && (b === qs || norm(o.sgg) === qn || (qs.length >= 2 && b.indexOf(qs) === 0))) sg[o.sido + "|" + o.sgg] = 1; });
      Object.keys(sg).slice(0, 4).forEach(function (k) { var a = k.split("|"); reg.push({ t: "sgg", k: k, nm: SIDO[a[0]] + " " + a[1], f: function (o) { return o.sido === a[0] && o.sgg === a[1]; } }); });
    }
    return { st: st, ind: ind.slice(0, 3), reg: reg.slice(0, 4) };
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function eok(v) { return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function hl(name, q) { var qn = norm(q), i = norm(name).indexOf(qn); if (!qn || i < 0) return esc(name); var map = [], k; for (k = 0; k < name.length; k++) if (!/\s/.test(name.charAt(k))) map.push(k); var a = map[i], b = map[Math.min(map.length - 1, i + qn.length - 1)] + 1; return esc(name.slice(0, a)) + "<mark>" + esc(name.slice(a, b)) + "</mark>" + esc(name.slice(b)); }
  var RK = "gbs.recent";
  function recent(add) { var r = []; try { r = JSON.parse(localStorage.getItem(RK) || "[]"); } catch (e) {} if (add) { r = [add].concat(r.filter(function (c) { return c !== add; })).slice(0, 8); try { localStorage.setItem(RK, JSON.stringify(r)); } catch (e) {} } return r; }
  var css = false;
  function style() {
    if (css) return; css = true; var s = document.createElement("style");
    s.textContent = ".sf{position:relative}.sf-d{position:absolute;left:0;right:0;top:100%;margin-top:6px;background:#fff;border:1px solid #c9d3e2;border-radius:12px;box-shadow:0 18px 40px -20px rgba(16,35,71,.55);max-height:430px;overflow:auto;z-index:60;text-align:left}" +
      ".sf-d .h{padding:7px 13px 4px;font-size:0.8125rem;font-weight:800;color:#6b7587;letter-spacing:.03em;background:#f7f9fc;border-bottom:1px solid #eef1f6}" +
      ".sf-d a{display:flex;justify-content:space-between;gap:10px;padding:8px 13px;border-bottom:1px solid #eef1f6;color:#172033;text-decoration:none;cursor:pointer;font-size:14px;align-items:baseline}" +
      ".sf-d a:hover,.sf-d a.act{background:#eef3fb}.sf-d a small{color:#5d6778;font-size:0.8125rem}.sf-d a .r{text-align:right;white-space:nowrap;font-size:0.8125rem}.sf-d mark{background:#ffe9a8;color:inherit;padding:0 1px;border-radius:2px}" +
      ".sf-d a.g b{color:#102347}.sf-d a.g .r{color:#1b3561;font-weight:700}.sf-d .up{color:#c8291f}.sf-d .dn{color:#1f5fbf}.sf-d .e{padding:12px 13px;color:#5d6778;font-size:13px}" +
      ".sf-hint{margin:6px 0 0;font-size:0.8125rem;color:#5d6778}.sf-hint b{color:#1b3561}.sf-d .chips{display:flex;flex-wrap:wrap;gap:6px;padding:9px 13px}.sf-d .chips a{display:inline-block;padding:4px 10px;border:1px solid #d6deeb;border-radius:999px;font-size:0.8125rem;font-weight:700;color:#1b3561;background:#f4f7fb}";
    document.head.appendChild(s);
  }
  function attach(id, opt) {
    var old = typeof id === "string" ? document.getElementById(id) : id; if (!old) return; opt = opt || {}; style();
    var inp = old.cloneNode(true); old.parentNode.replaceChild(inp, old);   /* 화면별 옛 검색 처리를 떼어 냄 */
    ["drop", "hits"].forEach(function (x) { var e = document.getElementById(x); if (e) e.style.display = "none"; });
    var wrap = inp.parentNode; if (getComputedStyle(wrap).position === "static") wrap.style.position = "relative"; wrap.classList.add("sf");
    inp.setAttribute("placeholder", opt.placeholder || "종목명·초성(ㅅㅅㅈㅈ)·코드·업종(반도체)·지역(포항, 대경권)으로 찾기");
    var d = document.createElement("div"); d.className = "sf-d"; d.hidden = true; wrap.appendChild(d);
    var hint = document.createElement("p"); hint.className = "sf-hint"; hint.innerHTML = "<b>스마트 검색</b> · 이름 일부, 초성(ㅅㅅㅈㅈ), 종목코드, 줄임말(삼전·현차), 업종(반도체·자동차), 본사 지역(포항·구미·대경권)으로 찾을 수 있습니다." + (opt.multi ? " 업종·지역으로 찾으면 시가총액 상위 종목을 한 번에 넣을 수 있습니다." : " 업종·지역으로 찾으면 그 기업 목록이 펼쳐집니다.");
    (wrap.classList.contains("srch") || wrap.tagName === "DIV" && wrap.className.indexOf("sel") < 0 ? wrap : wrap).insertAdjacentElement("afterend", hint);
    var items = [], act = -1, D = null;
    function pick(c) { recent(c); d.hidden = true; inp.value = ""; if (opt.onPick) opt.onPick(c); }
    function group(f, nm) {
      var L = D.rows.filter(f).sort(function (a, b) { return b.cap - a.cap; });
      if (opt.multi && opt.onMany) { d.hidden = true; inp.value = ""; opt.onMany(L.filter(function (o) { return o.code.slice(-1) === "0"; }).slice(0, opt.groupN || 6).map(function (o) { return o.code; })); return; }   /* 우선주는 빼고 보통주만 */
      d.hidden = true; inp.value = "";
      if (root.StockPicker && root.StockPicker.last) root.StockPicker.last.filter(nm.f || {}, nm.label);
    }
    function render(q) {
      var h = ""; items = []; act = -1;
      if (!q) {
        var rc = recent().map(function (c) { return D.by[c]; }).filter(Boolean), tp = D.rows.slice().sort(function (a, b) { return b.cap - a.cap; }).slice(0, 8);
        if (rc.length) h += '<div class="h">최근 본 종목</div><div class="chips">' + rc.map(function (o) { items.push({ c: o.code }); return '<a data-i="' + (items.length - 1) + '">' + esc(o.name) + "</a>"; }).join("") + "</div>";
        h += '<div class="h">시가총액 상위</div><div class="chips">' + tp.map(function (o) { items.push({ c: o.code }); return '<a data-i="' + (items.length - 1) + '">' + esc(o.name) + "</a>"; }).join("") + "</div>";
        h += '<div class="e">예: <b>ㅅㅅㅈㅈ</b> · <b>현차</b> · <b>005930</b> · <b>반도체</b> · <b>포항</b> · <b>대경권</b></div>';
      } else {
        var r = find(D, q);
        if (r.ind.length) h += '<div class="h">업종</div>' + r.ind.map(function (k) { var n = D.rows.filter(function (o) { return o.ind2 === k; }).length; items.push({ g: { f: function (o) { return o.ind2 === k; }, nm: { f: { m: "", ind: k }, label: SHORT[k] } } }); return '<a class="g" data-i="' + (items.length - 1) + '"><span><b>' + esc(SHORT[k] || k) + "</b> <small>" + esc(D.ind[k] || "") + " · " + n + '개 기업</small></span><span class="r">' + (opt.multi ? "보통주 상위 " + Math.min(n, opt.groupN || 6) + "개 넣기" : "목록 펼치기") + "</span></a>"; }).join("");
        if (r.reg.length) h += '<div class="h">본사 지역</div>' + r.reg.map(function (g) { var n = D.rows.filter(g.f).length; items.push({ g: { f: g.f, nm: { f: g.t === "kw" ? { m: "", kw: g.k } : g.t === "sido" ? { m: "", sido: g.k } : { m: "", sgg: g.k }, label: g.nm } } }); return '<a class="g" data-i="' + (items.length - 1) + '"><span><b>' + esc(g.nm) + "</b> <small>본사 상장기업 " + n + '개</small></span><span class="r">' + (opt.multi ? "보통주 상위 " + Math.min(n, opt.groupN || 6) + "개 넣기" : "목록 펼치기") + "</span></a>"; }).join("");
        if (r.st.length) h += '<div class="h">종목</div>' + r.st.map(function (o) { items.push({ c: o.code }); return '<a data-i="' + (items.length - 1) + '"><span><b>' + hl(o.name, q) + "</b> <small>" + o.code + " · " + (o.m === "0" ? "코스피" : "코스닥") + " · " + (SHORT[o.ind2] || "") + " · " + (SIDO[o.sido] || "") + " " + esc(o.sgg) + '</small></span>' + (o.close != null ? '<span class="r">' + fmt(o.close) + '원 <span class="' + (o.rate > 0 ? "up" : o.rate < 0 ? "dn" : "") + '">' + (o.rate > 0 ? "+" : "") + fmt(o.rate, 2) + "%</span><br><small>" + eok(o.cap) + "</small></span>" : "") + "</a>"; }).join(""); // 시세 칸은 관리자 목록에만 있다
        if (!h) h = '<div class="e">찾는 종목이 없습니다. 초성(예: ㅅㅅㅈㅈ)이나 종목코드로도 찾아보십시오.</div>';
      }
      d.innerHTML = h; d.hidden = false;
      Array.prototype.forEach.call(d.querySelectorAll("a[data-i]"), function (a) { a.onmousedown = function (e) { e.preventDefault(); }; a.onclick = function () { go(+a.getAttribute("data-i")); }; });
    }
    function go(i) { var it = items[i]; if (!it) return; if (it.c) pick(it.c); else group(it.g.f, it.g.nm); }
    function upd() { load().then(function (x) { D = x; render(inp.value.trim()); }); }
    inp.addEventListener("input", upd); inp.addEventListener("focus", upd);
    inp.addEventListener("keydown", function (e) {
      var as = d.querySelectorAll("a[data-i]");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!as.length) return; e.preventDefault(); act = (act + (e.key === "ArrowDown" ? 1 : -1) + as.length) % as.length; Array.prototype.forEach.call(as, function (x, i) { x.classList.toggle("act", i === act); }); as[act].scrollIntoView({ block: "nearest" }); }
      else if (e.key === "Enter") { e.preventDefault(); if (!D) return; var i = act >= 0 ? +as[act].getAttribute("data-i") : 0; if (inp.value.trim()) { var r = find(D, inp.value); if (act < 0 && !r.st.length && (r.ind.length || r.reg.length)) i = items.findIndex(function (x) { return x.g; }); } go(i); }
      else if (e.key === "Escape") d.hidden = true;
    });
    document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) d.hidden = true; });
    return inp;
  }
  root.SmartFind = { attach: attach, find: function (q) { return load().then(function (D) { return find(D, q); }); }, norm: norm, cho: cho, match: function (o, q) { var qn = norm(q); if (!qn) return true; var n = norm(o.name), al = ALIAS[qn] ? norm(ALIAS[qn]) : null; return n.indexOf(qn) >= 0 || (al && n.indexOf(al) >= 0) || o.code.indexOf(q) >= 0 || (/^[ㄱ-ㅎ]+$/.test(qn) && cho(n).indexOf(qn) >= 0) || norm(o.sgg || "").indexOf(qn) >= 0; }, recent: recent };
})(window);
