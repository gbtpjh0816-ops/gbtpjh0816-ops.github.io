/* 기간 조회 공통 모듈: 어느 두 거래일 사이든 전 종목 수익률을 계산한다.
 * 시작 기준은 시작일 '이전 가장 가까운 거래일 종가'가 아니라 '시작일 이후 첫 거래일의 전 거래일 종가'로,
 * 즉 고른 시작일 하루치 등락까지 포함한다(시작일이 거래일이면 그 전 거래일 종가 대비). */
(function (root) {
  "use strict";
  var base = "data/market/day/", C = null;
  function J(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function load() {
    if (C) return Promise.resolve(C);
    return Promise.all([J(base + "dates.json"), J(base + "codes.json"), J(base + "jumps.json")]).then(function (a) { C = { dates: a[0], codes: a[1], jumps: a[2], idx: {} }; a[1].forEach(function (c, i) { C.idx[c] = i; }); return C; });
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
  /* 결과: {span, r: {code: {p0, p1, r, jump}}} */
  function returns(d0, d1) {
    return load().then(function () {
      var sp = span(d0, d1); if (!sp) throw new Error("기간에 거래일이 없습니다");
      return Promise.all([snap(sp.b), snap(sp.e)]).then(function (a) {
        var out = {};
        C.codes.forEach(function (c, i) {
          var p0 = a[0][i], p1 = a[1][i]; if (p0 === null || p0 === undefined || p1 === null || p1 === undefined) return;
          var j = (C.jumps[c] || []).some(function (t) { return t > sp.b && t <= sp.e; });
          out[c] = { p0: p0, p1: p1, r: (p1 / p0 - 1) * 100, jump: j };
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
    function backM(n) { var t = new Date(Date.UTC(y, m - 1 - n, d + 1)); return t.toISOString().slice(0, 10).replace(/-/g, ""); }
    return [["1주", back(6)], ["1개월", backM(1)], ["3개월", backM(3)], ["6개월", backM(6)], ["올해", y + "0101"], ["1년", backM(12)], ["3년", backM(36)], [(y - 1) + "년", (y - 1) + "0101", (y - 1) + "1231"], ["2020년 이후", "20200101"]];
  }
  var api = { load: load, span: span, returns: returns, ixReturn: ixReturn, presets: presets, get dates() { return C ? C.dates : null; } };
  root.Period = api;
})(this);
