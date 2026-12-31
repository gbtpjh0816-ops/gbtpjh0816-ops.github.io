/* 기술적 분석 계산 모듈 — 화면과 검증 도구가 같은 코드를 씀.
 * 입력: 오름차순 날짜(YYYYMMDD 문자열)와 종가. 출력: 지표 배열과 규칙 기반 해석 문장.
 * 해석 문장은 정해진 규칙으로만 만들며, 같은 숫자는 항상 같은 문장이 나온다. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TACore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- 표기 ---------- */
  function fmt(v, d) {
    if (v === null || v === undefined || !isFinite(v)) return "-";
    var s = Math.abs(v).toFixed(d || 0);
    var p = s.split(".");
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (v < 0 && Number(s) !== 0 ? "-" : "") + p.join(".");
  }
  function sfmt(v, d) {
    if (v === null || v === undefined || !isFinite(v)) return "-";
    var t = fmt(Math.abs(v), d);
    return (Number(Math.abs(v).toFixed(d || 0)) === 0 ? "" : v > 0 ? "+" : "-") + t;
  }
  function dfmt(s) {
    return s ? s.slice(0, 4) + "." + s.slice(4, 6) + "." + s.slice(6, 8) : "-";
  }

  /* ---------- 지표 계산 ---------- */
  function sma(a, n) {
    var out = new Array(a.length).fill(null), sum = 0, i;
    for (i = 0; i < a.length; i++) {
      sum += a[i];
      if (i >= n) sum -= a[i - n];
      if (i >= n - 1) out[i] = sum / n;
    }
    return out;
  }
  function ema(a, n) {
    var out = new Array(a.length).fill(null), k = 2 / (n + 1), i;
    if (!a.length) return out;
    out[0] = a[0];
    for (i = 1; i < a.length; i++) out[i] = a[i] * k + out[i - 1] * (1 - k);
    return out;
  }
  function rsiWilder(a, n) {
    var out = new Array(a.length).fill(null), g = 0, l = 0, i, d;
    if (a.length <= n) return out;
    for (i = 1; i <= n; i++) {
      d = a[i] - a[i - 1];
      if (d > 0) g += d; else l -= d;
    }
    g /= n; l /= n;
    function val() { return l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); }
    out[n] = val();
    for (i = n + 1; i < a.length; i++) {
      d = a[i] - a[i - 1];
      g = (g * (n - 1) + (d > 0 ? d : 0)) / n;
      l = (l * (n - 1) + (d < 0 ? -d : 0)) / n;
      out[i] = val();
    }
    return out;
  }
  function bollinger(a, n, k) {
    var m = sma(a, n), up = new Array(a.length).fill(null), lo = new Array(a.length).fill(null);
    var i, j, s, sd;
    for (i = n - 1; i < a.length; i++) {
      s = 0;
      for (j = i - n + 1; j <= i; j++) s += (a[j] - m[i]) * (a[j] - m[i]);
      sd = Math.sqrt(s / n); /* 모표준편차 */
      up[i] = m[i] + k * sd;
      lo[i] = m[i] - k * sd;
    }
    return { mid: m, up: up, lo: lo };
  }
  function annualVol(a, n) {
    if (a.length < n + 1) return null;
    var r = [], i, m = 0, s = 0;
    for (i = a.length - n; i < a.length; i++) r.push(Math.log(a[i] / a[i - 1]));
    for (i = 0; i < r.length; i++) m += r[i];
    m /= r.length;
    for (i = 0; i < r.length; i++) s += (r[i] - m) * (r[i] - m);
    return Math.sqrt(s / (r.length - 1)) * Math.sqrt(252) * 100; /* 표본표준편차 */
  }
  function lastCross(fast, slow, dates) {
    var s = [], i, d, prev = 0, idx = -1, dir = 0;
    for (i = 0; i < fast.length; i++) {
      if (fast[i] === null || slow[i] === null) { s.push(0); continue; }
      d = fast[i] - slow[i];
      s.push(d > 0 ? 1 : d < 0 ? -1 : prev);
      if (s[i] !== 0) {
        if (prev !== 0 && s[i] !== prev) { idx = i; dir = s[i]; }
        prev = s[i];
      }
    }
    if (idx < 0) return null;
    return { idx: idx, date: dates[idx], dir: dir, ago: fast.length - 1 - idx };
  }

  /* ---------- 분석 ---------- */
  function analyze(dates, closes, opts) {
    opts = opts || {};
    var d = [], c = [], i;
    for (i = 0; i < closes.length; i++) {
      if (closes[i] !== null && isFinite(closes[i]) && closes[i] > 0) { d.push(dates[i]); c.push(Number(closes[i])); }
    }
    var warn = null;
    if (opts.jump) { /* 가격제한폭(±30%)을 넘는 하루 변동은 액면분할·병합 등 미조정으로 보고 그 이후만 씀 */
      var jIdx = -1;
      for (i = 1; i < c.length; i++) if (Math.abs(c[i] / c[i - 1] - 1) > 0.305) jIdx = i;
      if (jIdx > 0) {
        warn = { date: d[jIdx], ratio: c[jIdx] / c[jIdx - 1] - 1 };
        d = d.slice(jIdx); c = c.slice(jIdx);
      }
    }
    var n = c.length;
    var A = { dates: d, close: c, n: n, warn: warn };
    if (n < 2) return A;
    A.ma5 = sma(c, 5); A.ma20 = sma(c, 20); A.ma60 = sma(c, 60); A.ma120 = sma(c, 120); A.ma200 = sma(c, 200);
    var bb = bollinger(c, 20, 2);
    A.bbM = bb.mid; A.bbU = bb.up; A.bbL = bb.lo;
    A.rsi = rsiWilder(c, 14);
    var e12 = ema(c, 12), e26 = ema(c, 26);
    A.macd = c.map(function (_, k) { return e12[k] - e26[k]; });
    A.sig = ema(A.macd, 9);
    A.hist = A.macd.map(function (v, k) { return v - A.sig[k]; });
    var L = n - 1;
    A.L = L;
    A.last = c[L]; A.prev = c[L - 1];
    A.chg = c[L] - c[L - 1]; A.chgPct = (c[L] / c[L - 1] - 1) * 100;
    A.pctB = (bb.up[L] !== null && bb.up[L] !== bb.lo[L]) ? (c[L] - bb.lo[L]) / (bb.up[L] - bb.lo[L]) : null;
    A.bw = (bb.mid[L] !== null) ? (bb.up[L] - bb.lo[L]) / bb.mid[L] * 100 : null;
    A.vol20 = annualVol(c, 20); A.vol60 = annualVol(c, 60);
    /* 52주(252거래일) 종가 기준 고저 */
    var w = Math.min(252, n), hi = -Infinity, lo = Infinity, hiI = -1, loI = -1;
    for (i = n - w; i < n; i++) {
      if (c[i] > hi) { hi = c[i]; hiI = i; }
      if (c[i] < lo) { lo = c[i]; loI = i; }
    }
    A.wk = { days: w, full: w === 252, hi: hi, lo: lo, hiDate: d[hiI], loDate: d[loI],
      pos: hi > lo ? (c[L] - lo) / (hi - lo) * 100 : null, dd: (c[L] / hi - 1) * 100 };
    /* 기간별 수익률(거래일 기준) */
    A.ret = {};
    [["1주", 5], ["1개월", 21], ["3개월", 63], ["6개월", 126], ["1년", 252]].forEach(function (p) {
      A.ret[p[0]] = (n > p[1]) ? (c[L] / c[L - p[1]] - 1) * 100 : null;
    });
    var yr = d[L].slice(0, 4), base = -1;
    for (i = L; i >= 0; i--) if (d[i].slice(0, 4) < yr) { base = i; break; }
    A.ret["올해"] = base >= 0 ? (c[L] / c[base] - 1) * 100 : null;
    A.cross2060 = lastCross(A.ma20, A.ma60, d);
    A.cross60200 = lastCross(A.ma60, A.ma200, d);
    A.ma200slope = (A.ma200[L] !== null && L >= 20 && A.ma200[L - 20] !== null) ? (A.ma200[L] / A.ma200[L - 20] - 1) * 100 : null;
    return A;
  }

  /* ---------- 규칙 기반 해석 ---------- */
  function rsiZone(v) {
    return v >= 70 ? "과열권(70 이상)" : v >= 60 ? "강세 구간(60~70)" : v >= 40 ? "중립 구간(40~60)" : v >= 30 ? "약세 구간(30~40)" : "침체권(30 미만)";
  }
  function bbZone(p) {
    return p > 1 ? "상단 밴드 위" : p >= 0.8 ? "상단 밴드 근접(0.8~1)" : p > 0.2 ? "밴드 중간권(0.2~0.8)" : p >= 0 ? "하단 밴드 근접(0~0.2)" : "하단 밴드 아래";
  }
  function arrangement(A) {
    var L = A.L, a = A.ma20[L], b = A.ma60[L], c = A.ma120[L], e = A.ma200[L];
    if (a === null || b === null || c === null || e === null) return null;
    return a > b && b > c && c > e ? "정배열(20일선>60일선>120일선>200일선)" :
      a < b && b < c && c < e ? "역배열(20일선<60일선<120일선<200일선)" : "혼조(정배열도 역배열도 아님)";
  }
  function crossText(name, x) {
    if (!x) return name + ": 자료 기간 안에서 교차 기록이 없음";
    return name + ": " + dfmt(x.date) + "에 " + (x.dir > 0 ? "상향" : "하향") + " 교차(" + x.ago + "거래일 전)";
  }

  function describe(A, o) {
    o = o || {};
    var dec = o.dec || 0, L = A.L;
    var out = { sections: [], states: [] };
    if (!A.ma20 || A.n < 21) {
      out.sections.push({ title: "알림", lines: ["자료가 21거래일에 못 미쳐 기술적 지표를 계산하지 않음."] });
      return out;
    }
    var P = function (v) { return fmt(v, dec); };
    var close = A.last;

    /* 1. 추세 */
    var tr = [], ups = function (m) { return m[L] === null ? null : close > m[L] ? "위" : close < m[L] ? "아래" : "같은 값"; };
    var names = [["20일선", A.ma20], ["60일선", A.ma60], ["120일선", A.ma120], ["200일선", A.ma200]], parts = [], na = [];
    names.forEach(function (p) { var s = ups(p[1]); if (s) parts.push(p[0] + " " + s); else na.push(p[0]); });
    tr.push("종가는 " + parts.join(", ") + "에 있음.");
    if (na.length) tr.push(na.join("·") + "은 자료 기간이 부족해 계산하지 않음.");
    var arr = arrangement(A);
    if (arr) tr.push("이동평균선은 " + arr + " 상태임.");
    if (A.ma200slope !== null) tr.push("200일선은 20거래일 전보다 " + (A.ma200slope > 0 ? "상승" : A.ma200slope < 0 ? "하락" : "보합") + "했음(" + sfmt(A.ma200slope, 2) + "%).");
    out.sections.push({ title: "추세", lines: tr });

    /* 2. 모멘텀 */
    var mo = [];
    if (A.rsi[L] !== null) mo.push("RSI(14)는 " + fmt(A.rsi[L], 1) + "로 " + rsiZone(A.rsi[L]) + "임.");
    var m = A.macd[L], s = A.sig[L], h = A.hist[L];
    mo.push("MACD(" + fmt(m, dec === 0 ? 1 : 2) + ")는 시그널(" + fmt(s, dec === 0 ? 1 : 2) + ") " + (m > s ? "위" : m < s ? "아래" : "같은 값") + "에 있고 0선 " + (m > 0 ? "위" : m < 0 ? "아래" : "위치") + "임.");
    if (L >= 4) mo.push("MACD 히스토그램은 5거래일 전보다 " + (h > A.hist[L - 4] ? "커졌음" : h < A.hist[L - 4] ? "작아졌음" : "같음") + ".");
    out.sections.push({ title: "모멘텀", lines: mo });

    /* 3. 밴드·변동성 */
    var bv = [];
    if (A.pctB !== null) bv.push("볼린저밴드(20일, ±2σ)에서 %b는 " + fmt(A.pctB, 2) + "로 " + bbZone(A.pctB) + "에 있고, 밴드폭은 " + fmt(A.bw, 1) + "%임.");
    if (A.vol20 !== null && A.vol60 !== null) {
      var ratio = A.vol20 / A.vol60;
      bv.push("연환산 변동성은 20일 " + fmt(A.vol20, 1) + "%, 60일 " + fmt(A.vol60, 1) + "%로 단기 변동성이 " + (ratio > 1.2 ? "확대" : ratio < 0.8 ? "축소" : "비슷한") + " 상태임.");
    } else if (A.vol20 !== null) bv.push("연환산 변동성(20일)은 " + fmt(A.vol20, 1) + "%임.");
    out.sections.push({ title: "밴드와 변동성", lines: bv });

    /* 4. 위치 */
    var wk = A.wk, po = [];
    po.push((wk.full ? "52주(252거래일)" : "자료 기간(" + wk.days + "거래일)") + " 종가 기준 최고 " + P(wk.hi) + "(" + dfmt(wk.hiDate) + "), 최저 " + P(wk.lo) + "(" + dfmt(wk.loDate) + ")임.");
    if (wk.pos !== null) po.push("현재 종가는 이 범위의 " + fmt(wk.pos, 1) + "% 지점이며, 고점 대비 " + sfmt(wk.dd, 2) + "%임.");
    out.sections.push({ title: "가격 위치", lines: po });

    /* 5. 교차 */
    var cr = [crossText("20일선과 60일선", A.cross2060)];
    if (A.ma200[L] !== null) cr.push(crossText("60일선과 200일선", A.cross60200));
    out.sections.push({ title: "이동평균선 교차", lines: cr });

    /* 상태 요약(점수·종합 판정 없음) */
    var st = out.states;
    if (A.ma20[L] !== null) st.push(["종가와 20일선", ups(A.ma20) + "에 있음"]);
    if (arr) st.push(["이동평균선 배열", arr.split("(")[0]]);
    if (A.rsi[L] !== null) st.push(["RSI(14)", rsiZone(A.rsi[L]).split("(")[0]]);
    st.push(["MACD와 시그널", m > s ? "MACD가 위" : m < s ? "MACD가 아래" : "같은 값"]);
    if (A.pctB !== null) st.push(["볼린저 %b", bbZone(A.pctB).split("(")[0]]);
    return out;
  }

  return { fmt: fmt, sfmt: sfmt, dfmt: dfmt, sma: sma, ema: ema, rsiWilder: rsiWilder, bollinger: bollinger,
    annualVol: annualVol, lastCross: lastCross, analyze: analyze, describe: describe };
});
