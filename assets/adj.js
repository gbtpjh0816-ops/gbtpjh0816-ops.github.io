/* 수정주가 공통 모듈(scripts/adjlib.py 와 같은 계산).
 * data/market/day/adj.json: {종목코드: [[기준일, 조정 비율], …]} — 한국거래소가 권리락·액면분할·병합·무상증자·감자·재상장 등으로
 * 기준가를 조정한 날의 '조정 기준가 ÷ 전 거래일 종가'. 수정주가(t) = 종가(t) × (t 다음 날부터 마지막 날까지의 조정 비율 곱). */
(function (root) {
  "use strict";
  var E = null, P = null;
  function load(prefix) {
    if (E) return Promise.resolve(E);
    var u = (prefix || "") + "data/market/day/adj.json";
    if (!P) P = (root.GB && root.GB.json ? root.GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error("adj"); return r.json(); }))
      .then(function (d) { E = d || {}; return E; }, function () { P = null; E = {}; return E; });
    return P;
  }
  function ev(code) { return (E && E[code]) || null; }
  /* b 다음 날부터 e 까지(b < 기준일 ≤ e) 조정 비율 곱 */
  function between(code, b, e) {
    var x = ev(code), m = 1; if (!x) return 1;
    for (var i = 0; i < x.length; i++) if (x[i][0] > b && x[i][0] <= e) m *= x[i][1];
    return m;
  }
  /* 날짜 t[]·종가 v[] → 수정주가 v[](새 배열). 조정 없으면 그대로 */
  function series(code, t, v) {
    var x = ev(code); if (!x || !x.length) return v.slice();
    var out = new Array(v.length), k = x.length - 1, m = 1;
    for (var i = t.length - 1; i >= 0; i--) {
      while (k >= 0 && x[k][0] > t[i]) { m *= x[k][1]; k--; }
      out[i] = v[i] == null ? v[i] : (m === 1 ? v[i] : Math.round(v[i] * m * 1e4) / 1e4);
    }
    return out;
  }
  /* 기간 [a, b] 안 조정일 목록(화면 안내용) */
  function list(code, a, b) { var x = ev(code) || []; return x.filter(function (p) { return (!a || p[0] > a) && (!b || p[0] <= b); }); }
  root.Adj = { load: load, between: between, series: series, list: list, get ready() { return !!E; } };
})(this);
