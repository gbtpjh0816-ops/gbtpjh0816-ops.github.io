/* 모의투자(관리자 전용): 타임머신(그때 샀더라면) · 모의 계좌(오늘부터 / 과거로 돌아가기) · 기록실(업적·도전 기록)
 * 시세: data/market/stocks.json · hist/연도/묶음.json(관리자 금고, 화면에서 풀어 읽음) · day/adj.json(기준가 조정) · 지수·금리: daily_long.json
 * 계좌는 이 브라우저 localStorage 에만 둔다(서버로 보내지 않음). */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var NS = 50, KEY = "gbs.mock.v1", FEE0 = 0.00015;
  var S = null, D = null, R = [], BY = {}, CAL = [], LAST = "", YEARS = [];
  var KOSPI = null, KOSDAQ = null, CD = null;
  /* 해외 종목(관리자 금고 world/stk: 한국투자증권 오픈API 해외주식 기간별시세, 수정주가): 코드는 "거래소:심볼" */
  var XG = { US: "미국", TSE: "일본", HKS: "홍콩", SHS: "중국", SZS: "중국", HSX: "베트남" };
  var EXN = { NAS: "나스닥", NYS: "뉴욕", AMS: "아멕스", TSE: "도쿄", HKS: "홍콩", SHS: "상해", SZS: "심천", HSX: "호치민" };
  var CUR = { US: "달러", TSE: "엔", HKS: "홍콩달러", SHS: "위안", SZS: "위안", HSX: "동" };
  var XDEC = { US: 2, TSE: 0, HKS: 2, SHS: 2, SZS: 2, HSX: 0 };
  var FXK = { US: "usd", TSE: "jpy", HKS: "hkd", SHS: "cny", SZS: "cny", HSX: "vnd" }, FXS = {}, PER = {}, XNOFX = [], HR = {}, FEEX0 = 0.0025;
  function isX(c) { return String(c).indexOf(":") > 0; }
  function mkt(o) { return isX(o.code) ? (XG[o.grp] || "해외") + " " + (EXN[o.ex] || o.ex) : o.m === "0" ? "코스피" : "코스닥"; }
  function lpx(o, v) { return isX(o.code) ? fmt(v, v < 100 && o.grp !== "HSX" ? 2 : XDEC[o.grp]) + CUR[o.grp] : fmt(v) + "원"; } /* 현지 통화 가격 */
  function fxAt(code, d) { if (!isX(code)) return 1; var o = BY[code], s = o && FXS[o.grp]; if (!s) return null; var v = at(s, d); return v ? v / PER[o.grp] : null; }
  var SF = {}, HC = {};
  var esc = function (t) { return window.GB && GB.escapeHtml ? GB.escapeHtml(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  /* ── 숫자·날짜 ── */
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sg(v, d) { return v === null || v === undefined || !isFinite(v) ? "-" : (v > 0 ? "+" : "") + fmt(v, d); }
  function cls(v) { return v > 1e-9 ? "up" : v < -1e-9 ? "dn" : "fl"; }
  function krw(v) { /* 1억 2,345만 6,789원 */
    if (v === null || !isFinite(v)) return "-"; var neg = v < 0; v = Math.round(Math.abs(v));
    var e = Math.floor(v / 1e8), m = Math.floor((v % 1e8) / 1e4), w = v % 1e4, p = [];
    if (e) p.push(fmt(e) + "억"); if (m) p.push(fmt(m) + "만"); if (w || !p.length) p.push(fmt(w));
    return (neg ? "-" : "") + p.join(" ") + (w || p.length === 1 && !e && !m ? "원" : " 원");
  }
  function krwS(v) { /* 만 원 단위로 반올림: 1억 2,346만 원 */
    if (v === null || !isFinite(v)) return "-"; var neg = v < 0, a = Math.abs(v);
    if (a < 1e4) return (neg ? "-" : "") + fmt(a) + "원";
    var t = Math.round(a / 1e4), e = Math.floor(t / 1e4), m = t % 1e4;
    return (neg ? "-" : "") + (e ? fmt(e) + "억" + (m ? " " : "") : "") + (m ? fmt(m) + "만" : "") + " 원";
  }
  function ax(v) { var a = Math.abs(v); return a >= 1e8 ? fmt(v / 1e8, a >= 1e9 ? 0 : 1) + "억" : a >= 1e4 ? fmt(v / 1e4) + "만" : fmt(v); }
  function num(s) { var v = Number(String(s || "").replace(/[^\d.]/g, "")); return isFinite(v) ? v : 0; }
  function dt(s) { return s ? s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8) : "-"; }
  function wd(s) { return "일월화수목금토".charAt(new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))).getUTCDay()); }
  function toIso(s) { return s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8); }
  function fromIso(s) { return String(s || "").replace(/-/g, ""); }
  function days(a, b) { var f = function (s) { return Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); }; return Math.round((f(b) - f(a)) / 864e5); }
  function shiftY(s, n) { var y = +s.slice(0, 4) - n, m = s.slice(4, 6), d = +s.slice(6, 8), last = new Date(Date.UTC(y, +m, 0)).getUTCDate(); return y + m + ("0" + Math.min(d, last)).slice(-2); }
  function lb(a, x) { var lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { var md = (lo + hi) >> 1; if (a[md] <= x) { r = md; lo = md + 1; } else hi = md - 1; } return r; } /* x 이하 마지막 */
  function ge(a, x) { var lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { var md = (lo + hi) >> 1; if (a[md] >= x) { r = md; hi = md - 1; } else lo = md + 1; } return r; } /* x 이상 처음 */
  function shard(c) { var s = 0; for (var i = 0; i < c.length; i++) s += (i + 1) * c.charCodeAt(i); return s % NS; }
  function xi(code, h, d) { var i = lb(h.d, d); if (i >= 0 && h.d[i] === d && BY[code] && BY[code].grp === "US") i--; return i; } /* 해외: 한국 날짜 d 에 알 수 있는 마지막 현지 종가 자리 */
  function xUpTo(code, h, d) { if (!isX(code)) return rawUpTo(h, d); var i = xi(code, h, d); return i < 0 ? null : h.raw[i]; }
  function gX(t) { if (!isX(t.code)) return 1; var h = HR[t.code], p0 = h ? xUpTo(t.code, h, t.d) : null; if (!p0) return 1; var r = t.px / p0; return Math.abs(r - 1) < 1e-6 ? 1 : r; }
  function tAmt(t) { return t.q * t.px * (t.fx || 1); }
  function pxK(code, d) { var h = HR[code], p = h ? xUpTo(code, h, d) : null, f = fxAt(code, d); return p && f ? p * f : null; }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function asof(t) { var e = document.getElementById("hall-asof"); if (e) e.textContent = t; }

  /* 증권거래세(농어촌특별세 포함, 판 날 기준) */
  function taxRate(d) { var y = +d.slice(0, 4); return y <= 2020 ? 0.0025 : y <= 2022 ? 0.0023 : y === 2023 ? 0.002 : y === 2024 ? 0.0018 : y === 2025 ? 0.0015 : 0.002; }

  /* ── 자료 ── */
  function shardFile(y, sh) { var k = y + "/" + sh; if (!SF[k]) SF[k] = J("data/market/hist/" + y + "/" + ("0" + sh).slice(-2) + ".json").catch(function () { return null; }); return SF[k]; }
  function hist(code) {
    if (HC[code]) return HC[code];
    if (isX(code)) {
      var xo = BY[code];
      HC[code] = (xo ? J("data/market/" + xo.f) : Promise.reject(new Error(code))).then(function (j) {
        var d = [], c = [];
        for (var i = 0; i < j.d.length; i++) { var r = j.v[i]; if (r && r[3] > 0) { d.push(j.d[i]); c.push(r[3]); } }
        return (HR[code] = { code: code, d: d, raw: c, adj: c });
      }, function () { delete HC[code]; return { code: code, d: [], raw: [], adj: [] }; });
      return HC[code];
    }
    var sh = shard(code);
    HC[code] = Promise.all(YEARS.map(function (y) { return shardFile(y, sh); })).then(function (parts) {
      var d = [], c = [];
      parts.forEach(function (j) { if (!j || !j.s || !j.s[code]) return; var a = j.s[code]; for (var i = 0; i < j.d.length; i++) if (a[i] !== null && a[i] !== undefined && a[i] > 0) { d.push(j.d[i]); c.push(a[i]); } });
      return (HR[code] = { code: code, d: d, raw: c, adj: Adj.series(code, d, c) });
    });
    return HC[code];
  }
  function ser(o) { var t = [], v = []; if (!o) return { t: t, v: v }; for (var i = 0; i < o.t.length; i++) if (o.v[i] !== null && o.v[i] !== undefined) { t.push(o.t[i]); v.push(o.v[i]); } return { t: t, v: v }; }
  function at(s, d) { var i = lb(s.t, d); return i < 0 ? null : s.v[i]; }
  function rawOn(h, d) { var i = lb(h.d, d); return i >= 0 && h.d[i] === d ? h.raw[i] : null; }
  function rawUpTo(h, d) { var i = lb(h.d, d); return i < 0 ? null : h.raw[i]; }
  function F(code, b, e) { if (isX(code)) return 1; var m = Adj.between(code, b, e); return m > 0 ? 1 / m : 1; } /* b 뒤 ~ e 까지 기준가 조정 → 보유 수량 배율 */

  /* ── 저장 ── */
  var ST = { v: 1, acc: [], cur: null, tm: [] };
  function load() { try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.v === 1) { ST = s; ST.acc = ST.acc || []; ST.tm = ST.tm || []; } } catch (e) {} }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(ST)); return true; } catch (e) { if (window.GB && GB.toast) GB.toast("이 브라우저에 저장하지 못했습니다(저장 공간 또는 개인정보 보호 모드)."); return false; } }
  function curAcc() { for (var i = 0; i < ST.acc.length; i++) if (ST.acc[i].id === ST.cur) return ST.acc[i]; return ST.acc[0] || null; }
  function nowOf(a) { return a.mode === "live" ? LAST : a.now; }

  /* ── 그래프(상자 너비에 맞춰 그려 글자가 커지지 않게) ── */
  var LASTC = {}, RZ = 0;
  window.addEventListener("resize", function () { clearTimeout(RZ); RZ = setTimeout(function () { Object.keys(LASTC).forEach(function (k) { var a = LASTC[k]; if (a[0].offsetParent) chart(a[0], a[1], a[2], a[3]); }); }, 150); });
  function chart(box, dates, series, o) {
    o = o || {}; LASTC[box.id] = [box, dates, series, o];
    var svg = box.querySelector("svg"), tip = box.querySelector(".tip"), H = +svg.getAttribute("data-h") || 300, W = Math.max(300, Math.round(box.clientWidth || 760)), L = 62, Rr = 12, T = 14, B = 28;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    var lo = Infinity, hi = -Infinity; series.forEach(function (s) { s.v.forEach(function (x) { if (x !== null && isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }); });
    if (!isFinite(lo) || dates.length < 2) { svg.innerHTML = '<text x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle" font-size="13" fill="#5d6778">거래일이 이틀 이상 쌓이면 흐름이 그려집니다</text>'; return; }
    if (hi - lo < Math.max(1, Math.abs(hi) * 1e-6)) { var mid = (hi + lo) / 2, w = Math.abs(mid) * 0.05 + 1; hi = mid + w; lo = mid - w; } /* 값이 거의 같으면(계산 오차 수준) 폭을 벌려 눈금이 무한히 생기지 않게 */
    var pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    var raw = (hi - lo) / 5, st = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / st; st *= r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1;
    var n = dates.length, X = function (i) { return L + (n < 2 ? 0 : i / (n - 1)) * (W - L - Rr); }, Y = function (v) { return T + (1 - (v - lo) / (hi - lo)) * (H - T - B); };
    var g = "";
    for (var y = Math.ceil(lo / st) * st, gi = 0; y <= hi && gi < 20; y += st, gi++) g += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(y).toFixed(1) + '" y2="' + Y(y).toFixed(1) + '" stroke="#e8ecf2"/><text x="' + (L - 6) + '" y="' + (Y(y) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#5d6778">' + (o.fy ? o.fy(y) : ax(y)) + "</text>";
    if (o.base !== undefined && o.base > lo && o.base < hi) g += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(o.base).toFixed(1) + '" y2="' + Y(o.base).toFixed(1) + '" stroke="#9aa3b2" stroke-dasharray="2 3"/>';
    var nt = Math.max(2, Math.min(6, n, Math.floor((W - L - Rr) / 78) + 1)), lastLab = "";
    for (var k = 0; k < nt; k++) { var i = Math.round(k * (n - 1) / Math.max(1, nt - 1)), lab = dates[i].slice(0, 4) + "." + dates[i].slice(4, 6); if (lab === lastLab) continue; lastLab = lab; g += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (k === 0 ? "start" : k === nt - 1 ? "end" : "middle") + '" font-size="11" fill="#5d6778">' + lab + "</text>"; }
    series.slice().reverse().forEach(function (s) {
      var p = "", pen = false;
      s.v.forEach(function (v, i) { if (v === null || !isFinite(v)) { pen = false; return; } p += (pen ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); pen = true; });
      g += '<path d="' + p + '" fill="none" stroke="' + s.c + '" stroke-width="' + (s.w || 2) + '"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : "") + ' stroke-linejoin="round"/>';
    });
    g += '<line class="hv" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" stroke="#102347" stroke-width="1" opacity="0"/>';
    svg.innerHTML = g; // verify-xss: 확인(숫자와 고정 글자만)
    var hv = svg.querySelector(".hv");
    function move(ev) {
      var rc = svg.getBoundingClientRect(), x = (ev.clientX - rc.left) / rc.width * W, i = Math.max(0, Math.min(n - 1, Math.round((x - L) / (W - L - Rr) * (n - 1))));
      hv.setAttribute("x1", X(i)); hv.setAttribute("x2", X(i)); hv.setAttribute("opacity", ".35");
      tip.innerHTML = "<b>" + dt(dates[i]) + "</b><br>" + series.map(function (s) { var v = s.v[i]; return '<span style="color:' + (s.tc || "#fff") + '">' + esc(s.n) + "</span> " + (v === null || !isFinite(v) ? "-" : o.ft ? o.ft(v) : krwS(v)); }).join("<br>"); // verify-xss: 확인(이름은 esc)
      tip.hidden = false; var left = X(i) / W * rc.width; tip.style.left = Math.min(rc.width - tip.offsetWidth - 4, Math.max(4, left + 12)) + "px";
    }
    svg.onpointermove = move; svg.onpointerdown = move; svg.onpointerleave = function () { tip.hidden = true; hv.setAttribute("opacity", "0"); };
  }

  /* ── 종목 검색 ── */
  function finder(inp, drop, onPick, opt) {
    var hits = [], sel = -1; opt = opt || {};
    function pick(o) { drop.hidden = true; inp.value = ""; onPick(o); }
    inp.addEventListener("input", function () {
      var q = inp.value.trim(); sel = -1; if (!q || !R.length) { drop.hidden = true; return; }
      var ql = q.toLowerCase();
      hits = R.filter(function (o) { return o.name.toLowerCase().indexOf(ql) >= 0 || o.code.toLowerCase().indexOf(ql) >= 0 || (o.en && o.en.toLowerCase().indexOf(ql) >= 0); }).sort(function (x, y) { var pre = function (o) { return o.name.toLowerCase().indexOf(ql) === 0 || (o.sym && o.sym.toLowerCase() === ql) ? 0 : 1; }; return pre(x) - pre(y) || (isX(x.code) ? 1 : 0) - (isX(y.code) ? 1 : 0) || y.cap - x.cap; }).slice(0, 15);
      var hidePx = opt.hidePrice && opt.hidePrice();
      drop.innerHTML = hits.length ? hits.map(function (o, i) { return '<a data-i="' + i + '"><span><b>' + esc(o.name) + "</b> <small>" + esc(isX(o.code) ? o.sym : o.code) + " · " + mkt(o) + "</small></span>" + (hidePx ? "" : '<small>' + lpx(o, o.close) + "</small>") + "</a>"; }).join("") : '<a style="cursor:default"><small>일치하는 종목이 없습니다</small></a>'; // verify-xss: 확인(자료 글자는 esc)
      drop.hidden = false;
      Array.prototype.forEach.call(drop.querySelectorAll("a[data-i]"), function (a) { a.onclick = function () { pick(hits[+a.getAttribute("data-i")]); }; });
    });
    inp.addEventListener("keydown", function (e) {
      if (drop.hidden || !hits.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; Array.prototype.forEach.call(drop.children, function (a, i) { a.className = i === sel ? "act" : ""; }); }
      if (e.key === "Enter") { e.preventDefault(); pick(hits[sel < 0 ? 0 : sel]); }
      if (e.key === "Escape") drop.hidden = true;
    });
    document.addEventListener("click", function (e) { if (!drop.contains(e.target) && e.target !== inp) drop.hidden = true; });
  }
  function moneyInput(el) {
    el.addEventListener("blur", function () { var v = num(el.value); el.value = v ? fmt(v) : ""; });
  }
  function countUp(el, to, fmtf) {
    var t0 = null, dur = 900, from = 0;
    if (!window.requestAnimationFrame || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) { el.textContent = fmtf(to); return; }
    function step(ts) { if (t0 === null) t0 = ts; var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmtf(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); }
    requestAnimationFrame(step);
  }
  function xirr(fl) { /* fl: [{d, v}] → 연 수익률 */
    if (fl.length < 2) return null; var d0 = fl[0].d;
    function f(r) { var s = 0; fl.forEach(function (x) { s += x.v / Math.pow(1 + r, days(d0, x.d) / 365); }); return s; }
    var a = -0.9999, b = 10, fa = f(a), fb = f(b); if (!isFinite(fa) || !isFinite(fb) || fa * fb > 0) return null;
    for (var k = 0; k < 200; k++) { var m = (a + b) / 2, fm = f(m); if (fa * fm <= 0) { b = m; fb = fm; } else { a = m; fa = fm; } if (b - a < 1e-7) break; }
    return (a + b) / 2;
  }

  /* ══════════ 탭 ══════════ */
  var TAB = "tm";
  function setTab(t) {
    TAB = t; Array.prototype.forEach.call(document.querySelectorAll(".mtabs button"), function (b) { var on = b.getAttribute("data-tab") === t; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    ["tm", "acc", "fame"].forEach(function (k) { $("tab-" + k).hidden = k !== t; });
    try { history.replaceState(null, "", "#" + t); } catch (e) {}
    if (t === "acc") renderAcc(); if (t === "fame") renderFame();
  }
  Array.prototype.forEach.call(document.querySelectorAll(".mtabs button"), function (b) { b.onclick = function () { setTab(b.getAttribute("data-tab")); }; });

  /* ══════════ 타임머신 ══════════ */
  var TM = { o: null, mode: "lump" };
  function tmPresets() {
    var k20 = { i: -1, v: Infinity }; KOSPI.t.forEach(function (t, i) { if (t.slice(0, 4) === "2020" && KOSPI.v[i] < k20.v) k20 = { i: i, v: KOSPI.v[i] }; });
    var first = CAL[0], ytd = CAL[ge(CAL, LAST.slice(0, 4) + "0101")];
    var P = [["2020년 첫 거래일", first], ["2020년 코스피 최저일", KOSPI.t[k20.i]], ["3년 전", shiftY(LAST, 3)], ["1년 전", shiftY(LAST, 1)], ["올해 첫 거래일", ytd]];
    $("tmDates").innerHTML = P.filter(function (p) { return p[1] && p[1] >= first && p[1] < LAST; }).map(function (p) { return '<button type="button" data-d="' + p[1] + '">' + p[0] + " <small>" + dt(p[1]).slice(2) + "</small></button>"; }).join(""); // verify-xss: 확인(고정 글자·날짜)
    Array.prototype.forEach.call($("tmDates").querySelectorAll("button"), function (b) { b.onclick = function () { $("tmDate").value = toIso(b.getAttribute("data-d")); }; });
    $("tmDate").min = toIso(first); $("tmDate").max = toIso(LAST); if (!$("tmDate").value) $("tmDate").value = toIso(shiftY(LAST, 1));
    var A = [[1e6, "100만"], [1e7, "1,000만"], [5e7, "5,000만"], [1e8, "1억"]];
    $("tmAmts").innerHTML = A.map(function (a) { return '<button type="button" data-a="' + a[0] + '">' + a[1] + "</button>"; }).join("");
    Array.prototype.forEach.call($("tmAmts").querySelectorAll("button"), function (b) { b.onclick = function () { $("tmAmt").value = fmt(+b.getAttribute("data-a")); }; });
  }
  Array.prototype.forEach.call($("tmMode").querySelectorAll("button"), function (b) {
    b.onclick = function () { TM.mode = b.getAttribute("data-m"); Array.prototype.forEach.call($("tmMode").querySelectorAll("button"), function (x) { x.classList.toggle("on", x === b); }); $("tmAmtL").textContent = TM.mode === "dca" ? "매달 넣을 금액(원)" : "투자 금액(원)"; if (TM.mode === "dca" && num($("tmAmt").value) >= 1e7) $("tmAmt").value = fmt(1e6); };
  });
  moneyInput($("tmAmt"));
  function tmPick(o) { TM.o = o; $("tmPick").innerHTML = "<b>" + esc(o.name) + "</b> · " + esc(isX(o.code) ? o.sym : o.code) + " · " + mkt(o) + " · 최근 종가 " + lpx(o, o.close); $("tmGo").disabled = false; } // verify-xss: 확인(종목명 esc)
  $("tmGo").onclick = function () { tmRun(); };

  function tmRun(fromHist) {
    var o = TM.o, start = fromIso($("tmDate").value), amt = Math.floor(num($("tmAmt").value)), mode = TM.mode;
    if (!o) return; if (!start || start < CAL[0]) { $("tmNote").textContent = "날짜는 " + dt(CAL[0]) + " 이후로 고르십시오."; return; }
    if (start >= LAST) { $("tmNote").textContent = "마지막 자료일(" + dt(LAST) + ")보다 앞선 날을 고르십시오."; return; }
    if (amt < 1000) { $("tmNote").textContent = "금액을 1,000원 이상 넣으십시오."; return; }
    $("tmNote").textContent = "계산하는 중…"; $("tmGo").disabled = true;
    hist(o.code).then(function (h) {
      $("tmGo").disabled = false;
      var i0 = ge(h.d, start);
      if (i0 < 0 || i0 >= h.d.length - 1) { $("tmNote").textContent = "이 날짜 뒤로 이 종목의 주가 자료가 충분하지 않습니다."; return; }
      var mk = CAL[ge(CAL, start)], note = "";
      if (h.d[i0] !== start) note = h.d[0] > start && i0 === 0 ? "고른 날에는 아직 주가 자료가 없어(상장 전 등) 첫 거래일 " + dt(h.d[i0]) + "에 샀다고 계산했습니다." : mk && mk < h.d[i0] ? "고른 날 이 종목의 거래가 없어(거래정지 등) 거래가 다시 이루어진 " + dt(h.d[i0]) + "에 샀다고 계산했습니다." : "고른 날은 거래일이 아니어서 다음 거래일 " + dt(h.d[i0]) + "에 샀다고 계산했습니다.";
      if (isX(o.code)) note += (note ? "<br>" : "") + "해외 주식은 산 날과 평가하는 날의 원/" + CUR[o.grp] + " 환율(한국은행 매매기준율)로 원화 환산했습니다. 비교는 코스피 지수입니다.";
      var IX = o.m === "1" ? KOSDAQ : KOSPI, ixName = o.m === "1" ? "코스닥 지수" : "코스피 지수";
      var dd = h.d.slice(i0), n = dd.length;
      /* 넣는 날: 한 번에 = 첫날, 매달 = 첫날 + 그 뒤 달마다 첫 거래일 */
      var dep = [0];
      if (mode === "dca") for (var i = 1; i < n; i++) if (dd[i].slice(0, 6) !== dd[i - 1].slice(0, 6)) dep.push(i);
      var cash = 0, units = 0, inv = 0, iu = 0, cdv = 0, shares = 0, k = 0, depSet = {};
      dep.forEach(function (j) { depSet[j] = 1; });
      var V = [], VI = [], VC = [], VN = [], fl = [];
      for (i = 0; i < n; i++) {
        var gi = i0 + i;
        if (i > 0) { var r = at(CD, dd[i - 1]); cdv *= Math.pow(1 + (r === null ? 0 : r) / 100 / 365, days(dd[i - 1], dd[i])); }
        if (depSet[i]) {
          cash += amt; inv += amt; fl.push({ d: dd[i], v: -amt });
          var fb = fxAt(o.code, dd[i]) || 0, pk0 = h.raw[gi] * fb, q = pk0 > 0 ? Math.floor(cash / pk0) : 0; cash -= q * pk0; shares += q; units += q * h.raw[gi] / h.adj[gi];
          var ivx = at(IX, dd[i]); if (ivx) iu += amt / ivx; cdv += amt; k++;
        }
        var fxd = fxAt(o.code, dd[i]); V.push(fxd ? units * h.adj[gi] * fxd + cash : null); var ix = at(IX, dd[i]); VI.push(ix ? iu * ix : null); VC.push(cdv); VN.push(inv);
      }
      var fin = V[n - 1], ret = fin / inv - 1, fI = VI[n - 1], fC = VC[n - 1];
      fl.push({ d: dd[n - 1], v: fin }); var ann = days(dd[0], dd[n - 1]) >= 365 ? xirr(fl) : null;
      /* 수익률 흐름(넣은 돈 대비)으로 최고·최저·최대 낙폭 */
      var best = { v: -Infinity, i: 0 }, worst = { v: Infinity, i: 0 }, peak = -Infinity, mdd = { v: 0, i: 0, p: 0 }, pk = 0;
      for (i = 0; i < n; i++) { var rr = V[i] / VN[i]; if (rr > best.v) best = { v: rr, i: i }; if (rr < worst.v) worst = { v: rr, i: i }; if (rr > peak) { peak = rr; pk = i; } var ddn = rr / peak - 1; if (ddn < mdd.v) mdd = { v: ddn, i: i, p: pk }; }
      var lastIx = IX.t[IX.t.length - 1], ixLag = lastIx < dd[n - 1] ? " · 지수는 " + dt(lastIx) + " 값까지" : "";
      /* 화면 */
      $("tmOut").hidden = false;
      $("tmHero").innerHTML = '<div class="k">' + esc(o.name) + " · " + dt(dd[0]) + "(" + wd(dd[0]) + ")" + (mode === "dca" ? "부터 매달 " + krwS(amt) + "씩 " + k + "번 투자" : "에 한 번에 투자") + "</div>" +
        '<div class="flow"><span class="from">' + krwS(inv) + '</span><span class="arr">→</span><span class="to" id="tmTo">' + krwS(0) + '</span><span class="pct ' + cls(ret) + '">' + sg(ret * 100, 1) + "%</span></div>" +
        '<div class="sub">' + dt(dd[n - 1]) + " 종가 기준 평가금액 <b>" + krw(fin) + "</b> · 손익 <b class=\"" + cls(fin - inv) + "\">" + (fin - inv >= 0 ? "+" : "") + krw(fin - inv) + "</b><br>" +
        (mode === "dca" ? "산 주식 " + fmt(shares) + "주(산 날 기준 수량)" : "산 주식 " + fmt(shares) + "주 · 1주 " + (isX(o.code) ? lpx(o, h.raw[i0]) + "(" + krwS(h.raw[i0] * fxAt(o.code, dd[0])) + ")" : fmt(h.raw[i0]) + "원") + " · 남은 현금 " + krw(V[0] - units * h.adj[i0] * (fxAt(o.code, dd[0]) || 1))) +
        (Adj.list(o.code, dd[0], dd[n - 1]).length ? "<br>그 사이 기준가 조정(액면분할 등)이 있어 주식 수와 값을 그 비율대로 고쳐 계산했습니다." : "") + (note ? "<br>" + note : "") + "</div>" +
        (fI ? '<div class="verdict' + (fin >= fI ? "" : " lose") + '">' + (fin >= fI ? ixName + "에 넣었을 때보다 " + krwS(fin - fI) + " 더 벌었습니다." : ixName + "에 넣었을 때보다 " + krwS(fI - fin) + " 덜 벌었습니다.") + "</div>" : ""); // verify-xss: 확인(종목명 esc, 나머지 숫자)
      countUp($("tmTo"), fin, krwS);
      var rows = [[esc(o.name), fin, true], [ixName + " 그대로", fI], ["CD 91일 금리로 굴렸다면", fC], ["그냥 넣어 둔 돈", inv]];
      $("tmVs").innerHTML = '<table class="vs"><tr><th class="l">넣은 곳</th><th>평가금액</th><th>수익률</th></tr>' + rows.map(function (r) { return "<tr" + (r[2] ? ' class="me"' : "") + '><td class="l">' + r[0] + "</td><td>" + krwS(r[1]) + '</td><td class="' + cls(r[1] / inv - 1) + '">' + (r[1] === null ? "-" : sg((r[1] / inv - 1) * 100, 1) + "%") + "</td></tr>"; }).join("") + "</table>"; // verify-xss: 확인(종목명 esc)
      var kp = [["연 환산 수익률", ann === null ? "-" : sg(ann * 100, 1) + "%", ann === null ? "기간이 1년 미만이라 연 환산하지 않음" : "돈을 넣은 날짜를 반영한 내부수익률"],
        ["보유 기간", fmt(days(dd[0], dd[n - 1])) + "일", fmt(n) + "거래일"],
        ["가장 많이 올랐을 때", sg((best.v - 1) * 100, 1) + "%", dt(dd[best.i])],
        ["가장 많이 빠졌을 때", sg((worst.v - 1) * 100, 1) + "%", dt(dd[worst.i])],
        ["최대 낙폭(고점 대비)", mdd.v < 0 ? sg(mdd.v * 100, 1) + "%" : "없음", mdd.v < 0 ? dt(dd[mdd.p]) + " → " + dt(dd[mdd.i]) : "계속 올랐음"],
        ["지금 1주 값", lpx(o, h.raw[h.d.length - 1]), "산 날 " + lpx(o, h.raw[i0]) + (isX(o.code) ? " · 원화 환산은 그날 환율" : "")]];
      $("tmKp").innerHTML = kp.map(function (x) { return "<div><b>" + x[0] + "</b><span>" + x[1] + "</span><em>" + x[2] + "</em></div>"; }).join("");
      var se = [{ n: o.name, v: V, c: "#102347", w: 2.4 }, { n: ixName, v: VI, c: "#9aa3b2", dash: "6 4", tc: "#cfd6e2" }, { n: "CD 91일 금리", v: VC, c: "#2a9d8f", dash: "2 3", tc: "#9fe0d6" }];
      if (mode === "dca") se.push({ n: "넣은 돈", v: VN, c: "#b8c1cf", w: 1.4, tc: "#cfd6e2" });
      chart($("tmCh"), dd, se, {});
      $("tmLg").innerHTML = se.map(function (s) { return '<span><i style="border-color:' + s.c + (s.dash ? ";border-top-style:dashed" : "") + '"></i>' + esc(s.n) + "</span>"; }).join(""); // verify-xss: 확인(esc)
      $("tmChN").textContent = dt(dd[0]) + " ~ " + dt(dd[n - 1]) + ixLag;
      $("tmNote").textContent = "";
      /* 기록 */
      var rec = { code: o.code, name: o.name, d: start, m: mode, a: amt, r: ret, f: fin, at: dd[n - 1] };
      ST.tm = ST.tm.filter(function (x) { return !(x.code === rec.code && x.d === rec.d && x.m === rec.m && x.a === rec.a); }); ST.tm.unshift(rec); ST.tm = ST.tm.slice(0, 12); save(); tmHist();
      if (!fromHist) $("tmOut").scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function () { $("tmGo").disabled = false; $("tmNote").textContent = "주가 자료를 불러오지 못했습니다."; });
  }
  function tmHist() {
    $("tmHistE").hidden = ST.tm.length > 0;
    $("tmHist").innerHTML = ST.tm.map(function (x, i) { return '<li><a data-i="' + i + '">' + esc(x.name) + " · " + dt(x.d) + " · " + (x.m === "dca" ? "매달 " : "") + krwS(x.a) + '</a> → <b class="' + cls(x.r) + '">' + sg(x.r * 100, 1) + "%</b> <small class=\"note\">(" + dt(x.at) + " 기준 " + krwS(x.f) + ")</small></li>"; }).join(""); // verify-xss: 확인(esc)
    Array.prototype.forEach.call($("tmHist").querySelectorAll("a[data-i]"), function (a) {
      a.onclick = function () { var x = ST.tm[+a.getAttribute("data-i")], o = BY[x.code]; if (!o) return; tmPick(o); $("tmDate").value = toIso(x.d); $("tmAmt").value = fmt(x.a); Array.prototype.forEach.call($("tmMode").querySelectorAll("button"), function (b) { if (b.getAttribute("data-m") === x.m) b.onclick(); }); $("tmAmt").value = fmt(x.a); tmRun(); };
    });
  }

  /* ══════════ 모의 계좌 ══════════ */
  /* a.trades 에는 매수(s:"b")·매도(s:"s")·충전(s:"d", v: 금액)이 날짜 순서대로 쌓인다. 수익률은 '넣은 돈 합계(시작 금액 + 충전)' 기준. */
  function isT(t) { return t.s === "b" || t.s === "s"; }
  function nT(a) { return a.trades.filter(isT).length; }
  function principal(a, upto) { var p = a.cash0; a.trades.forEach(function (t) { if (t.s === "d" && t.d <= upto) p += t.v; }); return p; }
  function addM(s, n) { var y = +s.slice(0, 4), m = +s.slice(4, 6) - 1 + n, d = +s.slice(6, 8); y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return y + ("0" + (m + 1)).slice(-2) + ("0" + Math.min(d, last)).slice(-2); }
  /* 거래를 순서대로 다시 계산: 현금·보유(수량·원가)·실현손익·비용 */
  function replay(a, upto) {
    var cash = a.cash0, pos = {}, real = 0, fee = 0, tax = 0, dep = 0;
    a.trades.forEach(function (t) {
      if (t.d > upto) return;
      if (t.s === "d") { cash += t.v; dep += t.v; return; }
      var p = pos[t.code] || (pos[t.code] = { q: 0, cost: 0, d: t.d, name: t.name });
      if (p.q > 0) p.q *= F(t.code, p.d, t.d); p.d = t.d;
      var amt = tAmt(t), uq = t.q * gX(t);
      if (t.s === "b") { cash -= amt + t.fee; p.q += uq; p.cost += amt + t.fee; }
      else { var part = p.q > 0 ? Math.min(1, uq / p.q) : 1, c = p.cost * part; cash += amt - t.fee - t.tax; real += amt - t.fee - t.tax - c; p.cost -= c; p.q -= uq; if (p.q < 1e-6) { p.q = 0; p.cost = 0; } }
      fee += t.fee; tax += t.tax || 0;
    });
    Object.keys(pos).forEach(function (c) { var p = pos[c]; if (p.q > 0) { p.q *= F(c, p.d, upto); p.d = upto; } else delete pos[c]; });
    return { cash: cash, pos: pos, real: real, fee: fee, tax: tax, dep: dep, prin: a.cash0 + dep };
  }
  /* 날마다 자산(시작일 ~ 기준일). 코스피 비교는 넣은 날에 같은 돈을 지수에 넣은 값 */
  function curve(a, H) {
    var now = nowOf(a), i0 = ge(CAL, a.start), i1 = lb(CAL, now); if (i0 < 0 || i1 < i0) return null;
    var dates = CAL.slice(i0, i1 + 1), cash = a.cash0, prin = a.cash0, q = {}, held = {}, ti = 0, tr = a.trades.filter(function (t) { return t.d <= now; });
    var k0 = at(KOSPI, dates[0]), ku = k0 ? a.cash0 / k0 : 0;
    var V = [], K = [], P = [], maxN = 0, maxHold = 0;
    dates.forEach(function (d, j) {
      if (j > 0) Object.keys(q).forEach(function (c) { if (q[c] > 0) { var f = F(c, dates[j - 1], d); if (f !== 1) q[c] *= f; } });
      while (ti < tr.length && tr[ti].d <= d) {
        var t = tr[ti++];
        if (t.s === "d") { cash += t.v; prin += t.v; var kd = at(KOSPI, d); if (kd) ku += t.v / kd; continue; }
        var amt = tAmt(t), uq = t.q * gX(t);
        if (t.s === "b") { cash -= amt + t.fee; q[t.code] = (q[t.code] || 0) + uq; if (held[t.code] === undefined) held[t.code] = j; }
        else { cash += amt - t.fee - t.tax; q[t.code] = (q[t.code] || 0) - uq; if (q[t.code] < 1e-6) { q[t.code] = 0; if (held[t.code] !== undefined) { maxHold = Math.max(maxHold, j - held[t.code]); delete held[t.code]; } } }
      }
      var v = cash, nh = 0;
      Object.keys(q).forEach(function (c) { if (q[c] > 0) { nh++; var px = pxK(c, d); if (px) v += q[c] * px; } });
      maxN = Math.max(maxN, nh); V.push(v); P.push(prin); var kx = at(KOSPI, d); K.push(kx && ku ? ku * kx : null);
    });
    Object.keys(held).forEach(function (c) { maxHold = Math.max(maxHold, dates.length - 1 - held[c]); });
    return { d: dates, v: V, k: K, p: P, maxN: maxN, maxHold: maxHold };
  }
  function loadH(a) { var cs = {}; a.trades.forEach(function (t) { if (isT(t)) cs[t.code] = 1; }); return Promise.all(Object.keys(cs).map(hist)).then(function (hs) { var H = {}; hs.forEach(function (h) { H[h.code] = h; }); return H; }); }
  function badges(a, c) {
    var mx = -Infinity, rec = false, peak = -Infinity, dip = false, n = c ? c.d.length : 0;
    if (c) c.v.forEach(function (v, i) { var r = v / c.p[i]; mx = Math.max(mx, r - 1); if (r > peak) { if (dip) rec = true; peak = r; dip = false; } else if (r / peak - 1 <= -0.15) dip = true; });
    var ret = n ? c.v[n - 1] / c.p[n - 1] - 1 : 0, kr = n && c.k[n - 1] ? c.k[n - 1] / c.p[n - 1] - 1 : null;
    return [
      ["첫 거래", "주식을 한 번 이상 사고팔기", nT(a) > 0],
      ["나눠 담기", "서로 다른 종목 5개를 한꺼번에 보유", c && c.maxN >= 5],
      ["수익률 +10%", "넣은 돈보다 자산이 10% 이상 늘기", mx >= 0.1],
      ["수익률 +30%", "넣은 돈보다 자산이 30% 이상 늘기", mx >= 0.3],
      ["두 배", "자산이 넣은 돈의 두 배 이상", mx >= 1],
      ["코스피 넘기", "20거래일 이상 운용하고 지금 수익률이 같은 날 같은 돈을 넣은 코스피보다 높기", n > 20 && kr !== null && ret > kr],
      ["다시 일어서기", "고점보다 15% 이상 빠졌다가 고점을 되찾기", rec],
      ["1년 보유", "한 종목을 팔지 않고 245거래일(약 1년) 이상 보유", c && c.maxHold >= 245]
    ];
  }
  function resetOD() { OD = { o: null, h: null, side: "b", pend: null }; }

  var OD = { o: null, h: null, side: "b", pend: null };
  function newForm(box) {
    var y1 = shiftY(LAST, 1), first = CAL[0];
    box.innerHTML = '<div class="newacc"><div class="frm">' +
      '<div class="fld"><label for="nNm">계좌 이름</label><input id="nNm" type="text" maxlength="20" value="모의 계좌 ' + (ST.acc.length + 1) + '"></div>' +
      '<div class="fld"><span class="lb">방식</span><div class="seg" id="nMd"><button type="button" data-m="live" class="on">오늘부터</button><button type="button" data-m="past">과거로 돌아가기</button></div></div>' +
      '<div class="fld"><label for="nCash">시작 금액(원)</label><input id="nCash" type="text" inputmode="numeric" value="100,000,000"></div>' +
      '<div class="fld"><span class="lb">금액 빨리 고르기</span><div class="chipr" id="nCashC"><button type="button" data-a="10000000">1,000만</button><button type="button" data-a="50000000">5,000만</button><button type="button" data-a="100000000">1억</button><button type="button" data-a="1000000000">10억</button></div></div>' +
      '<div class="fld" id="nDtF" hidden><label for="nDt">출발 날짜</label><input id="nDt" type="date" min="' + toIso(first) + '" max="' + toIso(CAL[CAL.length - 2]) + '" value="' + toIso(y1) + '"></div>' +
      '<div class="fld" id="nDtC" hidden style="grid-column:span 3"><span class="lb">출발 날짜 빨리 고르기</span><div class="chipr"><button type="button" data-d="' + first + '">2020년 첫 거래일</button><button type="button" data-d="' + shiftY(LAST, 3) + '">3년 전</button><button type="button" data-d="' + y1 + '">1년 전</button><button type="button" data-d="rnd">무작위 날짜</button></div></div>' +
      '</div><p class="note" style="margin:10px 0 0">돈은 나중에 ‘충전’으로 얼마든지 더 넣을 수 있습니다.</p><div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" class="btn" id="nGo">계좌 열기</button>' + (ST.acc.length ? '<button type="button" class="btn sub" id="nNo">닫기</button>' : "") + '<span class="note" id="nMsg"></span></div></div>'; // verify-xss: 확인(고정 글자·날짜)
    var md = "live";
    Array.prototype.forEach.call(box.querySelectorAll("#nMd button"), function (b) { b.onclick = function () { md = b.getAttribute("data-m"); Array.prototype.forEach.call(box.querySelectorAll("#nMd button"), function (x) { x.classList.toggle("on", x === b); }); $("nDtF").hidden = $("nDtC").hidden = md !== "past"; }; });
    Array.prototype.forEach.call(box.querySelectorAll("#nCashC button"), function (b) { b.onclick = function () { $("nCash").value = fmt(+b.getAttribute("data-a")); }; });
    Array.prototype.forEach.call(box.querySelectorAll("#nDtC button"), function (b) { b.onclick = function () { var d = b.getAttribute("data-d"); if (d === "rnd") { var hi = lb(CAL, shiftY(LAST, 1)); d = CAL[Math.floor(Math.random() * Math.max(1, hi))]; } $("nDt").value = toIso(d); }; });
    moneyInput($("nCash"));
    if ($("nNo")) $("nNo").onclick = function () { box.innerHTML = ""; };
    $("nGo").onclick = function () {
      var cash = Math.floor(num($("nCash").value)), nm = $("nNm").value.trim() || "모의 계좌";
      if (cash < 100000) { $("nMsg").textContent = "시작 금액은 10만 원 이상으로 정하십시오."; return; }
      if (cash > MAXD) { $("nMsg").textContent = "한 번에 넣는 돈은 1,000조 원까지입니다. 더 필요하면 계좌를 연 뒤 충전하십시오."; return; }
      var a = { id: "a" + Date.now().toString(36), name: nm.slice(0, 20), mode: md, cash0: cash, fee: FEE0, trades: [], done: false, made: LAST };
      if (md === "past") { var s = fromIso($("nDt").value), i = ge(CAL, s); if (!s || i < 0 || i >= CAL.length - 1) { $("nMsg").textContent = dt(CAL[0]) + " ~ " + dt(CAL[CAL.length - 2]) + " 사이에서 고르십시오."; return; } a.start = CAL[i]; a.now = CAL[i]; }
      else a.start = LAST;
      ST.acc.push(a); ST.cur = a.id; save(); box.innerHTML = ""; resetOD(); renderAcc();
    };
  }
  $("aNew").onclick = function () { newForm($("newBox2")); $("aMgr").hidden = true; $("aChg").hidden = true; };
  $("aSel").onchange = function () { ST.cur = this.value; save(); resetOD(); renderAcc(); };
  $("aMore").onclick = function () { var m = $("aMgr"); m.hidden = !m.hidden; $("aChg").hidden = true; if (!m.hidden) mgr(); };
  $("aCharge").onclick = function () { var c = $("aChg"); c.hidden = !c.hidden; $("aMgr").hidden = true; if (!c.hidden) charge(); };
  /* 충전: 횟수 제한 없음. 한 번에 1,000조 원까지(브라우저 숫자 계산이 1원 단위까지 정확한 범위를 넘지 않게) */
  var MAXD = 1e15, MAXT = 9e15;
  function canAdd(a, v) { return principal(a, "99999999") + v <= MAXT; }
  function charge() {
    var a = curAcc(), box = $("aChg"), now = nowOf(a);
    if (a.done) { box.innerHTML = '<p class="note" style="margin:0">도전을 마친 계좌에는 충전할 수 없습니다.</p>'; return; }
    box.innerHTML = '<div class="frm"><div class="fld"><label for="gAmt">충전할 금액(원)</label><input id="gAmt" type="text" inputmode="numeric" placeholder="0"></div>' +
      '<div class="fld" style="grid-column:span 2"><span class="lb">금액 빨리 고르기</span><div class="chipr" id="gC"><button type="button" data-a="1000000">+100만</button><button type="button" data-a="10000000">+1,000만</button><button type="button" data-a="100000000">+1억</button><button type="button" data-a="1000000000">+10억</button><button type="button" data-a="10000000000">+100억</button><button type="button" data-a="1000000000000">+1조</button></div></div>' +
      '<div class="fld"><span class="lb">&nbsp;</span><button type="button" class="btn" id="gGo" disabled>충전하기</button></div></div>' +
      '<p class="note" style="margin:8px 0 0">' + dt(now) + "에 현금으로 들어갑니다. 몇 번이든 넣을 수 있습니다. 충전한 돈은 수익이 아니라 넣은 돈으로 셉니다. 지금까지 넣은 돈 " + krw(principal(a, now)) + '</p><p class="msg" id="gMsg"></p>'; // verify-xss: 확인(숫자·날짜)
    moneyInput($("gAmt"));
    function chk() { var v = Math.floor(num($("gAmt").value)), big = v > MAXD, over = !big && !canAdd(a, v); $("gGo").disabled = !(v >= 1000 && !big && !over); $("gMsg").className = "msg bad"; $("gMsg").textContent = big ? "한 번에 1,000조 원까지 넣을 수 있습니다. 나눠서 여러 번 충전하십시오." : over ? "한 계좌에 넣은 돈이 9,000조 원을 넘으면 1원 단위 계산이 정확하지 않아 더 넣을 수 없습니다. 새 계좌를 여십시오." : ""; }
    $("gAmt").oninput = chk;
    Array.prototype.forEach.call(box.querySelectorAll("#gC button"), function (b) { b.onclick = function () { var v = Math.floor(num($("gAmt").value)) + (+b.getAttribute("data-a")); $("gAmt").value = fmt(v); chk(); }; });
    $("gGo").onclick = function () {
      var v = Math.floor(num($("gAmt").value)); if (!(v >= 1000 && v <= MAXD && canAdd(a, v))) return;
      a.trades.push({ d: now, s: "d", v: v, name: "충전" }); save(); renderAcc();
      setTimeout(function () { $("aChg").hidden = false; charge(); $("gMsg").className = "msg ok"; $("gMsg").textContent = krw(v) + "을 충전했습니다."; }, 80);
    };
  }
  var MMSG = null; /* 다시 그린 뒤에도 남길 계좌 관리 알림 [종류, 글] */
  function mgrMsg(k, t) { MMSG = [k, t]; var e = $("mMsg"); if (e) { e.className = "msg " + k; e.textContent = t; } }
  function mgr() {
    var a = curAcc(), m = $("aMgr"), lastT = a.trades[a.trades.length - 1], canUndo = lastT && lastT.d === nowOf(a) && !a.done;
    m.innerHTML = '<div class="frm"><div class="fld"><label for="mNm">계좌 이름</label><input id="mNm" type="text" maxlength="20" value="' + esc(a.name) + '"></div>' +
      '<div class="fld"><label for="mFee">국내 수수료(%, 사고팔 때 각각)</label><input id="mFee" type="number" step="0.001" min="0" max="1" value="' + +(a.fee * 100).toFixed(4) + '"></div>' +
      '<div class="fld"><label for="mFeeX">해외 수수료(%, 사고팔 때 각각)</label><input id="mFeeX" type="number" step="0.01" min="0" max="2" value="' + +((a.feeX != null ? a.feeX : FEEX0) * 100).toFixed(4) + '"></div>' +
      '<div class="fld" style="grid-column:span 4"><span class="lb">&nbsp;</span><div class="chipr"><button type="button" id="mSave">이름·수수료 저장</button>' + (canUndo ? '<button type="button" id="mUndo">마지막 ' + (lastT.s === "d" ? "충전" : "거래") + " 취소</button>" : "") + '<button type="button" id="mExp">모든 계좌 파일로 내려받기</button><button type="button" id="mImp">파일에서 불러오기</button><button type="button" id="mDel">이 계좌 지우기</button></div></div></div>' +
      '<input type="file" id="mFile" accept="application/json,.json" hidden><div id="mCf"></div><p class="msg" id="mMsg"></p>'; // verify-xss: 확인(이름 esc)
    if (MMSG) { $("mMsg").className = "msg " + MMSG[0]; $("mMsg").textContent = MMSG[1]; MMSG = null; }
    $("mSave").onclick = function () { a.name = ($("mNm").value.trim() || a.name).slice(0, 20); var f = Number($("mFee").value), fx2 = Number($("mFeeX").value); if (isFinite(f) && f >= 0 && f <= 1) a.fee = f / 100; if (isFinite(fx2) && fx2 >= 0 && fx2 <= 2) a.feeX = fx2 / 100; MMSG = ["ok", "저장했습니다."]; save(); $("aMgr").hidden = false; renderAcc(); };
    if ($("mUndo")) $("mUndo").onclick = function () {
      var t = a.trades[a.trades.length - 1], rest = a.trades.slice(0, -1), cashAfter = replay({ cash0: a.cash0, trades: rest }, nowOf(a)).cash;
      if (t.s === "d" && cashAfter < -0.5) { mgrMsg("bad", "충전한 돈으로 이미 주식을 사서 이 충전은 취소할 수 없습니다. 먼저 그 매수를 취소하십시오."); return; }
      a.trades.pop(); var pv = a.trades[a.trades.length - 1], both = t.s === "b" && pv && pv.auto && pv.d === t.d; if (both) a.trades.pop();
      MMSG = ["ok", "마지막 " + (t.s === "d" ? "충전을" : both ? "거래와 그때 자동 충전한 돈을" : "거래를") + " 취소했습니다."]; save(); $("aMgr").hidden = false; renderAcc();
    };
    $("mExp").onclick = function () { var b = new Blob([JSON.stringify(ST, null, 1)], { type: "application/json" }), u = URL.createObjectURL(b), x = document.createElement("a"); x.href = u; x.download = "모의투자 계좌 " + LAST + ".json"; document.body.appendChild(x); x.click(); setTimeout(function () { URL.revokeObjectURL(u); x.remove(); }, 500); };
    $("mImp").onclick = function () { $("mFile").click(); };
    $("mFile").onchange = function () {
      var f = this.files && this.files[0]; if (!f) return; var rd = new FileReader();
      rd.onload = function () { try { var s = JSON.parse(rd.result); if (!s || s.v !== 1 || !Array.isArray(s.acc)) throw 0; confirmBox($("mCf"), "지금 이 기기의 계좌·기록 " + ST.acc.length + "개를 파일의 계좌 " + s.acc.length + "개로 바꿉니다.", "바꾸기", function () { ST = s; ST.tm = ST.tm || []; save(); renderAcc(); }); } catch (e) { mgrMsg("bad", "모의투자 계좌 파일이 아닙니다."); } };
      rd.readAsText(f);
    };
    $("mDel").onclick = function () { confirmBox($("mCf"), "‘" + esc(a.name) + "’ 계좌와 거래·충전 내역 " + a.trades.length + "건을 지웁니다. 되돌릴 수 없습니다.", "지우기", function () { ST.acc = ST.acc.filter(function (x) { return x.id !== a.id; }); ST.cur = ST.acc.length ? ST.acc[ST.acc.length - 1].id : null; save(); resetOD(); renderAcc(); }); };
  }
  function confirmBox(box, text, ok, fn) {
    box.innerHTML = '<div class="cf">' + text + '<div class="row"><button type="button" class="btn sm" data-ok>' + ok + '</button><button type="button" class="btn sub sm" data-no>취소</button></div></div>'; // verify-xss: 확인(호출하는 곳에서 esc)
    box.querySelector("[data-ok]").onclick = function () { box.innerHTML = ""; fn(); };
    box.querySelector("[data-no]").onclick = function () { box.innerHTML = ""; };
  }

  var RT = 0;
  function renderAcc() {
    if (!S) return;
    var a = curAcc();
    $("accNone").hidden = !!a; $("accMain").hidden = !a;
    if (!a) { if (!$("newBox1").innerHTML) newForm($("newBox1")); return; }
    $("newBox1").innerHTML = "";
    ST.cur = a.id;
    $("aSel").innerHTML = ST.acc.map(function (x) { return '<option value="' + x.id + '"' + (x.id === a.id ? " selected" : "") + ">" + esc(x.name) + (x.mode === "past" ? " · 과거 도전" : " · 오늘부터") + (x.done ? " · 마침" : "") + "</option>"; }).join(""); // verify-xss: 확인(esc)
    $("aNm").textContent = a.name; $("aMd").textContent = a.mode === "past" ? (a.done ? "과거 도전 · 마침" : "과거 도전") : "오늘부터"; $("aMd").className = "md" + (a.mode === "past" ? " past" : "");
    $("aCharge").disabled = !!a.done;
    var now = nowOf(a), my = ++RT;
    loadH(a).then(function (H) {
      if (my !== RT) return;
      var rp = replay(a, now), c = curve(a, H);
      clock(a); board(a, rp, c, H); checks(a, H); holdings(a, rp, H); trades(a);
      if (c) {
        var se = [{ n: "내 계좌", v: c.v, c: "#102347", w: 2.4 }, { n: "같은 날 같은 돈으로 코스피", v: c.k, c: "#9aa3b2", dash: "6 4", tc: "#cfd6e2" }];
        if (a.trades.some(function (t) { return t.s === "d"; })) se.push({ n: "넣은 돈 합계", v: c.p, c: "#b8c1cf", w: 1.4, tc: "#cfd6e2" });
        chart($("aCh"), c.d, se, { base: se.length < 3 ? a.cash0 : undefined });
        $("aLg").innerHTML = se.map(function (s) { return '<span><i style="border-color:' + s.c + (s.dash ? ";border-top-style:dashed" : "") + '"></i>' + esc(s.n) + "</span>"; }).join(""); // verify-xss: 확인(esc)
        $("aChN").textContent = dt(c.d[0]) + " ~ " + dt(c.d[c.d.length - 1]) + "";
      }
      orderBox(a, rp); allList();
      if (!$("aMgr").hidden) mgr();
    });
  }
  function clock(a) {
    var now = nowOf(a), el = $("aClock");
    if (a.mode === "live") { el.innerHTML = '<div><div class="lbl">기준일</div><div class="dt">' + dt(now) + " (" + wd(now) + ') 종가</div></div><div class="note">계좌 연 날 ' + dt(a.start) + " · 종가가 매일 저녁 갱신되면 그날 값으로 다시 평가합니다. 기간 제한 없이 놔두고 아래 ‘" + (HZ() ? HZN() + " 뒤 확인" : "산 뒤 지금까지") + "’에서 얼마가 되었는지 보면 됩니다.</div>"; return; }
    var i0 = ge(CAL, a.start), i = lb(CAL, now), iE = CAL.length - 1, pct = iE > i0 ? (i - i0) / (iE - i0) * 100 : 100;
    var S6 = [["d1", "다음 거래일"], ["w1", "1주 뒤"], ["m1", "1개월 뒤"], ["m2", "2개월 뒤"], ["m3", "3개월 뒤"]];
    el.innerHTML = '<div><div class="lbl">지금 이 계좌의 날짜</div><div class="dt">' + dt(now) + " (" + wd(now) + ")</div></div>" +
      '<div class="go">' + (a.done ? '<span class="note">도전을 마쳤습니다. 기록실에 남았습니다.</span>' :
        (i < iE ? S6.map(function (s) { return '<button type="button" class="btn sub sm" data-st="' + s[0] + '">' + s[1] + " →</button>"; }).join("") + '<button type="button" class="btn sm" data-st="end">마지막 날까지</button>' : '<button type="button" class="btn sm" id="cDone">도전 마치기</button>')) +
      '</div><div style="flex-basis:100%"><div class="prog"><i style="width:' + pct.toFixed(1) + '%"></i></div><div class="note" style="margin-top:4px">' + dt(a.start) + " 출발 · 마지막 자료일 " + dt(CAL[iE]) + "까지 " + fmt(iE - i) + "거래일 남음 · 앞날의 주가는 날짜를 넘겨야 보입니다.</div></div>"; // verify-xss: 확인(숫자·날짜)
    Array.prototype.forEach.call(el.querySelectorAll("[data-st]"), function (b) {
      b.onclick = function () {
        var s = b.getAttribute("data-st"), j = s === "end" ? iE : s === "d1" ? i + 1 : s === "w1" ? i + 5 : ge(CAL, addM(now, +s.slice(1)));
        if (j < 0 || j > iE) j = iE; if (j <= i) j = Math.min(iE, i + 1);
        a.now = CAL[j]; save(); OD.pend = null; renderAcc();
      };
    });
    if ($("cDone")) $("cDone").onclick = function () {
      loadH(a).then(function (H) { var c = curve(a, H), n = c.d.length; a.done = true; a.result = { v: c.v[n - 1], p: c.p[n - 1], r: c.v[n - 1] / c.p[n - 1] - 1, k: c.k[n - 1] ? c.k[n - 1] / c.p[n - 1] - 1 : null, n: nT(a), end: c.d[n - 1] }; save(); renderAcc(); if (window.GB && GB.toast) GB.toast("도전을 마쳤습니다. 최종 수익률 " + sg(a.result.r * 100, 1) + "%"); });
    };
  }
  function board(a, rp, c, H) {
    var n = c ? c.d.length : 0, v = c ? c.v[n - 1] : rp.prin, P = c ? c.p[n - 1] : rp.prin, r = v / P - 1, k = c && c.k[n - 1] ? c.k[n - 1] / P - 1 : null, ev = v - rp.cash, un = 0;
    Object.keys(rp.pos).forEach(function (cd) { var p = rp.pos[cd], px = pxK(cd, nowOf(a)); if (px) un += p.q * px - p.cost; });
    var B = [["총자산", krwS(v), '<em class="' + cls(r) + '">' + sg(r * 100, 2) + "% · " + (v - P >= 0 ? "+" : "") + krwS(v - P) + "</em><em>넣은 돈 " + krwS(P) + (rp.dep ? "(충전 " + krwS(rp.dep) + " 포함)" : "") + "</em>"],
      ["같은 날 같은 돈으로 코스피", k === null ? "-" : sg(k * 100, 2) + "%", k === null ? "<em>&nbsp;</em>" : '<em class="' + cls(r - k) + '">내 계좌가 ' + (r >= k ? "앞섬 " : "뒤짐 ") + sg((r - k) * 100, 2) + "%p</em>"],
      ["현금", krwS(rp.cash), "<em>자산의 " + fmt(v > 0 ? rp.cash / v * 100 : 0, 1) + "% · 주식 " + krwS(ev) + "</em>"],
      ["평가손익(보유 종목)", '<span class="' + cls(un) + '">' + (un >= 0 ? "+" : "") + krwS(un) + "</span>", '<em>판 종목의 실현손익 <b class="' + cls(rp.real) + '">' + (rp.real >= 0 ? "+" : "") + krwS(rp.real) + "</b><br>낸 수수료·세금 " + krwS(rp.fee + rp.tax) + "</em>"]];
    $("aBoard").innerHTML = B.map(function (b) { return "<div><b>" + b[0] + "</b><span>" + b[1] + "</span>" + b[2] + "</div>"; }).join(""); // verify-xss: 확인(숫자)
  }
  /* ── N개월 뒤 확인: 산 날 + N개월이 되는 첫 거래일 종가로 결과를 낸다(그 전에는 남은 날을 셈) ── */
  /* 기간: 0 = 정하지 않음(산 날부터 지금까지, 기본), 1·2·3·6·12 = 산 날부터 N개월 뒤 같은 날짜(휴장이면 다음 거래일) 종가 */
  function HZ() { return [1, 2, 3, 6, 12].indexOf(ST.hz) >= 0 ? ST.hz : 0; }
  function HZN() { var h = HZ(); return h === 12 ? "1년" : h + "개월"; }
  Array.prototype.forEach.call(document.querySelectorAll("#hzSeg button"), function (b) { b.onclick = function () { ST.hz = +b.getAttribute("data-h"); save(); renderAcc(); }; });
  function checks(a, H) {
    var hz = HZ(), now = nowOf(a), buys = a.trades.filter(function (t) { return t.s === "b"; });
    Array.prototype.forEach.call(document.querySelectorAll("#hzSeg button"), function (b) { b.classList.toggle("on", +b.getAttribute("data-h") === hz); });
    $("chkH").textContent = hz ? HZN() + " 뒤 확인" : "산 뒤 지금까지";
    if (!buys.length) { $("chk").innerHTML = '<p class="note" style="margin:0">' + (hz ? "주식을 사면 산 날부터 " + HZN() + " 뒤에 그 돈이 얼마가 되었는지 여기서 결과가 나옵니다." : "주식을 사 두면 산 날부터 지금까지 그 돈이 얼마가 되었는지 여기서 한 건씩 보여 줍니다. 기간 제한 없이 놔두고 가끔 들어와 확인하십시오.") + (a.mode === "past" ? " 과거 도전 계좌는 위의 시간 넘기기 단추로 바로 확인할 수 있습니다." : "") + "</p>"; $("chkSum").innerHTML = ""; return; } // verify-xss: 확인(고정 글자)
    var done = [], wait = [];
    buys.slice().reverse().forEach(function (t) {
      var h = H[t.code], amt = tAmt(t), k0 = at(KOSPI, t.d), uq = t.q * gX(t);
      var nowPx = pxK(t.code, now), nowV = nowPx ? uq * F(t.code, t.d, now) * nowPx : null;
      if (!hz) { var kn = at(KOSPI, now); done.push({ t: t, td: now, v: nowV, r: nowV !== null ? nowV / amt - 1 : null, k: k0 && kn ? kn / k0 - 1 : null, nowV: nowV }); return; }
      var target = addM(t.d, hz), ti = ge(CAL, target), td = ti >= 0 ? CAL[ti] : null;
      if (td && td <= now && h) { var px = pxK(t.code, td), v = px ? uq * F(t.code, t.d, td) * px : null, k1 = at(KOSPI, td); done.push({ t: t, td: td, v: v, r: v !== null ? v / amt - 1 : null, k: k0 && k1 ? k1 / k0 - 1 : null, nowV: nowV }); }
      else wait.push({ t: t, target: td || target, dd: days(now, target), nowV: nowV, k: k0 ? at(KOSPI, now) / k0 - 1 : null });
    });
    var rows = done.map(function (x) {
      var t = x.t, amt = tAmt(t), gl = x.v === null ? null : x.v - amt;
      return '<tr><td class="l"><b>' + esc(t.name) + '</b></td><td class="l">' + dt(t.d) + "</td><td>" + fmt(t.q) + "주 · " + krwS(amt) + '</td><td class="l">' + (hz ? "<b>" + dt(x.td) + "</b> 확인" : fmt(days(t.d, now)) + "일째") + "</td><td><b>" + krwS(x.v) + '</b></td><td class="' + cls(gl) + '"><b>' + sg(x.r * 100, 2) + "%</b> " + (gl === null ? "" : (gl >= 0 ? "+" : "") + krwS(gl)) + "</td><td>" + (x.k === null ? "-" : sg(x.k * 100, 2) + "%") + "</td>" + (hz ? '<td class="' + cls(x.nowV - amt) + '">' + (x.nowV === null ? "-" : sg((x.nowV / amt - 1) * 100, 2) + "%") + "</td>" : "") + "</tr>";
    }).concat(wait.map(function (x) {
      var t = x.t, amt = tAmt(t);
      return '<tr><td class="l"><b>' + esc(t.name) + '</b></td><td class="l">' + dt(t.d) + "</td><td>" + fmt(t.q) + "주 · " + krwS(amt) + '</td><td class="l"><span class="dday">D-' + fmt(Math.max(0, x.dd)) + "</span> " + dt(x.target) + '</td><td class="note">기다리는 중</td><td class="note">-</td><td>' + (x.k === null ? "-" : '<span class="note">지금 ' + sg(x.k * 100, 2) + "%</span>") + '</td><td class="' + cls(x.nowV - amt) + '">' + (x.nowV === null ? "-" : sg((x.nowV / amt - 1) * 100, 2) + "%") + "</td></tr>";
    }));
    $("chk").innerHTML = '<table class="pt"><tr><th class="l">종목</th><th class="l">산 날</th><th>산 수량·금액</th><th class="l">' + (hz ? "확인일" : "들고 있은 날") + "</th><th>" + (hz ? HZN() + " 뒤 평가" : dt(now) + " 평가") + "</th><th>" + (hz ? HZN() + " 뒤 손익" : "손익") + "</th><th>같은 기간 코스피</th>" + (hz ? "<th>지금까지</th>" : "") + "</tr>" + rows.join("") + "</table>" +
      '<p class="note">산 한 건마다 그 주식을 계속 들고 있었다고 보고 셉니다(그 사이 팔았어도 주가 기준으로 결과를 냅니다). ' + (hz ? "확인일은 산 날의 " + HZN() + " 뒤 같은 날짜(휴장이면 다음 거래일) 종가이며, D-날짜는 " + (a.mode === "live" ? "최근 자료일(" + dt(now) + ")" : "이 계좌의 날짜") + "부터 센 날수입니다." : "기간 제한 없이 " + dt(now) + " 종가로 평가하며, 종가가 갱신될 때마다 값이 바뀝니다.") + "</p>"; // verify-xss: 확인(종목명 esc)
    if (done.length) {
      var ok = done.filter(function (x) { return x.v !== null; }), up = ok.filter(function (x) { return x.r > 0; }).length, beat = ok.filter(function (x) { return x.k !== null && x.r > x.k; }).length, inv = 0, val = 0;
      ok.forEach(function (x) { inv += tAmt(x.t); val += x.v; });
      $("chkSum").innerHTML = '<div><b>' + (hz ? "확인 끝난 매수" : "산 건수") + "</b><span>" + done.length + "건</span><em>" + (hz ? "기다리는 중 " + wait.length + "건" : "산 돈 합계 " + krwS(inv)) + "</em></div>" +
        '<div><b>오른 종목</b><span>' + up + " / " + ok.length + "</span><em>적중률 " + fmt(ok.length ? up / ok.length * 100 : 0, 0) + "%</em></div>" +
        '<div><b>코스피보다 나은 종목</b><span>' + beat + " / " + ok.length + "</span><em>같은 기간 지수와 비교</em></div>" +
        '<div><b>' + (hz ? HZN() + " 뒤 합계" : "지금 합계") + '</b><span class="' + cls(val - inv) + '">' + (inv ? sg((val / inv - 1) * 100, 2) + "%" : "-") + "</span><em>" + krwS(inv) + " → " + krwS(val) + "</em></div>"; // verify-xss: 확인(숫자)
    } else $("chkSum").innerHTML = '<div><b>확인 끝난 매수</b><span>0건</span><em>기다리는 중 ' + wait.length + "건</em></div>";
  }
  function holdings(a, rp, H) {
    var now = nowOf(a), cs = Object.keys(rp.pos), tot = 0;
    $("hN").textContent = cs.length ? cs.length + "종목 · " + dt(now) + " 종가 기준" : "";
    if (!cs.length) { $("hold").innerHTML = '<p class="note" style="margin:0">보유한 종목이 없습니다.</p>'; return; }
    var rows = cs.map(function (cd) { var p = rp.pos[cd], h = H[cd], lp = h ? xUpTo(cd, h, now) : null, pk = pxK(cd, now), val = pk ? p.q * pk : 0; tot += val; return { cd: cd, o: BY[cd] || { code: cd, m: "0" }, p: p, px: lp, val: val, pl: val - p.cost, r: p.cost > 0 ? val / p.cost - 1 : 0, stale: !isX(cd) && h && lp && rawOn(h, now) === null }; }).sort(function (x, y) { return y.val - x.val; });
    var v = rp.cash + tot;
    $("hold").innerHTML = '<table class="pt"><tr><th class="l">종목</th><th>수량</th><th>평균 단가</th><th>현재가</th><th>평가금액</th><th>평가손익</th><th>수익률</th><th>비중</th></tr>' +
      rows.map(function (x) { var q = Math.abs(x.p.q - Math.round(x.p.q)) < 1e-6 ? fmt(x.p.q) : fmt(x.p.q, 3); return '<tr class="rw" data-c="' + x.cd + '"><td class="l"><b>' + esc(x.p.name) + "</b> <small class=\"note\">" + esc(isX(x.cd) ? x.o.sym + " · " + mkt(x.o) : x.cd) + "</small></td><td>" + q + "주</td><td>" + fmt(x.p.cost / x.p.q) + "</td><td>" + (x.px ? (isX(x.cd) ? lpx(x.o, x.px) : fmt(x.px)) : "-") + (x.stale ? "<small class=\"note\">*</small>" : "") + "</td><td>" + fmt(x.val) + '</td><td class="' + cls(x.pl) + '">' + sg(x.pl) + '</td><td class="' + cls(x.r) + '">' + sg(x.r * 100, 2) + "%</td><td>" + fmt(v > 0 ? x.val / v * 100 : 0, 1) + "%</td></tr>"; }).join("") + "</table>" +
      (rows.some(function (x) { return x.stale; }) ? '<p class="note">* 이 날 거래가 없어(거래정지 등) 그 전 마지막 종가로 평가했습니다.</p>' : "") + '<p class="note">평균 단가·평가금액·손익은 원화이며(해외 종목은 그날 환율로 환산, 현재가만 현지 통화), 평균 단가는 산 값에 수수료를 더한 원가 기준입니다. 판 뒤에도 남은 주식의 평균 단가는 바뀌지 않습니다(이동평균법).</p>'; // verify-xss: 확인(종목명 esc)
    Array.prototype.forEach.call($("hold").querySelectorAll("tr.rw"), function (tr) { tr.onclick = function () { var o = BY[tr.getAttribute("data-c")]; if (o) { orderPick(o); $("oQ").scrollIntoView({ behavior: "smooth", block: "center" }); } }; });
  }
  function trades(a) {
    var T = a.trades.slice().reverse(), nd = a.trades.length - nT(a);
    $("tN").textContent = T.length ? "거래 " + nT(a) + "건" + (nd ? " · 충전 " + nd + "건" : "") : "";
    $("trd").innerHTML = T.length ? '<table class="pt"><tr><th class="l">날짜</th><th class="l">종목</th><th>구분</th><th>수량</th><th>체결가</th><th>금액(원)</th><th>수수료</th><th>세금</th></tr>' + T.map(function (t) {
      if (t.s === "d") return '<tr><td class="l">' + dt(t.d) + '</td><td class="l">-</td><td><b>' + (t.auto ? "자동 충전" : "충전") + '</b></td><td>-</td><td>-</td><td>+' + fmt(t.v) + "</td><td>-</td><td>-</td></tr>";
      var xo = BY[t.code] || { code: t.code, grp: "US" };
      return '<tr><td class="l">' + dt(t.d) + '</td><td class="l">' + esc(t.name) + '</td><td class="' + (t.s === "b" ? "up" : "dn") + '">' + (t.s === "b" ? "매수" : "매도") + "</td><td>" + fmt(t.q) + "</td><td>" + (t.fx ? lpx(xo, t.px) + ' <small class="note">(환율 ' + fmt(t.fx, t.fx < 10 ? 4 : 2) + ")</small>" : fmt(t.px)) + "</td><td>" + fmt(Math.round(tAmt(t))) + "</td><td>" + fmt(t.fee) + "</td><td>" + fmt(t.tax || 0) + "</td></tr>";
    }).join("") + "</table>" : '<p class="note" style="margin:0">아직 거래가 없습니다.</p>'; // verify-xss: 확인(종목명 esc)
  }
  /* ── 전 종목 목록: 시장·정렬·찾기, 줄을 누르면 주문 ── */
  var AL = { m: "", s: "cap", q: "", n: 20 };
  /* 시장 묶음: 국내(코스피·코스닥) + 해외(미국·일본·홍콩·중국·베트남) */
  var MK = [["", "전체"], ["0", "코스피"], ["1", "코스닥"], ["US", "미국"], ["TSE", "일본"], ["HKS", "홍콩"], ["CN", "중국"], ["HSX", "베트남"]];
  function inMk(o, m) { if (!m) return true; if (m === "0" || m === "1") return !isX(o.code) && o.m === m; if (m === "CN") return o.grp === "SHS" || o.grp === "SZS"; return o.grp === m; }
  function mkOrder(o) { return isX(o.code) ? ({ US: 2, TSE: 3, HKS: 4, SHS: 5, SZS: 5, HSX: 6 }[o.grp] || 7) : o.m === "0" ? 0 : 1; }
  function allList() {
    var a = curAcc(), past = a && a.mode === "past", box = $("oAll"); if (box.hidden) return;
    if (past && (AL.s === "up" || AL.s === "dn")) AL.s = "cap";
    var q = AL.q.toLowerCase(), L = R.filter(function (o) { return inMk(o, AL.m) && (!q || o.name.toLowerCase().indexOf(q) >= 0 || o.code.toLowerCase().indexOf(q) >= 0 || (o.en && o.en.toLowerCase().indexOf(q) >= 0)); });
    L.sort(AL.s === "name" ? function (x, y) { return x.name < y.name ? -1 : x.name > y.name ? 1 : 0; } : AL.s === "up" ? function (x, y) { return (y.rate || 0) - (x.rate || 0); } : AL.s === "dn" ? function (x, y) { return (x.rate || 0) - (y.rate || 0); } : function (x, y) { return mkOrder(x) - mkOrder(y) || y.cap - x.cap; });
    var mks = MK.filter(function (m) { return !m[0] || R.some(function (o) { return inMk(o, m[0]); }); });
    box.innerHTML = '<div class="alh"><div class="seg" id="alM" style="flex-wrap:wrap">' + mks.map(function (x) { var n = R.filter(function (o) { return inMk(o, x[0]); }).length; return '<button type="button" data-m="' + x[0] + '"' + (AL.m === x[0] ? ' class="on"' : "") + ">" + x[1] + " " + fmt(n) + "</button>"; }).join("") + "</div>" +
      '<select id="alS" aria-label="정렬">' + [["cap", "시가총액 큰 순"], ["name", "이름 순"]].concat(past ? [] : [["up", "최근 거래일 많이 오른 순"], ["dn", "최근 거래일 많이 내린 순"]]).map(function (x) { return '<option value="' + x[0] + '"' + (AL.s === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>" +
      '<input id="alQ" type="search" placeholder="목록에서 찾기(이름·코드·영문)" value="' + esc(AL.q) + '"></div>' +
      '<div class="scroll"><table class="pt"><tr><th class="l">종목</th><th class="l">시장</th>' + (past ? "" : "<th>종가</th><th>등락률</th>") + "<th>시가총액</th></tr>" +
      L.slice(0, AL.n).map(function (o) { var X = isX(o.code); return '<tr class="rw" data-c="' + esc(o.code) + '"><td class="l"><b>' + esc(o.name) + '</b> <small class="note">' + esc(X ? o.sym : o.code) + '</small></td><td class="l">' + mkt(o) + "</td>" + (past ? "" : "<td>" + lpx(o, o.close) + '</td><td class="' + cls(o.rate) + '">' + (o.rate === null || o.rate === undefined ? "-" : sg(o.rate, 2) + "%") + "</td>") + "<td>" + (X ? '<small class="note">현지 상위 ' + o.rk + "위</small>" : o.cap >= 10000 ? fmt(o.cap / 10000, 1) + "조" : fmt(o.cap) + "억") + "</td></tr>"; }).join("") + "</table></div>" +
      '<div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap"><span class="note">' + fmt(L.length) + "개 중 " + fmt(Math.min(AL.n, L.length)) + "개" + (past ? " · 과거 도전 중에는 앞날이 보이지 않도록 지금 가격을 감춥니다" : " · 국내 " + dt(S.meta.date) + " 종가, 해외는 현지 최근 종가(현지 통화)") + (XNOFX.length ? " · " + XNOFX.join("·") + " 종목은 원화 환율 자료가 들어오면 열립니다" : "") + "</span>" + (L.length > AL.n ? '<button type="button" class="btn sub sm" id="alMore">20개 더 보기</button>' : "") + "</div>"; // verify-xss: 확인(종목명·코드 esc)
    Array.prototype.forEach.call(box.querySelectorAll("#alM button"), function (b) { b.onclick = function () { AL.m = b.getAttribute("data-m"); AL.n = 20; allList(); }; });
    $("alS").onchange = function () { AL.s = this.value; AL.n = 20; allList(); };
    $("alQ").oninput = function () { AL.q = this.value.trim(); AL.n = 20; var p = this.selectionStart; allList(); var e = $("alQ"); e.focus(); try { e.setSelectionRange(p, p); } catch (er) {} };
    if ($("alMore")) $("alMore").onclick = function () { AL.n += 20; allList(); };
    Array.prototype.forEach.call(box.querySelectorAll("tr.rw"), function (tr) { tr.onclick = function () { var o = BY[tr.getAttribute("data-c")]; if (o) { orderPick(o); $("oQ").scrollIntoView({ behavior: "smooth", block: "center" }); } }; });
  }
  $("oAllB").onclick = function () { var b = $("oAll"); b.hidden = !b.hidden; this.textContent = b.hidden ? "전 종목 목록에서 고르기" : "전 종목 목록 닫기"; allList(); };
  /* 주문 */
  function orderPick(o) { OD.o = o; OD.h = null; OD.pend = null; var a = curAcc(); $("oBox").innerHTML = '<p class="note" style="margin:10px 0 0">시세를 불러오는 중…</p>'; hist(o.code).then(function (h) { if (OD.o !== o) return; OD.h = h; orderBox(a, replay(a, nowOf(a))); }); }
  function orderBox(a, rp) {
    var now = nowOf(a); $("oAsof").textContent = dt(now) + " 종가로 체결";
    if (!OD.o || !OD.h) return;
    var o = OD.o, h = OD.h, X = isX(o.code), p = rp.pos[o.code], have = p ? p.q : 0, box = $("oBox"), fr = X ? (a.feeX != null ? a.feeX : FEEX0) : a.fee;
    var li = X ? xi(o.code, h, now) : lb(h.d, now), lp = X ? (li >= 0 ? h.raw[li] : null) : rawOn(h, now), lpd = li >= 0 ? h.d[li] : null, fx = X ? fxAt(o.code, now) : 1, stale = X && lpd && days(lpd, now) > 10;
    var px = lp && fx && !stale ? lp * fx : null; /* 원화 1주 값 */
    var prev = X ? (li > 0 ? h.raw[li - 1] : null) : rawUpTo(h, CAL[lb(CAL, now) - 1] || now), chg = lp && prev ? lp / prev - 1 : null;
    var head = '<div class="quote"><span class="q1">' + esc(o.name) + ' <small class="note">' + esc(X ? o.sym + " · " + mkt(o) : o.code + " · " + mkt(o)) + '</small></span><span class="q2 ' + cls(chg) + '">' + (lp ? lpx(o, lp) : "-") + (chg !== null ? ' <small style="font-size:13px">' + sg(chg * 100, 2) + "%</small>" : "") + "</span></div>" +
      (X && px ? '<p class="note" style="margin:0 0 4px">1주 ' + krw(Math.round(px)) + " · 환율 " + fmt(fx * PER[o.grp], 2) + "원/" + (PER[o.grp] > 1 ? PER[o.grp] : "") + CUR[o.grp] + " · 현지 " + dt(lpd) + " 종가</p>" : "");
    if (!px) { box.innerHTML = head + '<p class="msg bad">' + (!lp ? (h.d.length && now < h.d[0] ? "이 날에는 아직 주가 자료가 없어(상장 전이거나 자료 시작 전) 살 수 없습니다." : "주가 자료가 없어 주문할 수 없습니다.") : !X ? "이 날 거래가 없어(거래정지 등) 주문할 수 없습니다." : !fx ? "이 날 환율 자료가 없어 주문할 수 없습니다." : "최근 10일 넘게 거래가 없어(거래정지 등) 주문할 수 없습니다.") + "</p>"; return; } // verify-xss: 확인(종목명 esc)
    if (a.done) { box.innerHTML = head + '<p class="note">도전을 마친 계좌라 더 주문할 수 없습니다.</p>'; return; }
    var maxB = Math.max(0, Math.floor(rp.cash / (px * (1 + fr)))), haveI = Math.floor(have + 1e-9);
    box.innerHTML = head + '<p class="note" style="margin:0">보유 ' + fmt(haveI) + "주" + (p ? " · 평균 단가 " + fmt(p.cost / p.q) + "원" : "") + " · 현금 " + krwS(rp.cash) + " · 살 수 있는 최대 " + fmt(maxB) + "주</p>" + // verify-xss: 확인(머리글의 종목명은 esc, 나머지 숫자)
      '<div class="seg" id="oSide" style="margin-top:10px"><button type="button" data-s="b"' + (OD.side === "b" ? ' class="on"' : "") + '>사기</button><button type="button" data-s="s"' + (OD.side === "s" ? ' class="on"' : "") + ">팔기</button></div>" +
      '<div class="ord"><div class="fld"><label for="oN">수량(주)</label><input id="oN" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></div><div class="fld"><label for="oA">또는 금액(원)</label><input id="oA" type="text" inputmode="numeric" placeholder="0"></div></div>' +
      '<div class="chipr" id="oPct" style="margin-top:8px"><button type="button" data-p=".1">10%</button><button type="button" data-p=".25">25%</button><button type="button" data-p=".5">50%</button><button type="button" data-p="1">최대</button></div>' +
      '<div class="prev" id="oPrev">수량이나 금액을 넣으면 체결 금액과 비용을 미리 계산합니다.</div><div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" class="btn ' + (OD.side === "b" ? "buy" : "sell") + '" id="oGo" disabled>' + (OD.side === "b" ? "사기" : "팔기") + '</button><button type="button" class="btn sub sm" id="oChg" hidden>현금이 모자라면 충전하기</button></div>' + (OD.side === "b" ? '<label class="auto"><input type="checkbox" id="oAuto"' + (ST.auto !== false ? " checked" : "") + '> 현금이 모자라면 모자란 만큼 자동으로 충전하고 사기</label>' : "") + '<div id="oCf"></div><p class="msg" id="oMsg"></p>';
    function calc() {
      var q = Math.floor(Number($("oN").value) || 0), amt = q * px, fee = Math.floor(amt * fr), tax = OD.side === "s" && !X ? Math.floor(amt * taxRate(now)) : 0, ok = q > 0, why = "", short = false, auto = OD.side === "b" && ST.auto !== false, need = Math.ceil(amt + fee - rp.cash);
      if (OD.side === "b" && need > 0) {
        if (auto && need <= MAXD && canAdd(a, need)) { why = ""; }
        else if (auto) { ok = false; why = "자동 충전 한도(한 번에 1,000조 원, 계좌 합계 9,000조 원)를 넘습니다. 수량을 줄이십시오."; }
        else { ok = false; short = true; why = "현금이 " + krwS(need) + " 모자랍니다(지금 현금으로 최대 " + fmt(maxB) + "주)."; }
      }
      if (OD.side === "s" && q > haveI) { ok = false; why = "보유 수량(" + fmt(haveI) + "주)보다 많이 팔 수 없습니다."; }
      $("oPrev").innerHTML = q > 0 ? "거래금액 <b>" + fmt(amt) + "원</b> · 수수료 " + fmt(fee) + "원" + (OD.side === "s" && !X ? " · 증권거래세(" + fmt(taxRate(now) * 100, 2) + "%) " + fmt(tax) + "원" : "") + (X ? " <small>(수수료 " + fmt(fr * 100, 3) + "% · 해외 거래세·환전 수수료·양도소득세는 넣지 않음)</small>" : "") + "<br>" + (OD.side === "b" ? "내는 돈 <b>" + fmt(amt + fee) + "원</b> → " + (need > 0 && auto ? "모자란 <b>" + fmt(need) + "원</b>은 자동 충전 · 거래 뒤 현금 " + fmt(rp.cash + need - amt - fee) + "원" : "거래 뒤 현금 " + fmt(rp.cash - amt - fee) + "원") : "받는 돈 <b>" + fmt(amt - fee - tax) + "원</b> → 거래 뒤 현금 " + fmt(rp.cash + amt - fee - tax) + "원" + (p ? " · 예상 실현손익 <b class=\"" + cls(amt - fee - tax - p.cost * q / p.q) + "\">" + sg(amt - fee - tax - p.cost * q / p.q) + "원</b>" : "")) : "수량이나 금액을 넣으면 체결 금액과 비용을 미리 계산합니다."; // verify-xss: 확인(숫자)
      $("oMsg").className = "msg bad"; $("oMsg").textContent = why; $("oGo").disabled = !ok; $("oChg").hidden = !short; return { q: q, amt: amt, fee: fee, tax: tax, need: need, auto: auto };
    }
    Array.prototype.forEach.call(box.querySelectorAll("#oSide button"), function (b) { b.onclick = function () { OD.side = b.getAttribute("data-s"); orderBox(a, rp); }; });
    $("oN").oninput = function () { $("oA").value = ""; $("oCf").innerHTML = ""; calc(); };
    $("oA").oninput = function () { var v = num($("oA").value), q = OD.side === "b" ? Math.floor(v / (px * (1 + fr))) : Math.floor(v / px); $("oN").value = q > 0 ? q : ""; $("oCf").innerHTML = ""; calc(); };
    moneyInput($("oA"));
    Array.prototype.forEach.call(box.querySelectorAll("#oPct button"), function (b) { b.onclick = function () { var f = +b.getAttribute("data-p"), base = OD.side === "b" ? maxB : haveI; $("oN").value = Math.floor(base * f) || ""; $("oA").value = ""; $("oCf").innerHTML = ""; calc(); }; });
    if ($("oAuto")) $("oAuto").onchange = function () { ST.auto = this.checked; save(); calc(); };
    $("oChg").onclick = function () { var c = calc(), need = Math.ceil(Math.max(0, c.need) / 10000) * 10000; $("aChg").hidden = false; $("aMgr").hidden = true; charge(); $("gAmt").value = fmt(need); $("gGo").disabled = !(need >= 1000 && need <= MAXD); $("aChg").scrollIntoView({ behavior: "smooth", block: "center" }); };
    $("oGo").onclick = function () {
      var c = calc(); if (!c.q) return;
      confirmBox($("oCf"), "<b>" + esc(o.name) + "</b> " + fmt(c.q) + "주를 " + dt(now) + " 종가 " + (X ? lpx(o, lp) + "(1주 " + fmt(Math.round(px)) + "원)" : fmt(px) + "원") + "에 " + (OD.side === "b" ? "삽니다. 내는 돈 " + fmt(c.amt + c.fee) + "원" + (c.auto && c.need > 0 ? "(모자란 " + fmt(c.need) + "원은 자동 충전)" : "") : "팝니다. 받는 돈 " + fmt(c.amt - c.fee - c.tax) + "원") + ".", OD.side === "b" ? "사기 확정" : "팔기 확정", function () {
        var sd = OD.side;
        if (sd === "b" && c.auto && c.need > 0) a.trades.push({ d: now, s: "d", v: c.need, name: "자동 충전", auto: true });
        var tr = { d: now, code: o.code, name: o.name, s: sd, q: c.q, px: X ? lp : px, fee: c.fee, tax: c.tax }; if (X) { tr.fx = fx; tr.cur = CUR[o.grp]; }
        a.trades.push(tr);
        save(); renderAcc(); setTimeout(function () { var m = $("oMsg"); if (m) { m.className = "msg ok"; m.textContent = (sd === "b" ? "샀습니다: " : "팔았습니다: ") + o.name + " " + fmt(c.q) + "주" + (sd === "b" && c.auto && c.need > 0 ? " · " + krwS(c.need) + " 자동 충전" : "") + (sd === "b" && HZ() ? " · " + HZN() + " 뒤 확인일 " + dt(CAL[ge(CAL, addM(now, HZ()))] || addM(now, HZ())) : ""); } }, 60);
      });
    };
  }
  finder($("oQ"), $("oDrop"), orderPick, { hidePrice: function () { var a = curAcc(); return a && a.mode === "past"; } });

  /* ══════════ 기록실 ══════════ */
  function renderFame() {
    if (!S) return;
    var a = curAcc();
    if (!a) { $("lvl").innerHTML = ""; $("bdg").innerHTML = '<p class="note">모의 계좌를 열면 업적이 쌓입니다.</p>'; }
    else loadH(a).then(function (H) {
      var c = curve(a, H), b = badges(a, c), got = b.filter(function (x) { return x[2]; }).length;
      $("lvl").innerHTML = "<b>" + esc(a.name) + "</b> 레벨 " + (got + 1) + '<span class="bar"><i style="width:' + (got / b.length * 100).toFixed(0) + '%"></i></span>업적 ' + got + " / " + b.length; // verify-xss: 확인(esc)
      $("bdg").innerHTML = b.map(function (x) { return '<div class="' + (x[2] ? "got" : "") + '"><b>' + x[0] + "</b><span>" + (x[2] ? "달성 · " : "") + x[1] + "</span></div>"; }).join("");
    });
    var done = ST.acc.filter(function (x) { return x.mode === "past" && x.done && x.result; }).sort(function (x, y) { return y.result.r - x.result.r; });
    $("fame").innerHTML = done.length ? '<table class="pt"><tr><th>순위</th><th class="l">계좌</th><th class="l">기간</th><th>넣은 돈</th><th>최종 자산</th><th>수익률</th><th>같은 날 같은 돈 코스피</th><th>차이</th><th>거래</th></tr>' + done.map(function (x, i) { var r = x.result; return '<tr><td>' + (i + 1) + '</td><td class="l"><b>' + esc(x.name) + '</b></td><td class="l">' + dt(x.start) + " ~ " + dt(r.end) + "</td><td>" + krwS(r.p || x.cash0) + "</td><td>" + krwS(r.v) + '</td><td class="' + cls(r.r) + '">' + sg(r.r * 100, 2) + "%</td><td>" + (r.k === null ? "-" : sg(r.k * 100, 2) + "%") + '</td><td class="' + cls(r.k === null ? 0 : r.r - r.k) + '">' + (r.k === null ? "-" : sg((r.r - r.k) * 100, 2) + "%p") + "</td><td>" + fmt(r.n) + "건</td></tr>"; }).join("") + "</table>" : '<p class="note" style="margin:0">아직 끝까지 마친 과거 도전이 없습니다. 모의 계좌에서 ‘과거로 돌아가기’로 계좌를 열고 마지막 날까지 시간을 넘긴 뒤 ‘도전 마치기’를 누르면 여기에 남습니다.</p>'; // verify-xss: 확인(esc)
    if (!ST.acc.length) { $("allAcc").innerHTML = '<p class="note" style="margin:0">모의 계좌가 없습니다.</p>'; return; }
    Promise.all(ST.acc.map(function (x) { return loadH(x).then(function (H) { var c = curve(x, H), n = c ? c.d.length : 0, P = n ? c.p[n - 1] : x.cash0; return { a: x, v: n ? c.v[n - 1] : x.cash0, p: P, k: n && c.k[n - 1] ? c.k[n - 1] / P - 1 : null }; }); })).then(function (L) {
      $("allAcc").innerHTML = '<table class="pt"><tr><th class="l">계좌</th><th class="l">방식</th><th class="l">기간</th><th>넣은 돈</th><th>총자산</th><th>수익률</th><th>같은 날 같은 돈 코스피</th><th>거래</th></tr>' + L.map(function (z) { var x = z.a, r = z.v / z.p - 1; return '<tr class="rw" data-id="' + x.id + '"><td class="l"><b>' + esc(x.name) + '</b></td><td class="l">' + (x.mode === "past" ? "과거 도전" + (x.done ? " · 마침" : " · 진행 중") : "오늘부터") + '</td><td class="l">' + dt(x.start) + " ~ " + dt(nowOf(x)) + "</td><td>" + krwS(z.p) + "</td><td>" + krwS(z.v) + '</td><td class="' + cls(r) + '">' + sg(r * 100, 2) + "%</td><td>" + (z.k === null ? "-" : sg(z.k * 100, 2) + "%") + "</td><td>" + fmt(nT(x)) + "건</td></tr>"; }).join("") + "</table>"; // verify-xss: 확인(esc)
      Array.prototype.forEach.call($("allAcc").querySelectorAll("tr.rw"), function (tr) { tr.onclick = function () { ST.cur = tr.getAttribute("data-id"); save(); resetOD(); setTab("acc"); }; });
    });
  }

  /* ══════════ 시작 ══════════ */
  load();
  finder($("tmQ"), $("tmDrop"), tmPick);
  Promise.all([J("data/market/stocks.json"), J("data/market/daily_long.json"), Adj.load()]).then(function (x) {
    var s = x[0], dl = x[1].s;
    var C = function (n) { return s.cols.indexOf(n); }, K = { code: C("종목코드"), name: C("종목명"), m: C("시장(0 유가증권·1 코스닥)"), close: C("종가(원)"), cap: C("시가총액(억 원)"), rate: C("등락률(%)") };
    R = s.rows.map(function (r) { var o = { code: r[K.code], name: r[K.name], m: String(r[K.m]), close: r[K.close], cap: r[K.cap] || 0, rate: K.rate >= 0 ? r[K.rate] : null }; BY[o.code] = o; return o; });
    KOSPI = ser(dl.kospi); KOSDAQ = ser(dl.kosdaq); CD = ser(dl.cd91);
    var lastK = KOSPI.t[KOSPI.t.length - 1] || "";
    Object.keys(FXK).forEach(function (g) { var k = FXK[g], x = dl[k]; if (x && x.t && x.t.length && /환율/.test(x.name || "") && lastK && days(x.t[x.t.length - 1], lastK) <= 30) { FXS[g] = ser(x); PER[g] = x.per || (k === "jpy" || k === "vnd" ? 100 : 1); } }); /* 최근 30일 안에 값이 있는 환율만 */
    var y1 = +String(s.meta.date).slice(0, 4); for (var y = 2020; y <= y1; y++) YEARS.push(y);
    var xp = J("data/market/world/summary.json").then(function (w) {
      var miss = {}, rk = {};
      (w.stk || []).slice().sort(function (p1, p2) { return (p2.cap || 0) - (p1.cap || 0); }).forEach(function (x) {
        if (!x.f || !x.sym || !x.close) return;
        if (!FXS[x.grp]) { miss[XG[x.grp] || x.grp] = 1; return; }
        rk[x.grp] = (rk[x.grp] || 0) + 1;
        var o = { code: x.ex + ":" + x.sym, sym: x.sym, ex: x.ex, grp: x.grp, name: x.name || x.en || x.sym, en: x.en || "", m: "X", close: x.close, cap: x.cap || 0, rate: x.r1d, f: x.f, last: x.last, rk: rk[x.grp] };
        if (!BY[o.code]) { BY[o.code] = o; R.push(o); }
      });
      XNOFX = Object.keys(miss);
    }).catch(function () { XNOFX = ["해외"]; });
    return xp.then(function () { return Promise.all(YEARS.map(function (y) { return shardFile(y, 0); })); }).then(function (ps) {
      var seen = {}; ps.forEach(function (j) { if (j && j.d) j.d.forEach(function (d) { if (!seen[d]) { seen[d] = 1; CAL.push(d); } }); });
      CAL.sort(); CAL = CAL.filter(function (d) { return d <= s.meta.date; }); LAST = CAL[CAL.length - 1];
      S = s;
      var nx = R.filter(function (o) { return isX(o.code); }).length;
      asof("국내 " + dt(LAST) + " 종가까지 · 국내 " + fmt(R.length - nx) + "개 · 해외 " + fmt(nx) + "개 종목 · 계좌는 이 브라우저에만 저장");
      tmPresets(); tmHist();
      var q = new URLSearchParams(location.search).get("code"); if (q && BY[q]) tmPick(BY[q]);
      var h = (location.hash || "").slice(1); setTab(h === "acc" || h === "fame" ? h : "tm");
    });
  }).catch(function () { asof("자료를 불러오지 못했습니다. 관리자 로그인을 확인하십시오."); });
})();
