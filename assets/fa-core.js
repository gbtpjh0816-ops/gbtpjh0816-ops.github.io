/* 재무·가치 분석 계산 모듈 — 화면과 검증 도구가 같은 코드를 씀.
 * 입력: 연도별 요약재무제표(원), 현재 시가총액(억 원)·종가, 배당 기록. 출력: 지표와 원전 기준 대조표.
 * 대조는 기준마다 '충족·미충족·판단 불가'만 표시하며, 합산 점수나 종합 판정은 만들지 않는다. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FACore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var I = { sale: 0, op: 1, pre: 2, ni: 3, ast: 4, dbt: 5, eq: 6, cap: 7, kind: 8 };

  function cagr(a, b, n) { return (a > 0 && b > 0 && n > 0) ? (Math.pow(b / a, 1 / n) - 1) * 100 : null; }
  function avg(a) { var s = 0, k = 0; a.forEach(function (v) { if (v !== null && isFinite(v)) { s += v; k++; } }); return k ? s / k : null; }

  /* 연도별 지표 */
  function series(fin) {
    var ys = Object.keys(fin || {}).map(Number).sort(function (a, b) { return a - b; });
    var rows = ys.map(function (y, i) {
      var v = fin[String(y)], p = i > 0 && ys[i - 1] === y - 1 ? fin[String(y - 1)] : null;
      var eq = v[I.eq], avgEq = p && p[I.eq] ? (eq + p[I.eq]) / 2 : eq;
      return {
        y: y, kind: v[I.kind], sale: v[I.sale], op: v[I.op], ni: v[I.ni], ast: v[I.ast], dbt: v[I.dbt], eq: eq,
        roe: (avgEq && avgEq > 0 && v[I.ni] !== null) ? v[I.ni] / avgEq * 100 : null,
        opm: (v[I.sale] && v[I.sale] > 0 && v[I.op] !== null) ? v[I.op] / v[I.sale] * 100 : null,
        npm: (v[I.sale] && v[I.sale] > 0 && v[I.ni] !== null) ? v[I.ni] / v[I.sale] * 100 : null,
        debtRatio: (eq && eq > 0 && v[I.dbt] !== null) ? v[I.dbt] / eq * 100 : null,
        turn: (v[I.ast] && v[I.ast] > 0 && v[I.sale] !== null) ? v[I.sale] / v[I.ast] : null,
        lev: (eq && eq > 0 && v[I.ast]) ? v[I.ast] / eq : null,
        saleG: (p && p[I.sale] > 0 && v[I.sale] !== null) ? (v[I.sale] / p[I.sale] - 1) * 100 : null,
        niG: (p && p[I.ni] > 0 && v[I.ni] !== null) ? (v[I.ni] / p[I.ni] - 1) * 100 : null
      };
    });
    return rows;
  }

  /* 최근 12개월 주당 현금배당(배당기준일 기준) */
  function ttmDps(div, baseDate) {
    if (!div || !div.length) return { dps: 0, n: 0 };
    var by = Number(baseDate.slice(0, 4)) - 1, from = by + baseDate.slice(4);
    var s = 0, n = 0;
    div.forEach(function (d) {
      if (d[0] > from && d[0] <= baseDate && /현금/.test(d[2] || "") && d[1] > 0) { s += d[1]; n++; }
    });
    return { dps: s, n: n };
  }
  function divYears(div) {
    var ys = {};
    (div || []).forEach(function (d) { if (/현금/.test(d[2] || "") && d[1] > 0) ys[d[0].slice(0, 4)] = 1; });
    return ys;
  }

  function analyze(o) {
    /* o: {fin, capEok, close, baseDate, div, finance(bool)} */
    var R = series(o.fin), A = { rows: R, n: R.length };
    if (!R.length) return A;
    var L = R[R.length - 1], cap = o.capEok * 1e8;
    A.last = L; A.cap = cap;
    A.per = (L.ni > 0) ? cap / L.ni : null;
    A.pbr = (L.eq > 0) ? cap / L.eq : null;
    var last3 = R.filter(function (r) { return r.y > L.y - 3; });
    A.ni3 = last3.length === 3 ? avg(last3.map(function (r) { return r.ni; })) : null;
    A.per3 = (A.ni3 && A.ni3 > 0) ? cap / A.ni3 : null;
    var byY = {}; R.forEach(function (r) { byY[r.y] = r; });
    var r5 = byY[L.y - 5];
    A.cagr5 = r5 ? cagr(r5.ni, L.ni, 5) : null;
    A.saleCagr5 = r5 ? cagr(r5.sale, L.sale, 5) : null;
    var t = ttmDps(o.div, o.baseDate);
    A.dps = t.dps; A.dpsN = t.n;
    A.dy = o.close > 0 ? t.dps / o.close * 100 : null;
    A.peg = (A.per !== null && A.cagr5 !== null && A.cagr5 > 0) ? A.per / A.cagr5 : null;
    A.lynchRatio = (A.per !== null && A.cagr5 !== null) ? (A.cagr5 + (A.dy || 0)) / A.per : null;
    var last10 = R.filter(function (r) { return r.y > L.y - 10; });
    A.roeAvg10 = avg(last10.map(function (r) { return r.roe; }));
    A.roeYears = last10.filter(function (r) { return r.roe !== null; }).length;
    A.lossYears10 = last10.filter(function (r) { return r.ni !== null && r.ni <= 0; }).length;
    A.span10 = last10.length;

    /* 그레이엄 『현명한 투자자』 제14장 방어적 투자자 기준 */
    var G = [];
    G.push({ k: "기업 규모", std: "충분한 규모(원전은 1971년 미국 달러 금액 기준)", val: "매출액 " + won(L.sale), res: "참고", why: "원전의 금액 기준을 현재 국내 기업에 그대로 옮길 수 없어 대조하지 않음" });
    G.push({ k: "재무 상태", std: "유동자산이 유동부채의 2배 이상, 장기부채가 순유동자산 이하", val: "-", res: "판단 불가", why: "유동자산·유동부채는 아직 받지 않은 항목" });
    var stab = A.span10 >= 10;
    G.push({ k: "이익 안정성", std: "최근 10년 매해 순이익 흑자", val: stab ? (A.lossYears10 === 0 ? "10년 모두 흑자" : "적자 " + A.lossYears10 + "개 연도") : "자료 " + A.span10 + "년",
      res: stab ? (A.lossYears10 === 0 ? "충족" : "미충족") : "판단 불가", why: stab ? "" : "10년 자료가 없음" });
    var dy = divYears(o.div), dcount = 0, endY = L.y;
    for (var y = endY - 9; y <= endY; y++) if (dy[String(y)]) dcount++;
    G.push({ k: "배당 기록", std: "최근 20년 끊김 없는 배당", val: "최근 10년 중 " + dcount + "개 연도 현금배당",
      res: dcount < 10 ? "미충족" : "판단 불가", why: dcount < 10 ? "" : "배당 자료가 10년치뿐이라 20년은 확인할 수 없음" });
    var a0 = [byY[L.y - 9], byY[L.y - 8], byY[L.y - 7]], a1 = [byY[L.y - 2], byY[L.y - 1], L];
    var okG = a0.every(Boolean) && a1.every(Boolean);
    var g0 = okG ? avg(a0.map(function (r) { return r.ni; })) : null, g1 = okG ? avg(a1.map(function (r) { return r.ni; })) : null;
    A.grahamGrowth = (okG && g0 > 0) ? (g1 / g0 - 1) * 100 : null;
    G.push({ k: "이익 성장", std: "10년간 3년 평균 이익이 3분의 1 이상 증가", val: A.grahamGrowth !== null ? sp(A.grahamGrowth, 1) + "%" : "-",
      res: !okG ? "판단 불가" : (g0 <= 0 ? "판단 불가" : (A.grahamGrowth >= 100 / 3 ? "충족" : "미충족")),
      why: !okG ? "10년 자료가 없음" : (g0 <= 0 ? "시작 3년 평균 이익이 0 이하" : "주당이익 대신 순이익 총액으로 계산") });
    G.push({ k: "적정 주가수익비율", std: "최근 3년 평균 이익의 15배 이하", val: A.per3 !== null ? f(A.per3, 1) + "배" : "-",
      res: A.per3 === null ? "판단 불가" : (A.per3 <= 15 ? "충족" : "미충족"), why: A.per3 === null ? "3년 평균 이익이 0 이하이거나 자료 부족" : "" });
    var pp = (A.per3 !== null && A.pbr !== null) ? A.per3 * A.pbr : null;
    G.push({ k: "적정 주가순자산비율", std: "1.5배 이하(또는 주가수익비율×주가순자산비율 22.5 이하)", val: A.pbr !== null ? f(A.pbr, 2) + "배" + (pp !== null ? " (곱 " + f(pp, 1) + ")" : "") : "-",
      res: A.pbr === null ? "판단 불가" : (A.pbr <= 1.5 || (pp !== null && pp <= 22.5) ? "충족" : "미충족"), why: "" });
    A.graham = G;

    /* 린치 『월가의 영웅』 여섯 유형: 이 사이트가 서술을 수치 규칙으로 옮긴 것 */
    var recentLoss = R.filter(function (r) { return r.y > L.y - 3 && r.y < L.y && r.ni !== null && r.ni <= 0; }).length;
    var drops = 0;
    last10.forEach(function (r) { if (r.niG !== null && r.niG <= -30) drops++; });
    var type, basis;
    if (recentLoss > 0 && L.ni > 0) { type = "회생형"; basis = "직전 2년 안에 순손실이 있었고 최근 연도는 흑자"; }
    else if (L.ni <= 0) { type = "분류 보류"; basis = "최근 연도 순손실"; }
    else if (drops >= 2) { type = "경기순환형"; basis = "최근 10년 중 순이익이 전년보다 30% 이상 줄어든 해가 " + drops + "번"; }
    else if (A.cagr5 === null) { type = "분류 보류"; basis = "5년 전 이익이 0 이하이거나 자료 부족"; }
    else if (A.cagr5 >= 20) { type = "고성장형"; basis = "5년 순이익 연평균 증가율 " + f(A.cagr5, 1) + "%(20% 이상)"; }
    else if (A.cagr5 >= 10) { type = "대형우량형"; basis = "5년 순이익 연평균 증가율 " + f(A.cagr5, 1) + "%(10~20%)"; }
    else { type = "저성장형"; basis = "5년 순이익 연평균 증가율 " + f(A.cagr5, 1) + "%(10% 미만)"; }
    A.lynchType = type; A.lynchBasis = basis;
    A.assetTag = A.pbr !== null && A.pbr < 1;

    /* 버핏 관점: 서한에서 강조한 항목을 보여 줄 뿐 수치 하한은 두지 않음 */
    A.debtRatio = L.debtRatio;
    A.opmStd = (function () { var v = last10.map(function (r) { return r.opm; }).filter(function (x) { return x !== null; }); if (v.length < 3) return null; var m = avg(v), s = 0; v.forEach(function (x) { s += (x - m) * (x - m); }); return Math.sqrt(s / (v.length - 1)); })();
    A.finance = !!o.finance;
    return A;
  }

  function f(v, d) { if (v === null || !isFinite(v)) return "-"; var s = Math.abs(v).toFixed(d || 0).split("."); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && Number(Math.abs(v).toFixed(d || 0)) !== 0 ? "-" : "") + s.join("."); }
  function sp(v, d) { return (v > 0 ? "+" : "") + f(v, d); }
  function won(v) {
    if (v === null || !isFinite(v)) return "-";
    var a = Math.abs(v), s = v < 0 ? "-" : "";
    if (a >= 1e12) return s + f(a / 1e12, 2) + "조 원";
    if (a >= 1e8) return s + f(a / 1e8, 0) + "억 원";
    return s + f(a / 1e4, 0) + "만 원";
  }
  return { series: series, analyze: analyze, ttmDps: ttmDps, cagr: cagr, fmt: f, sfmt: sp, won: won };
});
