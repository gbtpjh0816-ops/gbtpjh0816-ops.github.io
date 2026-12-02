/* 공매(한국자산관리공사 온비드) 화면 — #realty/auction. 자료는 data/rtms/auction*.json(scripts/build_auction.py).
   파일데이터(지역별 압류재산 통계·용도별 통계분석)와 오픈API(입찰 통계·물건목록·입찰결과)를 공표·공개된 그대로 보여 준다.
   법원경매는 공개 자료(오픈API·파일)가 없어 다루지 않는다. 그래프 도구는 assets/realty.js(window.GBT.kit)를 같이 쓴다. window.GBA */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var el = V.el;
  var VER = '20261202d3';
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
  var SDC = { '서울': '11', '부산': '26', '대구': '27', '인천': '28', '광주': '12', '대전': '30', '울산': '31', '세종': '36', '경기': '41', '강원': '51', '충북': '43', '충남': '44',
    '전북': '52', '전남': '12', '전남광주': '12', '경북': '47', '경남': '48', '제주': '50' }; // 광주·전남은 2026년 7월부터 전남광주(12)
  var ITS = {}, GVS = {}, RK = null, PB = null, LEAN = null;
  function detail(kind, sd) { // 시도별 자세한 파일(data/rtms/auction/items_<코드>.json · gov_<코드>.json)
    var code = SDC[sd] || '00', cache = kind === 'items' ? ITS : GVS, list = A[kind + '_files'];
    if (cache[code]) return Promise.resolve(cache[code]);
    if (!list || list.indexOf(code) < 0) return Promise.resolve(null);
    return get('data/rtms/auction/' + kind + '_' + code + '.json').then(function (d) {
      d.cols = Object.keys(d.fields || (d.items[0] || {})); if (!d.fields) { var ks = {}; d.items.forEach(function (o) { Object.keys(o).forEach(function (k) { ks[k] = 1; }); }); d.cols = Object.keys(ks); }
      d.rows = d.items.map(function (o) { return d.cols.map(function (k) { return o[k] == null ? null : o[k]; }); }); cache[code] = d; return d;
    });
  }
  function csvAsync(bar, label, name, getter) { // 누를 때 자료를 불러 CSV 로(UTF-8, BOM)
    var b = el('button', 'csv', label); b.type = 'button';
    b.addEventListener('click', function () {
      b.disabled = true;
      getter().then(function (x) {
        var lines = [x.head].concat(x.rows).map(function (r) { return r.map(function (c) { c = c == null ? '' : String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); });
        var url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })), a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000); b.disabled = false;
      }, function () { b.disabled = false; });
    });
    bar.appendChild(b); return b;
  }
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
    var h3 = el('h3', null, fullSd(sd) + ' 압류재산 공매'); ht.appendChild(h3);
    if (Q) Q.card(ht, { host: h, after: h3, key: 'auction', id: 'hero', title: '요약과 핵심 지표', fields: [{ k: 'sd', label: '시도', opts: M.regions.map(function (x) { return [x, fullSd(x)]; }), v: sd }], base: { sd: SCRS || st.sd },
      label: Q.lab(fullSd(sd), K1.ym(M.months[i]) + ' 기준'), redraw: K.redraw });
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
    if (Q) { // 데이터 고르기: 최근 12개월 시도별 지표(건수는 구성비·인구 1만 명당·전국 대비·1년 전 12개월 대비, 비율은 1년 전 대비 증감)
      var tot0 = function (j) { var t = { bid: 0, win: 0, bidders: 0, raS: 0, raN: 0, rlS: 0, rlN: 0 }; M.regions.forEach(function (sd) { var s2 = sum12(sd, j); if (s2) ['bid', 'win', 'bidders', 'raS', 'raN', 'rlS', 'rlN'].forEach(function (k) { t[k] += s2[k]; }); }); return { bid: t.bid, win: t.win, wr: t.bid ? t.win / t.bid * 100 : null, ra: t.raN ? t.raS / t.raN : null, rl: t.rlN ? t.rlS / t.rlN : null, comp: t.win ? t.bidders / t.win : null }; };
      var TV0 = tot0(i);
      AV = { kind: 'xs', focus: st.sd, popKey: aPop, unitWord: '시도', colName: '시도', g: 'rank', t: 'raw', s: 'd', n: 0, m: m[0], ms: MET.map(function (x) {
        var isN0 = x[0] === 'bid' || x[0] === 'win';
        return { k: x[0], name: '최근 12개월 ' + x[1] + (x[2] ? '(' + x[2] + ')' : ''), short: x[1], type: isN0 ? 'flow' : x[0] === 'comp' ? 'pt' : 'rate', unit: x[2], d: x[3], src: SRC_M, at: K1.ym(M.months[Math.max(0, i - 11)]) + '~' + K1.ym(M.months[i]), y: +M.months[i].slice(0, 4),
          prev: i >= 23, natV: isN0 ? TV0[x[0]] : null, total: isN0 ? TV0[x[0]] : null, pc: isN0 ? 1e4 : 0, pcu: x[2], pcd: 2,
          rows: function () { return M.regions.map(function (sd) { var s2 = sum12(sd, i), p2 = i >= 23 ? sum12(sd, i - 12) : null; if (!(s2 && s2.months === 12 && s2[x[0]] != null && (x[0] === 'bid' || s2.win > 0))) return null; return { k: sd, name: sd, v: s2[x[0]], pv: p2 && p2.months === 12 && (x[0] === 'bid' || p2.win > 0) ? p2[x[0]] : null }; }).filter(Boolean); } };
      }) };
    }
    var c = acard(cards, '시도별 비교(최근 12개월)', K1.ym(M.months[Math.max(0, i - 11)]) + '~' + K1.ym(M.months[i]) + ' 압류재산 공매를 시도별로 모았습니다. 건수와 참가자 수는 열두 달을 더했고, 낙찰률은 낙찰 ÷ 입찰, 경쟁률은 입찰 참가자 ÷ 낙찰입니다. 낙찰가율은 달마다 공표된 값(낙찰 물건마다의 낙찰가율 평균)을 낙찰 건수로 가중 평균한 열두 달 낙찰 물건 평균입니다. 막대를 누르면 그 시도로 바뀝니다.', true);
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

  /* 월별 카드: 기간(빠른 단추·달 단위 직접 고르기·두 손잡이 막대)과 단위(월·분기·반기·연). 처음은 자료 전체 기간·월(지금과 같음)
     묶는 방법: 입찰·낙찰 건수는 합계, 낙찰가율(감정가 대비)은 낙찰 건수로 가중한 평균(최근 12개월 비교와 같은 방법) */
  var PRE_M = [[3, '최근 3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년'], [0, '전체']];
  function mWin(ts, per, U) { // 기간 값 → [첫 칸, 끝 칸](빠른 단추는 고른 단위 경계에 맞춤)
    var n = ts.length, pm = /^p(\d+)$/.exec(per || 'p0'), ab = String(per || '').split('-');
    if (!pm && ab.length === 2) { var a = ts.findIndex(function (t) { return t >= ab[0]; }), b = -1; for (var j = n - 1; j >= 0; j--) if (ts[j] <= ab[1]) { b = j; break; } return [a < 0 ? n : a, b]; }
    var v = pm ? +pm[1] : 0; if (!Q) return [v ? Math.max(0, n - v) : 0, n - 1];
    return Q.urange(ts, U, 'M')(Q.upre(v, PRE_M, U, 'M'));
  }
  function monthCard(cards) {
    var M = A.m, K1 = K, sd = st.sd, ts = M.months, U = Q ? Q.ueff(st.mu, 'M') : 'M', per = st.mper || 'p0', w = mWin(ts, per, U), a = Math.max(0, w[0]), b = w[1];
    if (Q && b >= a) AV = aMonthView(sd, [a, b], U);
    var c = acard(cards, '월별 입찰·낙찰 건수와 낙찰가율', fullSd(sd) + ' 압류재산 공매의 ' + (U === 'M' ? '달마다' : Q.UN[U] + '마다') + ' 입찰·낙찰 건수(막대)와 감정가 대비 낙찰가율(선, 공표값: 낙찰 물건마다의 낙찰가율 평균' + (U === 'M' ? '' : '을 낙찰 건수로 가중 평균') + ')입니다. 낙찰이 없는 ' + (U === 'M' ? '달' : '기간') + '은 선이 끊깁니다.', true,
      Q ? function (f, base) { // 기간·단위 칸
        f.push({ k: 'u', type: 'unit', nat: 'M', v: U }); base.u = Q.ueff(SCRU.u, 'M');
        f.push({ k: 'per', label: '기간', type: 'period', ts: ts, freq: 'M', presets: PRE_M, v: per, uk: 'u' }); base.per = SCRU.per;
        return [b >= a ? Q.pkSpan(ts[a], ts[b], 'M') : '', Q.ulab(U, [['입찰·낙찰 건수', 'sum'], ['낙찰가율', 'wavg', null, '낙찰 건수']])];
      } : null);
    K1.legend(c, [['낙찰', 'a', 'bar'], ['낙찰되지 않은 입찰', 'b', 'bar'], ['낙찰가율(오른쪽 눈금)', 'k']]);
    if (b < a) { c.appendChild(el('p', 'note ec-none', '고른 기간에는 자료가 없습니다. 이 자료는 ' + K1.ym(ts[0]) + '부터 ' + K1.ym(ts[ts.length - 1]) + '까지 있습니다.')); }
    var L = [];
    if (U === 'M' && b >= a) {
      var bidN = [], winN = [], ra = [];
      for (var i = a; i <= b; i++) { var x = mrow(sd, i); bidN.push(x ? Math.max(0, (x[0] || 0) - (x[1] || 0)) : 0); winN.push(x ? x[1] || 0 : 0); ra.push(x && rateOk(x, 'ra') && x[1] ? x[6] : null); }
      K1.chart(K1.chartBox(c), { t: ts.slice(a, b + 1), lab: K1.ym, tick: K1.mTick, bars: [{ name: '낙찰', v: winN, cls: 'a' }, { name: '낙찰되지 않은 입찰', v: bidN, cls: 'b' }], lines: [{ name: '낙찰가율', v: ra, cls: 'k', d: 1, unit: '%' }], bu: '건', aria: fullSd(sd) + ' 압류재산 공매 월별 입찰·낙찰' });
      var last = b, x0 = mrow(sd, last), xs = [];
      for (i = a; i <= b; i++) { var z = mrow(sd, i); if (z && rateOk(z, 'ra') && z[1]) xs.push([i, z[6]]); }
      if (x0) L.push(K1.ym(M.months[last]) + ' 입찰 ' + K1.fmt(x0[0]) + '건 가운데 낙찰 ' + K1.fmt(x0[1]) + '건');
      if (xs.length >= 6) {
        var mx = xs.slice().sort(function (p, q) { return q[1] - p[1] || p[0] - q[0]; })[0], mn = xs.slice().sort(function (p, q) { return p[1] - q[1] || p[0] - q[0]; })[0];
        L.push(K1.ym(M.months[a]) + '~' + K1.ym(M.months[last]) + ' 감정가 대비 낙찰가율이 가장 높았던 달은 ' + K1.ym(M.months[mx[0]]) + '(' + K1.fmt(mx[1], 1) + '%), 가장 낮았던 달은 ' + K1.ym(M.months[mn[0]]) + '(' + K1.fmt(mn[1], 1) + '%)');
      }
      var yb = {}; M.months.forEach(function (t, k) { var z = mrow(sd, k); if (!z) return; var y = t.slice(0, 4); yb[y] = yb[y] || [0, 0, 0]; yb[y][0] += z[0] || 0; yb[y][1] += z[1] || 0; yb[y][2]++; });
      var ys = Object.keys(yb).sort(), full = ys.filter(function (y) { return yb[y][2] === 12; });
      if (full.length >= 2) { var pa = yb[full[full.length - 2]], pb = yb[full[full.length - 1]]; L.push(full[full.length - 1] + '년 낙찰은 ' + K1.fmt(pb[1]) + '건으로 ' + full[full.length - 2] + '년(' + K1.fmt(pa[1]) + '건)보다 ' + (pa[1] === pb[1] ? '변화 없음' : K1.fmt(Math.abs(K1.pct(pb[1], pa[1])), 1) + '% ' + (pb[1] > pa[1] ? '많음' : '적음'))); }
      K1.read(c, L);
    } else if (b >= a) { // 분기·반기·연: 건수는 합계, 낙찰가율은 낙찰 건수 가중 평균
      var sw = { t: [], v: [] }, sb = { t: [], v: [] }, sr = { t: [], v: [] };
      ts.forEach(function (t, k) { var z = mrow(sd, k); if (!z) return; sw.t.push(t); sw.v.push(z[1] || 0); sb.t.push(t); sb.v.push(z[0] || 0); if (rateOk(z, 'ra') && z[1]) { sr.t.push(t); sr.v.push(z[6]); } });
      var span = Q.pkSpan(ts[a], ts[b], 'M');
      var mk = function (name, s, rule, base, d, unit) {
        var o = { nat: 'M', u: U, rule: rule, base: base, a: ts[a], b: ts[b] }, A1 = Q.agg(s, o), x = { name: name, A: A1, d: d, unit: unit, src: s, base: base, a: ts[a], b: ts[b], bn: rule === 'wavg' ? '낙찰 건수' : null };
        o.a = o.b = null; x.F = Q.agg(s, o); Q.ureg(c, x, span); return x;
      };
      var xw = mk('낙찰 건수', sw, 'sum', null, 0, '건'), xb = mk('입찰 건수', sb, 'sum', null, 0, '건'), xr = mk('감정가 대비 낙찰가율', sw, 'wavg', sr, 1, '%');
      var lab = {}; xw.A.t.forEach(function (k, i) { lab[k] = xw.A.lab[i]; });
      var at = function (x, k) { var i = x.A.t.indexOf(k); return i < 0 ? null : x.A.v[i]; };
      K1.chart(K1.chartBox(c), { t: xw.A.t, lab: function (k) { return lab[k] || k; }, tick: function (k, i, cw) { if (!/^\d{4}(Q1|H1)?$/.test(k)) return null; var y = +k.slice(0, 4), per = U === 'Y' ? 1 : U === 'H' ? 2 : 4, st2 = Math.max(1, Math.ceil(40 / (cw * per))); st2 = st2 <= 1 ? 1 : st2 <= 2 ? 2 : st2 <= 5 ? 5 : 10; return y % st2 === 0 ? String(y) : null; },
        bars: [{ name: '낙찰', v: xw.A.t.map(function (k) { return at(xw, k) || 0; }), cls: 'a' }, { name: '낙찰되지 않은 입찰', v: xw.A.t.map(function (k) { return Math.max(0, (at(xb, k) || 0) - (at(xw, k) || 0)); }), cls: 'b' }],
        lines: [{ name: '낙찰가율', v: xw.A.t.map(function (k) { return at(xr, k); }), cls: 'k', d: 1, unit: '%' }], bu: '건', aria: fullSd(sd) + ' 압류재산 공매 ' + Q.UN[U] + '별 입찰·낙찰' });
      c.__ua = [xw, xb, xr]; c.__uu = U;
      K1.read(c, Q.uread([xw, xb, xr], { span: span }));
    }
    if (U === 'M') K1.tableView(c, ['연월', '입찰(건)', '낙찰(건)', '낙찰률(%)', '낙찰가율 감정가 대비(%)', '낙찰가율 최저가 대비(%)', '경쟁률(배)'], M.months.map(function (t, k) { var z = mrow(sd, k); return z ? [K1.ym(t), K1.fmt(z[0]), K1.fmt(z[1]), K1.fmt(z[2], 1), rateOk(z, 'ra') ? K1.fmt(z[6], 1) : '–', rateOk(z, 'rl') ? K1.fmt(z[7], 1) : '–', K1.fmt(z[9], 2)] : [K1.ym(t), '–', '–', '–', '–', '–', '–']; }).reverse());
    else if (c.__ua) K1.tableView(c, [Q.UN[U], '입찰(건)', '낙찰(건)', '낙찰가율 감정가 대비(%)'], c.__ua[0].F.t.map(function (k, i) { var g = function (x) { var j = x.F.t.indexOf(k); return j < 0 ? null : x.F.v[j]; }, r1 = g(c.__ua[2]); return [c.__ua[0].F.lab[i], K1.fmt(g(c.__ua[1])), K1.fmt(g(c.__ua[0])), r1 == null ? '–' : K1.fmt(r1, 1)]; }).reverse());
    var dl = K1.dlBar(c);
    K1.csvBtn(dl, '월별 CSV', fullSd(sd) + '_압류재산_공매_월별', ['지역', '연월'].concat(A.m.head.slice(2)), function () { return M.months.map(function (t, k) { var z = mrow(sd, k); return [sd, t.slice(0, 4) + '-' + t.slice(4)].concat((z || []).map(function (v) { return v == null ? '' : v; })); }); });
    if (U !== 'M' && c.__ua) { var UC = Q.ucsv(c.__ua.map(function (x) { return { name: x.name, A: x.F, unit: x.unit, bn: x.bn }; }), U); K1.csvBtn(dl, Q.UN[U] + '별 CSV', fullSd(sd) + '_압류재산_공매_' + Q.UN[U] + '별', UC.head, UC.rows); }
    src(c, SRC_M + ', 압류재산(부동산)');
  }

  function usageCard(cards) {
    var U = A.y_usage; if (!U || !U.years.length) return;
    var K1 = K, ys = U.years, y = st.usgY && ys.indexOf(st.usgY) >= 0 ? st.usgY : ys[ys.length - 1], yi = ys.indexOf(y);
    var hd = U.head.slice(2), ia = hd.indexOf('낙찰가율(감정가 대비 낙찰가)'), ib = hd.indexOf('경쟁률(낙찰자수 대비 입찰 참가자수)');
    if (ia < 0) ia = 3; if (ib < 0) ib = 6;
    if (Q) (function () { // 데이터 고르기: 용도를 낙찰가율·경쟁률로 줄 세우기(1년 전 대비 증감)
      var ul = function (j) { return function () { return U.keys.filter(function (k) { return k !== '전체'; }).map(function (k) { var v0 = U.v[k][yi], p0 = yi > 0 ? U.v[k][yi - 1] : null; return v0 && v0[j] != null && v0[j] > 0 ? { k: k, name: k, v: v0[j], pv: p0 && p0[j] != null && p0[j] > 0 ? p0[j] : null } : null; }).filter(Boolean); }; };
      var usrc = '한국자산관리공사 온비드 「용도별 통계분석」(전국)';
      AV = { kind: 'xs', focus: '', unitWord: '용도', colName: '용도', g: 'rank', t: 'raw', s: 'd', n: 0, m: 'ra', ms: [{ k: 'ra', name: '감정가 대비 낙찰가율(%)', short: '낙찰가율', type: 'rate', unit: '%', d: 2, src: usrc, at: y + '년', prev: yi > 0, rows: ul(ia) },
        { k: 'cr', name: '경쟁률(낙찰자 수 대비 입찰 참가자 수, 배)', short: '경쟁률', type: 'pt', unit: '배', d: 2, src: usrc, at: y + '년', prev: yi > 0, rows: ul(ib) }] };
    })();
    var c = acard(cards, '용도별 낙찰가율(전국, 연도별)', y + '년 온비드 공매(전국)를 용도별로 본 감정가 대비 낙찰가율입니다. 굵은 이름은 대분류(주거용·비주거용 건물, 토지 등)이고, 그 아래는 세부 용도입니다. 연도를 바꿔 볼 수 있습니다.', true);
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
    if (Q) (function () { // 데이터 고르기: 낙찰가율(·건수)을 다른 지역과 견주기
      var YS = ys.map(String), col = function (j) { return function (k) { var row = R.v[k]; if (!row) return []; var t = [], v0 = []; YS.forEach(function (y2, i2) { var z = row[i2]; if (z && z[j] != null && (j !== ia || z[j] > 0)) { t.push(y2); v0.push(z[j]); } }); return t.length ? [{ name: '', t: t, v: v0 }] : []; }; };
      var rsrc = '한국자산관리공사 온비드 「지역별 통계분석」', nat = keys.indexOf('전체') >= 0 ? '전체' : keys.indexOf('합계') >= 0 ? '합계' : '';
      var ms = [{ k: 'ra', name: '감정가 대비 낙찰가율(%)', short: '낙찰가율', type: 'rate', rule: 'avg', unit: '%', d: 2, src: rsrc, ser: col(ia) }];
      hd.forEach(function (h, j) { if (/건수/.test(h) && !/률|율/.test(h)) ms.push({ k: 'n' + j, name: h.replace(/\s+/g, ' ') + '(건)', short: h.replace(/\(.*$/, ''), type: 'flow', rule: 'sum', unit: '건', d: 0, src: rsrc, ser: col(j) }); });
      AV = { kind: 'ts', nat: 'Y', u: 'Y', win: [YS[0], YS[YS.length - 1]], span: Q.span(YS[0], YS[YS.length - 1]), reg: key, regName: key, regs: keys.map(function (k) { return [k, k]; }), nat0: nat || null, natName: nat || '전체', c0: nat && key !== nat ? [nat] : [], m: 'ra', g: 'line', t: 'raw', ms: ms };
    })();
    var c = acard(cards, '연도별 낙찰가율(' + ys[0] + '~' + ys[ys.length - 1] + '년)', '온비드 공매를 지역별로 해마다 모은 공표 통계입니다(' + key + ', 감정가 대비 낙찰가율). 시도는 맨 위에서 고릅니다.', true);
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
      if (Q) (function () { // 데이터 고르기: 입찰·낙찰 건수와 낙찰가율·경쟁률을 다른 지역과 견주기(다 찬 해만)
        var y9 = new Date().getFullYear(), YS = ys.map(String).filter(function (y2) { return +y2 < y9; }), gsrc = '한국자산관리공사 오픈API 캠코 압류재산 지역별 입찰 통계(올해는 다 차지 않아 뺌)';
        if (YS.length < 2) return;
        var col = function (j, pos) { return function (k) { var row = G.y.v[k]; if (!row) return []; var t = [], v0 = []; YS.forEach(function (y2) { var z = row[ys.map(String).indexOf(y2)]; if (z && z[j] != null && (!pos || z[j] > 0)) { t.push(y2); v0.push(z[j]); } }); return t.length ? [{ name: '', t: t, v: v0 }] : []; }; };
        var nat = keys.indexOf('전체') >= 0 ? '전체' : '';
        AV = { kind: 'ts', nat: 'Y', u: 'Y', win: [YS[0], YS[YS.length - 1]], span: Q.span(YS[0], YS[YS.length - 1]), reg: key, regName: key, regs: keys.map(function (k) { return [k, k]; }), nat0: nat || null, natName: '전체', c0: [], m: 'win', g: 'bar', t: 'raw',
          ms: [{ k: 'win', name: '압류재산 공매 낙찰 건수(건)', short: '낙찰 건수', type: 'flow', rule: 'sum', unit: '건', d: 0, src: gsrc, ser: col(1) }, { k: 'bid', name: '압류재산 공매 입찰 건수(건)', short: '입찰 건수', type: 'flow', rule: 'sum', unit: '건', d: 0, src: gsrc, ser: col(0) },
            { k: 'ra', name: '감정가 대비 낙찰가율(%)', short: '낙찰가율', type: 'rate', rule: 'avg', unit: '%', d: 1, src: gsrc, ser: col(8, true) }, { k: 'cr', name: '경쟁률(배)', short: '경쟁률', type: 'pt', rule: 'avg', unit: '배', d: 2, src: gsrc, ser: col(4, true) }] };
      })();
      var c = acard(cards, '압류재산 공매 장기 흐름(' + ys[0] + '~' + ys[ys.length - 1] + '년)', '한국자산관리공사가 오픈API로 내는 캠코 압류재산 지역별 입찰 통계입니다. 지역은 공표 구분(' + keys.filter(function (k) { return k !== '전체'; }).length + '개 지역) 그대로이고, ' + key + ' 기준입니다(올해는 지금까지).', true);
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
    if (Q) AV = { kind: 'list', ms: [{ k: 'list', name: '공매 물건' }], s: '', n: 20, fcols: ['시군구', '재산 유형', '상태'], unitWord: '건' };
    var c = acard(cards, '진행 중인 공매 물건', '', true); holder.remove();
    var sub = c.querySelector('.sub') || el('p', 'sub'); c.insertBefore(sub, c.children[1] || null);
    var body = el('div', 'ec-body'); c.appendChild(body);
    body.appendChild(el('p', 'note', '물건 목록을 불러오는 중입니다.'));
    var sdQ = st.sd, ovr = !!SCRS && SCRS !== st.sd; // 카드에서 따로 고른 시도로 그릴 때도 받은 뒤 같은 시도를 쓴다
    var go = function (IT) {
      body.textContent = '';
      var C = IT.cols, ix = {}; C.forEach(function (k, i) { ix[k] = i; });
      // 입찰 마감이 지난 물건(수의계약 가능 물건은 남김)과 끝난 물건은 목록에서 뺀다(지금 시각 기준, 한국 시각)
      var kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
      var live = function (x) { var stt = String(x[ix.status] || ''); if (/입찰마감|개찰|낙찰|취소|중지|완료/.test(stt)) return false; if (stt === '수의계약가능') return true; var e = String(x[ix.end] || ''); return !e || e >= kst; };
      var allRows = IT.rows, gone = allRows.filter(function (x) { return !live(x); }).length;
      var sd = sdQ, mine = allRows.filter(live), sale = mine.filter(function (x) { return x[ix.dsps] === '매각'; }), sdn = (sd === '광주' || sd === '전남') ? '전남광주통합특별시' : fullSd(sd);
      sub.textContent = sdn + '에서 온비드로 공매 중인 부동산 ' + K1.fmt(mine.length) + '건(' + IT.asof + ' 받음' + (gone ? ', 입찰 마감이 지난 ' + K1.fmt(gone) + '건 뺌' : '') + ')입니다. 압류재산·국유재산·신탁 등 재산 유형을 모두 넣었고, 지번은 지번 고유번호(PNU)에서, 없으면 물건명에서 읽었습니다. 줄을 누르면 회차별 입찰 일정이 나옵니다. 입찰 일정·가격은 온비드에서 다시 확인하세요.' + (sd === '광주' || sd === '전남' ? ' 2026년 7월 통합 뒤 물건은 전남광주통합특별시로 모았습니다.' : '');
      // 시군구 고르기
      var sgs = {}; mine.forEach(function (x) { var k = x[ix.sgg5] || '', nm = x[ix.sgg] || '미상'; sgs[k] = sgs[k] || { nm: nm, n: 0 }; sgs[k].n++; });
      var keys = Object.keys(sgs).sort(function (a, b) { return sgs[b].n - sgs[a].n || (a < b ? -1 : 1); });
      var sg0 = ovr ? '' : st.sgg; // 시도를 따로 고른 카드는 시도 전체
      if (sg0 && !sgs[sg0]) { sg0 = ''; st.sgg = ''; }
      var ctl = el('div', 'rt-ctl'), lab = el('label', 'rt-pick'); lab.appendChild(el('span', null, '시군구'));
      var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '시군구 고르기');
      var o0 = el('option', null, sdn + ' 전체 (' + K1.fmt(mine.length) + '건)'); o0.value = ''; sel.appendChild(o0);
      keys.forEach(function (k) { var o = el('option', null, sgs[k].nm + ' (' + K1.fmt(sgs[k].n) + '건)'); o.value = k; if (k === sg0) o.selected = true; sel.appendChild(o); });
      sel.addEventListener('change', function () { st.sgg = sel.value; K1.redraw(); }); lab.appendChild(sel); if (!ovr) ctl.appendChild(lab);
      if (sg0) { var a = el('a', 'rt-map', '지도에서 보기'); a.href = 'land/#apt/' + sg0; a.title = K1.J(sgs[sg0].nm, '을', '를') + ' 부동산 지도에서 봅니다(지도의 공매 표시로 물건 위치를 볼 수 있습니다)'; ctl.appendChild(a); }
      body.appendChild(ctl);
      var list = sg0 ? mine.filter(function (x) { return x[ix.sgg5] === sg0; }) : mine;
      var us = {}; list.forEach(function (x) { if (x[ix.dsps] !== '매각') return; var k = x[ix.usgM] || '미상'; us[k] = (us[k] || 0) + 1; });
      var rows = Object.keys(us).map(function (k) { return { label: k, v: us[k] }; }).sort(function (a, b) { return b.v - a.v; });
      if (rows.length) rows[0].hi = true;
      K1.hbars(K1.chartBox(body), rows, { fmt: function (v) { return K1.fmt(v) + '건'; }, name: '매각 물건', aria: '용도별 진행 중 공매 물건' });
      var L = [], nm0 = sg0 ? sgs[sg0].nm : sdn, sl = list.filter(function (x) { return x[ix.dsps] === '매각'; });
      L.push(nm0 + ' 공매 진행 물건은 ' + K1.fmt(list.length) + '건' + (list.length !== sl.length ? '(매각 ' + K1.fmt(sl.length) + '건, 임대 ' + K1.fmt(list.length - sl.length) + '건)' : ''));
      if (rows.length) L.push('매각 물건이 가장 많은 용도는 ' + rows[0].label + '(' + K1.fmt(rows[0].v) + '건)' + (rows.length > 1 ? ', 다음은 ' + rows[1].label + '(' + K1.fmt(rows[1].v) + '건)' : ''));
      var lr = sl.map(function (x) { return x[ix.lrate]; }).filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; });
      if (lr.length >= 5) { var md = lr.length % 2 ? lr[(lr.length - 1) / 2] : (lr[lr.length / 2 - 1] + lr[lr.length / 2]) / 2; L.push('최저입찰가가 공개된 매각 물건 ' + K1.fmt(lr.length) + '건의 감정가 대비 최저입찰가 중위값은 ' + K1.fmt(md, 1) + '%'); }
      if (!sg0 && keys.length > 1) L.push('물건이 가장 많은 시군구는 ' + keys.slice(0, 3).map(function (k) { return sgs[k].nm + '(' + K1.fmt(sgs[k].n) + '건)'; }).join(', '));
      K1.read(body, L);
      // 목록
      var bar = el('div', 'rt-ctl'), inp = el('input', 'rt-q'); inp.type = 'search'; inp.placeholder = '물건명·읍면동·지번·용도로 찾기'; inp.setAttribute('aria-label', '공매 물건 찾기'); inp.value = st.q; inp.autocomplete = 'off';
      var cnt = el('span', 'rt-cnt'); bar.appendChild(inp); bar.appendChild(cnt); body.appendChild(bar);
      var H = ['입찰 마감', '시군구', '읍면동', '지번', '물건명', '용도', '재산 유형', '감정가', '최저입찰가', '최저가율(%)', '유찰', '상태', '물건관리번호'];
      var wrap = el('div', 'mini-wrap rt-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
      var numC = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0];
      H.forEach(function (h, i) { var e = el('th', numC[i] ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
      var bd = el('tbody'); tb.appendChild(bd); wrap.appendChild(tb); body.appendChild(wrap);
      var more = el('button', 'rt-more', '더 보기'); more.type = 'button'; body.appendChild(more);
      var shown = st.more;
      var now0 = String(IT.asof || ''), key = function (x) { var e = x[ix.end] || ''; return e && e >= now0 ? '0' + e : '1' + (e ? String(99999999999999 - +e.replace(/\D/g, '')) : '9'); }; // 마감 전 물건(마감 가까운 순) 먼저, 마감이 지난 물건(수의계약 등)은 최근 마감 순
      var sorted = list.slice().sort(function (a, b) { var ka = key(a), kb = key(b); return ka < kb ? -1 : ka > kb ? 1 : (a[ix.id] < b[ix.id] ? -1 : 1); });
      function cells(x) { return [x[ix.end] || '미정', x[ix.sgg], x[ix.dong], x[ix.jibun], x[ix.name], [x[ix.usgM], x[ix.use] !== x[ix.usgM] ? x[ix.use] : ''].filter(Boolean).join(' > '), x[ix.prpt] + (x[ix.dsps] && x[ix.dsps] !== '매각' ? '(' + x[ix.dsps] + ')' : ''), won(x[ix.appr]), x[ix.minbid] == null ? '비공개' : won(x[ix.minbid]), x[ix.lrate] == null ? '–' : K1.fmt(x[ix.lrate], 1), x[ix.fails] == null ? '' : K1.fmt(x[ix.fails]), x[ix.status], x[ix.id]]; }
      function fl() { var q = st.q.replace(/\s+/g, ''); return !q ? sorted : sorted.filter(function (x) { return [x[ix.name], x[ix.dong], x[ix.jibun], x[ix.usgM], x[ix.use], x[ix.sgg], x[ix.id]].join(' ').replace(/\s+/g, '').indexOf(q) >= 0; }); }
      if (Q && Q.vlistSet && c.__gv && c.__gv.sp.kind === 'list') { // 「데이터 고르기」 목록: 글자 칸 먼저, 숫자 칸 뒤
        var ixs = H.map(function (h, i) { return i; }), ord = ixs.filter(function (i) { return !numC[i]; }).concat(ixs.filter(function (i) { return numC[i]; }));
        Q.vlistSet(c, { head: ord.map(function (i) { return H[i]; }), nText: ord.filter(function (i) { return !numC[i]; }).length, rows: sorted.map(function (x) { var cc = cells(x); return ord.map(function (i) { return cc[i] == null ? '' : String(cc[i]); }); }) });
      }
      function fill() {
        var lst = fl(); bd.textContent = '';
        lst.slice(0, shown).forEach(function (x) {
          var rr = el('tr', 'rt-row'); cells(x).forEach(function (v, i) { rr.appendChild(el('td', numC[i] ? 'num' : null, v == null ? '' : String(v))); }); bd.appendChild(rr);
          var ou = ix.url != null && /^https:\/\/www\.onbid\.co\.kr\//.test(x[ix.url] || '') ? x[ix.url] : '';
          if (ou) { var lc = rr.lastChild, la = el('a', 'rt-ob', '온비드 ↗'); la.href = ou; la.target = '_blank'; la.rel = 'noopener'; la.title = '온비드에서 이 물건 보기(새 창)'; la.addEventListener('click', function (e) { e.stopPropagation(); }); lc.appendChild(document.createTextNode(' ')); lc.appendChild(la); }
          rr.tabIndex = 0; rr.setAttribute('aria-expanded', 'false');
          var tog = function () {
            var nx = rr.nextSibling; if (nx && nx.className === 'rt-sub') { nx.remove(); rr.setAttribute('aria-expanded', 'false'); return; }
            var rd = (IT.rounds || {})[x[ix.id]] || [], sr = el('tr', 'rt-sub'), td = el('td'); td.colSpan = H.length;
            td.appendChild(el('b', null, '회차별 입찰 일정(목록에 있는 회차 ' + K1.fmt(rd.length) + '개)'));
            var ul = el('ul'); rd.forEach(function (q) { ul.appendChild(el('li', null, (q[0] != null ? q[0] + '회차' : '회차 미상') + ' · ' + (q[1] || '?') + ' ~ ' + (q[2] || '?') + ' · 최저입찰가 ' + (q[3] == null ? '비공개' : won(q[3])) + (q[4] ? ' · ' + q[4] : ''))); });
            if (!rd.length) ul.appendChild(el('li', null, '회차 정보가 없습니다.'));
            td.appendChild(ul); if (ou) { var ob = el('a', 'btn rt-oblink', '온비드에서 이 물건 보기 ↗'); ob.href = ou; ob.target = '_blank'; ob.rel = 'noopener'; td.appendChild(ob); } var ex = []; if (x[ix.bidm]) ex.push('입찰 방식 ' + x[ix.bidm]); if (x[ix.evc]) ex.push('명도 책임 ' + x[ix.evc]); if (x[ix.flags]) ex.push(x[ix.flags]); if (x[ix.org]) ex.push('공고 기관 ' + x[ix.org]); if (x[ix.rqst]) ex.push('의뢰 기관 ' + x[ix.rqst]); if (x[ix.road]) ex.push('도로명 ' + x[ix.road]);
            if (ex.length) td.appendChild(el('p', null, ex.join(' · ')));
            sr.appendChild(td); bd.insertBefore(sr, rr.nextSibling); rr.setAttribute('aria-expanded', 'true');
          };
          rr.addEventListener('click', tog); rr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(); } });
        });
        if (!lst.length) { var e = el('tr'), td = el('td', null, '찾는 물건이 없습니다.'); td.colSpan = H.length; e.appendChild(td); bd.appendChild(e); }
        cnt.textContent = (st.q ? '찾은 물건 ' : '전체 ') + K1.fmt(lst.length) + '건' + (lst.length > shown ? ' 가운데 ' + K1.fmt(shown) + '건 표시' : '');
        more.hidden = lst.length <= shown;
      }
      inp.addEventListener('input', function () { st.q = inp.value; shown = st.more; fill(); });
      more.addEventListener('click', function () { shown += 200; fill(); });
      fill();
      var dl = K1.dlBar(body), names = IT.cols.map(function (k) { return IT.fields[k] || k; });
      K1.csvBtn(dl, '이 지역 물건 CSV', nm0.replace(/\s+/g, '_') + '_온비드_공매_진행물건_' + IT.asof, names, function () { return list.map(function (x) { return x.map(function (v) { return v == null ? '' : v; }); }); });
      K1.csvBtn(dl, '회차별 일정 CSV(이 지역)', nm0.replace(/\s+/g, '_') + '_온비드_공매_회차별_일정_' + IT.asof, ['물건관리번호', '물건명'].concat(IT.rounds_cols || ['회차', '입찰 시작', '입찰 마감', '최저입찰가(원)', '진행 상태']), function () { var out = []; list.forEach(function (x) { ((IT.rounds || {})[x[ix.id]] || []).forEach(function (q) { out.push([x[ix.id], x[ix.name]].concat(q.map(function (v) { return v == null ? '' : v; }))); }); }); return out; });
      csvAsync(dl, '전국 물건 CSV', '전국_온비드_공매_진행물건_' + IT.asof, function () { return (LEAN ? Promise.resolve(LEAN) : get('data/rtms/auction_items.json')).then(function (d) { LEAN = d; var cols = d.cols || Object.keys(d.fields); var rows = (d.items || []).map(function (r) { return Array.isArray(r) ? r : cols.map(function (k) { return r[k]; }); }).filter(function (r) { return r[cols.indexOf('kind')] !== '정부재산'; }); return { head: cols.map(function (k) { return d.fields[k] || k; }), rows: rows }; }); });
      src(body, SRC_IT + '·「부동산 물건상세 조회서비스」(15157247, 주소). 물건명·주소는 공고 그대로이며 소유자 등 개인 정보는 없습니다');
    };
    (A.items_files ? detail('items', sdQ) : Promise.reject(new Error('none'))).then(function (d) {
      if (!d) { body.textContent = ''; body.appendChild(el('p', 'note ec-none', fullSd(sdQ) + '에는 지금 온비드로 공매 중인 부동산 물건이 없습니다.')); src(body, SRC_IT); return; }
      IT = d; go(d); }, function () { body.textContent = ''; body.appendChild(el('p', 'note ec-none', '진행 중인 물건 목록은 한국자산관리공사 오픈API로 받아 매주 새로 정리합니다. 첫 자료가 들어오면 이 자리에 시군구별 물건 수와 목록이 나타납니다.')); src(body, SRC_IT); });
  }

  /* 최근 12개월 낙찰 */
  function winsCard(cards) {
    var R = A.res; if (!R || !R.months || !R.months.length) return;
    var K1 = K, sd = st.sd, n = R.months.length, a = Math.max(0, n - 12);
    if (Q) (function () { // 데이터 고르기: 시군구를 낙찰 건수·개찰 회차·낙찰률·낙찰가율로
      var gl = function () { var out = []; Object.keys(R.sgg).forEach(function (k) { var p2 = k.split('|'); if (p2[0] !== sd) return; var s2 = [0, 0, 0, 0, 0, 0, 0, 0, 0]; R.sgg[k].slice(a).forEach(function (z) { for (var j = 0; j < 9; j++) s2[j] += z[j] || 0; }); if (s2[0]) out.push({ k: p2[1], s: s2 }); }); return out; };
      var gr = function (f) { return function () { return gl().map(function (x) { var v0 = f(x.s); return v0 == null || !isFinite(v0) ? null : { k: x.k, name: x.k, v: v0 }; }).filter(Boolean); }; };
      var gsrc = '한국자산관리공사 온비드 입찰 결과(물건명 주소 앞부분으로 시군구를 나눔)', gat = K1.ym(R.months[a]) + '~' + K1.ym(R.months[n - 1]);
      AV = { kind: 'xs', focus: '', unitWord: '시군구', colName: '시군구', g: 'rank', t: 'raw', s: 'd', n: 0, m: 'win', ms: [{ k: 'win', name: '낙찰 건수(건)', short: '낙찰 건수', type: 'flow', unit: '건', d: 0, src: gsrc, at: gat, rows: gr(function (z) { return z[1]; }) },
        { k: 'open', name: '개찰 회차(낙찰+유찰)', short: '개찰 회차', type: 'flow', unit: '회', d: 0, src: gsrc, at: gat, rows: gr(function (z) { return z[0]; }) },
        { k: 'wr', name: '낙찰률(%, 낙찰 ÷ 개찰 회차)', short: '낙찰률', type: 'rate', unit: '%', d: 1, src: gsrc, at: gat, sum: false, rows: gr(function (z) { return z[0] ? z[1] / z[0] * 100 : null; }) },
        { k: 'ra', name: '감정가 대비 낙찰가율 평균(%)', short: '낙찰가율', type: 'rate', unit: '%', d: 1, src: gsrc, at: gat, sum: false, rows: gr(function (z) { return z[8] ? z[7] / z[8] : null; }) }] };
    })();
    var c = acard(cards, '시군구별 낙찰(최근 12개월, 입찰 결과)', K1.ym(R.months[a]) + '~' + K1.ym(R.months[n - 1]) + ' 개찰된 매각 물건 회차를 온비드 입찰 결과에서 시군구별로 모았습니다(재산 유형 전부). 낙찰률은 낙찰 ÷ 개찰 회차(낙찰+유찰), 낙찰가율은 낙찰된 회차마다의 감정가 대비 낙찰가율을 평균한 값(한국자산관리공사 공표 통계와 같은 방식)입니다. 시군구는 물건명의 주소 앞부분으로 나눴습니다.', true);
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

  /* 표 한 장(찾기·더 보기): H 머리글, numC 숫자 칸, rows 줄(배열), cellsOf 줄 → 칸 */
  function listTable(parent, H, numC, rows, cellsOf, key, ph) {
    var K1 = K, bar = el('div', 'rt-ctl'), inp = el('input', 'rt-q'); inp.type = 'search'; inp.placeholder = ph; inp.setAttribute('aria-label', ph); inp.value = st[key] || ''; inp.autocomplete = 'off';
    var cnt = el('span', 'rt-cnt'); bar.appendChild(inp); bar.appendChild(cnt); parent.appendChild(bar);
    var wrap = el('div', 'mini-wrap rt-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    H.forEach(function (h, i) { var e = el('th', numC[i] ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); tb.appendChild(bd); wrap.appendChild(tb); parent.appendChild(wrap);
    var more = el('button', 'rt-more', '더 보기'); more.type = 'button'; parent.appendChild(more);
    var shown = 100, all = rows.map(function (x) { var c = cellsOf(x); return { c: c, q: c.join(' ').replace(/\s+/g, '') }; });
    var gc = parent.closest ? parent.closest('.chart-card') : null; // 목록 카드의 「데이터 고르기」(검색·필터·정렬·보이기)에 줄을 넘긴다: 글자 칸 먼저, 숫자 칸 뒤
    if (Q && Q.vlistSet && gc && gc.__gv && gc.__gv.sp.kind === 'list') {
      var ix = H.map(function (h, i) { return i; }), ord = ix.filter(function (i) { return !numC[i]; }).concat(ix.filter(function (i) { return numC[i]; }));
      Q.vlistSet(gc, { head: ord.map(function (i) { return H[i]; }), nText: ord.filter(function (i) { return !numC[i]; }).length, rows: all.map(function (x) { return ord.map(function (i) { return x.c[i]; }); }) });
    }
    function fill() {
      var q = (st[key] || '').replace(/\s+/g, ''), lst = q ? all.filter(function (x) { return x.q.indexOf(q) >= 0; }) : all; bd.textContent = '';
      lst.slice(0, shown).forEach(function (x) { var rr = el('tr'); x.c.forEach(function (v, i) { rr.appendChild(el('td', numC[i] ? 'num' : null, v == null ? '' : String(v))); }); bd.appendChild(rr); });
      if (!lst.length) { var e = el('tr'), td = el('td', null, '찾는 줄이 없습니다.'); td.colSpan = H.length; e.appendChild(td); bd.appendChild(e); }
      cnt.textContent = (q ? '찾은 줄 ' : '전체 ') + K1.fmt(lst.length) + '건' + (lst.length > shown ? ' 가운데 ' + K1.fmt(shown) + '건 표시' : '');
      more.hidden = lst.length <= shown;
    }
    inp.addEventListener('input', function () { st[key] = inp.value; shown = 100; fill(); });
    more.addEventListener('click', function () { shown += 200; fill(); });
    fill();
  }
  function cut(t, n) { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; }

  /* 순위 물건(조회수·관심·저감률 상위, 전국) */
  function rankCard(cards) {
    var K1 = K, holder = el('div'); cards.appendChild(holder);
    var go = function () {
      holder.remove(); var R = RK; if (!R || !R.lists) return;
      var keys = Object.keys(R.names).filter(function (k) { return R.lists[k] && R.lists[k].length; }); if (!keys.length) return;
      if (keys.indexOf(st.rk) < 0) st.rk = keys[0];
      if (Q) AV = { kind: 'list', ms: [{ k: 'list', name: '순위 물건' }], s: '', n: 20, fcols: ['시도', '용도', '재산 유형', '상태'], unitWord: '건' };
      var c = acard(cards, '많이 본·관심·저감률 상위 공매 물건(전국)', ymd(String(R.asof).replace(/-/g, '')) + ' 기준 온비드 순위 물건(부동산)입니다. 조회수 상위는 온비드에서 많이 본 물건, 관심 물건 상위는 관심 물건으로 많이 담긴 물건, 저감률 상위는 최저입찰가가 감정가보다 많이 낮아진 물건입니다. 순위는 한국자산관리공사가 정한 그대로입니다. 막대는 감정가 대비 최저입찰가(%)입니다.', true);
      K1.chips(c, keys.map(function (k) { return [k, R.names[k]]; }), st.rk, function (v) { st.rk = v; K1.redraw(); }, '순위 종류');
      var L0 = R.lists[st.rk], I = { sn: 0, name: 1, sido: 2, sgg: 3, use: 4, prpt: 5, dsps: 6, appr: 7, min: 8, lr: 9, fr: 10, st: 11, en: 12, stt: 13, id: 14 };
      var bars = L0.filter(function (x) { return x[I.lr] != null; }).map(function (x) { return { label: x[I.sn] + '위 ' + cut([x[I.sido], x[I.sgg]].filter(Boolean).join(' ') || x[I.name], 14) + ' · ' + cut(x[I.use], 8), v: x[I.lr], tip: [['물건명', cut(x[I.name], 40)], ['감정가', won(x[I.appr])], ['최저입찰가', x[I.min] == null ? '비공개' : won(x[I.min])]] }; });
      if (bars.length) bars[0].hi = true;
      K1.hbars(K1.chartBox(c), bars, { fmt: function (v) { return K1.fmt(v, 1) + '%'; }, name: '감정가 대비 최저입찰가', aria: R.names[st.rk] + ' 공매 물건의 감정가 대비 최저입찰가' });
      var L = [], f = L0[0];
      if (f) L.push(R.names[st.rk] + ' 1위는 ' + (cut(f[I.name], 40) || '물건명 없음') + '(' + (f[I.use] || '용도 미상') + ')' + (f[I.lr] != null ? ', 감정가 대비 최저입찰가 ' + K1.fmt(f[I.lr], 1) + '%' : ''));
      var us = {}; L0.forEach(function (x) { var k = x[I.use] || '미상'; us[k] = (us[k] || 0) + 1; }); var uk = Object.keys(us).sort(function (a, b) { return us[b] - us[a] || (a < b ? -1 : 1); });
      if (uk.length) L.push(K1.fmt(L0.length) + '개 물건 가운데 가장 많은 용도는 ' + uk[0] + '(' + K1.fmt(us[uk[0]]) + '개)');
      var lr = L0.map(function (x) { return x[I.lr]; }).filter(function (v) { return v != null; });
      if (lr.length >= 2) L.push('감정가 대비 최저입찰가는 가장 낮은 물건이 ' + K1.fmt(Math.min.apply(null, lr), 1) + '%, 가장 높은 물건이 ' + K1.fmt(Math.max.apply(null, lr), 1) + '%');
      K1.read(c, L);
      listTable(c, ['순위', '물건명', '시도', '시군구', '용도', '재산 유형', '감정가', '최저입찰가', '최저가율(%)', '입찰 마감', '상태'], [0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0], L0,
        function (x) { return [x[I.sn], x[I.name], x[I.sido], x[I.sgg], x[I.use], x[I.prpt] + (x[I.dsps] && x[I.dsps] !== '매각' ? '(' + x[I.dsps] + ')' : ''), won(x[I.appr]), x[I.min] == null ? '비공개' : won(x[I.min]), x[I.lr] == null ? '–' : K1.fmt(x[I.lr], 1), x[I.en] || '미정', x[I.stt]]; }, 'qr', '물건명·지역·용도로 찾기');
      K1.csvBtn(K1.dlBar(c), '순위 물건 CSV(세 가지 순위)', '온비드_순위물건_' + R.asof, ['순위 종류'].concat(R.cols), function () { var out = []; keys.forEach(function (k) { R.lists[k].forEach(function (x) { out.push([R.names[k]].concat(x.map(function (v) { return v == null ? '' : v; }))); }); }); return out; });
      src(c, R.src);
    };
    if (RK) go(); else if (!has('auction_rank')) holder.remove(); else get('data/rtms/auction_rank.json').then(function (d) { RK = d; go(); }, function () { holder.remove(); });
  }

  /* 정부재산: 국유일반재산(관리 상태별 건수, 매각·대부 검토 대상 목록), 친일귀속재산 */
  var GST = [['0003', '매각(입찰) 검토'], ['0004', '대부(입찰) 검토'], ['0001', '사용중'], ['0007', '사용 중(대부·수의)'], ['0008', '사용 중(대부·입찰)'], ['0002', '매각 제한']];
  function govCard(cards) {
    var G = A.gov; if (!G || !G.counts) return;
    var K1 = K, sd = st.sd, gm = st.gm || '0003', cn = G.counts;
    var regs = Object.keys(cn).filter(function (k) { var v = cn[k]; return Object.keys(v).some(function (c) { return v[c] > 0; }); });
    if (Q) (function () { // 데이터 고르기: 관리 상태 하나로 시도 줄 세우기(구성비·인구 1만 명당)
      var at = G.asof ? ymd(String(G.asof).replace(/-/g, '')) : '최근', gsrc = '한국자산관리공사 국유일반재산 관리 현황', yy = +(String(G.asof || '').slice(0, 4)) || 9999;
      var gv = function (f) { return function () { return regs.map(function (k) { var v0 = f(cn[k] || {}); return v0 > 0 ? { k: k, name: k, v: v0 } : null; }).filter(Boolean); }; };
      AV = { kind: 'xs', focus: sd === '광주' || sd === '전남' ? '전남광주' : sd, popKey: aPop, unitWord: '시도', colName: '시도', g: 'rank', t: 'raw', s: 'd', n: 0, m: gm,
        ms: GST.map(function (x) { return { k: x[0], name: x[1] + ' 국유일반재산(건)', short: x[1], type: 'stock', unit: '건', d: 0, src: gsrc, at: at, pc: 1e4, pcu: '건', pcd: 2, y: yy, rows: gv(function (v) { return v[x[0]] || 0; }) }; })
          .concat([{ k: 'all', name: '전체 관리 국유일반재산(건)', short: '전체 관리 재산', type: 'stock', unit: '건', d: 0, src: gsrc, at: at, pc: 1e4, pcu: '건', pcd: 2, y: yy, rows: gv(function (v) { return Object.keys(v).reduce(function (s2, q) { return s2 + (v[q] || 0); }, 0); }) }]) };
    })();
    var c = acard(cards, '정부재산(국유일반재산) 매각·대부 검토 대상', (G.asof ? ymd(String(G.asof).replace(/-/g, '')) + ' 기준 ' : '') + '한국자산관리공사가 관리하는 국유일반재산을 관리 상태별로 센 시도별 건수입니다. 매각(입찰) 검토·대부(입찰) 검토 재산은 앞으로 매각·대부 입찰에 나올 수 있는 재산이며, 아래 목록에서 지번·지목·면적을 볼 수 있습니다. 막대를 누르면 그 시도로 바뀝니다.', true);
    K1.chips(c, GST.map(function (x) { return [x[0], x[1]]; }).concat([['all', '전체']]), gm, function (v) { st.gm = v; K1.redraw(); }, '관리 상태');
    var val = function (k) { var v = cn[k] || {}; return gm === 'all' ? Object.keys(v).reduce(function (s2, x) { return s2 + (v[x] || 0); }, 0) : (v[gm] || 0); };
    var lab = gm === 'all' ? '전체 관리 재산' : (GST.filter(function (x) { return x[0] === gm; })[0] || [0, ''])[1];
    var bars = regs.map(function (k) { return { label: k, v: val(k), hi: k === sd || (k === '전남광주' && (sd === '광주' || sd === '전남')), sd: k }; }).filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v || (a.sd < b.sd ? -1 : 1); });
    bars.forEach(function (x) { x.on = function () { st.sd = x.sd; st.sgg = ''; K1.redraw(); }; });
    K1.hbars(K1.chartBox(c), bars, { fmt: function (v) { return K1.fmt(v) + '건'; }, name: lab, aria: '시도별 국유일반재산 ' + lab });
    if (bars.length) {
      var tot = bars.reduce(function (s2, x) { return s2 + x.v; }, 0), fs = bars.filter(function (x) { return x.hi; })[0];
      var L = ['전국 ' + lab + ' 국유일반재산은 ' + K1.fmt(tot) + '건이고, 많은 곳은 ' + bars.slice(0, 3).map(function (x) { return x.sd + '(' + K1.fmt(x.v) + '건)'; }).join(', ')];
      if (fs) L.push(K1.J(fs.sd, '은', '는') + ' ' + K1.fmt(fs.v) + '건으로 ' + K1.fmt(bars.length) + '곳 가운데 ' + (bars.indexOf(fs) + 1) + '위(전국의 ' + K1.fmt(fs.v / tot * 100, 1) + '%)');
      K1.read(c, L);
    }
    var head = ['시도'].concat(GST.map(function (x) { return x[1]; })).concat(['합계']);
    var trs = regs.map(function (k) { var v = cn[k], t = 0; var cells = [k].concat(GST.map(function (x) { t += v[x[0]] || 0; return K1.fmt(v[x[0]] || 0); })); cells.push(K1.fmt(t)); return { pin: k === sd, cells: cells }; });
    K1.tableView(c, head, trs);
    var dl = K1.dlBar(c);
    K1.csvBtn(dl, '시도·관리 상태별 건수 CSV', '온비드_국유일반재산_시도_관리상태별_' + (G.asof || ''), ['시도'].concat(GST.map(function (x) { return x[1] + '(' + x[0] + ')'; })), function () { return regs.map(function (k) { return [k].concat(GST.map(function (x) { return cn[k][x[0]] || 0; })); }); });
    if (G.by) K1.csvBtn(dl, '시군구·지목별 집계 CSV(매각·대부 검토 대상)', '온비드_국유일반재산_시군구_지목별', G.by_cols, function () { return G.by; });
    var lw = el('div', 'ec-body'); c.appendChild(lw);
    var srcT = G.src + '. 공유일반재산 조회서비스(15157725)는 시도 이름으로 불러도 0건이라 싣지 않았습니다';
    detail('gov', sd).then(function (d) {
      var sdn = (sd === '광주' || sd === '전남') ? '전남광주통합특별시' : fullSd(sd);
      if (!d || !d.rows.length) { lw.appendChild(el('p', 'note', sdn + '에는 매각·대부 검토 대상 국유일반재산과 친일귀속재산 목록이 없습니다.')); src(c, srcT); return; }
      var ix = {}; d.cols.forEach(function (k, i) { ix[k] = i; });
      var nk = d.rows.filter(function (x) { return x[ix.prpt] === '국유일반재산'; }).length, nj = d.rows.length - nk;
      lw.appendChild(el('h5', null, sdn + ' 목록: 매각·대부 검토 국유일반재산 ' + K1.fmt(nk) + '건' + (nj ? ', 친일귀속재산 ' + K1.fmt(nj) + '건' : '')));
      listTable(lw, ['시군구', '읍면동', '지번', '구분', '지목·용도', '토지 면적(㎡)', '건물 면적(㎡)', '관리 상태', '관리 기관', '위치 및 부근 현황'], [0, 0, 0, 0, 0, 1, 1, 0, 0, 0], d.rows,
        function (x) { return [x[ix.sgg], x[ix.dong], x[ix.jibun], x[ix.prpt], x[ix.use], x[ix.landA] == null ? '' : K1.fmt(x[ix.landA], 2), x[ix.bldA] == null ? '' : K1.fmt(x[ix.bldA], 2), x[ix.status], x[ix.org], cut(x[ix.loc], 40)]; }, 'qg', '시군구·읍면동·지번·지목으로 찾기');
      var nm = { prpt: '구분', use: '지목·용도', usgM: '용도 분류', jimok: '지목', name: '소재지(지번 주소)', sido: '시도', sgg: '시군구', sgg5: '시군구 코드', dong: '읍면동', bjd: '법정동 코드', jibun: '지번', road: '도로명 주소', landA: '토지 면적(㎡)', bldA: '건물 면적(㎡)', area: '면적(㎡)', status: '관리 상태', org: '관리 기관', loc: '위치 및 부근 현황', kind: '구분(지도)', id: '구별 이름' };
      K1.csvBtn(K1.dlBar(lw), '이 시도 목록 CSV', sdn.replace(/\s+/g, '_') + '_국유일반재산_매각대부검토_친일귀속재산', d.cols.map(function (k) { return nm[k] || k; }), function () { return d.rows.map(function (x) { return x.map(function (v) { return v == null ? '' : v; }); }); });
      src(c, srcT);
    }, function () { src(c, srcT); });
  }

  /* 공고 목록(부동산, 개찰일 지난 30일~앞으로 90일) */
  function pbancCard(cards) {
    var K1 = K, holder = el('div'); cards.appendChild(holder);
    var go = function () {
      holder.remove(); var P = PB; if (!P || !P.rows || !P.rows.length) return;
      if (Q) AV = { kind: 'list', ms: [{ k: 'list', name: '공고' }], s: '', n: 20, fcols: ['재산 유형', '처분 방식', '공고 종류'], unitWord: '건' };
      var c = acard(cards, '온비드 부동산 공고 목록(전국)', (P.asof ? ymd(String(P.asof).replace(/-/g, '')) + ' 받음 · ' : '') + '개찰일이 ' + ymd(P.from) + '~' + ymd(P.to) + '인 부동산 공매 공고입니다. 막대는 재산 유형별 공고 수입니다. 공고명은 공고 그대로이고, 기관은 기관으로 보이는 이름만 적었습니다.', true);
      var R = P.rows, pi = {}; R.forEach(function (x) { var k = x[4] || '미상'; pi[k] = (pi[k] || 0) + 1; });
      var bars = Object.keys(pi).map(function (k) { return { label: k, v: pi[k] }; }).sort(function (a, b) { return b.v - a.v || (a.label < b.label ? -1 : 1); }); if (bars.length) bars[0].hi = true;
      K1.hbars(K1.chartBox(c), bars, { fmt: function (v) { return K1.fmt(v) + '건'; }, name: '공고', aria: '재산 유형별 공고 수' });
      var today = (P.asof || '').replace(/-/g, ''), up = R.filter(function (x) { return (x[7] || '').replace(/\D/g, '').slice(0, 8) > today; }).length;
      var L = ['공고 ' + K1.fmt(R.length) + '건 가운데 재산 유형은 ' + bars.slice(0, 3).map(function (x) { return x.label + '(' + K1.fmt(x.v) + '건)'; }).join(', ') + ' 순으로 많음'];
      if (today) L.push(ymd(today) + ' 뒤에 입찰이 시작되는 공고는 ' + K1.fmt(up) + '건');
      K1.read(c, L);
      listTable(c, ['입찰 시작', '입찰 마감', '공고명', '공고 기관', '재산 유형', '처분 방식', '공고 종류', '개찰 일시', '공고번호'], [0, 0, 0, 0, 0, 0, 0, 0, 0], R,
        function (x) { return [x[7] || '미정', x[8] || '', x[1], x[2], x[4], x[5], x[3], x[9], x[10]]; }, 'qp', '공고명·기관·재산 유형으로 찾기');
      K1.csvBtn(K1.dlBar(c), '공고 목록 CSV', '온비드_부동산_공고목록_' + (P.asof || ''), P.cols, function () { return R.map(function (x) { return x.map(function (v) { return v == null ? '' : v; }); }); });
      src(c, P.src);
    };
    if (PB) go(); else if (!has('auction_pbanc')) holder.remove(); else get('data/rtms/auction_pbanc.json').then(function (d) { PB = d; go(); }, function () { holder.remove(); });
  }

  function pendingBox(body) {
    var box = el('section', 'ec-hero rt-pend'), ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '공매(온비드) · 한국자산관리공사 공개 자료'));
    ht.appendChild(el('h3', null, '첫 자료를 준비하고 있습니다'));
    ht.appendChild(el('p', 'ec-hero-p', '한국자산관리공사 온비드의 지역별 압류재산 통계, 용도별 통계, 진행 중인 부동산 공매 물건과 입찰 결과를 공공데이터포털에서 받아 정리합니다.'));
    box.appendChild(ht); body.appendChild(box);
  }

  /* ── 조회(assets/site.js GBQ): 시도 조건, 카드마다 조건 띠 ── */
  var Q = window.GBQ, SCRS = null, SCRU = { per: 'p0', u: '' }, AV = null; // AV: 바로 다음 카드의 「데이터 고르기」 설명
  /* 데이터 고르기(assets/site.js GBQ.card view): 압류재산 시도별 월간 공표 통계(입찰·낙찰 건수, 낙찰가율)를 지표로 */
  function aSer(sd, f) { var M = A.m, out = { t: [], v: [] }; M.months.forEach(function (t, k) { var z = mrow(sd, k); var x = z ? f(z) : null; if (x != null && isFinite(x)) { out.t.push(t); out.v.push(x); } }); return out; }
  function aPop(sd) { return sd === '전남광주' ? ['24', '36'] : (Q && Q.code(sd)) || null; }
  function aMonthView(sd, w, U) {
    var M = A.m, srcT = SRC_M.replace(/^자료:\s*/, ''), cnt = function (k, name, short, f, x) { var o = { k: k, name: name, short: short, type: 'flow', rule: 'sum', unit: '건', d: 0, src: srcT, pc: 1e4, pcu: '건', pcd: 2, ser: function (r) { var s2 = aSer(r, f); return s2.t.length ? [{ name: short, t: s2.t, v: s2.v }] : []; } }; if (x) for (var j in x) o[j] = x[j]; return o; };
    return { kind: 'ts', nat: 'M', u: U, win: [M.months[w[0]], M.months[w[1]]], span: Q.pkSpan(M.months[w[0]], M.months[w[1]], 'M'), reg: sd, regName: sd, regs: M.regions.map(function (r) { return [r, r]; }), popKey: aPop, dedupe: [['전남광주', ['광주', '전남']]], m: 'both', g: 'bar', t: 'raw',
      ms: [cnt('both', '압류재산 공매 낙찰·낙찰되지 않은 입찰 건수(건)', '낙찰·유찰', null, { multi: true, parts: true, pc: 0, ser: function (r) { var a1 = aSer(r, function (z) { return z[MC.win] || 0; }), b1 = aSer(r, function (z) { return Math.max(0, (z[MC.bid] || 0) - (z[MC.win] || 0)); }); return a1.t.length ? [{ name: '낙찰', t: a1.t, v: a1.v }, { name: '낙찰되지 않은 입찰', t: b1.t, v: b1.v }] : []; } }),
        cnt('bid', '압류재산 공매 입찰 건수(건)', '입찰 건수', function (z) { return z[MC.bid] || 0; }), cnt('win', '압류재산 공매 낙찰 건수(건)', '낙찰 건수', function (z) { return z[MC.win] || 0; }),
        { k: 'ra', name: '감정가 대비 낙찰가율(%, 낙찰 건수 가중)', short: '낙찰가율', type: 'rate', rule: 'wavg', unit: '%', d: 1, src: srcT + '. 공표값은 낙찰 물건마다의 낙찰가율 평균, 여러 달은 낙찰 건수로 가중 평균', tf: ['raw'],
          ser: function (r) { var wt = aSer(r, function (z) { return z[MC.win] || 0; }), rt = aSer(r, function (z) { return rateOk(z, 'ra') && z[MC.win] ? z[MC.ra] : null; }); return wt.t.length ? [{ name: '낙찰가율', t: wt.t, v: wt.v, rule: 'wavg', base: rt, br: 'avg' }] : []; } }] };
  }
  var AMODE = [[/^시도별 비교|^정부재산/, 'hl'], [/^용도별 낙찰가율/, 'nat', '이 자료(온비드 용도별 통계분석)는 전국 단위로만 공표됩니다'],
    [/^많이 본·관심·저감률/, 'nat', '이 순위는 온비드가 전국 단위로만 공개합니다'], [/^온비드 부동산 공고 목록/, 'nat', '공고 목록에는 소재지 항목이 없어 전국으로 보여 줍니다']];
  function acard(parent, title, sub, wide, more) { // more(fields, base) → 이름표에 더할 조건(기간·단위 칸을 쓰는 카드)
    var c = K.card(parent, title, sub, wide), VW = AV; AV = null;
    if (!Q || !A || !A.m) return c;
    var nmF = fullSd(st.sd), id = String(title).split(nmF).join('@').replace(/\s+/g, ' ').trim(), m = AMODE.filter(function (x) { return x[0].test(id); })[0], mode = m ? m[1] : 'reg';
    var regs = A.m.regions.map(function (sd) { return [sd, fullSd(sd)]; });
    var f = mode === 'nat' ? [] : [{ k: 'sd', label: '시도', opts: regs, v: st.sd }], base = { sd: SCRS || st.sd }, extra = more ? more(f, base) : [];
    Q.card(c, { key: 'auction', id: id, title: title, fields: f, base: base,
      label: Q.lab.apply(null, [mode === 'nat' ? '전국' : mode === 'hl' ? nmF + ' 강조' : nmF].concat(extra)), note: m && m[2] ? m[2] : '', redraw: K.redraw, view: VW });
    return c;
  }
  function draw(body) {
    var sel = el('div', 'ec-bar-top rt-bar-top'), lab = el('label', 'rt-pick'); lab.appendChild(el('span', 'ec-bar-l', '시도'));
    var s = el('select', 'ec-sel'); s.setAttribute('aria-label', '시도 고르기');
    var regs = A.m ? A.m.regions : Object.keys(SDN);
    if (regs.indexOf(st.sd) < 0) st.sd = regs.indexOf('경북') >= 0 ? '경북' : regs[0];
    regs.forEach(function (sd) { var o = el('option', null, fullSd(sd)); o.value = sd; if (sd === st.sd) o.selected = true; s.appendChild(o); });
    s.addEventListener('change', function () { var v = s.value, f = function () { st.sd = v; st.sgg = ''; st.q = ''; st.qw = ''; if (Q) Q.reg.set(st.sd); K.redraw(); }; if (Q && Q.later) Q.later(s, f, true); else f(); }); // 고른 시도는 「조회」를 누를 때 반영
    lab.appendChild(s); sel.appendChild(lab);
    if (Q && Q.path) Q.path(body, { grpLink: false, at: 'sd', sd: Q.code(st.sd), has: { all: false, sd: true }, sds: regs.map(function (x) { return Q.code(x); }).filter(Boolean), // 지역 경로 줄(assets/site.js GBQ.path)
      go: function (lv, c) { if (lv !== 'sd') return; st.sd = Q.short(c); st.sgg = ''; st.q = ''; st.qw = ''; Q.reg.set(st.sd); K.redraw(); },
      depth: '공표 깊이: 공매 통계는 시도까지 · 진행 중인 물건은 소재지 주소 기준' });
    var cond = el('div', 'ec-cond rt-cond'); cond.appendChild(sel); body.appendChild(cond);
    if (Q) Q.bar(sel, { key: 'auction', apply: function () { Q.reg.set(st.sd); K.redraw(); }, describe: function () { return fullSd(st.sd); } });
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
    rankCard(cards);
    govCard(cards);
    pbancCard(cards);
    regionYearCard(cards);
    usageCard(cards);
    apiCard(cards);
    if (window.GBX && GBX.reportButton) GBX.reportButton(body, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
      return GBX.pageReport({ title: fullSd(st.sd) + ' 공매(온비드) 동향(' + K.ym(A.m.months[A.m.months.length - 1]) + ' 기준)', sub: '한국자산관리공사 온비드 공표 통계·공개 물건 자료', root: cards,
        lead: [{ h: fullSd(st.sd) + ' 압류재산 공매 요약', lines: hr._read || [], src: SRC_M }], tables: cmpT ? [cmpT] : [], figH: '그래프와 해설',
        notes: ['낙찰가율 공표값은 낙찰 물건마다의 낙찰가율 평균이고, 최근 12개월 비교의 낙찰가율은 달마다 공표값을 낙찰 건수로 가중 평균한 값입니다.', '법원경매는 공개 자료가 없어 넣지 않았습니다.'] });
    });
  }

  function regIn() { // 주소의 r=(시도), 없으면 마지막으로 고른 시도
    if (!Q || !A || !A.m) return;
    if (!st.uInit) { st.uInit = 1; if (/^[QHY]$/.test(Q.u0())) st.mu = Q.u0(); } // 주소에 적힌 단위(공유 링크·자동 검증)
    var hq = Q.hq(K.raw || ''), g = Q.reg.get(), want = hq.r ? Q.short(hq.r) : (g && g !== '00' ? Q.short(g) : '');
    if (want === '광주' || want === '전남') want = A.m.regions.indexOf(want) >= 0 ? want : '전남광주';
    if (want && A.m.regions.indexOf(want) >= 0 && want !== st.sd) { st.sd = want; st.sgg = ''; st.q = ''; st.qw = ''; }
    Q.reg.set(st.sd); Q.hset('realty/auction', { r: Q.code(st.sd) || st.sd });
  }
  function drawAll(body) {
    regIn(); draw(body);
    if (Q) Q.ghost('auction', body, draw, function (v) {
      var s0 = st.sd, g0 = st.sgg, p0 = st.mper, u0 = st.mu; SCRS = s0; SCRU = { per: p0 || 'p0', u: u0 || '' };
      if (v.sd) { st.sd = v.sd; st.sgg = ''; } if (v.per) st.mper = v.per; if (v.u != null) st.mu = v.u === 'M' ? '' : v.u;
      return function () { st.sd = s0; st.sgg = g0; st.mper = p0; st.mu = u0; SCRS = null; SCRU = { per: p0 || 'p0', u: u0 || '' }; };
    });
  }
  function show(body, kit) {
    K = kit;
    var root = document.getElementById('realty-root');
    if (root) root.setAttribute('data-auction', '1');
    if (A) { drawAll(body); return; }
    body.appendChild(el('p', 'note', '공매 자료를 불러오는 중입니다.'));
    load().then(function () { body.textContent = ''; drawAll(body); }, function () { body.textContent = ''; pendingBox(body); });
  }
  window.GBA = { show: show };
  // realty.js 가 먼저 공매 탭을 열었으면 다시 그린다
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h.indexOf('realty/auction') === 0 && window.GBT) window.GBT.show('auction');
})();
