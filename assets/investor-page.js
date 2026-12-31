/* 수급·공매도(investor.html, 관리자 전용) — data/market/kis/summary.json 과 종목별 투자자 매매·공매도 파일(scripts/fetch_kis.py).
 * 누가(외국인·기관·개인) 사고팔았는지와 공매도 비중을 보여 줄 뿐 판정·추천은 하지 않는다. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var NS = "http://www.w3.org/2000/svg";
  var S = null, WHO = "frgn", P = "20", MK = "all", CUR = null, PC = "6m", FC = {};
  var WN = { frgn: "외국인", orgn: "기관", prsn: "개인" }, WC = { frgn: "#1d3557", orgn: "#b07a2a", prsn: "#8d96a3" };
  var IC = { frgn: "외국인 순매수 대금(백만 원)", orgn: "기관계 순매수 대금(백만 원)", prsn: "개인 순매수 대금(백만 원)" };
  function esc(t) { return window.GB && GB.escapeHtml ? GB.escapeHtml(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function eok(mil) { return mil === null || mil === undefined ? "-" : (mil > 0 ? "+" : "") + fmt(mil / 100, Math.abs(mil) < 1000 ? 1 : 0) + "억"; }
  function dt(s) { return s ? s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6) + "." : ""; }
  function el(p, n, a, t) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; p.appendChild(e); return e; }
  function clear(s) { while (s.firstChild) s.removeChild(s.firstChild); }
  function get(f) { if (!FC[f]) FC[f] = J("data/market/kis/" + f).catch(function () { return null; }); return FC[f]; }

  function rank() {
    var k = WHO + P, tk = "tv" + P;
    var L = S.rows.filter(function (o) { return o[k] !== null && o[k] !== undefined && (MK === "all" || o.m === MK); });
    var buy = L.slice().sort(function (a, b) { return b[k] - a[k]; }).slice(0, 20), sell = L.slice().sort(function (a, b) { return a[k] - b[k]; }).slice(0, 20);
    function tb(list, title) {
      return '<div><h3>' + title + '</h3><table class="wt"><tr><th class="l">종목</th><th>순매수 금액</th><th>거래대금 중 비중</th></tr>' + list.map(function (o) {
        var r = o[tk] ? o[k] / o[tk] * 100 : null;
        return '<tr class="rw" data-c="' + esc(o.code) + '"><td class="l"><b>' + esc(o.name || o.code) + '</b> <small class="cd">' + esc(o.code) + '</small></td><td class="' + (o[k] > 0 ? "up" : "dn") + '">' + eok(o[k]) + "</td><td>" + (r === null ? "-" : (r > 0 ? "+" : "") + fmt(r, 1) + "%") + "</td></tr>";
      }).join("") + "</table></div>";
    }
    $("rankT").innerHTML = tb(buy, WN[WHO] + "이(가) 가장 많이 산 종목") + tb(sell, WN[WHO] + "이(가) 가장 많이 판 종목");
    $("rankN").textContent = "최근 " + P + "거래일 합계 · " + (MK === "all" ? "코스피·코스닥" : MK === "0" ? "코스피" : "코스닥") + " " + fmt(L.length) + "종목 중 · 기준 " + dt(S.meta.last);
    bind($("rankT"));
  }
  function shortRank() {
    var L = S.rows.filter(function (o) { return o.ss20 !== null && o.ss20 !== undefined && (o.tv20 || 0) >= 20000 && (MK === "all" || o.m === MK); });
    L.sort(function (a, b) { return b.ss20 - a.ss20; });
    $("ssT").innerHTML = '<table class="wt"><tr><th class="l">종목</th><th>최근 20거래일 평균 공매도 비중</th><th>마지막 날 비중</th><th>20거래일 거래대금</th></tr>' + L.slice(0, 30).map(function (o) {
      return '<tr class="rw" data-c="' + esc(o.code) + '"><td class="l"><b>' + esc(o.name || o.code) + '</b> <small class="cd">' + esc(o.code) + "</small></td><td><div class=\"sb\"><i style=\"width:" + Math.min(100, o.ss20 * 4).toFixed(0) + "%\"></i><b>" + fmt(o.ss20, 1) + "%</b></div></td><td>" + fmt(o.ss_last, 1) + "%</td><td>" + fmt(o.tv20 / 100) + "억</td></tr>";
    }).join("") + "</table>";
    bind($("ssT"));
  }
  function bind(box) { Array.prototype.forEach.call(box.querySelectorAll("tr.rw"), function (tr) { tr.onclick = function () { pick(tr.getAttribute("data-c")); }; }); }

  function pick(code) {
    CUR = S.rows.filter(function (o) { return o.code === code; })[0];
    if (!CUR) return;
    $("stBox").hidden = false; $("stBox").scrollIntoView({ behavior: "smooth", block: "start" });
    $("stH").textContent = (CUR.name || code) + " (" + code + ")";
    detail();
  }
  function detail() {
    var code = CUR.code, sh = code.slice(-2);
    Promise.all([get("inv/" + sh + ".json"), get("ssts/" + sh + ".json")]).then(function (a) {
      var inv = a[0], ss = a[1], d = inv && inv.s[code] || {}, s2 = ss && ss.s[code] || {};
      var ci = {}; (inv ? inv.cols : []).forEach(function (c, i) { ci[c] = i; });
      var si = {}; (ss ? ss.cols : []).forEach(function (c, i) { si[c] = i; });
      var T = Object.keys(d).sort(), last = T[T.length - 1] || "";
      var from = { "3m": 63, "6m": 125, "1y": 250, all: 1e9 }[PC], T2 = T.slice(Math.max(0, T.length - from));
      $("stInfo").textContent = "투자자 매매 " + (T.length ? dt(T[0]) + " ~ " + dt(last) + " (" + fmt(T.length) + "거래일)" : "자료 없음") + " · 공매도 " + (Object.keys(s2).length ? fmt(Object.keys(s2).length) + "거래일" : "자료 없음");
      /* 누적 순매수(억 원) */
      var svg = $("cumC"); clear(svg);
      var W = 960, H = 280, m = { l: 60, r: 16, t: 14, b: 26 }, ser = {}, lo = 0, hi = 0;
      ["frgn", "orgn", "prsn"].forEach(function (w) { var c = 0; ser[w] = T2.map(function (t) { var v = d[t][ci[IC[w]]]; c += (v || 0) / 100; return c; }); ser[w].forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); }); });
      if (T2.length > 1) {
        var pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
        var x = function (i) { return m.l + (W - m.l - m.r) * i / (T2.length - 1); }, y = function (v) { return m.t + (H - m.t - m.b) * (hi - v) / (hi - lo); };
        for (var k = 0; k <= 4; k++) { var v = lo + (hi - lo) * k / 4; el(svg, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: "#e3e5e9" }); el(svg, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#555" }, fmt(v, 0) + "억"); }
        el(svg, "line", { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: "#666", "stroke-dasharray": "3 3" });
        var step = Math.max(1, Math.round(T2.length / 8)), lm = "";
        T2.forEach(function (t, i) { if (i % step === 0 && t.slice(0, 6) !== lm) { lm = t.slice(0, 6); el(svg, "text", { x: x(i), y: H - 6, "text-anchor": "middle", "font-size": 11, fill: "#555" }, t.slice(2, 4) + "." + t.slice(4, 6)); } });
        ["prsn", "orgn", "frgn"].forEach(function (w) { var p = ""; ser[w].forEach(function (v, i) { p += (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); }); el(svg, "path", { d: p, fill: "none", stroke: WC[w], "stroke-width": w === "frgn" ? 2.4 : 1.8 }); });
        $("cumRes").innerHTML = "고른 기간 동안 " + ["frgn", "orgn", "prsn"].map(function (w) { var v = ser[w][ser[w].length - 1]; return '<span style="color:' + WC[w] + '">' + WN[w] + " " + (v > 0 ? "+" : "") + fmt(v, 0) + "억 원 " + (v >= 0 ? "순매수" : "순매도") + "</span>"; }).join(" · ");
      } else { el(svg, "text", { x: W / 2, y: H / 2, "text-anchor": "middle", "font-size": 13, fill: "#666" }, "이 종목의 투자자 매매 자료가 아직 없습니다."); $("cumRes").textContent = ""; }
      window.HALL_EXTRA = window.HALL_EXTRA || {};
      window.HALL_EXTRA.inv = function () {
        return { name: (CUR.name || code) + " 투자자별 일별", title: (CUR.name || code) + " 투자자별 순매수·공매도(일별)", rows: [["날짜", "외국인 순매수(억 원)", "기관 순매수(억 원)", "개인 순매수(억 원)", "외국인 누적(억 원)", "기관 누적(억 원)", "개인 누적(억 원)", "공매도 거래대금 비중(%)"]].concat(T2.map(function (t, i) {
          var g = function (w) { var v = d[t][ci[IC[w]]]; return v == null ? "" : Math.round(v) / 100; }, sv = s2[t] && si["공매도 거래대금 비중(%)"] !== undefined ? s2[t][si["공매도 거래대금 비중(%)"]] : "";
          return [t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6), g("frgn"), g("orgn"), g("prsn"), Math.round(ser.frgn[i] * 100) / 100, Math.round(ser.orgn[i] * 100) / 100, Math.round(ser.prsn[i] * 100) / 100, sv == null ? "" : sv];
        })), opt: { chart: false } };
      };
      /* 공매도 비중 막대 */
      var s3 = $("ssC"); clear(s3);
      var SD = Object.keys(s2).sort().filter(function (t) { return !T2.length || t >= T2[0]; }), kk = si["공매도 거래대금 비중(%)"];
      if (SD.length && kk !== undefined) {
        var H3 = 120, mx = Math.max.apply(null, SD.map(function (t) { return s2[t][kk] || 0; }).concat([1])), bw = Math.max(1, (W - m.l - m.r) / SD.length - 0.6);
        SD.forEach(function (t, i) { var v = s2[t][kk] || 0, h = v / mx * (H3 - 24); el(s3, "rect", { x: m.l + (W - m.l - m.r) * i / Math.max(1, SD.length - 1) - bw / 2, y: H3 - 6 - h, width: bw, height: h, fill: "#8d96a3" }); });
        el(s3, "text", { x: m.l - 6, y: 14, "text-anchor": "end", "font-size": 11, fill: "#555" }, fmt(mx, 1) + "%");
        el(s3, "text", { x: m.l - 6, y: H3 - 6, "text-anchor": "end", "font-size": 11, fill: "#555" }, "0%");
      } else el(s3, "text", { x: W / 2, y: 60, "text-anchor": "middle", "font-size": 13, fill: "#666" }, "공매도 자료가 없습니다(2023.11~2025.3은 공매도 금지 기간).");
      /* 최근 20거래일 표 */
      var rows = T.slice(-20).reverse(), q = function (t, c) { var i = ci[c]; return i === undefined ? null : d[t][i]; };
      $("dayT").innerHTML = '<table class="wt"><tr><th class="l">날짜</th><th>외국인</th><th>기관</th><th>└ 연기금 등(주)</th><th>└ 금융투자(주)</th><th>개인</th><th>공매도 비중</th></tr>' + rows.map(function (t) {
        var a1 = q(t, IC.frgn), a2 = q(t, IC.orgn), a3 = q(t, IC.prsn), sv = s2[t] && kk !== undefined ? s2[t][kk] : null;
        return '<tr><td class="l">' + dt(t) + '</td><td class="' + (a1 > 0 ? "up" : "dn") + '">' + eok(a1) + '</td><td class="' + (a2 > 0 ? "up" : "dn") + '">' + eok(a2) + "</td><td>" + fmt(q(t, "연기금 등 순매수 수량")) + "</td><td>" + fmt(q(t, "금융투자 순매수 수량")) + '</td><td class="' + (a3 > 0 ? "up" : "dn") + '">' + eok(a3) + "</td><td>" + (sv === null || sv === undefined ? "-" : fmt(sv, 1) + "%") + "</td></tr>";
      }).join("") + "</table>";
    });
  }

  function chips(id, cur, set) {
    Array.prototype.forEach.call($(id).querySelectorAll("button"), function (x) { x.className = x.getAttribute("data-v") === cur ? "on" : ""; x.onclick = function () { set(x.getAttribute("data-v")); chips(id, x.getAttribute("data-v"), set); }; });
  }
  J("data/market/kis/summary.json").then(function (d) {
    S = d;
    $("asof").textContent = fmt(S.rows.length) + "종목 · 마지막 거래일 " + dt(S.meta.last);
    chips("who", WHO, function (v) { WHO = v; rank(); });
    chips("per", P, function (v) { P = v; rank(); });
    chips("mk", MK, function (v) { MK = v; rank(); shortRank(); });
    chips("pc", PC, function (v) { PC = v; if (CUR) detail(); });
    rank(); shortRank();
    $("q").oninput = function () {
      var q = this.value.trim(); if (!q) { $("hits").innerHTML = ""; return; }
      var hit = S.rows.filter(function (o) { return (o.name || "").indexOf(q) >= 0 || o.code.indexOf(q) >= 0; }).slice(0, 15);
      $("hits").innerHTML = hit.map(function (o) { return '<a data-c="' + esc(o.code) + '">' + esc(o.name) + " (" + esc(o.code) + ")</a>"; }).join("") || '<span class="note">찾는 종목이 없습니다.</span>';
      Array.prototype.forEach.call($("hits").querySelectorAll("a"), function (a) { a.onclick = function () { $("hits").innerHTML = ""; pick(a.getAttribute("data-c")); }; });
    };
    var p = new URLSearchParams(location.search).get("code");
    if (p) pick(p);
  }).catch(function (e) {
    $("rankT").innerHTML = '<p class="note">수급 자료를 아직 다 모으지 못했습니다. 자동 수집이 끝나면 이 화면에 나타납니다.' + (e && e.status ? " (" + e.status + ")" : "") + "</p>";
  });
})();
