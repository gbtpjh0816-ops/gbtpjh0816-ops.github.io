/* 공매(한국자산관리공사 온비드) 화면 — #realty/auction. 자료는 data/rtms/auction*.json(scripts/build_auction.py).
   파일데이터(지역별 압류재산 통계·용도별 통계분석)와 오픈API(입찰 통계·물건목록·입찰결과)를 공표·공개된 그대로 보여 준다.
   법원경매는 공개 자료(오픈API·파일)가 없어 다루지 않는다. 그래프 도구는 assets/realty.js(window.GBT.kit)를 같이 쓴다. window.GBA */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var el = V.el;
  var VER = '20261130a4';
  var A = null, IT = null, WN = null, AP = null, loading = null, K = null;
  var st = { sd: '경북', m: 'ra', sgg: '', q: '', qw: '', more: 100, moreW: 100, usgY: null, ld: 'm' };
  var SDN = { '서울': '서울특별시', '부산': '부산광역시', '대구': '대구광역시', '인천': '인천광역시', '광주': '광주광역시', '대전': '대전광역시', '울산': '울산광역시', '세종': '세종특별자치시',
    '경기': '경기도', '강원': '강원특별자치도', '충북': '충청북도', '충남': '충청남도', '전북': '전북특별자치도', '전남': '전라남도', '전남광주': '전남광주통합특별시', '경북': '경상북도', '경남': '경상남도', '제주': '제주특별자치도' };
  var SRC_M = '한국자산관리공사 「온비드 지역별 압류재산 통계」(공공데이터포털 파일데이터 15140290)';
  var SRC_UY = '한국자산관리공사 「온비드 용도별 통계분석」(공공데이터포털 파일데이터 15054750)';
  var SRC_RY = '한국자산관리공사 「온비드 지역별 통계분석」(공공데이터포털 파일데이터 15054749)';
  var SRC_API = '한국자산관리공사 「차세대 온비드 지역별 입찰 통계 조회서비스」(공공데이터포털 오픈API 15157756)';
  var SRC_IT = '한국자산관리공사 「차세대 온비드 부동산 물건목록 조회서비스」(공공데이터포털 오픈API 15157207)';
  var SRC_W = '한국자산관리공사 「차세대 온비드 물건 입찰결과목록 조회서비스」(공공데이터포털 오픈API 15157252)';

  function get(p) { return fetch(p + '?v=' + VER + '&b=' + encodeURIComponent((A && A.built) || ''), { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function load() {
    if (A) return Promise.resolve(A);
    if (!loading) loading = fetch('data/rtms/auction.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { A = d; return d; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fullSd(s) { return SDN[s] || s; }
  function has(n) { return !A || !A.has || A.has.indexOf(n) >= 0; } // auction.json 이 알려 주는 있는 파일(예전 자료면 있다고 봄)
  function ymd(s) { return s && s.length >= 8 ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : ''; }
  function won(v) { // 원 → '3억 2,500만 원'(만 원 아래는 버리지 않고 반올림)
    if (v == null || !isFinite(v)) return '–';
    return K.man(v / 10000);
  }
  function src(c, s) { c.appendChild(el('p', 'src', '자료: ' + s)); c._rep = { src: s, note: '' }; }

  /* ── 시도·달 자료(파일 15140290) ─────────────── */
  var MC = { bid: 0, win: 1, wr: 2, apsl: 3, lowst: 4, scfb: 5, ra: 6, rl: 7, bidders: 8, comp: 9 };
  function mrow(sd, i) { var v = A.m.v[sd]; return v ? v[i] : null; }
  function rateOk(x, k) { return x && x[MC[k]] != null && !(x[MC[k]] === 0 && (x[MC.win] || 0) > 0); } // 낙찰이 있는데 공표값이 0이면(감정가 정보 없음) 값 없음으로
  function sum12(sd, end) { // 끝 달 포함 12개월: 건수·금액·참가자는 합계, 낙찰가율은 달마다 공표값(낙찰 물건 평균)을 낙찰 건수로 가중 평균(= 열두 달 낙찰 물건 평균)
    var a = Math.max(0, end - 11), s = [0, 0, 0, 0, 0, 0, 0, 0, 0], n = 0, ra = 0, rl = 0, na = 0, nl = 0;
    for (var i = a; i <= end; i++) {
      var x = mrow(sd, i); if (!x) continue; n++; [0, 1, 3, 4, 5, 8].forEach(function (k) { s[k] += x[k] || 0; });
      if (rateOk(x, 'ra') && x[1]) { ra += x[6] * x[1]; na += x[1]; }
      if (rateOk(x, 'rl') && x[1]) { rl += x[7] * x[1]; nl += x[1]; }
    }
    if (!n) return null;
    return { bid: s[0], win: s[1], apsl: s[3], lowst: s[4], scfb: s[5], bidders: s[8], wr: s[0] ? s[1] / s[0] * 100 : null, ra: na ? ra / na : null, rl: nl ? rl / nl : null, comp: s[1] ? s[8] / s[1] : null,
      raS: ra, raN: na, rlS: rl, rlN: nl, a: a, months: n };
  }
  var MET = [['ra', '낙찰가율(감정가 대비)', '%', 1], ['rl', '낙찰가율(최저입찰가 대비)', '%', 1], ['wr', '낙찰률', '%', 1], ['comp', '경쟁률', '배', 2], ['bid', '입찰 건수', '건', 0], ['win', '낙찰 건수', '건', 0]];

  function hero(body) {
    var M = A.m, n = M.months.length, i = n - 1, sd = st.sd, x = mrow(sd, i), K1 = K;
    var h = el('section', 'ec-hero rt-hero'), ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '공매(온비드) · 압류재산 · ' + K1.ym(M.months[i]) + ' 기준'));
    ht.appendChild(el('h3', null, fullSd(sd) + ' 압류재산 공매'));
    var L = [];
    if (x) {
      L.push(K1.ym(M.months[i]) + ' ' + fullSd(sd) + ' 압류재산 공매 입찰은 ' + K1.fmt(x[0]) + '건, 낙찰은 ' + K1.fmt(x[1]) + '건' + (x[0] ? '으로 낙찰률 ' + K1.fmt(x[2], 1) + '%입니다.' : '입니다.'));
      if (rateOk(x, 'ra')) L.push('낙찰가율은 감정가 대비 ' + K1.fmt(x[6], 1) + '%, 최저입찰가 대비 ' + K1.fmt(x[7], 1) + '%이고, 경쟁률(낙찰 1건당 입찰 참가자)은 ' + K1.fmt(x[9], 2) + '배입니다.');
      var s12 = sum12(sd, i), p12 = i >= 12 ? sum12(sd, i - 12) : null;
      if (s12 && s12.months === 12) L.push('최근 12개월(' + K1.ym(M.months[s12.a]) + '~' + K1.ym(M.months[i]) + ') 낙찰은 ' + K1.fmt(s12.win) + '건' + (p12 && p12.months === 12 && p12.win ? '으로 그 앞 12개월(' + K1.fmt(p12.win) + '건)보다 ' + (s12.win === p12.win ? '변화가 없습니다.' : K1.fmt(Math.abs(K1.pct(s12.win, p12.win)), 1) + '% ' + (s12.win > p12.win ? '많습니다.' : '적습니다.')) : '입니다.'));
    }
    var ul = el('ul', 'ec-sum'); L.forEach(function (t) { ul.appendChild(el('li', null, K1.nb(t))); }); ht.appendChild(ul); h.appendChild(ht);
    var g = el('div', 'ec-kpis');
    function kpi(lab, v, unit, py, d, s) {
      var k = el('article', 'ec-kpi'), hd = el('div', 'ec-kpi-h'); hd.appendChild(el('span', 'ec-kpi-l', lab)); hd.appendChild(el('span', 'ec-kpi-t', K1.ym(M.months[i]))); k.appendChild(hd);
      var vv = el('p', 'ec-kpi-v'); vv.appendChild(document.createTextNode(v == null ? '–' : K1.fmt(v, d))); vv.appendChild(el('small', null, unit)); k.appendChild(vv);
      var dir = v == null || py == null ? 0 : K1.r(v, d) - K1.r(py, d);
      var dl = el('p', 'ec-kpi-d ' + (dir > 0 ? 'up' : dir < 0 ? 'dn' : 'eq')); dl.appendChild(el('span', 'ec-arr', dir > 0 ? '▲' : dir < 0 ? '▼' : '■'));
      dl.appendChild(document.createTextNode(py == null ? '1년 전 자료 없음' : '1년 전 ' + K1.fmt(py, d) + unit)); k.appendChild(dl);
      if (s) K1.spark(k, s);
      g.appendChild(k);
    }
    var y = i >= 12 ? mrow(sd, i - 12) : null, ser = function (k) { var o = []; for (var j = Math.max(0, i - 23); j <= i; j++) { var z = mrow(sd, j); o.push(z && rateOk(z, k) ? z[MC[k]] : z && (k === 'bid' || k === 'win') ? z[MC[k]] : null); } return o; };
    kpi('입찰 건수', x ? x[0] : null, '건', y ? y[0] : null, 0, ser('bid'));
    kpi('낙찰 건수', x ? x[1] : null, '건', y ? y[1] : null, 0, ser('win'));
    kpi('낙찰가율(감정가 대비)', rateOk(x, 'ra') ? x[6] : null, '%', rateOk(y, 'ra') ? y[6] : null, 1, ser('ra'));
    kpi('경쟁률', x && x[1] ? x[9] : null, '배', y && y[1] ? y[9] : null, 2, ser('comp'));
    h.appendChild(g); body.appendChild(h); h._read = L;
    return h;
  }

  function sidoCard(cards) {
    var M = A.m, i = M.months.length - 1, K1 = K, m = MET.filter(function (x) { return x[0] === st.m; })[0] || MET[0];
    var c = K1.card(cards, '시도별 비교(최근 12개월)', K1.ym(M.months[Math.max(0, i - 11)]) + '~' + K1.ym(M.months[i]) + ' 압류재산 공매를 시도별로 모았습니다. 건수와 참가자 수는 열두 달을 더했고, 낙찰률은 낙찰 ÷ 입찰, 경쟁률은 입찰 참가자 ÷ 낙찰입니다. 낙찰가율은 달마다 공표된 값(낙찰 물건마다의 낙찰가율 평균)을 낙찰 건수로 가중 평균한 열두 달 낙찰 물건 평균입니다. 막대를 누르면 그 시도로 바뀝니다.', true);
    K1.chips(c, MET.map(function (x) { return [x[0], x[1]]; }), m[0], function (v) { st.m = v; K1.redraw(); }, '비교 지표');
    var rows = M.regions.map(function (sd) { var s = sum12(sd, i); return s && s.months === 12 && s[m[0]] != null && (m[0] === 'bid' || s.win > 0) ? { sd: sd, s: s } : null; }).filter(Boolean);
    var vals = rows.map(function (x) { return { label: x.sd + (x.s.win < 10 && m[0] !== 'bid' && m[0] !== 'win' ? ' (낙찰 ' + K1.fmt(x.s.win) + '건)' : ''), v: x.s[m[0]], hi: x.sd === st.sd, sd: x.sd, tip: [['입찰', K1.fmt(x.s.bid) + '건'], ['낙찰', K1.fmt(x.s.win) + '건']] }; })
      .sort(function (a, b) { return b.v - a.v || (a.sd < b.sd ? -1 : 1); });
    vals.forEach(function (x) { x.on = function () { st.sd = x.sd; st.sgg = ''; K1.redraw(); }; });
    var tot = { bid: 0, win: 0, bidders: 0, raS: 0, raN: 0, rlS: 0, rlN: 0 };
    M.regions.forEach(function (sd) { var s = sum12(sd, i); if (s) ['bid', 'win', 'bidders', 'raS', 'raN', 'rlS', 'rlN'].forEach(function (k) { tot[k] += s[k]; }); }); // 전국: 모든 지역(낙찰이 없는 곳 포함)
    var TV = { bid: tot.bid, win: tot.win, wr: tot.bid ? tot.win / tot.bid * 100 : null, ra: tot.raN ? tot.raS / tot.raN : null, rl: tot.rlN ? tot.rlS / tot.rlN : null, comp: tot.win ? tot.bidders / tot.win : null }, tv = TV[m[0]];
    var isN = m[0] === 'bid' || m[0] === 'win';
    K1.hbars(K1.chartBox(c), vals, { fmt: function (v) { return K1.fmt(v, m[3]) + m[2]; }, name: m[1], ref: !isN && tv != null ? { v: tv, label: '전국' } : null, aria: '시도별 ' + m[1] });
    if (window.GBR) {
      var its = vals.map(function (x) { return { name: x.sd, v: K1.r(x.v, m[3]), f: x.sd === st.sd }; }).sort(function (a, b) { return (b.f ? 1 : 0) - (a.f ? 1 : 0); });
      var L = GBR.rank({ items: its, focus: st.sd, unit: m[2], d: m[3], kind: isN ? 'amount' : 'rate', what: '최근 12개월 ' + m[1], ref: !isN && tv != null ? { name: '전국', v: K1.r(tv, m[3]) } : null, n: 3 });
      if (A.m.regions.indexOf('전남광주') >= 0) L.push('2026년 7월 전남광주통합특별시 출범 뒤 물건은 공표 자료에서 \'전남광주\'와 예전 이름(광주·전남)으로 나뉘어 집계되어 있어 그대로 보여 줍니다');
      K1.read(c, L);
    }
    var head = ['시도', '입찰(건)', '낙찰(건)', '낙찰률(%)', '낙찰가율 감정가 대비(%)', '낙찰가율 최저가 대비(%)', '입찰 참가자(명)', '경쟁률(배)'];
    var trs = rows.map(function (x) { var s = x.s; return { pin: x.sd === st.sd, cells: [x.sd, K1.fmt(s.bid), K1.fmt(s.win), K1.fmt(s.wr, 1), K1.fmt(s.ra, 1), K1.fmt(s.rl, 1), K1.fmt(s.bidders), K1.fmt(s.comp, 2)] }; });
    trs.push({ cells: ['전국', K1.fmt(TV.bid), K1.fmt(TV.win), K1.fmt(TV.wr, 1), K1.fmt(TV.ra, 1), K1.fmt(TV.rl, 1), K1.fmt(tot.bidders), K1.fmt(TV.comp, 2)] });
    K1.tableView(c, head, trs);
    K1.csvBtn(K1.dlBar(c), '시도·월별 원자료 CSV', '온비드_지역별_압류재산_통계_월별', ['지역', '연월'].concat(A.m.head.slice(2)), function () {
      var out = []; A.m.regions.forEach(function (sd) { A.m.months.forEach(function (t, k) { var z = mrow(sd, k); if (z) out.push([sd, t.slice(0, 4) + '-' + t.slice(4)].concat(z.map(function (v) { return v == null ? '' : v; }))); }); }); return out;
    });
    src(c, SRC_M + ', 압류재산(부동산)');
    c._tbl = { head: head, widths: [1.4, 1, 1, 1, 1.2, 1.2, 1.1, 1], rows: trs.map(function (x) { return x.cells; }) };
    return { h: '시도별 압류재산 공매(최근 12개월)', head: head, widths: c._tbl.widths, rows: c._tbl.rows, src: SRC_M };
  }

  function monthCard(cards) {
    var M = A.m, K1 = K, sd = st.sd, n = M.months.length;
    var c = K1.card(cards, '월별 입찰·낙찰 건수와 낙찰가율', fullSd(sd) + ' 압류재산 공매의 달마다 입찰·낙찰 건수(막대)와 감정가 대비 낙찰가율(선, 공표값: 낙찰 물건마다의 낙찰가율 평균)입니다. 낙찰이 없는 달은 선이 끊깁니다.', true);
    K1.legend(c, [['낙찰', 'a', 'bar'], ['낙찰되지 않은 입찰', 'b', 'bar'], ['낙찰가율(오른쪽 눈금)', 'k']]);
    var bidN = [], winN = [], ra = [];
    for (var i = 0; i < n; i++) { var x = mrow(sd, i); bidN.push(x ? Math.max(0, (x[0] || 0) - (x[1] || 0)) : 0); winN.push(x ? x[1] || 0 : 0); ra.push(x && rateOk(x, 'ra') && x[1] ? x[6] : null); }
    K1.chart(K1.chartBox(c), { t: M.months, lab: K1.ym, tick: K1.mTick, bars: [{ name: '낙찰', v: winN, cls: 'a' }, { name: '낙찰되지 않은 입찰', v: bidN, cls: 'b' }], lines: [{ name: '낙찰가율', v: ra, cls: 'k', d: 1, unit: '%' }], bu: '건', aria: fullSd(sd) + ' 압류재산 공매 월별 입찰·낙찰' });
    var L = [], last = n - 1, x0 = mrow(sd, last), xs = [];
    for (i = 0; i < n; i++) { var z = mrow(sd, i); if (z && rateOk(z, 'ra') && z[1]) xs.push([i, z[6]]); }
    if (x0) L.push(K1.ym(M.months[last]) + ' 입찰 ' + K1.fmt(x0[0]) + '건 가운데 낙찰 ' + K1.fmt(x0[1]) + '건');
    if (xs.length >= 6) {
      var mx = xs.slice().sort(function (a, b) { return b[1] - a[1] || a[0] - b[0]; })[0], mn = xs.slice().sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; })[0];
      L.push(K1.ym(M.months[0]) + '~' + K1.ym(M.months[last]) + ' 감정가 대비 낙찰가율이 가장 높았던 달은 ' + K1.ym(M.months[mx[0]]) + '(' + K1.fmt(mx[1], 1) + '%), 가장 낮았던 달은 ' + K1.ym(M.months[mn[0]]) + '(' + K1.fmt(mn[1], 1) + '%)');
    }
    var yb = {}; M.months.forEach(function (t, k) { var z = mrow(sd, k); if (!z) return; var y = t.slice(0, 4); yb[y] = yb[y] || [0, 0, 0]; yb[y][0] += z[0] || 0; yb[y][1] += z[1] || 0; yb[y][2]++; });
    var ys = Object.keys(yb).sort(), full = ys.filter(function (y) { return yb[y][2] === 12; });
    if (full.length >= 2) { var a = yb[full[full.length - 2]], b = yb[full[full.length - 1]]; L.push(full[full.length - 1] + '년 낙찰은 ' + K1.fmt(b[1]) + '건으로 ' + full[full.length - 2] + '년(' + K1.fmt(a[1]) + '건)보다 ' + (a[1] === b[1] ? '변화 없음' : K1.fmt(Math.abs(K1.pct(b[1], a[1])), 1) + '% ' + (b[1] > a[1] ? '많음' : '적음'))); }
    K1.read(c, L);
    K1.tableView(c, ['연월', '입찰(건)', '낙찰(건)', '낙찰률(%)', '낙찰가율 감정가 대비(%)', '낙찰가율 최저가 대비(%)', '경쟁률(배)'], M.months.map(function (t, k) { var z = mrow(sd, k); return z ? [K1.ym(t), K1.fmt(z[0]), K1.fmt(z[1]), K1.fmt(z[2], 1), rateOk(z, 'ra') ? K1.fmt(z[6], 1) : '–', rateOk(z, 'rl') ? K1.fmt(z[7], 1) : '–', K1.fmt(z[9], 2)] : [K1.ym(t), '–', '–', '–', '–', '–', '–']; }).reverse());
    K1.csvBtn(K1.dlBar(c), '월별 CSV', fullSd(sd) + '_압류재산_공매_월별', ['지역', '연월'].concat(A.m.head.slice(2)), function () { return M.months.map(function (t, k) { var z = mrow(sd, k); return [sd, t.slice(0, 4) + '-' + t.slice(4)].concat((z || []).map(function (v) { return v == null ? '' : v; })); }); });
    src(c, SRC_M + ', 압류재산(부동산)');
  }

  function usageCard(cards) {
    var U = A.y_usage; if (!U || !U.years.length) return;
    var K1 = K, ys = U.years, y = st.usgY && ys.indexOf(st.usgY) >= 0 ? st.usgY : ys[ys.length - 1], yi = ys.indexOf(y);
    var hd = U.head.slice(2), ia = hd.indexOf('낙찰가율(감정가 대비 낙찰가)'), ib = hd.indexOf('경쟁률(낙찰자수 대비 입찰 참가자수)');
    if (ia < 0) ia = 3; if (ib < 0) ib = 6;
    var c = K1.card(cards, '용도별 낙찰가율(전국, 연도별)', y + '년 온비드 공매(전국)를 용도별로 본 감정가 대비 낙찰가율입니다. 굵은 이름은 대분류(주거용·비주거용 건물, 토지 등)이고, 그 아래는 세부 용도입니다. 연도를 바꿔 볼 수 있습니다.', true);
    var bar = el('div', 'rt-ctl'), lab = el('label', 'rt-pick'); lab.appendChild(el('span', null, '연도'));
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '연도 고르기');
    ys.slice().reverse().forEach(function (yy) { var o = el('option', null, yy + '년'); o.value = yy; if (yy === y) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { st.usgY = sel.value; K1.redraw(); }); lab.appendChild(sel); bar.appendChild(lab); c.appendChild(bar);
    var TOP = { '전체': 1, '주거용건물': 1, '비주거용건물': 1, '토지': 1, '산업용및용도복합용건물등': 1 };
    var rows = U.keys.filter(function (k) { var v = U.v[k][yi]; return v && v[ia] != null && v[ia] > 0 && k !== '전체'; }).map(function (k) { var v = U.v[k][yi]; return { label: (TOP[k] ? '' : '· ') + k, v: v[ia], hi: !!TOP[k], k: k, tip: [['경쟁률', K1.fmt(v[ib], 2) + '배'], ['낙찰가', K1.fmt(v[2]) + '백만 원']] }; });
    var all = U.v['전체'] && U.v['전체'][yi];
    K1.hbars(K1.chartBox(c), rows, { fmt: function (v) { return K1.fmt(v, 2) + '%'; }, name: '감정가 대비 낙찰가율', ref: all && all[ia] != null ? { v: all[ia], label: '전체' } : null, aria: y + '년 용도별 낙찰가율' });
    var L = [], sub = rows.filter(function (x) { return !TOP[x.k]; }).sort(function (a, b) { return b.v - a.v; });
    if (all) L.push(y + '년 전체 감정가 대비 낙찰가율은 ' + K1.fmt(all[ia], 2) + '%, 경쟁률은 ' + K1.fmt(all[ib], 2) + '배');
    if (sub.length >= 2) L.push('세부 용도 가운데 낙찰가율이 가장 높은 것은 ' + sub[0].k + '(' + K1.fmt(sub[0].v, 2) + '%), 가장 낮은 것은 ' + sub[sub.length - 1].k + '(' + K1.fmt(sub[sub.length - 1].v, 2) + '%)');
    var a0 = U.v['전체'] && U.v['전체'][0];
    if (a0 && all && yi > 0) L.push('전체 낙찰가율은 ' + ys[0] + '년 ' + K1.fmt(a0[ia], 2) + '%에서 ' + y + '년 ' + K1.fmt(all[ia], 2) + '%로 ' + (K1.r(all[ia], 2) === K1.r(a0[ia], 2) ? '같은 수준' : K1.fmt(Math.abs(K1.r(all[ia], 2) - K1.r(a0[ia], 2)), 2) + '%p ' + (all[ia] > a0[ia] ? '높아짐' : '낮아짐')));
    K1.read(c, L);
    K1.tableView(c, ['용도'].concat(hd), U.keys.map(function (k) { var v = U.v[k][yi]; return [k].concat((v || []).map(function (x, j) { return x == null ? '–' : K1.fmt(x, j >= 3 && j <= 4 || j === 6 ? 2 : 0); })); }));
    K1.csvBtn(K1.dlBar(c), '연도·용도별 CSV(전체 기간)', '온비드_용도별_통계분석_' + ys[0] + '_' + ys[ys.length - 1], U.head, function () { var out = []; ys.forEach(function (yy, j) { U.keys.forEach(function (k) { var v = U.v[k][j]; if (v) out.push([yy, k].concat(v.map(function (x) { return x == null ? '' : x; }))); }); }); return out; });
    src(c, SRC_UY + ', 금액 단위 백만 원');
  }

  function regionYearCard(cards) {
    var R = A.y_region; if (!R || !R.years.length) return;
    var K1 = K, hd = R.head.slice(2), ia = hd.findIndex(function (h) { return /낙찰가율/.test(h) && /감정/.test(h); }), keys = R.keys;
    if (ia < 0) return;
    var key = keys.filter(function (k) { return k === st.sd || k.indexOf(st.sd) === 0; })[0] || keys[0], ys = R.years;
    var c = K1.card(cards, '연도별 낙찰가율(' + ys[0] + '~' + ys[ys.length - 1] + '년)', '온비드 공매를 지역별로 해마다 모은 공표 통계입니다(' + key + ', 감정가 대비 낙찰가율). 시도는 맨 위에서 고릅니다.', true);
    var v = ys.map(function (y, j) { var z = R.v[key][j]; return z && z[ia] ? z[ia] : null; }), tv = R.v['전체'] || R.v['합계'] || null;
    K1.legend(c, [[key, 'a']].concat(tv && key !== '전체' ? [['전체', 'k']] : []));
    K1.chart(K1.chartBox(c), { t: ys, lab: function (y) { return y + '년'; }, tick: K1.yTick, dots: true, lines: [{ name: key, v: v, cls: 'a', d: 2, unit: '%' }].concat(tv && key !== '전체' ? [{ name: '전체', v: ys.map(function (y, j) { var z = tv[j]; return z && z[ia] ? z[ia] : null; }), cls: 'k', d: 2, unit: '%' }] : []), aria: key + ' 연도별 낙찰가율' });
    var pts = ys.map(function (y, j) { return [y, v[j]]; }).filter(function (p) { return p[1] != null; }), L = [];
    if (pts.length >= 2) {
      var f = pts[0], l = pts[pts.length - 1], mx = pts.slice().sort(function (a, b) { return b[1] - a[1]; })[0];
      L.push(key + ' 감정가 대비 낙찰가율은 ' + f[0] + '년 ' + K1.fmt(f[1], 2) + '%, ' + l[0] + '년 ' + K1.fmt(l[1], 2) + '%' + (mx[0] !== l[0] ? '(이 기간 가장 높은 해는 ' + mx[0] + '년 ' + K1.fmt(mx[1], 2) + '%)' : '(이 기간 가장 높은 수준)'));
    }
    K1.read(c, L);
    K1.tableView(c, ['연도'].concat(hd), ys.map(function (y, j) { var z = R.v[key][j]; return [y + '년'].concat((z || []).map(function (x) { return x == null ? '–' : K1.fmt(x, Math.abs(x) < 1000 && x % 1 ? 2 : 0); })); }).reverse());
    K1.csvBtn(K1.dlBar(c), '연도·지역별 CSV(전체)', '온비드_지역별_통계분석', R.head, function () { var out = []; ys.forEach(function (y, j) { keys.forEach(function (k) { var z = R.v[k][j]; if (z) out.push([y, k].concat(z.map(function (x) { return x == null ? '' : x; }))); }); }); return out; });
    src(c, SRC_RY);
  }

  /* 오픈API 입찰 통계(캠코 압류재산, 해마다 2005년~) */
  function apiCard(cards) {
    var K1 = K, holder = el('div'); cards.appendChild(holder);
    var go = function () {
      var G = AP && AP.st_rg && AP.st_rg['0021']; holder.remove(); if (!G || !G.y.p.length) return;
      var ys = G.y.p, keys = G.keys, key = keys.filter(function (k) { return k.indexOf(st.sd) >= 0; })[0] || '전체';
      var c = K1.card(cards, '압류재산 공매 장기 흐름(' + ys[0] + '~' + ys[ys.length - 1] + '년)', '한국자산관리공사가 오픈API로 내는 캠코 압류재산 지역별 입찰 통계입니다. 지역은 공표 구분(' + keys.filter(function (k) { return k !== '전체'; }).length + '개 지역) 그대로이고, ' + key + ' 기준입니다(올해는 지금까지).', true);
      K1.legend(c, [['낙찰 건수', 'a', 'bar'], ['감정가 대비 낙찰가율(오른쪽 눈금)', 'k']]);
      var vv = G.y.v[key] || [];
      K1.chart(K1.chartBox(c), { t: ys, lab: function (y) { return y + '년'; }, tick: K1.yTick, bars: [{ name: '낙찰', v: vv.map(function (z) { return z ? z[1] : 0; }), cls: 'a' }], lines: [{ name: '낙찰가율', v: vv.map(function (z) { return z && z[8] ? z[8] : null; }), cls: 'k', d: 2, unit: '%' }], bu: '건', aria: key + ' 압류재산 공매 연도별' });
      var pts = ys.map(function (y, j) { return [y, vv[j]]; }).filter(function (p) { return p[1] && p[1][1]; }), L = [];
      if (pts.length >= 2) {
        var full = pts.filter(function (p) { return +p[0] < new Date().getFullYear(); }), mx = full.slice().sort(function (a, b) { return b[1][1] - a[1][1]; })[0], lst = full[full.length - 1];
        if (mx && lst) L.push(key + ' 압류재산 낙찰이 가장 많았던 해는 ' + mx[0] + '년(' + K1.fmt(mx[1][1]) + '건)이고, ' + lst[0] + '년은 ' + K1.fmt(lst[1][1]) + '건');
        if (lst && lst[1][8]) L.push(lst[0] + '년 감정가 대비 낙찰가율 ' + K1.fmt(lst[1][8], 2) + '%, 경쟁률 ' + K1.fmt(lst[1][4], 2) + '배');
      }
      K1.read(c, L);
      K1.tableView(c, ['연도', '입찰(건)', '낙찰(건)', '낙찰률(%)', '입찰 참가자(명)', '경쟁률(배)', '낙찰가율 감정가 대비(%)'], ys.map(function (y, j) { var z = vv[j]; return z ? [y + '년', K1.fmt(z[0]), K1.fmt(z[1]), K1.fmt(z[2], 2), K1.fmt(z[3]), K1.fmt(z[4], 2), K1.fmt(z[8], 2)] : [y + '년', '–', '–', '–', '–', '–', '–']; }).reverse());
      K1.csvBtn(K1.dlBar(c), '연도·월별 CSV(재산 유형·지역 전체)', '온비드_지역별_입찰통계_오픈API', ['재산 유형', '구분', '기간', '지역'].concat(AP.names), function () {
        var out = []; Object.keys(AP.st_rg).forEach(function (t) { var g = AP.st_rg[t]; ['y', 'm'].forEach(function (kd) { g[kd].p.forEach(function (p, j) { g.keys.forEach(function (k) { var z = g[kd].v[k] && g[kd].v[k][j]; if (z) out.push([g.name, kd === 'y' ? '연' : '월', p, k].concat(z.map(function (x) { return x == null ? '' : x; }))); }); }); }); }); return out;
      });
      src(c, SRC_API + ', 캠코 압류재산');
    };
    if (AP) go(); else if (!has('auction_api')) holder.remove(); else get('data/rtms/auction_api.json').then(function (d) { AP = d; go(); }, function () { holder.remove(); });
  }

  /* 진행 중인 물건 */
  function itemsCard(cards) {
    var K1 = K, holder = el('div', 'rt-wait'); cards.appendChild(holder);
    var c = K1.card(cards, '진행 중인 공매 물건', '', true); holder.remove();
    var sub = c.querySelector('.sub') || el('p', 'sub'); c.insertBefore(sub, c.children[1] || null);
    var body = el('div', 'ec-body'); c.appendChild(body);
    body.appendChild(el('p', 'note', '물건 목록을 불러오는 중입니다.'));
    var go = function () {
      body.textContent = '';
      var C = IT.cols, ix = {}; C.forEach(function (k, i) { ix[k] = i; });
      var sd = st.sd, mine = IT.rows.filter(function (x) { return x[ix.sido] === sd; }), sale = mine.filter(function (x) { return x[ix.dsps] === '매각'; });
      sub.textContent = fullSd(sd) + '에서 온비드로 공매 중인 부동산 ' + K1.fmt(mine.length) + '건(' + IT.asof + ' 받음)입니다. 압류재산·국유재산·신탁 등 재산 유형을 모두 넣었고, 지번은 공고의 지번 고유번호(PNU)에서 읽었습니다. 입찰 일정·가격은 온비드에서 다시 확인하세요.';
      // 시군구 고르기
      var sgs = {}; mine.forEach(function (x) { var k = x[ix.sgg5] || '', nm = x[ix.sgg] || '미상'; sgs[k] = sgs[k] || { nm: nm, n: 0 }; sgs[k].n++; });
      var keys = Object.keys(sgs).sort(function (a, b) { return sgs[b].n - sgs[a].n || (a < b ? -1 : 1); });
      if (st.sgg && !sgs[st.sgg]) st.sgg = '';
      var ctl = el('div', 'rt-ctl'), lab = el('label', 'rt-pick'); lab.appendChild(el('span', null, '시군구'));
      var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '시군구 고르기');
      var o0 = el('option', null, fullSd(sd) + ' 전체 (' + K1.fmt(mine.length) + '건)'); o0.value = ''; sel.appendChild(o0);
      keys.forEach(function (k) { var o = el('option', null, sgs[k].nm + ' (' + K1.fmt(sgs[k].n) + '건)'); o.value = k; if (k === st.sgg) o.selected = true; sel.appendChild(o); });
      sel.addEventListener('change', function () { st.sgg = sel.value; K1.redraw(); }); lab.appendChild(sel); ctl.appendChild(lab);
      if (st.sgg) { var a = el('a', 'rt-map', '지도에서 보기'); a.href = 'land/#apt/' + st.sgg; a.title = K1.J(sgs[st.sgg].nm, '을', '를') + ' 부동산 지도에서 봅니다(지도의 공매 표시로 물건 위치를 볼 수 있습니다)'; ctl.appendChild(a); }
      body.appendChild(ctl);
      var list = st.sgg ? mine.filter(function (x) { return x[ix.sgg5] === st.sgg; }) : mine;
      var us = {}; list.forEach(function (x) { if (x[ix.dsps] !== '매각') return; var k = x[ix.usgM] || '미상'; us[k] = (us[k] || 0) + 1; });
      var rows = Object.keys(us).map(function (k) { return { label: k, v: us[k] }; }).sort(function (a, b) { return b.v - a.v; });
      if (rows.length) rows[0].hi = true;
      K1.hbars(K1.chartBox(body), rows, { fmt: function (v) { return K1.fmt(v) + '건'; }, name: '매각 물건', aria: '용도별 진행 중 공매 물건' });
      var L = [], nm0 = st.sgg ? sgs[st.sgg].nm : fullSd(sd), sl = list.filter(function (x) { return x[ix.dsps] === '매각'; });
      L.push(nm0 + ' 공매 진행 물건은 ' + K1.fmt(list.length) + '건' + (list.length !== sl.length ? '(매각 ' + K1.fmt(sl.length) + '건, 임대 ' + K1.fmt(list.length - sl.length) + '건)' : ''));
      if (rows.length) L.push('매각 물건이 가장 많은 용도는 ' + rows[0].label + '(' + K1.fmt(rows[0].v) + '건)' + (rows.length > 1 ? ', 다음은 ' + rows[1].label + '(' + K1.fmt(rows[1].v) + '건)' : ''));
      var lr = sl.map(function (x) { return x[ix.lrate]; }).filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; });
      if (lr.length >= 5) { var md = lr.length % 2 ? lr[(lr.length - 1) / 2] : (lr[lr.length / 2 - 1] + lr[lr.length / 2]) / 2; L.push('최저입찰가가 공개된 매각 물건 ' + K1.fmt(lr.length) + '건의 감정가 대비 최저입찰가 중위값은 ' + K1.fmt(md, 1) + '%'); }
      if (!st.sgg && keys.length > 1) L.push('물건이 가장 많은 시군구는 ' + keys.slice(0, 3).map(function (k) { return sgs[k].nm + '(' + K1.fmt(sgs[k].n) + '건)'; }).join(', '));
      K1.read(body, L);
      // 목록
      var bar = el('div', 'rt-ctl'), inp = el('input', 'rt-q'); inp.type = 'search'; inp.placeholder = '물건명·읍면동·지번·용도로 찾기'; inp.setAttribute('aria-label', '공매 물건 찾기'); inp.value = st.q; inp.autocomplete = 'off';
      var cnt = el('span', 'rt-cnt'); bar.appendChild(inp); bar.appendChild(cnt); body.appendChild(bar);
      var H = ['입찰 종료', '시군구', '읍면동', '지번', '물건명', '용도', '재산 유형', '감정가', '최저입찰가', '최저가율(%)', '유찰', '상태', '물건관리번호'];
      var wrap = el('div', 'mini-wrap rt-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
      var numC = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0];
      H.forEach(function (h, i) { var e = el('th', numC[i] ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
      var bd = el('tbody'); tb.appendChild(bd); wrap.appendChild(tb); body.appendChild(wrap);
      var more = el('button', 'rt-more', '더 보기'); more.type = 'button'; body.appendChild(more);
      var shown = st.more;
      var sorted = list.slice().sort(function (a, b) { return (a[ix.end] || '9') < (b[ix.end] || '9') ? -1 : (a[ix.end] || '9') > (b[ix.end] || '9') ? 1 : (a[ix.id] < b[ix.id] ? -1 : 1); });
      function cells(x) { return [x[ix.end] || '미정', x[ix.sgg], x[ix.dong], x[ix.jibun], x[ix.name], [x[ix.usgM], x[ix.use] !== x[ix.usgM] ? x[ix.use] : ''].filter(Boolean).join(' > '), x[ix.prpt] + (x[ix.dsps] && x[ix.dsps] !== '매각' ? '(' + x[ix.dsps] + ')' : ''), won(x[ix.appr]), x[ix.minbid] == null ? '비공개' : won(x[ix.minbid]), x[ix.lrate] == null ? '–' : K1.fmt(x[ix.lrate], 1), x[ix.fails] == null ? '' : K1.fmt(x[ix.fails]), x[ix.status], x[ix.id]]; }
      function fl() { var q = st.q.replace(/\s+/g, ''); return !q ? sorted : sorted.filter(function (x) { return [x[ix.name], x[ix.dong], x[ix.jibun], x[ix.usgM], x[ix.use], x[ix.sgg], x[ix.id]].join(' ').replace(/\s+/g, '').indexOf(q) >= 0; }); }
      function fill() {
        var lst = fl(); bd.textContent = '';
        lst.slice(0, shown).forEach(function (x) { var rr = el('tr'); cells(x).forEach(function (v, i) { rr.appendChild(el('td', numC[i] ? 'num' : null, v == null ? '' : String(v))); }); bd.appendChild(rr); });
        if (!lst.length) { var e = el('tr'), td = el('td', null, '찾는 물건이 없습니다.'); td.colSpan = H.length; e.appendChild(td); bd.appendChild(e); }
        cnt.textContent = (st.q ? '찾은 물건 ' : '전체 ') + K1.fmt(lst.length) + '건' + (lst.length > shown ? ' 가운데 ' + K1.fmt(shown) + '건 표시' : '');
        more.hidden = lst.length <= shown;
      }
      inp.addEventListener('input', function () { st.q = inp.value; shown = st.more; fill(); });
      more.addEventListener('click', function () { shown += 200; fill(); });
      fill();
      var dl = K1.dlBar(body), names = IT.cols.map(function (k) { return IT.fields[k] || k; });
      K1.csvBtn(dl, '이 지역 물건 CSV', nm0.replace(/\s+/g, '_') + '_온비드_공매_진행물건_' + IT.asof, names, function () { return list.map(function (x) { return x.map(function (v) { return v == null ? '' : v; }); }); });
      K1.csvBtn(dl, '전국 물건 CSV', '전국_온비드_공매_진행물건_' + IT.asof, names, function () { return IT.rows.map(function (x) { return x.map(function (v) { return v == null ? '' : v; }); }); });
      src(body, SRC_IT + '·「부동산 물건상세 조회서비스」(15157247, 주소). 물건명·주소는 공고 그대로이며 소유자 등 개인 정보는 없습니다');
    };
    if (IT) go(); else (has('auction_items') ? get('data/rtms/auction_items.json') : Promise.reject(new Error('none'))).then(function (d) { // {items:[{항목:값}], fields:{항목:설명}} → 표로 쓰기 좋게 줄 배열로
      if (d.items && !d.rows) { d.cols = Object.keys(d.fields || {}); d.rows = d.items.map(function (o) { return d.cols.map(function (k) { return o[k] == null ? null : o[k]; }); }); }
      IT = d; go(); }, function () { body.textContent = ''; body.appendChild(el('p', 'note ec-none', '진행 중인 물건 목록은 한국자산관리공사 오픈API로 받아 매주 새로 정리합니다. 첫 자료가 들어오면 이 자리에 시군구별 물건 수와 목록이 나타납니다.')); src(body, SRC_IT); });
  }

  /* 최근 12개월 낙찰 */
  function winsCard(cards) {
    var R = A.res; if (!R || !R.months || !R.months.length) return;
    var K1 = K, sd = st.sd, n = R.months.length, a = Math.max(0, n - 12);
    var c = K1.card(cards, '시군구별 낙찰(최근 12개월, 입찰 결과)', K1.ym(R.months[a]) + '~' + K1.ym(R.months[n - 1]) + ' 개찰된 매각 물건 회차를 온비드 입찰 결과에서 시군구별로 모았습니다(재산 유형 전부). 낙찰률은 낙찰 ÷ 개찰 회차(낙찰+유찰), 낙찰가율은 낙찰된 회차마다의 감정가 대비 낙찰가율을 평균한 값(한국자산관리공사 공표 통계와 같은 방식)입니다. 시군구는 물건명의 주소 앞부분으로 나눴습니다.', true);
    var rows = [];
    Object.keys(R.sgg).forEach(function (k) {
      var p = k.split('|'); if (p[0] !== sd) return;
      var s = [0, 0, 0, 0, 0, 0, 0, 0, 0]; R.sgg[k].slice(a).forEach(function (z) { for (var j = 0; j < 9; j++) s[j] += z[j] || 0; });
      if (s[0]) rows.push({ nm: p[1], s: s, ra: s[8] ? s[7] / s[8] : null });
    });
    rows.sort(function (x, y) { return y.s[1] - x.s[1] || (x.nm < y.nm ? -1 : 1); });
    var bars = rows.filter(function (x) { return x.s[1] > 0 && x.ra != null; }).map(function (x) { return { label: x.nm + ' (' + K1.fmt(x.s[1]) + '건)', v: x.ra, nm: x.nm, tip: [['개찰 회차', K1.fmt(x.s[0])], ['낙찰', K1.fmt(x.s[1]) + '건'], ['낙찰가 합계', won(x.s[3])]] }; }).sort(function (x, y) { return y.v - x.v; });
    var mostN = rows[0]; bars.forEach(function (b) { b.hi = mostN && b.nm === mostN.nm; });
    K1.hbars(K1.chartBox(c), bars, { fmt: function (v) { return K1.fmt(v, 1) + '%'; }, name: '낙찰가율(감정가 대비)', aria: fullSd(sd) + ' 시군구별 낙찰가율' });
    var L = [], tot = rows.reduce(function (s, x) { s[0] += x.s[0]; s[1] += x.s[1]; s[2] += x.s[7]; s[3] += x.s[8]; return s; }, [0, 0, 0, 0]);
    if (tot[0]) L.push(fullSd(sd) + ' 최근 12개월 개찰 ' + K1.fmt(tot[0]) + '회차 가운데 낙찰 ' + K1.fmt(tot[1]) + '건(낙찰률 ' + K1.fmt(tot[1] / tot[0] * 100, 1) + '%)' + (tot[3] ? ', 낙찰가율 평균 ' + K1.fmt(tot[2] / tot[3], 1) + '%' : ''));
    if (mostN && mostN.s[1]) L.push('낙찰이 가장 많은 시군구는 ' + mostN.nm + '(' + K1.fmt(mostN.s[1]) + '건)');
    var en = bars.filter(function (b) { var x = rows.filter(function (y) { return y.nm === b.nm; })[0]; return x && x.s[1] >= 10; });
    if (en.length >= 2) L.push('낙찰 10건 이상인 시군구 가운데 낙찰가율이 가장 높은 곳은 ' + en[0].nm + '(' + K1.fmt(en[0].v, 1) + '%), 가장 낮은 곳은 ' + en[en.length - 1].nm + '(' + K1.fmt(en[en.length - 1].v, 1) + '%)');
    if (!L.length) L.push(fullSd(sd) + ' 최근 12개월 개찰된 공매 회차가 없습니다');
    K1.read(c, L);
    K1.tableView(c, ['시군구', '개찰 회차', '낙찰(건)', '낙찰률(%)', '낙찰가율 평균(%)', '낙찰가 합계', '취소'], rows.map(function (x) { return [x.nm, K1.fmt(x.s[0]), K1.fmt(x.s[1]), K1.fmt(x.s[1] / x.s[0] * 100, 1), x.ra == null ? '–' : K1.fmt(x.ra, 1), won(x.s[3]), K1.fmt(x.s[6])]; }));
    var dl = K1.dlBar(c);
    K1.csvBtn(dl, '시군구·월별 CSV(받은 기간 전체)', '온비드_입찰결과_시군구_월별', ['시도', '시군구', '연월'].concat(R.cols), function () { var out = []; Object.keys(R.sgg).forEach(function (k) { var p = k.split('|'); R.sgg[k].forEach(function (z, j) { if (z.some(function (v) { return v; })) out.push([p[0], p[1], R.months[j].slice(0, 4) + '-' + R.months[j].slice(4)].concat(z)); }); }); return out; });
    K1.csvBtn(dl, '시도·월별 CSV', '온비드_입찰결과_시도_월별', ['시도', '연월'].concat(R.cols), function () { var out = []; Object.keys(R.sido).forEach(function (k) { R.sido[k].forEach(function (z, j) { out.push([k, R.months[j].slice(0, 4) + '-' + R.months[j].slice(4)].concat(z)); }); }); return out; });
    // 낙찰 물건 목록
    var lw = el('div', 'ec-body'); c.appendChild(lw);
    var go = function () {
      var W = WN, iS = W.cols.indexOf('시도'), mine = W.rows.filter(function (x) { return x[iS] === sd; });
      lw.appendChild(el('h5', null, '낙찰 물건 목록(최근 12개월, ' + K1.fmt(mine.length) + '건)'));
      var bar = el('div', 'rt-ctl'), inp = el('input', 'rt-q'); inp.type = 'search'; inp.placeholder = '물건명·시군구·용도로 찾기'; inp.setAttribute('aria-label', '낙찰 물건 찾기'); inp.value = st.qw; inp.autocomplete = 'off';
      var cnt = el('span', 'rt-cnt'); bar.appendChild(inp); bar.appendChild(cnt); lw.appendChild(bar);
      var H = ['개찰일', '시군구', '물건명', '용도', '재산 유형', '감정가', '낙찰가', '낙찰가율(%)', '유효 입찰자'], pick = [0, 2, 3, 6, 4, 9, 11, 12, 14], numC = [0, 0, 0, 0, 0, 1, 1, 1, 1];
      var wrap = el('div', 'mini-wrap rt-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
      H.forEach(function (h, i) { var e = el('th', numC[i] ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
      var bd = el('tbody'); tb.appendChild(bd); wrap.appendChild(tb); lw.appendChild(wrap);
      var more = el('button', 'rt-more', '더 보기'); more.type = 'button'; lw.appendChild(more);
      var shown = st.moreW;
      function fl() { var q = st.qw.replace(/\s+/g, ''); return !q ? mine : mine.filter(function (x) { return [x[2], x[3], x[5], x[6]].join(' ').replace(/\s+/g, '').indexOf(q) >= 0; }); }
      function fill() {
        var lst = fl(); bd.textContent = '';
        lst.slice(0, shown).forEach(function (x) { var rr = el('tr'); pick.forEach(function (j, i) { var v = x[j]; rr.appendChild(el('td', numC[i] ? 'num' : null, j === 0 ? ymd(v) : j === 9 || j === 11 ? won(v) : j === 12 ? (v == null ? '–' : K1.fmt(v, 2)) : v == null ? '' : String(v))); }); bd.appendChild(rr); });
        if (!lst.length) { var e = el('tr'), td = el('td', null, '찾는 낙찰 물건이 없습니다.'); td.colSpan = H.length; e.appendChild(td); bd.appendChild(e); }
        cnt.textContent = (st.qw ? '찾은 물건 ' : '전체 ') + K1.fmt(lst.length) + '건' + (lst.length > shown ? ' 가운데 ' + K1.fmt(shown) + '건 표시' : '');
        more.hidden = lst.length <= shown;
      }
      inp.addEventListener('input', function () { st.qw = inp.value; shown = st.moreW; fill(); });
      more.addEventListener('click', function () { shown += 200; fill(); });
      fill();
      K1.csvBtn(K1.dlBar(lw), '낙찰 물건 CSV(전국, 최근 12개월)', '전국_온비드_낙찰물건_최근12개월', W.cols, function () { return W.rows.map(function (x) { return x.map(function (v) { return v == null ? '' : v; }); }); });
    };
    if (WN) go(); else if (has('auction_wins')) get('data/rtms/auction_wins.json').then(function (d) { WN = d; go(); }, function () {});
    src(c, SRC_W + ', 매각 물건');
  }

  function pendingBox(body) {
    var box = el('section', 'ec-hero rt-pend'), ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '공매(온비드) · 한국자산관리공사 공개 자료'));
    ht.appendChild(el('h3', null, '첫 자료를 준비하고 있습니다'));
    ht.appendChild(el('p', 'ec-hero-p', '한국자산관리공사 온비드의 지역별 압류재산 통계, 용도별 통계, 진행 중인 부동산 공매 물건과 입찰 결과를 공공데이터포털에서 받아 정리합니다.'));
    box.appendChild(ht); body.appendChild(box);
  }

  function draw(body) {
    var sel = el('div', 'ec-bar-top rt-bar-top'), lab = el('label', 'rt-pick'); lab.appendChild(el('span', 'ec-bar-l', '시도'));
    var s = el('select', 'ec-sel'); s.setAttribute('aria-label', '시도 고르기');
    var regs = A.m ? A.m.regions : Object.keys(SDN);
    if (regs.indexOf(st.sd) < 0) st.sd = regs.indexOf('경북') >= 0 ? '경북' : regs[0];
    regs.forEach(function (sd) { var o = el('option', null, fullSd(sd)); o.value = sd; if (sd === st.sd) o.selected = true; s.appendChild(o); });
    s.addEventListener('change', function () { st.sd = s.value; st.sgg = ''; st.q = ''; st.qw = ''; K.redraw(); });
    lab.appendChild(s); sel.appendChild(lab); body.appendChild(sel);
    var cov = el('p', 'rt-cov'); cov.appendChild(el('b', null, '공매(온비드)'));
    cov.appendChild(document.createTextNode(' · 한국자산관리공사 공표 통계와 공개 물건 자료 · 압류재산 시도별 월간 통계 ' + (A.m ? K.ym(A.m.months[0]) + '~' + K.ym(A.m.months[A.m.months.length - 1]) : '') + ' · 법원경매는 공개 자료(오픈API·파일)가 없어 넣지 않았습니다'));
    body.appendChild(cov);
    if (!A.m) { pendingBox(body); return; }
    var hr = hero(body);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    var cmpT = sidoCard(cards);
    monthCard(cards);
    winsCard(cards);
    itemsCard(cards);
    regionYearCard(cards);
    usageCard(cards);
    apiCard(cards);
    if (window.GBX && GBX.reportButton) GBX.reportButton(body, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
      return GBX.pageReport({ title: fullSd(st.sd) + ' 공매(온비드) 동향(' + K.ym(A.m.months[A.m.months.length - 1]) + ' 기준)', sub: '한국자산관리공사 온비드 공표 통계·공개 물건 자료', root: cards,
        lead: [{ h: fullSd(st.sd) + ' 압류재산 공매 요약', lines: hr._read || [], src: SRC_M }], tables: cmpT ? [cmpT] : [], figH: '그래프와 해설',
        notes: ['낙찰가율 공표값은 낙찰 물건마다의 낙찰가율 평균이고, 최근 12개월 비교의 낙찰가율은 달마다 공표값을 낙찰 건수로 가중 평균한 값입니다.', '법원경매는 공개 자료가 없어 넣지 않았습니다.'] });
    });
  }

  function show(body, kit) {
    K = kit;
    var root = document.getElementById('realty-root');
    if (root) root.setAttribute('data-auction', '1');
    if (A) { draw(body); return; }
    body.appendChild(el('p', 'note', '공매 자료를 불러오는 중입니다.'));
    load().then(function () { body.textContent = ''; draw(body); }, function () { body.textContent = ''; pendingBox(body); });
  }
  window.GBA = { show: show };
  // realty.js 가 먼저 공매 탭을 열었으면 다시 그린다
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h.indexOf('realty/auction') === 0 && window.GBT) window.GBT.show('auction');
})();
