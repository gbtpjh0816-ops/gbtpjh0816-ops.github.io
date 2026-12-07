/* 재테크 점검 — 급지·입지 판정과 스마트 검색(관리자 전용). 자료: data/rtms/grade.json, data/rtms/grade_cx/<시도>.json (scripts/build_grade.py)
   공개 화면에는 그리지 않는다(지역에 등급을 붙이는 것이 추천·낙인으로 읽힐 수 있어서). */
(function (root) {
  'use strict';
  var G = null, CXS = {}, SS = { lv: 'sgg', sd: '', tiers: {}, yr: 3, q: {} };
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function fmt(v, d) { return v == null ? '–' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); }
  function sg(v, d) { return v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d == null ? 1 : d) + '%'; }
  function top(a) { return a ? '상위 ' + fmt(a[2], 1) + '% (' + fmt(a[0]) + '/' + fmt(a[1]) + ')' : '–'; }
  function admin() { return !!(window.GB && GB.vault && GB.vault.unlocked()); }
  function load() { if (!G) G = J('data/rtms/grade.json').catch(function () { return null; }); return G; }
  function cx(sd) { if (!CXS[sd]) CXS[sd] = J('data/rtms/grade_cx/' + sd + '.json').catch(function () { return null; }); return CXS[sd]; }
  function card(box, ttl, sub) { var c = el('section', 'chart-card ec-card iv-x'); c.setAttribute('data-admin', ''); var t = el('div', 'card-top'); t.appendChild(el('h4', null, ttl)); c.appendChild(t); if (sub) c.appendChild(el('p', 'sub', sub)); box.appendChild(c); return c; }
  function table(head, rows) { var w = el('div', 'iv-scroll'), t = el('table', 'wt nosort'), hr = el('tr'); head.forEach(function (h, i) { hr.appendChild(el('th', i === 0 ? 'l' : null, h)); }); t.appendChild(hr); rows.forEach(function (r) { var tr = el('tr'); r.forEach(function (v, i) { var td = el('td', i === 0 ? 'l' : null); if (v && v.nodeType) td.appendChild(v); else td.textContent = v == null ? '–' : v; tr.appendChild(td); }); t.appendChild(tr); }); w.appendChild(t); return w; }
  function tb(t) { if (!t) return el('span', null, '–'); var s = el('b', 'gd gd-' + t[0], t[0]); var w = el('span'); w.appendChild(s); w.appendChild(document.createTextNode(' 상위 ' + fmt(t[1], 1) + '%')); return w; }
  function chips(vals, cur, on) { var w = el('div', 'chips'); vals.forEach(function (v) { var b = el('button', v[0] === cur ? 'on' : null, v[1]); b.type = 'button'; b.onclick = function () { Array.prototype.forEach.call(w.children, function (x) { x.className = ''; }); b.className = 'on'; on(v[0]); }; w.appendChild(b); }); return w; }
  var NOTE = '급지 S·A·B·C·D = 상위 10·20·40·20·10%(상위 % = (순위 − 0.5) ÷ 대상 수, 같은 값은 가운데 순위 — 백분위 순위 표준식이라 대상이 적은 대구 구·군 8곳에서도 1위가 S가 될 수 있음). 급지 점수 = 가격 수준 75%(아파트 전용 ㎡당 매매 중위 2 : 전세 중위 1, 최근 12개월 실거래) + 연식 보정 입지 25%(단지마다 같은 준공연도대 시도 안 백분위의 평균). 하락 방어(직전 고점 대비·변동성)와 수요 체력(거래·인구·일자리)은 급지와 따로 매긴 점수(0~100, 시군구 백분위)입니다. 연구용 분류이며 투자 권유가 아닙니다.';

  // ── 이 시군구 ──
  function card1(box, code) {
    var c = card(box, '급지·입지 판정(관리자 전용)', NOTE), hold = el('div'); c.appendChild(hold);
    load().then(function (g) {
      if (!g || !g.sgg[code]) { hold.appendChild(el('p', 'iv-note', '※ 이 지역은 판정 자료가 없습니다.')); return; }
      var s = g.sgg[code], x = s.x;
      hold.appendChild(table(['구분', '급지', '점수'], [
        ['전국 기준', tb(s.tn), fmt(s.sc, 1)], [s.rg + ' 안', tb(s.tr), fmt(s.sc, 1)], [s.sd + ' 안 연식 보정 입지', tb(s.tl), fmt(x.loc, 1)],
        ['하락 방어(따로)', '–', fmt(s.pt.def, 1)], ['수요 체력(따로)', '–', fmt(s.pw, 1)]]));
      if (s.traits.length) { var ul = el('ul', 'iv-traits'); s.traits.forEach(function (t) { var li = el('li'); li.appendChild(el('b', null, t[0])); li.appendChild(document.createTextNode(' — ' + t[1])); ul.appendChild(li); }); hold.appendChild(ul); }
      hold.appendChild(el('p', 'iv-kh', '기간별 변화'));
      var Y = [1, 2, 3, 5, 10];
      hold.appendChild(table(['항목'].concat(Y.map(function (y) { return y + '년'; })), [
        ['아파트 매매 가격지수'].concat(Y.map(function (y) { return sg(x['s' + y]); })), ['아파트 전세 가격지수'].concat(Y.map(function (y) { return sg(x['j' + y]); })),
        ['지가(누적 변동률)'].concat(Y.map(function (y) { return sg(x['l' + y]); }))]));
      hold.appendChild(el('p', 'iv-note', '※ 가격지수는 한국부동산원 전국주택가격동향조사(이 지역 지수가 없으면 비움, 지수 계열이 10년이라 10년 변화는 지가만), 지가는 한국부동산원 지가변동률을 달마다 곱한 누적. 하락 방어율·상승 참여율은 지난 10년 전국 시군구 평균이 내린 달·오른 달의 이 지역 변화 합 ÷ 평균 변화 합.'));
      // 실거래로 본 시장 모습(층·이사철·신고가·직거래·해제·매수자·등기·전세 만기·전월세 전환율)
      var E = s.ext;
      if (E) {
        var pc = function (a) { return a && a[1] ? fmt(a[0] / a[1] * 100, 1) + '% (' + fmt(a[0]) + '/' + fmt(a[1]) + '건)' : '–'; };
        var by = E.by || {}, byn = Object.keys(by).reduce(function (t, k) { return t + by[k]; }, 0);
        hold.appendChild(el('p', 'iv-kh', '실거래로 본 시장 모습(아파트, 최근 12개월)'));
        hold.appendChild(table(['항목', '값', '읽는 법'], [
          ['신고가 거래 비율', pc(E.nh), '같은 단지·면적대 앞선 거래(3건 이상)의 최고가를 넘은 거래'],
          ['직거래 비율', pc(E.dt), '중개 없이 신고된 거래(가족 간 거래 등 시세와 다를 수 있음)'],
          ['해제 신고', E.cx ? fmt(E.cx[0]) + '건(유효 거래 ' + fmt(E.cx[1]) + '건)' : '–', '계약 뒤 해제된 거래(높으면 가격 띄우기 의심 살펴볼 것)'],
          ['법인 매수 비율', byn ? fmt((by['법인'] || 0) / byn * 100, 1) + '% (' + fmt(by['법인'] || 0) + '건)' : '–', '매수자 구분이 법인인 거래'],
          ['등기 미완료 비율', E.rg && E.rg[0] ? fmt(E.rg[1] / E.rg[0] * 100, 1) + '% (' + fmt(E.rg[1]) + '/' + fmt(E.rg[0]) + '건)' : '–', '계약 뒤 3개월이 지났는데 등기일이 비어 있는 거래'],
          ['전월세 전환율', E.cv && E.cv[1] != null ? fmt(E.cv[1], 2) + '% (월세 ' + fmt(E.cv[0]) + '건)' : '–', '월세 × 12 ÷ (같은 단지·면적대 전세 중위 − 월세 보증금)의 중위']]));
        if (E.fl) hold.appendChild(table(['층 묶음', '거래', '같은 단지·면적대 대비'], ['1~3층', '4~10층', '11~20층', '21층 이상'].filter(function (k) { return E.fl[k]; }).map(function (k) { return [k, fmt(E.fl[k][0]), sg(E.fl[k][1], 2)]; })));
        if (E.mo) hold.appendChild(table(['달'].concat(E.mo.map(function (m) { return m[0] + '월'; })), [['거래 비중'].concat(E.mo.map(function (m) { return m[1] == null ? '–' : fmt(m[1], 1) + '%'; })), ['가격(그해 중위 대비)'].concat(E.mo.map(function (m) { return sg(m[2], 1); }))]));
        if (E.ex) hold.appendChild(table(['전세 만기 도래'].concat(E.ex.map(function (m) { return m[0].slice(2, 4) + '.' + m[0].slice(4); })), [['계약 수'].concat(E.ex.map(function (m) { return fmt(m[1]); })), ['보증금 중위(만 원)'].concat(E.ex.map(function (m) { return fmt(m[2]); }))]));
        if (E.nh && E.nh[2] && E.nh[2].length) hold.appendChild(table(['최근 신고가 단지', '면적대', '계약일', '거래가(만 원)', '앞선 최고가(만 원)'], E.nh[2].map(function (z) { return [z[0].split('|')[2] + ' · ' + z[0].split('|')[0], z[1] || '–', z[2].slice(0, 4) + '.' + z[2].slice(4, 6) + '.' + z[2].slice(6), fmt(z[3]), fmt(z[4])]; })));
        hold.appendChild(el('p', 'iv-note', '※ 층 차이·전월세 전환율은 최근 24개월·12개월, 이사철은 마지막 완결 5개 해(거래 24건 이상인 해)의 평균, 전세 만기는 계약기간 끝 달(없으면 계약달 + 24개월). 등기일은 2023년 이후 신고분부터 공개되어 그 전 거래는 판단하지 않습니다.'));
      }
      // 법정동
      var dg = g.dong[code] || {}, ks = Object.keys(dg).sort(function (a, b) { return (dg[b].py || 0) - (dg[a].py || 0); });
      if (ks.length) {
        hold.appendChild(el('p', 'iv-kh', '법정동 — ' + s.sd + ' 안 급지(아파트 평당가 기준 · 연식 보정)'));
        hold.appendChild(table(['법정동', '급지(가격)', '급지(연식 보정)', '아파트 평당가', '거래', '앞 12개월 대비(같은 단지)', '1년', '3년', '5년', '단지 수', '20년 넘은 단지 중 같은 연식 상위 20%', '연립·다세대 평당', '단독·다가구 대지 평당(준공연도대: 시도 같은 연식 상위 %)', '성격'], ks.map(function (k) {
          var e = dg[k];
          var sh = Object.keys(e.sh || {}).sort().map(function (b) { var v = e.sh[b]; return b + ' ' + fmt(v[1]) + '만(' + v[0] + '건' + (v[0] < g.meta.thin ? '※' : '') + ', 상위 ' + fmt(v[4], 1) + '%)'; }).join(' · ');
          return [k, e.t ? e.t + ' (상위 ' + fmt(e.tp, 1) + '%)' : '–', e.tl ? e.tl + ' (상위 ' + fmt(e.tlp, 1) + '%)' : '–', e.py ? fmt(e.py) + '만 원' + (e.n < g.meta.thin ? ' ※' : '') : '–', fmt(e.n), sg(e.chg),
            sg(e.y1), sg(e.y3), sg(e.y5), fmt(e.ncx), e.old && e.old[0] ? e.old[1] + ' / ' + e.old[0] : '–', e.rh ? fmt(e.rh[1]) + '만(' + e.rh[0] + '건)' : '–', sh || '–', (e.traits || []).map(function (t) { return t[0]; }).join(' · ') || '–'];
        })));
        hold.appendChild(el('p', 'iv-note', '※ 집값은 실거래 신고의 법정동(예: 범어동) 기준입니다. 추이는 같은 단지끼리 비교한 변화의 중앙값입니다(새 단지가 들어와 동 평균이 튀는 것을 막음). 앞 12개월 대비는 거래 3건 이상 단지, 1·3·5년은 해마다 ㎡당 중위(3건 이상인 해)의 마지막 완결 연도 대비. 평당 = 전용 ㎡당 × 3.3058(단독·다가구는 대지면적 ㎡당). 거래 ' + g.meta.thin + '건 미만 ※.'));
      }
    });
  }
  // ── 단지 한 곳의 순위(단지별 점검 카드 아래에 붙임) ──
  function complexLine(hold, code, sid, type, x) {
    if (!admin()) return;
    if (x) setTimeout(function () { recovBox(hold, code, sid, x); }, 0);
    var p = el('div', 'iv-gline'); p.setAttribute('data-admin', ''); hold.appendChild(p);
    cx(code.slice(0, 2)).then(function (d) {
      var v = d && d.s[code] && (d.s[code][type || 'apt'] || {})[sid];
      if (!d) { p.textContent = '급지·순위: 판정 자료가 아직 없습니다(실거래 자료를 다시 만든 뒤 채워짐)'; return; }
      if (!v) { p.textContent = '급지·순위: 최근 12개월 거래 3건 미만이라 매기지 않음'; return; }
      var line = '평당 ' + fmt(v[4]) + '만 원(' + v[5] + '건' + (v[5] < 10 ? ' ※' : '') + ') · ' + (v[2] != null ? v[2] + '년차(' + v[3] + ' 준공)' : '준공연도 없음') +
        ' · 같은 연식 시도 ' + top(v[11]) + ' · 같은 연식 시군구 ' + top(v[12]) + ' · 같은 연식 전국 ' + top(v[13]) +
        (v[18] ? ' · 층별(단지·면적대 중위 대비) ' + Object.keys(v[18]).sort().map(function (k) { return k + ' ' + sg(v[18][k][1], 1); }).join(', ') : '') + ' · 시도 전체 ' + top(v[8]) + ' · 시군구 ' + top(v[9]) + ' · 법정동 ' + top(v[10]) + ' · 전국 ' + top(v[7]) + ' · 급지 ' + (v[14] || '–') + '(연식 보정 ' + (v[15] || '–') + ')';
      p.textContent = line;
    });
  }
  // ── 매수가 회복 계산: 산 가격·시기 → 지금 손익, 손익분기 매도가, 과거 상승 속도로 본 회복 기간(빠름·보통·느림) ──
  // 순수 함수(검증: tools/check/recover_test.js). 금액 만 원, 비율 %.
  function recov(o) {
    var be = o.buy * (1 + (o.acq + o.fee) / 100) / (1 - o.sfee / 100); // 손익분기 매도가 = 산 값 + 취득세·매수 중개보수, 팔 때 중개보수를 빼고도 본전
    var out = { be: be, now: o.now, pl: o.now == null ? null : o.now * (1 - o.sfee / 100) - o.buy * (1 + (o.acq + o.fee) / 100), need: o.now ? (be / o.now - 1) * 100 : null, sc: [] };
    var s = (o.ser || []).filter(function (v) { return v != null; });
    var g12 = []; for (var i = 12; i < (o.ser || []).length; i++) { var a = o.ser[i - 12], z = o.ser[i]; if (a && z) g12.push((z / a - 1) * 100); }
    var up = g12.filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
    var q = function (p) { if (!up.length) return null; var x = (up.length - 1) * p, lo = Math.floor(x), hi = Math.ceil(x); return up[lo] + (up[hi] - up[lo]) * (x - lo); };
    var cagr = s.length >= 25 ? (Math.pow(s[s.length - 1] / s[0], 12 / (s.length - 1)) - 1) * 100 : null;
    [['빠름', q(0.75), '오른 해들의 상위 25% 속도'], ['보통', q(0.5), '오른 해들의 중간 속도'], ['느림', cagr, '전 기간 연평균']].forEach(function (x) {
      var g = x[1], yrs = null;
      if (out.need != null && out.need <= 0) yrs = 0;
      else if (out.need != null && g != null && g > 0) yrs = Math.log(1 + out.need / 100) / Math.log(1 + g / 100);
      out.sc.push({ k: x[0], g: g, yrs: yrs, how: x[2] });
    });
    out.nup = up.length; out.n12 = g12.length;
    return out;
  }
  function recovBox(hold, code, sid, x) {
    var w = el('div', 'iv-recov'); w.setAttribute('data-admin', ''); hold.appendChild(w);
    w.appendChild(el('p', 'iv-kh', '매수가 회복 계산(관리자 전용)'));
    var bands = Object.keys(x.b || {}).filter(function (b) { return x.b[b].s && x.b[b].s[1]; });
    if (!bands.length) { w.appendChild(el('p', 'iv-note', '※ 최근 12개월 매매가 없어 계산하지 않습니다.')); return; }
    var f = el('div', 'iv-search'); w.appendChild(f); var res = el('div'); w.appendChild(res);
    var V = { band: bands.indexOf('전체') >= 0 && bands.length > 1 ? bands.filter(function (b) { return b !== '전체'; })[0] : bands[0], buy: null, ym: '', acq: 1.1, fee: 0.4, sfee: 0.4 };
    var sb = el('select', 'ec-sel'); bands.forEach(function (b) { var op = el('option', null, b === '전체' ? '전체 면적' : b + '㎡'); op.value = b; if (b === V.band) op.selected = true; sb.appendChild(op); }); sb.onchange = function () { V.band = sb.value; calc(); };
    var lab = function (t, node) { var l = el('label'); l.appendChild(el('span', null, t)); l.appendChild(node); f.appendChild(l); };
    lab('면적대', sb);
    [['산 가격(만 원)', 'buy', ''], ['산 시기(예: 2021.10)', 'ym', ''], ['취득세 등(%)', 'acq', 1.1], ['살 때 중개보수(%)', 'fee', 0.4], ['팔 때 중개보수(%)', 'sfee', 0.4]].forEach(function (z) { var i = el('input', 'iv-q'); i.type = z[1] === 'ym' ? 'text' : 'number'; i.value = z[2]; i.oninput = function () { V[z[1]] = z[1] === 'ym' ? i.value.trim() : (i.value === '' ? null : Number(i.value)); calc(); }; lab(z[0], i); });
    var ser = null; J('data/rtms/invest/' + code + '.json').then(function (d) { ser = d; calc(); }).catch(function () { calc(); });
    function calc() {
      res.textContent = '';
      if (!V.buy) { res.appendChild(el('p', 'iv-note', '산 가격을 넣으면 계산합니다.')); return; }
      var e = x.b[V.band], now = e && e.s ? e.s[1] : null;
      var o = recov({ buy: V.buy, acq: V.acq || 0, fee: V.fee || 0, sfee: V.sfee || 0, now: now, ser: ser ? ser.sale : [] });
      var rows = [['같은 단지·면적대 최근 12개월 매매 중위', now == null ? '–' : fmt(now) + '만 원(' + e.s[0] + '건' + (e.s[0] < 10 ? ' ※' : '') + ')'],
        ['본전 매도가(세금·중개보수 포함)', fmt(o.be) + '만 원'], ['지금 팔면 손익(팔 때 중개보수 뺀 뒤)', o.pl == null ? '–' : (o.pl >= 0 ? '+' : '−') + fmt(Math.abs(o.pl)) + '만 원'],
        ['본전까지 필요한 상승', o.need == null ? '–' : (o.need <= 0 ? '이미 넘음' : '+' + fmt(o.need, 1) + '%')]];
      if (V.ym && /^\d{4}\.\d{1,2}$/.test(V.ym) && ser && ser.sale) { var p = V.ym.split('.'), m = Number(p[0]) * 12 + Number(p[1]) - 1, t0 = Number(ser.t0.slice(0, 4)) * 12 + Number(ser.t0.slice(4)) - 1, i = m - t0, a = ser.sale[i], z = ser.sale[ser.sale.length - 1]; if (i >= 0 && a && z) rows.push(['산 시기 이후 이 지역 ' + (ser.kind === 'idx' ? '가격지수' : '실거래 ㎡당') + ' 변화', (z / a - 1 >= 0 ? '+' : '−') + fmt(Math.abs((z / a - 1) * 100), 1) + '%']); }
      res.appendChild(table(['항목', '값'], rows));
      res.appendChild(table(['경우', '연간 상승 속도', '본전까지 걸리는 기간', '속도 근거'], o.sc.map(function (s2) { return [s2.k, s2.g == null ? '–' : (s2.g >= 0 ? '+' : '−') + fmt(Math.abs(s2.g), 1) + '%/년', s2.yrs == null ? '과거 속도로는 계산 안 됨' : s2.yrs === 0 ? '이미 본전 넘음' : '약 ' + fmt(s2.yrs, 1) + '년', s2.how]; })));
      res.appendChild(el('p', 'iv-note', '※ 회복 기간은 이 지역 ' + (ser && ser.kind === 'idx' ? '한국부동산원 아파트 매매가격지수' : '실거래 ㎡당 중위') + ' 지난 10년의 12개월 상승률(오른 구간 ' + o.nup + '개월치)을 그대로 적용한 참고치이며 예측이 아닙니다. 양도소득세·보유세·대출이자는 넣지 않았습니다(세금은 계산기 칸 이용). 같은 단지라도 층·향·수리 상태에 따라 가격이 다릅니다.'));
    }
    calc();
  }
  // ── 스마트 검색 ──
  var LV = [['sgg', '시군구'], ['dong', '법정동'], ['apt', '아파트 단지'], ['rh', '연립·다세대'], ['sh', '단독·다가구(동×연식)']];
  var BANDS = ['~1990', '1991~1995', '1996~2000', '2001~2005', '2006~2010', '2011~2015', '2016~2020', '2021~'];
  function card2(box) {
    var c = card(box, '스마트 검색(관리자 전용)', '단위와 조건을 고르면 맞는 곳을 모아 보여 줍니다. 비워 둔 조건은 따지지 않습니다. 결과는 최대 500줄, CSV로 저장할 수 있습니다.');
    var f = el('div', 'iv-search'); c.appendChild(f);
    var res = el('div'); c.appendChild(res);
    function sel(lab, opts, k) { var l = el('label'); l.appendChild(el('span', null, lab)); var s = el('select', 'ec-sel'); opts.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if (String(SS.q[k] || '') === String(o[0])) op.selected = true; s.appendChild(op); }); s.onchange = function () { SS.q[k] = s.value; }; l.appendChild(s); f.appendChild(l); return s; }
    function num(lab, k, ph) { var l = el('label'); l.appendChild(el('span', null, lab)); var i = el('input', 'iv-q'); i.type = 'number'; i.placeholder = ph || ''; i.value = SS.q[k] == null ? '' : SS.q[k]; i.oninput = function () { SS.q[k] = i.value === '' ? null : Number(i.value); }; l.appendChild(i); f.appendChild(l); }
    load().then(function (g) {
      if (!g) { res.appendChild(el('p', 'iv-note', '※ 판정 자료가 없습니다.')); return; }
      var sds = {}; Object.keys(g.sgg).forEach(function (k) { sds[k.slice(0, 2)] = g.sgg[k].sd; });
      sel('단위', LV, 'lv');
      sel('시도', [['', '전국']].concat(Object.keys(sds).sort().map(function (k) { return [k, sds[k]]; })), 'sd');
      sel('급지(이상)', [['', '전체'], ['S', 'S만'], ['A', 'A 이상'], ['B', 'B 이상'], ['C', 'C 이상']], 'tier');
      sel('급지 기준', [['n', '전국(시군구)'], ['r', '권역(시군구)'], ['p', '시도 안 가격(동·단지)'], ['l', '연식 보정(동·단지)']], 'tk');
      sel('준공연도대', [['', '전체']].concat(BANDS.map(function (b) { return [b, b]; })), 'band');
      num('평당가 이상(만 원)', 'pmin'); num('평당가 이하(만 원)', 'pmax');
      sel('순위 범위', [['pas', '같은 연식 시도'], ['ps', '시도 전체'], ['pg', '시군구'], ['pd', '법정동'], ['pn', '전국'], ['pan', '같은 연식 전국']], 'scope');
      num('상위 % 이내', 'topmax', '예: 20');
      sel('변화 기간', [['1', '1년'], ['2', '2년'], ['3', '3년'], ['5', '5년'], ['10', '10년(지가)']], 'yr');
      num('가격 변화 % 이상', 'cmin', '예: 0'); num('가격 변화 % 이하', 'cmax');
      num('지가 변화 % 이상', 'lmin');
      num('10년 인구 변화 % 이상', 'gmin');
      sel('성격', [['', '전체'], ['연식 불문 선호', '연식 불문 선호'], ['안전마진', '안전마진'], ['변동 큼', '변동 큼'], ['하락 민감', '하락 민감'], ['신축 의존', '신축 의존'], ['약세', '약세'], ['상승세', '상승세'], ['하락세', '하락세'], ['보합', '보합']], 'trait');
      var go = el('button', 'btn', '찾기'); go.type = 'button'; f.appendChild(go);
      go.onclick = function () { run(g, res); };
    });
  }
  var ORD = { S: 1, A: 2, B: 3, C: 4, D: 5 };
  function okT(t, q) { return !q.tier || (t && ORD[t] <= ORD[q.tier]); }
  function inR(v, lo, hi) { return (lo == null || (v != null && v >= lo)) && (hi == null || (v != null && v <= hi)); }
  function run(g, res) {
    var q = SS.q, lv = q.lv || 'sgg', yr = Number(q.yr || 1), rows = [], head;
    res.textContent = ''; res.appendChild(el('p', 'iv-note', '찾는 중…'));
    var trait = function (ts) { return !q.trait || (ts || []).some(function (t) { return t[0] === q.trait; }); };
    var done = function () {
      res.textContent = '';
      res.appendChild(el('p', 'iv-kh', '결과 ' + fmt(rows.length) + '곳' + (rows.length > 500 ? '(앞 500곳만 표시)' : '')));
      res.appendChild(table(head, rows.slice(0, 500)));
      var b = el('button', 'btn', 'CSV로 저장'); b.type = 'button';
      b.onclick = function () { var csv = '﻿' + [head].concat(rows).map(function (r) { return r.map(function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\n'); var u = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), a = el('a'); a.href = u; a.download = '스마트검색_' + lv + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 2000); };
      res.appendChild(b);
      res.appendChild(el('p', 'iv-note', '※ ' + NOTE));
    };
    if (lv === 'sgg') {
      head = ['시군구', '급지(전국)', '급지(권역)', '급지 점수', '하락 방어', '수요 체력', '아파트 평당가(만 원)', yr + '년 가격지수', yr + '년 지가', '10년 인구', '성격'];
      Object.keys(g.sgg).forEach(function (k) {
        var s = g.sgg[k], x = s.x, t = (q.tk === 'r' ? s.tr : s.tn) || null, py = x.su ? x.su * 3.3058 : null, ch = x['s' + yr], lc = x['l' + yr];
        if (q.sd && k.slice(0, 2) !== q.sd) return;
        if (!okT(t && t[0], q) || !inR(py, q.pmin, q.pmax) || !inR(ch, q.cmin, q.cmax) || !inR(lc, q.lmin, null) || !inR(x.g10, q.gmin, null) || !trait(s.traits)) return;
        if (q.topmax != null && !(t && t[1] <= q.topmax)) return;
        rows.push([s.sd + ' ' + s.n, s.tn ? s.tn[0] : '–', s.tr ? s.tr[0] : '–', s.sc, s.pt.def, s.pw, py == null ? null : Math.round(py), ch == null ? null : Math.round(ch * 10) / 10, lc == null ? null : Math.round(lc * 10) / 10, x.g10 == null ? null : Math.round(x.g10 * 10) / 10, (s.traits || []).map(function (t) { return t[0]; }).join(' · ')]);
      });
      rows.sort(function (a, b) { return (b[3] || 0) - (a[3] || 0); });
      return done();
    }
    if (lv === 'dong' || lv === 'sh') {
      head = lv === 'dong' ? ['시군구', '법정동', '급지(가격)', '급지(연식 보정)', '아파트 평당가(만 원)', '거래', '앞 12개월 대비', yr + '년(연간)', '단지 수', '성격'] : ['시군구', '법정동', '준공연도대', '대지 평당가(만 원)', '거래', '시도 같은 연식 상위 %'];
      Object.keys(g.dong).forEach(function (code) {
        if (q.sd && code.slice(0, 2) !== q.sd) return;
        var s = g.sgg[code] || { sd: '', n: code };
        Object.keys(g.dong[code]).forEach(function (dg) {
          var e = g.dong[code][dg];
          if (lv === 'dong') {
            var t = q.tk === 'l' ? e.tl : e.t, tp = q.tk === 'l' ? e.tlp : e.tp, ch = yr === 1 ? e.chg : e['y' + yr];
            if (!okT(t, q) || !inR(e.py, q.pmin, q.pmax) || !inR(ch, q.cmin, q.cmax) || !trait(e.traits)) return;
            if (q.topmax != null && !(tp != null && tp <= q.topmax)) return;
            rows.push([s.sd + ' ' + s.n, dg, e.t || '–', e.tl || '–', e.py, e.n, e.chg, ch, e.ncx, (e.traits || []).map(function (t) { return t[0]; }).join(' · ')]);
          } else {
            Object.keys(e.sh || {}).forEach(function (b) { var v = e.sh[b]; if (q.band && b !== q.band) return; if (!inR(v[1], q.pmin, q.pmax)) return; if (q.topmax != null && !(v[4] <= q.topmax)) return; rows.push([s.sd + ' ' + s.n, dg, b, v[1], v[0], v[4]]); });
          }
        });
      });
      rows.sort(function (a, b) { return (b[4] || b[3] || 0) - (a[4] || a[3] || 0); });
      return done();
    }
    // 단지(아파트·연립다세대): 시도별 파일
    head = ['시군구', '법정동', '단지', '준공', '연차', '평당가(만 원)', '건수', '앞 12개월 대비', '같은 연식 시도', '시도', '시군구 안', '법정동 안', '전국', '급지', '연식 보정 급지'];
    var sds = q.sd ? [q.sd] : Object.keys(Object.keys(g.sgg).reduce(function (a, k) { a[k.slice(0, 2)] = 1; return a; }, {}));
    Promise.all(sds.map(cx)).then(function (ds) {
      ds.forEach(function (d) {
        if (!d) return;
        Object.keys(d.s).forEach(function (code) {
          var s = g.sgg[code] || { sd: '', n: code }, M = d.s[code][lv] || {};
          Object.keys(M).forEach(function (sid) {
            var v = M[sid]; if (v[4] == null) return;
            var t = q.tk === 'l' ? v[15] : v[14], sc = { pas: v[11], ps: v[8], pg: v[9], pd: v[10], pn: v[7], pan: v[13] }[q.scope || 'pas'];
            if (!okT(t, q) || (q.band && v[3] !== q.band) || !inR(v[4], q.pmin, q.pmax) || !inR(v[6], q.cmin, q.cmax)) return;
            if (q.topmax != null && !(sc && sc[2] <= q.topmax)) return;
            var p = function (a) { return a ? a[2] : null; };
            rows.push([s.sd + ' ' + s.n, sid.split('|')[0], v[0], v[1], v[2], v[4], v[5], v[6], p(v[11]), p(v[8]), p(v[9]), p(v[10]), p(v[7]), v[14], v[15]]);
          });
        });
      });
      rows.sort(function (a, b) { return (a[8] == null ? 999 : a[8]) - (b[8] == null ? 999 : b[8]); });
      done();
    });
  }
  root.GBG = { render: function (box, code) { if (!admin()) return; card1(box, code); card2(box); }, complexLine: complexLine, recov: recov };
  if (typeof module !== 'undefined') module.exports = { recov: recov };
})(typeof window !== "undefined" ? window : globalThis);
