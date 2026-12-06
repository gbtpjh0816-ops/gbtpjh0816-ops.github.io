/* 기간 조회 공통 모듈: 어느 두 거래일 사이든 전 종목 수익률을 계산한다.
 * 시작 기준은 시작일 '이전 가장 가까운 거래일 종가'가 아니라 '시작일 이후 첫 거래일의 전 거래일 종가'로,
 * 즉 고른 시작일 하루치 등락까지 포함한다(시작일이 거래일이면 그 전 거래일 종가 대비).
 * 수정주가: 기간 안에 기준가 조정(액면분할·병합·무상증자·감자 등)이 있으면 시작 종가에 그 비율을 곱해 견준다(assets/adj.js).
 * jump: 수정주가로도 하루 ±30%를 넘는 변동이 남은 종목(조정 정보가 빠졌을 수 있어 수익률을 비운다). */
(function (root) {
  "use strict";
  var base = "data/market/day/", C = null, V = "20261206v3h";
  function J(u) { return (window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); })); }
  function load() {
    if (C) return Promise.resolve(C);
    var adj = (root.Adj ? Promise.resolve() : new Promise(function (ok) { // 수정주가 모듈이 없는 화면이면 불러온다
      var sc = document.createElement("script"); sc.src = "assets/adj.js?v=" + V; sc.onload = ok; sc.onerror = ok; document.head.appendChild(sc);
    })).then(function () { return root.Adj ? root.Adj.load() : null; });
    return Promise.all([J(base + "dates.json"), J(base + "codes.json"), J(base + "jumps.json"), adj]).then(function (a) { C = { dates: a[0], codes: a[1], jumps: a[2], idx: {} }; a[1].forEach(function (c, i) { C.idx[c] = i; }); return C; });
  }
  function idxLE(d) { var D = C.dates, lo = 0, hi = D.length - 1, r = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (D[m] <= d) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
  function idxGE(d) { var D = C.dates, lo = 0, hi = D.length - 1, r = D.length; while (lo <= hi) { var m = (lo + hi) >> 1; if (D[m] >= d) { r = m; hi = m - 1; } else lo = m + 1; } return r; }
  /* 시작일·끝날(YYYYMMDD) → 기준 거래일 두 개: 기준(시작 전 거래일) b, 끝 e */
  function span(d0, d1) {
    var s = idxGE(d0), e = idxLE(d1);
    if (s >= C.dates.length || e < 0 || e < s) return null;
    var b = Math.max(0, s - 1);
    return { b: C.dates[b], s: C.dates[s], e: C.dates[e], days: e - b, first: s === 0 };
  }
  var cache = {};
  function snap(d) { if (!cache[d]) cache[d] = J(base + d.slice(0, 4) + "/" + d + ".json"); return cache[d]; }
  /* 결과: {span, r: {code: {p0(수정 시작 종가), p1, r, jump, adj(조정 비율, 없으면 1)}}} */
  function returns(d0, d1) {
    return load().then(function () {
      var sp = span(d0, d1); if (!sp) throw new Error("기간에 거래일이 없습니다");
      return Promise.all([snap(sp.b), snap(sp.e)]).then(function (a) {
        var out = {};
        C.codes.forEach(function (c, i) {
          var p0 = a[0][i], p1 = a[1][i]; if (p0 === null || p0 === undefined || p1 === null || p1 === undefined) return;
          var j = (C.jumps[c] || []).some(function (t) { return t > sp.b && t <= sp.e; });
          var f = root.Adj ? root.Adj.between(c, sp.b, sp.e) : 1, q0 = f === 1 ? p0 : Math.round(p0 * f * 1e4) / 1e4;
          out[c] = { p0: q0, p1: p1, r: (p1 / q0 - 1) * 100, jump: j, adj: f };
        });
        return { span: sp, r: out };
      });
    });
  }
  function ixReturn(series, b, e) { /* series: {t:[], v:[]} */
    var t = series.t, v = series.v, i0 = -1, i1 = -1;
    for (var i = 0; i < t.length; i++) { if (v[i] === null) continue; if (t[i] <= b) i0 = i; if (t[i] <= e) i1 = i; }
    return i0 >= 0 && i1 >= 0 ? (v[i1] / v[i0] - 1) * 100 : null;
  }
  function presets(last) {
    var y = +last.slice(0, 4), m = +last.slice(4, 6), d = +last.slice(6, 8);
    function back(days) { var t = new Date(Date.UTC(y, m - 1, d) - days * 864e5); return t.toISOString().slice(0, 10).replace(/-/g, ""); }
    function backM(n) { var t = new Date(Date.UTC(y, m - 1 - n, Math.min(d, new Date(Date.UTC(y, m - n, 0)).getUTCDate()) + 1)); return t.toISOString().slice(0, 10).replace(/-/g, ""); }
    return [["1주", back(6)], ["1개월", backM(1)], ["3개월", backM(3)], ["6개월", backM(6)], ["올해", y + "0101"], ["1년", backM(12)], ["3년", backM(36)], [(y - 1) + "년", (y - 1) + "0101", (y - 1) + "1231"], ["2020년 이후", "20200101"]];
  }
  var api = { load: load, span: span, returns: returns, ixReturn: ixReturn, presets: presets, get dates() { return C ? C.dates : null; } };
  root.Period = api;
})(this);
