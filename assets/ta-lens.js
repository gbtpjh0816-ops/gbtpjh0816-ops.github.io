/* 이론별 판독·시장 종합·과거 신호 통계 — ta-core.js(검증된 지표 계산) 위에서 동작.
 * 어떤 시점의 판독도 그 시점까지의 자료로 TACore.analyze 를 다시 돌린 결과만 쓴다(미래 자료 미사용). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./ta-core.js"));
  else root.TALens = factory(root.TACore);
})(typeof self !== "undefined" ? self : this, function (T) {
  "use strict";
  var f = T.fmt, sf = T.sfmt;

  var INFO = {
    dow: { name: "다우 이론", sub: "추세", core: "주추세·2차 추세·소추세로 추세의 방향과 길이를 본다", anchor: "theory.html#t-dow",
      what: "찰스 다우의 생각을 해밀턴(1922)·레아(1932)가 정리한 이론으로, 시장에는 1년 이상의 주추세, 그 안의 조정인 2차 추세, 며칠 단위의 소추세가 겹쳐 있고, 서로 다른 지수가 같은 방향을 가리킬 때 추세를 믿을 만하다고 본다. 이 화면은 주추세를 200일선, 2차 추세를 60일선, 소추세를 5·20일선으로 나타낸다." },
    rsi: { name: "RSI", sub: "와일더", core: "최근 14일 오른 힘과 내린 힘의 크기를 0~100으로 견준다", anchor: "theory.html#t-rsi",
      what: "J. 웰스 와일더가 1978년 발표한 상대강도지수로, 14일 평균 상승폭과 평균 하락폭의 비율을 0~100으로 나타낸다. 와일더는 70 이상을 과매수, 30 이하를 과매도로 보았고, 가격과 RSI가 서로 다른 방향으로 고점·저점을 만드는 다이버전스를 중요하게 다뤘다." },
    macd: { name: "MACD", sub: "아펠", core: "단기·장기 평균의 벌어짐으로 추세의 힘과 그 변화를 본다", anchor: "theory.html#t-macd",
      what: "제럴드 아펠이 1970년대 후반 고안한 지표로, 12일 지수이동평균에서 26일 지수이동평균을 뺀 값이다. 그 9일 평균(시그널)을 위로 넘으면 단기 모멘텀 개선, 아래로 내려가면 약화로 읽고, 0선은 단기 평균이 장기 평균보다 위인지를 가른다." },
    bb: { name: "볼린저밴드", sub: "볼린저", core: "평균 대비 가격의 위치와 변동성의 확대·축소를 본다", anchor: "theory.html#t-bb",
      what: "존 볼린저가 1980년대 고안한 띠로, 20일 평균 ± 2 표준편차다. 볼린저는 밴드 상단 접촉을 그 자체로 매도 신호로 보지 말라고 했고, 밴드폭이 최근 6개월 중 가장 좁아지는 스퀴즈를 변동성 변화의 단서로 들었다." },
    pos: { name: "52주 위치·변동성", sub: "가격 위치", core: "1년 가격 범위 안의 현재 위치와 흔들림의 크기를 본다", anchor: "theory.html#t-vol",
      what: "최근 252거래일 종가의 최고·최저 사이에서 현재 종가가 어디에 있는지, 고점에서 얼마나 내려와 있는지, 하루 변동을 1년 단위로 환산한 변동성이 평소보다 큰지를 본다. 변동성은 현대 금융 이론에서 위험을 재는 가장 기본적인 척도다." },
    rel: { name: "상대강도", sub: "시장 대비", core: "같은 기간 시장 지수보다 더 올랐는지 덜 올랐는지 본다", anchor: "theory.html#t-dow",
      what: "종목의 수익률에서 같은 기간 소속 시장 지수의 수익률을 뺀 값이다. 다우 이론의 '확인' 원칙을 종목과 시장 사이로 넓힌 것으로, 시장 전체의 움직임과 종목 고유의 움직임을 나눠 보게 해 준다." }
  };

  function crossIdx(a, b) {
    var out = [], prev = 0;
    for (var i = 0; i < a.length; i++) {
      if (a[i] === null || b[i] === null) continue;
      var d = a[i] - b[i], s = d > 0 ? 1 : d < 0 ? -1 : prev;
      if (prev !== 0 && s !== prev) out.push({ i: i, dir: s });
      if (s !== 0) prev = s;
    }
    return out;
  }
  function levelCross(a, lv) {
    var out = [], prev = null;
    for (var i = 0; i < a.length; i++) {
      if (a[i] === null) continue;
      if (prev !== null) { if (prev < lv && a[i] >= lv) out.push({ i: i, dir: 1 }); else if (prev >= lv && a[i] < lv) out.push({ i: i, dir: -1 }); }
      prev = a[i];
    }
    return out;
  }
  function bwSeries(A) { return A.close.map(function (_, i) { return A.bbM[i] === null ? null : (A.bbU[i] - A.bbL[i]) / A.bbM[i] * 100; }); }

  /* 과거 신호 */
  function events(A, lens) {
    var E = [], c = A.close;
    function push(i, t, lab, dir) { E.push({ i: i, t: t, lab: lab, dir: dir }); }
    if (lens === "dow") {
      crossIdx(A.ma20, A.ma60).forEach(function (e) { push(e.i, e.dir > 0 ? "g1" : "d1", e.dir > 0 ? "20·60일선 골든크로스" : "20·60일선 데드크로스", e.dir); });
      crossIdx(A.ma60, A.ma200).forEach(function (e) { push(e.i, e.dir > 0 ? "g2" : "d2", e.dir > 0 ? "60·200일선 골든크로스" : "60·200일선 데드크로스", e.dir); });
    } else if (lens === "rsi") {
      levelCross(A.rsi, 70).forEach(function (e) { if (e.dir > 0) push(e.i, "ob", "RSI 70 위로(과매수 구간 진입)", 1); });
      levelCross(A.rsi, 30).forEach(function (e) { if (e.dir < 0) push(e.i, "os", "RSI 30 아래로(과매도 구간 진입)", -1); });
    } else if (lens === "macd") {
      crossIdx(A.macd, A.sig).forEach(function (e) { push(e.i, e.dir > 0 ? "mu" : "md", e.dir > 0 ? "MACD가 시그널 위로" : "MACD가 시그널 아래로", e.dir); });
    } else if (lens === "bb") {
      var bw = bwSeries(A), inU = false, inL = false, sq = false;
      for (var i = 0; i < c.length; i++) {
        if (A.bbU[i] === null) continue;
        var u = c[i] > A.bbU[i], l = c[i] < A.bbL[i];
        if (u && !inU) push(i, "bu", "종가가 상단 밴드 위로", 1);
        if (l && !inL) push(i, "bl", "종가가 하단 밴드 아래로", -1);
        inU = u; inL = l;
        if (i >= 145) {
          var mn = Infinity; for (var k = i - 125; k < i; k++) if (bw[k] !== null && bw[k] < mn) mn = bw[k];
          var s = bw[i] <= mn;
          if (s && !sq) push(i, "sq", "밴드폭 6개월 최저(스퀴즈)", 0);
          sq = s;
        }
      }
    } else if (lens === "pos" || lens === "rel") {
      var lastH = -999, lastL = -999;
      for (var j = 252; j < c.length; j++) {
        var hi = -Infinity, lo = Infinity; for (var q = j - 251; q < j; q++) { if (c[q] > hi) hi = c[q]; if (c[q] < lo) lo = c[q]; }
        if (c[j] > hi && j - lastH > 20) push(j, "nh", "52주 종가 최고 경신", 1);
        if (c[j] > hi) lastH = j;
        if (c[j] < lo && j - lastL > 20) push(j, "nl", "52주 종가 최저 경신", -1);
        if (c[j] < lo) lastL = j;
      }
    }
    return E.sort(function (a, b) { return a.i - b.i; });
  }
  /* 신호 이후 h거래일 수익률(upto 이전에 결과가 확정된 신호만) */
  function fwdStats(A, E, h, upto) {
    var g = {};
    E.forEach(function (e) {
      if (e.i + h > upto) return;
      var r = (A.close[e.i + h] / A.close[e.i] - 1) * 100;
      (g[e.t] = g[e.t] || { lab: e.lab, v: [] }).v.push(r);
    });
    return Object.keys(g).map(function (k) {
      var v = g[k].v.slice().sort(function (a, b) { return a - b; }), n = v.length, s = 0, p = 0;
      v.forEach(function (x) { s += x; if (x > 0) p++; });
      return { t: k, lab: g[k].lab, n: n, mean: s / n, med: n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2, up: p / n * 100 };
    });
  }

  /* 한 시점 판독(B = 그 시점까지로 계산한 TACore.analyze 결과) */
  function read(B, lens, dec) {
    var L = B.L, c = B.last, P = function (v) { return f(v, dec); }, R = { lines: [] };
    if (!B.ma20 || B.n < 21) { R.state = "자료 부족"; R.tone = 0; R.lines.push("이 시점까지 자료가 21거래일에 못 미침."); return R; }
    if (lens === "dow") {
      var m200 = B.ma200[L], sl = B.ma200slope;
      if (m200 === null) { R.primary = 0; R.state = "주추세 판단 불가"; R.lines.push("200일 자료가 없어 주추세를 판단하지 않음."); }
      else {
        R.primary = c > m200 && sl > 0 ? 1 : c < m200 && sl < 0 ? -1 : 0;
        R.state = R.primary > 0 ? "주추세 상승" : R.primary < 0 ? "주추세 하락" : "주추세 전환 구간";
        R.lines.push("주추세: 종가 " + P(c) + "는 200일선(" + P(m200) + ") " + (c > m200 ? "위" : "아래") + ", 200일선은 20거래일 전보다 " + sf(sl, 2) + "% → " + R.state + ".");
      }
      var m60 = B.ma60[L];
      if (m60 !== null) {
        R.secondary = (R.primary > 0 && c < m60) ? -1 : (R.primary < 0 && c > m60) ? 1 : 0;
        R.lines.push("2차 추세: 종가가 60일선(" + P(m60) + ") " + (c > m60 ? "위" : "아래") + (R.secondary < 0 ? " → 상승 주추세 안의 조정 국면." : R.secondary > 0 ? " → 하락 주추세 안의 반등 국면." : " → 주추세와 같은 방향."));
      }
      R.lines.push("소추세: 5일선이 20일선 " + (B.ma5[L] > B.ma20[L] ? "위(단기 오름)" : "아래(단기 내림)") + ".");
      var x = B.cross2060; if (x) R.lines.push("마지막 20·60일선 교차: " + T.dfmt(x.date) + " " + (x.dir > 0 ? "골든크로스" : "데드크로스") + "(" + x.ago + "거래일 전).");
      R.tone = R.primary || 0;
      R.val = m200 !== null ? "200일선 대비 " + sf((c / m200 - 1) * 100, 1) + "%" : "-";
    } else if (lens === "rsi") {
      var r = B.rsi[L], d = 0, k;
      R.zone = r >= 70 ? 2 : r >= 60 ? 1 : r > 40 ? 0 : r > 30 ? -1 : -2;
      R.state = ["과매도 구간", "약세 구간", "중립 구간", "강세 구간", "과매수 구간"][R.zone + 2];
      if (R.zone === 2) for (k = L; k >= 0 && B.rsi[k] >= 70; k--) d++;
      if (R.zone === -2) for (k = L; k >= 0 && B.rsi[k] !== null && B.rsi[k] <= 30; k--) d++;
      R.lines.push("RSI(14) " + f(r, 1) + " → 와일더 기준 " + R.state + (d ? "에 " + d + "거래일째 머묾" : "") + ".");
      if (L >= 60) {
        var h1 = -Infinity, h1i = -1, h0 = -Infinity, h0i = -1, l1 = Infinity, l1i = -1, l0 = Infinity, l0i = -1;
        for (k = L - 19; k <= L; k++) { if (B.close[k] > h1) { h1 = B.close[k]; h1i = k; } if (B.close[k] < l1) { l1 = B.close[k]; l1i = k; } }
        for (k = L - 59; k < L - 19; k++) { if (B.close[k] > h0) { h0 = B.close[k]; h0i = k; } if (B.close[k] < l0) { l0 = B.close[k]; l0i = k; } }
        R.div = 0;
        if (h1 > h0 && B.rsi[h1i] < B.rsi[h0i]) { R.div = -1; R.lines.push("최근 20거래일 고점(" + P(h1) + ")이 그 전 40거래일 고점보다 높지만 고점의 RSI는 " + f(B.rsi[h0i], 1) + "→" + f(B.rsi[h1i], 1) + "로 낮아짐: 와일더가 말한 약세 다이버전스 형태."); }
        else if (l1 < l0 && B.rsi[l1i] > B.rsi[l0i]) { R.div = 1; R.lines.push("최근 20거래일 저점(" + P(l1) + ")이 그 전 40거래일 저점보다 낮지만 저점의 RSI는 " + f(B.rsi[l0i], 1) + "→" + f(B.rsi[l1i], 1) + "로 높아짐: 강세 다이버전스 형태."); }
        else R.lines.push("최근 60거래일 안에서 가격과 RSI의 다이버전스 형태는 없음.");
      }
      R.tone = R.zone > 0 ? 1 : R.zone < 0 ? -1 : 0;
      R.val = "RSI " + f(r, 1);
    } else if (lens === "macd") {
      var m = B.macd[L], s = B.sig[L], cx = crossIdx(B.macd, B.sig), lc = cx[cx.length - 1];
      R.above = m > s; R.zero = m > 0;
      R.state = (R.above ? "시그널 위" : "시그널 아래") + " · 0선 " + (R.zero ? "위" : "아래");
      R.lines.push("MACD " + f(m, dec ? 2 : 1) + ", 시그널 " + f(s, dec ? 2 : 1) + " → MACD가 시그널 " + (R.above ? "위(단기 모멘텀 개선 국면)" : "아래(단기 모멘텀 약화 국면)") + ".");
      R.lines.push("0선 " + (R.zero ? "위: 12일 평균이 26일 평균보다 높음(중기 오름 쪽)." : "아래: 12일 평균이 26일 평균보다 낮음(중기 내림 쪽)."));
      if (lc) R.lines.push("마지막 시그널 교차: " + T.dfmt(B.dates[lc.i]) + " " + (lc.dir > 0 ? "상향" : "하향") + "(" + (L - lc.i) + "거래일 전).");
      if (L >= 4) R.lines.push("히스토그램은 5거래일 전보다 " + (B.hist[L] > B.hist[L - 4] ? "커져 모멘텀이 강해지는 중." : "작아져 모멘텀이 약해지는 중."));
      R.tone = R.above && R.zero ? 1 : !R.above && !R.zero ? -1 : 0;
      R.val = "히스토그램 " + sf(B.hist[L], dec ? 2 : 1);
    } else if (lens === "bb") {
      var pb = B.pctB, bw = bwSeries(B), mn = Infinity, mx = -Infinity, w = 0, wl = 0;
      for (var k2 = Math.max(0, L - 125); k2 <= L; k2++) if (bw[k2] !== null) { if (bw[k2] < mn) mn = bw[k2]; if (bw[k2] > mx) mx = bw[k2]; }
      for (k2 = Math.max(0, L - 9); k2 <= L; k2++) { var p2 = (B.close[k2] - B.bbL[k2]) / (B.bbU[k2] - B.bbL[k2]); if (p2 >= 0.8) w++; if (p2 <= 0.2) wl++; }
      R.squeeze = bw[L] <= mn + 1e-9 && L >= 145;
      R.state = pb > 1 ? "상단 밴드 위" : pb >= 0.8 ? "상단 밴드 근접" : pb > 0.2 ? "밴드 중간" : pb >= 0 ? "하단 밴드 근접" : "하단 밴드 아래";
      R.lines.push("%b " + f(pb, 2) + " → 종가가 " + R.state + "에 있음(하단 0, 상단 1).");
      R.lines.push("밴드폭 " + f(bw[L], 1) + "%로 최근 6개월 범위(" + f(mn, 1) + "~" + f(mx, 1) + "%)의 " + (mx > mn ? f((bw[L] - mn) / (mx - mn) * 100, 0) : "-") + "% 지점" + (R.squeeze ? ": 6개월 최저, 볼린저가 말한 스퀴즈 조건." : "."));
      if (w >= 7) R.lines.push("최근 10거래일 중 " + w + "일이 상단 근처: 볼린저가 말한 '밴드를 따라 걷는' 강한 오름 흐름의 모습.");
      else if (wl >= 7) R.lines.push("최근 10거래일 중 " + wl + "일이 하단 근처: 밴드를 따라 내려가는 약한 흐름의 모습.");
      R.tone = pb >= 0.8 ? 1 : pb <= 0.2 ? -1 : 0;
      R.val = "%b " + f(pb, 2);
    } else if (lens === "pos") {
      var wk = B.wk, r20 = B.vol20, r60 = B.vol60;
      R.state = wk.pos >= 80 ? "1년 범위 상단" : wk.pos <= 20 ? "1년 범위 하단" : "1년 범위 중간";
      R.lines.push((wk.full ? "52주" : wk.days + "거래일") + " 종가 범위 " + P(wk.lo) + "~" + P(wk.hi) + "에서 " + f(wk.pos, 1) + "% 지점, 고점 대비 " + sf(wk.dd, 1) + "%.");
      if (r20 !== null && r60 !== null) R.lines.push("연환산 변동성 20일 " + f(r20, 1) + "%, 60일 " + f(r60, 1) + "% → 단기 변동성 " + (r20 / r60 > 1.2 ? "확대" : r20 / r60 < 0.8 ? "축소" : "평소 수준") + ".");
      R.tone = wk.pos >= 80 ? 1 : wk.pos <= 20 ? -1 : 0;
      R.val = f(wk.pos, 0) + "% 지점";
    }
    return R;
  }

  /* 종목과 시장 비교(같은 날짜 기준) */
  function rel(B, M, h) {
    if (!M || B.n <= h || M.n <= h) return null;
    var a = (B.last / B.close[B.L - h] - 1) * 100, b = (M.last / M.close[M.L - h] - 1) * 100;
    return { s: a, m: b, d: a - b };
  }
  function synth(lens, me, mk, mkName, isIndex, r20, r60) {
    var out = [];
    if (!mk) return out;
    if (lens === "dow") {
      if (me.primary && mk.primary && me.primary === mk.primary) out.push((isIndex ? "두 지수" : "종목과 " + mkName) + "가 모두 " + (me.primary > 0 ? "상승" : "하락") + " 주추세: 다우 이론이 말한 '서로 확인되는' 상태임.");
      else if (me.primary && mk.primary) out.push((isIndex ? "두 지수의" : "종목과 " + mkName + "의") + " 주추세가 서로 반대: 다우 이론 관점에서 추세가 확인되지 않은 상태로, " + (isIndex ? "시장 안의 대형주·중소형주 흐름이 갈린 것임." : "종목 고유 요인이 시장 흐름과 다르게 작용하는 중임."));
      else out.push("한쪽 이상이 주추세 전환 구간이라 확인 여부를 판단하지 않음.");
    } else if (lens === "rsi") {
      out.push((isIndex ? "" : "종목 ") + "RSI는 " + me.state + ", " + mkName + "은 " + mk.state + "임" + (me.zone === mk.zone ? ": 시장과 같은 구간." : me.zone > mk.zone ? ": 시장보다 매수세가 상대적으로 강함." : ": 시장보다 매수세가 상대적으로 약함."));
    } else if (lens === "macd") {
      out.push(mkName + "의 MACD는 " + mk.state + "." + (me.above === mk.above ? " 단기 모멘텀 방향이 시장과 같음." : " 단기 모멘텀 방향이 시장과 반대임."));
    } else if (lens === "bb") {
      out.push(mkName + "은 볼린저밴드 " + mk.state + (mk.squeeze ? "(스퀴즈)" : "") + "." + (me.squeeze && !mk.squeeze ? " 변동성 축소가 시장 전체가 아닌 이 종목에만 나타남." : ""));
    } else if (lens === "pos") {
      out.push(mkName + "은 1년 범위의 " + mk.val + "(" + mk.state + ")임.");
    }
    if (r20 && r60) out.push("최근 20거래일 수익률 " + sf(r20.s, 1) + "%(" + mkName + " " + sf(r20.m, 1) + "%, 차이 " + sf(r20.d, 1) + "%p), 60거래일 " + sf(r60.s, 1) + "%(" + mkName + " " + sf(r60.m, 1) + "%, 차이 " + sf(r60.d, 1) + "%p)." + (r20.d > 0 && r60.d > 0 ? " 두 기간 모두 시장보다 강함." : r20.d < 0 && r60.d < 0 ? " 두 기간 모두 시장보다 약함." : " 기간에 따라 시장 대비 강약이 엇갈림."));
    return out;
  }

  /* 같은 날짜(이전 가장 가까운 거래일)의 위치 */
  function idxAt(dates, d) { var lo = 0, hi = dates.length - 1, r = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (dates[m] <= d) { r = m; lo = m + 1; } else hi = m - 1; } return r; }

  return { INFO: INFO, events: events, fwdStats: fwdStats, read: read, rel: rel, synth: synth, idxAt: idxAt, crossIdx: crossIdx, levelCross: levelCross };
});
