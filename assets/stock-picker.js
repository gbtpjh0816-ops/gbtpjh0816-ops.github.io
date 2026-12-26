/* 종목 목록 고르기(펼침): 유가증권시장·코스닥시장 전 종목을 업종·5극3특 권역·이름으로 거르고 시가총액·등락률·이름 순으로 정렬해 고른다.
 * StockPicker.mount(host, { multi: false, onPick: function (code) {} })
 * StockPicker.mount(host, { multi: true, max: 20, onMany: function (codes) {}, has: function (code) { return bool; } }) */
(function (root) {
  "use strict";
  var SHORT = { "10": "식료품", "11": "음료", "12": "담배", "13": "섬유", "14": "의복", "15": "가죽·신발", "16": "목재", "17": "종이", "18": "인쇄", "19": "석유정제", "20": "화학", "21": "의약품", "22": "고무·플라스틱", "23": "비금속광물", "24": "1차 금속", "25": "금속가공", "26": "전자부품·통신장비", "27": "의료·정밀기기", "28": "전기장비", "29": "기계", "30": "자동차", "31": "기타 운송장비", "32": "가구", "33": "기타 제품", "35": "전기·가스", "41": "종합건설", "42": "전문건설", "45": "자동차 판매", "46": "도매", "47": "소매", "49": "육상운송", "50": "수상운송", "51": "항공운송", "52": "창고·운송서비스", "55": "숙박", "56": "음식점", "58": "출판·소프트웨어", "59": "영상·방송제작", "60": "방송", "61": "통신", "62": "IT서비스", "63": "정보서비스", "64": "금융", "65": "보험", "66": "금융서비스", "68": "부동산", "70": "연구개발", "71": "전문서비스", "72": "엔지니어링", "73": "기타 과학기술", "74": "사업시설관리", "75": "사업지원", "76": "임대업", "85": "교육", "86": "보건", "90": "창작·예술", "91": "스포츠·오락", "96": "기타 개인서비스" };
  var SIDO = { "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주" };
  var KW = [["sd", "수도권", ["11", "23", "31"]], ["dn", "동남권", ["21", "26", "38"]], ["dg", "대경권", ["22", "37"]], ["jb", "중부권", ["25", "29", "33", "34"]], ["hn", "호남권", ["24", "36"]], ["gw", "강원", ["32"]], ["jn", "전북", ["35"]], ["jj", "제주", ["39"]]];
  var DATA = null, PX = !!(root.GB && root.GB.vault && root.GB.vault.unlocked()); // PX: 시세 열을 보여도 되는가(관리자)
  function load() {
    if (DATA) return DATA;
    var ADM = window.GB && GB.vault && GB.vault.unlocked(); // 관리자: 시세 포함 목록(금고), 일반: 시세 없는 상장기업 목록
    DATA = (ADM && GB.json ? GB.json("data/market/stocks.json") : fetch("data/market/companies.json").then(function (r) { return r.json(); })).then(function (S) {
      var C = function (n) { return S.cols.indexOf(n); };
      return { date: S.meta.date, rows: S.rows.map(function (r) { var o = { code: r[C("종목코드")], name: r[C("종목명")], m: String(r[C("시장(0 유가증권·1 코스닥)")]), close: r[C("종가(원)")], rate: r[C("등락률(%)")], cap: r[C("시가총액(억 원)")] || 0, r1y: r[C("1년 수익률(%)")], sido: String(r[C("본사 시도 코드")] || ""), sgg: r[C("본사 시군구")] || "", ind: String(r[C("업종 코드(한국표준산업분류)")] || "") }; o.ind2 = o.ind.slice(0, 2); return o; }) };
    });
    return DATA;
  }
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function eok(v) { return Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v) + "억"; }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function mount(host, opt) {
    if (typeof host === "string") host = document.getElementById(host);
    if (!host) return; opt = opt || {};
    var st = { m: "0", ind: "", kw: "", sido: "", sgg: "", q: "", sort: PX ? "cap" : "name", dir: PX ? -1 : 1, n: 100 }, lab = "", picked = [], D = null, max = opt.max || 20;
    host.classList.add("spk");
    host.innerHTML = '<button type="button" class="spk-tg" aria-expanded="false"><span>▾</span> 코스피·코스닥 전체 종목 목록에서 ' + (opt.multi ? "여러 개 골라 비교하기" : "고르기") + '</button><div class="spk-p" hidden>' +
      '<div class="spk-bar"><span class="spk-seg" data-k="m"><button data-v="0" class="on">코스피</button><button data-v="1">코스닥</button><button data-v="">전체</button></span>' +
      '<select data-k="ind" aria-label="업종"><option value="">전체 업종</option></select><select data-k="kw" aria-label="5극3특 권역"><option value="">전체 권역</option>' + KW.map(function (k) { return '<option value="' + k[0] + '">' + k[1] + "</option>"; }).join("") + "</select>" +
      '<input type="search" data-k="q" placeholder="목록 안에서 거르기(이름·초성·코드·시군구)">' +
      '<span class="spk-seg" data-k="sort">' + (PX ? '<button data-v="cap" class="on">시가총액순</button><button data-v="rate">등락률순</button><button data-v="r1y">1년 수익률순</button><button data-v="name">이름순</button>' : '<button data-v="name" class="on">이름순</button>') + '</span></div>' +
      '<p class="spk-n"></p><div class="spk-l"></div>' +
      (opt.multi ? '<div class="spk-f"><b class="spk-c">선택 0개</b><button type="button" class="spk-top">보이는 상위 5개 선택</button><button type="button" class="spk-clr">선택 해제</button><button type="button" class="spk-go">비교 차트에 넣기</button></div>' : "") + "</div>";
    var tg = host.querySelector(".spk-tg"), P = host.querySelector(".spk-p");
    tg.onclick = function () { var open = P.hidden; P.hidden = !open; tg.setAttribute("aria-expanded", open ? "true" : "false"); tg.firstChild.textContent = open ? "▴" : "▾"; if (open) load().then(function (d) { D = d; fillInd(); draw(); }); };
    Array.prototype.forEach.call(host.querySelectorAll(".spk-seg"), function (sgEl) { Array.prototype.forEach.call(sgEl.children, function (b) { b.onclick = function () { Array.prototype.forEach.call(sgEl.children, function (x) { x.classList.toggle("on", x === b); }); st[sgEl.getAttribute("data-k")] = b.getAttribute("data-v"); if (sgEl.getAttribute("data-k") === "sort") st.dir = st.sort === "name" ? 1 : -1; st.n = 100; draw(); }; }); });
    Array.prototype.forEach.call(host.querySelectorAll("select,input[data-k]"), function (el) { el.addEventListener(el.tagName === "INPUT" ? "input" : "change", function () { st[el.getAttribute("data-k")] = el.value.trim(); if (el.getAttribute("data-k") !== "q") { st.sido = ""; st.sgg = ""; lab = ""; } st.n = 100; draw(); }); });
    function fillInd() { var c = {}; D.rows.forEach(function (o) { if (o.ind2) c[o.ind2] = (c[o.ind2] || 0) + 1; }); host.querySelector('select[data-k="ind"]').innerHTML = '<option value="">전체 업종</option>' + Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).map(function (k) { return '<option value="' + k + '"' + (k === st.ind ? " selected" : "") + ">" + (SHORT[k] || k) + " (" + c[k] + ")</option>"; }).join(""); }
    function rows() {
      var kw = KW.filter(function (k) { return k[0] === st.kw; })[0], q = st.q.toLowerCase();
      var L = D.rows.filter(function (o) { return (!st.m || o.m === st.m) && (!st.ind || o.ind2 === st.ind) && (!kw || kw[2].indexOf(o.sido) >= 0) && (!st.sido || o.sido === st.sido) && (!st.sgg || o.sido + "|" + o.sgg === st.sgg) && (!q || (root.SmartFind ? root.SmartFind.match(o, st.q) : (o.name.toLowerCase().indexOf(q) >= 0 || o.code.indexOf(q) >= 0 || (o.sgg || "").indexOf(q) >= 0))); });
      var k = st.sort, d = st.dir;
      L.sort(function (a, b) {
        if (k === "name" || k === "ind") { var x = k === "name" ? a.name : (SHORT[a.ind2] || "") + a.sgg, y = k === "name" ? b.name : (SHORT[b.ind2] || "") + b.sgg; return x.localeCompare(y, "ko") * d; }
        var p = a[k], q2 = b[k], np = p === null || p === undefined || !isFinite(p), nq = q2 === null || q2 === undefined || !isFinite(q2);
        if (np && nq) return 0; if (np) return 1; if (nq) return -1; return (p - q2) * d;
      });
      return L;
    }
    function isIn(c) { return picked.indexOf(c) >= 0 || (opt.has && opt.has(c)); }
    function draw() {
      if (!D) return; var L = rows();
      host.querySelector(".spk-n").textContent = (lab ? "‘" + lab + "’ · " : "") + fmt(L.length) + "개 종목 · " + D.date.slice(0, 4) + "." + D.date.slice(4, 6) + "." + D.date.slice(6) + (PX ? " 종가 · " : " 상장 기준 · ") + (opt.multi ? "체크해서 여러 개 고른 뒤 아래 단추를 누르십시오(최대 " + max + "개)" : "이름을 누르면 바로 엽니다");
      var hd = function (k, t, l) { return '<th data-s="' + k + '"' + (l ? ' class="l' : ' class="') + (st.sort === k ? (st.dir > 0 ? " asc" : " desc") : "") + '" title="누르면 내림차순·오름차순">' + t + "</th>"; };
      var h = '<table class="nosort"><tr>' + (opt.multi ? "<th></th>" : "") + '<th class="l">순위</th>' + hd("name", "종목", 1) + hd("ind", "업종 · 본사", 1) + (PX ? hd("close", "종가") + hd("rate", "등락률") + hd("cap", "시가총액") + hd("r1y", "1년") : "") + "</tr>";
      L.slice(0, st.n).forEach(function (o, i) { var on = isIn(o.code);
        h += '<tr data-c="' + o.code + '"' + (on ? ' class="on"' : "") + ">" + (opt.multi ? '<td><input type="checkbox" aria-label="' + esc(o.name) + ' 고르기"' + (on ? " checked" : "") + (opt.has && opt.has(o.code) ? " disabled" : "") + "></td>" : "") + '<td class="l">' + (i + 1) + '</td><td class="l"><a>' + esc(o.name) + "</a> <small>" + o.code + (st.m ? "" : " · " + (o.m === "0" ? "코스피" : "코스닥")) + '</small></td><td class="l"><small>' + (SHORT[o.ind2] || "-") + " · " + (SIDO[o.sido] ? SIDO[o.sido] + " " + o.sgg : "-") + "</small></td>" + (PX ? "<td>" + fmt(o.close) + '</td><td class="' + (o.rate > 0 ? "up" : o.rate < 0 ? "dn" : "") + '">' + sg(o.rate, 2) + "%</td><td>" + eok(o.cap) + '</td><td class="' + (o.r1y > 0 ? "up" : o.r1y < 0 ? "dn" : "") + '">' + sg(o.r1y, 1) + "%</td>" : "") + "</tr>"; });
      h += "</table>" + (L.length > st.n ? '<button type="button" class="spk-more">' + fmt(Math.min(200, L.length - st.n)) + "개 더 보기 (남은 " + fmt(L.length - st.n) + "개)</button>" : "");
      var box = host.querySelector(".spk-l"); box.innerHTML = h;
      Array.prototype.forEach.call(box.querySelectorAll("tr[data-c]"), function (tr) {
        var c = tr.getAttribute("data-c");
        if (opt.multi) { var cb = tr.querySelector("input"); tr.onclick = function (e) { if (cb.disabled) return; if (e.target !== cb) cb.checked = !cb.checked; var k = picked.indexOf(c); if (cb.checked && k < 0) { if (picked.length + (opt.count ? opt.count() : 0) >= max) { cb.checked = false; alert("비교는 " + max + "개까지 고를 수 있습니다."); return; } picked.push(c); } else if (!cb.checked && k >= 0) picked.splice(k, 1); tr.classList.toggle("on", cb.checked); foot(); }; }
        else tr.querySelector("a").onclick = tr.onclick = function () { P.hidden = true; tg.setAttribute("aria-expanded", "false"); tg.firstChild.textContent = "▾"; if (opt.onPick) opt.onPick(c); window.scrollTo({ top: 0, behavior: "smooth" }); };
      });
      Array.prototype.forEach.call(box.querySelectorAll("th[data-s]"), function (th) { th.onclick = function () { var k = th.getAttribute("data-s"); if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = (k === "name" || k === "ind") ? 1 : -1; } st.n = 100; Array.prototype.forEach.call(host.querySelectorAll('.spk-seg[data-k="sort"] button'), function (b) { b.classList.toggle("on", b.getAttribute("data-v") === st.sort); }); draw(); }; });
      var mo = box.querySelector(".spk-more"); if (mo) mo.onclick = function () { st.n += 200; draw(); };
      foot();
    }
    function foot() {
      if (!opt.multi) return;
      host.querySelector(".spk-c").textContent = "선택 " + picked.length + "개";
      host.querySelector(".spk-go").disabled = !picked.length;
    }
    if (opt.multi) {
      host.querySelector(".spk-top").onclick = function () { rows().slice(0, 5).forEach(function (o) { if (!isIn(o.code) && picked.length + (opt.count ? opt.count() : 0) < max) picked.push(o.code); }); draw(); };
      host.querySelector(".spk-clr").onclick = function () { picked = []; draw(); };
      host.querySelector(".spk-go").onclick = function () { var c = picked.slice(); picked = []; if (opt.onMany) opt.onMany(c); draw(); };
    }
    var api = { refresh: draw, open: function () { if (P.hidden) tg.click(); },
      filter: function (f, label) { /* 스마트 검색에서 업종·지역으로 고른 묶음을 목록으로 펼침 */
        st.m = f.m !== undefined ? f.m : st.m; st.ind = f.ind || ""; st.kw = f.kw || ""; st.sido = f.sido || ""; st.sgg = f.sgg || ""; st.q = ""; st.n = 100; lab = label || "";
        Array.prototype.forEach.call(host.querySelectorAll('.spk-seg[data-k="m"] button'), function (b) { b.classList.toggle("on", b.getAttribute("data-v") === st.m); });
        var ks = host.querySelector('select[data-k="kw"]'); if (ks) ks.value = st.kw; var qi = host.querySelector('input[data-k="q"]'); if (qi) qi.value = "";
        var run = function () { var is = host.querySelector('select[data-k="ind"]'); if (is) is.value = st.ind; draw(); host.scrollIntoView({ behavior: "smooth", block: "start" }); };
        if (P.hidden) { P.hidden = false; tg.setAttribute("aria-expanded", "true"); tg.firstChild.textContent = "▴"; load().then(function (d) { D = d; fillInd(); run(); }); } else run();
      } };
    root.StockPicker.last = api;
    return api;
  }
  root.StockPicker = { mount: mount };
})(window);
