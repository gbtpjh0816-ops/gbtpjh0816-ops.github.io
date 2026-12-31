/* 분양·임대 공고 화면 — #realty/bunyang. 자료는 data/rtms/bunyang.json·data/rtms/bunyang/d_<시도>.json(tools/bunyang/build.py, 매일 06시 40분).
   한국부동산원 청약홈(분양정보·경쟁률)과 한국토지주택공사(분양임대공고·상세·공급정보) 공공데이터포털 오픈API에서 지금 진행 중인 공고만 보여 주고,
   줄마다 원문 공고(청약홈·LH청약플러스)로 잇는다. 접수 마감·계약 종료가 지나면 화면을 연 날짜(한국 시각) 기준으로 바로 뺀다. window.GBB */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var el = V.el;
  var VER = '20261201a1';
  var B = null, loading = null, K = null, DET = {}, Q = window.GBQ;
  var st = { sd: '', sgg: '', kind: '', stage: '', q: '', more: 60 };
  var KINDS = ['분양', '임대', '토지', '상가'];
  var STAGES = [['', '전체'], ['open', '접수 중·예정'], ['after', '당첨 발표·계약']];
  var SD_ORDER = ['11', '26', '27', '28', '12', '30', '31', '36', '41', '51', '43', '44', '52', '47', '48', '50'];

  function load() {
    if (B) return Promise.resolve(B);
    if (!loading) loading = fetch('data/rtms/bunyang.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { B = d; return d; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function det(sd) {
    sd = sd || '00';
    if (DET[sd]) return DET[sd];
    DET[sd] = fetch('data/rtms/bunyang/d_' + sd + '.json?v=' + VER + '&b=' + encodeURIComponent(B.built || ''), { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { return d.items || {}; }, function () { DET[sd] = null; return {}; });
    return DET[sd];
  }
  function today() { return new Date(Date.now() + 324e5).toISOString().slice(0, 10); }
  // 단계: tools/bunyang/build.py 의 status() 와 같은 규칙(오늘 한국 날짜 기준). 끝났으면 ''
  function stOf(it, t) {
    var d = it.dt || {}, rs = d.rs || '', re = d.re || '', cs = d.cs || '', ce = d.ce || '', wn = d.wn || '';
    if (re === '9999-12-31') return '상시 모집';
    if (rs && t < rs) return '접수 예정';
    if (re && t <= re) return '접수 중';
    if (ce && t <= ce) { if (cs && t >= cs) return '계약 진행'; return wn && t < wn ? '당첨자 발표 대기' : '계약 예정'; }
    if (!re && !ce && /^(공고중|접수중|정정공고중)$/.test(it.ss || '')) return '공고 중';
    return '';
  }
  function isOpen(s) { return /^(접수|상시|공고)/.test(s); }
  function endOf(it) { var d = it.dt || {}; return isOpen(it.st2) ? (it.st2 === '접수 예정' || it.st2 === '접수 중' ? d.re || '9999-12-31' : '9999-12-31') : d.ce || '9999-12-31'; }
  function dayN(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function dot(s) { return s ? s.slice(0, 4) + '.' + s.slice(5, 7) + '.' + s.slice(8, 10) : ''; }
  function md(s) { return s ? s.slice(5, 7) + '.' + s.slice(8, 10) : ''; }
  function rng2(a, b) { return a && b && a === b ? md(a) : [md(a), md(b)].filter(Boolean).join('~'); }
  function dd(t, s) { var n = dayN(t, s); return n === 0 ? '오늘' : n > 0 ? 'D-' + n : ''; }
  function when(it, t) {
    var s = it.st2, d = it.dt || {};
    if (s === '접수 예정') return dd(t, d.rs) + ' 접수 시작';
    if (s === '접수 중') return dd(t, d.re) === '오늘' ? '오늘 접수 마감' : dd(t, d.re) + ' 접수 마감';
    if (s === '계약 진행') return dd(t, d.ce) === '오늘' ? '오늘 계약 끝' : dd(t, d.ce) + ' 계약 끝';
    return s;
  }
  function won(v) { return v == null || !isFinite(v) ? '' : v >= 10000 ? K.man(v / 10000) : K.fmt(v) + '원'; }
  function wr(r) { return r ? (r[0] === r[1] ? won(r[0]) : won(r[0]) + ' ~ ' + won(r[1])) : ''; }
  function ar(r) { if (!r) return ''; var f = function (v) { return K.fmt(v, v < 100 ? 2 : 0); }; return (r[0] === r[1] ? f(r[0]) : f(r[0]) + '~' + f(r[1])) + '㎡'; }
  function price(it) {
    if (it.pr) return it.pk + ' ' + wr(it.pr);
    if (it.dep) return '보증금 ' + wr(it.dep) + (it.rent ? ' · 월 ' + wr(it.rent) : '');
    return '';
  }
  function sdName(c) { return (B.sdn && B.sdn[c]) || c; }
  function sgName(c) { return (B.sggn && B.sggn[c]) || c; }
  function inSd(it, sd) { return !sd || it.sd === sd || (it.locs || []).some(function (x) { return x.sgg && x.sgg.slice(0, 2) === sd; }); }
  function inSgg(it, g) { return !g || (it.locs || []).some(function (x) { return x.sgg === g; }); }
  function where(it) {
    var x = (it.locs || [])[0] || {};
    var a = x.sgg ? [sdName(x.sgg.slice(0, 2)), x.sgg === '36110' ? '' : sgName(x.sgg), x.dong].filter(Boolean).join(' ') : it.sdn || sdName(it.sd || '') || '';
    return a + ((it.locs || []).length > 1 ? ' 외 ' + ((it.locs || []).length - 1) + '곳' : '');
  }
  function live() { var t = today(); return (B.items || []).filter(function (it) { it.st2 = stOf(it, t); return !!it.st2; }); }
  function pick(all) {
    return all.filter(function (it) { return inSd(it, st.sd) && inSgg(it, st.sgg) && (!st.kind || it.kind === st.kind) && (!st.stage || (st.stage === 'open') === isOpen(it.st2)); })
      .sort(function (a, b) { var x = (isOpen(a.st2) ? '0' : '1') + endOf(a), y = (isOpen(b.st2) ? '0' : '1') + endOf(b); return x < y ? -1 : x > y ? 1 : a.name < b.name ? -1 : 1; }); // 접수 중·예정(접수 마감 가까운 순) 먼저, 그다음 발표·계약 단계(계약 끝 가까운 순)
  }
  function built() { var b = String(B.asof || B.built || ''); var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(b); return m ? m[1] + '.' + m[2] + '.' + m[3] + (m[4] ? ' ' + m[4] + ':' + m[5] : '') : b; }
  var SRC = '한국부동산원 「청약홈 분양정보 조회 서비스」·「청약홈 청약접수 경쟁률 및 특별공급 신청현황 조회 서비스」, 한국토지주택공사 「분양임대공고문 조회 서비스」·「분양임대공고별 상세정보 조회 서비스」·「분양임대공고별 공급정보 조회 서비스」(공공데이터포털 오픈API)';
  var HEAD = ['구분', '세부 구분', '공고·단지명', '단계', '시도', '시군구', '읍면동', '공고 주소', '위치 수', '공급 세대(필지)', '전용·토지면적 최소(㎡)', '전용·토지면적 최대(㎡)', '가격 구분', '가격 최소(원)', '가격 최대(원)', '임대보증금 최소(원)', '임대보증금 최대(원)', '월임대료 최소(원)', '월임대료 최대(원)', '모집공고일', '접수 시작', '접수 마감', '당첨자 발표', '계약 시작', '계약 끝', '1순위 접수 건수', '일반공급 세대', '출처', '공고 번호', '원문 주소'];
  function csvRows(list) {
    return list.map(function (it) {
      var d = it.dt || {}, x = (it.locs || [])[0] || {};
      return [it.kind, it.type, it.name, it.st2, it.sd ? sdName(it.sd) : it.sdn || '', x.sgg ? sgName(x.sgg) : '', x.dong || '', x.addr || '', (it.locs || []).length, it.hh || '', it.ar ? it.ar[0] : '', it.ar ? it.ar[1] : '',
        it.pr ? it.pk : '', it.pr ? it.pr[0] : '', it.pr ? it.pr[1] : '', it.dep ? it.dep[0] : '', it.dep ? it.dep[1] : '', it.rent ? it.rent[0] : '', it.rent ? it.rent[1] : '',
        d.pb || '', d.rs || '', d.re === '9999-12-31' ? '상시' : d.re || '', d.wn || '', d.cs || '', d.ce || '', it.cmp ? it.cmp.req : '', it.cmp ? it.cmp.hh : '', it.src === 'ch' ? '청약홈' : 'LH', it.no || '', it.url || ''];
    });
  }

  function mini(head, rows, numFrom) {
    var w = el('div', 'mini-wrap bn-sub-t'), t = el('table', 'mini'), th = el('thead'), tr = el('tr');
    head.forEach(function (h, i) { var e = el('th', i >= numFrom ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); t.appendChild(th);
    var tb = el('tbody'); rows.forEach(function (r) { var x = el('tr'); r.forEach(function (c, i) { x.appendChild(el('td', i >= numFrom ? 'num' : null, c == null || c === '' ? '–' : String(c))); }); tb.appendChild(x); }); t.appendChild(tb);
    w.appendChild(t); return w;
  }
  function nv(v, d) { return v == null || v === '' ? '' : typeof v === 'number' ? K.fmt(v, d || 0) : String(v); }
  // 줄을 누르면: 일정 전체, 주택형·공급 표, 경쟁률, 원문 공고
  function detail(td, it) {
    var d = it.dt || {}, info = [];
    if (d.pb) info.push('모집공고 ' + dot(d.pb));
    if (d.rs || d.re) info.push('청약 접수 ' + (d.re === '9999-12-31' ? '상시' : [dot(d.rs), dot(d.re)].filter(Boolean).join(' ~ ')));
    if (d.wn) info.push('당첨자 발표 ' + dot(d.wn));
    if (d.cs || d.ce) info.push('계약 ' + [dot(d.cs), dot(d.ce)].filter(Boolean).join(' ~ '));
    if (it.mvn) info.push('입주 예정 ' + (/^\d{6}$/.test(it.mvn) ? it.mvn.slice(0, 4) + '년 ' + (+it.mvn.slice(4)) + '월' : it.mvn));
    td.appendChild(el('p', null, info.join(' · ')));
    var ex = [];
    if ((it.locs || [])[0] && it.locs[0].addr) ex.push('공고 주소 ' + it.locs[0].addr + (it.locs.length > 1 ? ' 외 ' + (it.locs.length - 1) + '곳' : ''));
    if (it.org) ex.push('사업주체 ' + it.org); if (it.cons) ex.push('시공 ' + it.cons); if (it.tel) ex.push('문의 ' + it.tel);
    if (it.flags) ex.push(it.flags.join('·'));
    if (it.lh && it.lh.pr) ex.push('LH ' + (it.lh.pk || '평균분양가') + ' ' + wr(it.lh.pr));
    if (it.cmp && it.cmp.hh) ex.push('1순위 접수 ' + K.fmt(it.cmp.req) + '건 · 일반공급 ' + K.fmt(it.cmp.hh) + '세대(' + K.fmt(it.cmp.req / it.cmp.hh, 2) + '대 1)');
    if (ex.length) td.appendChild(el('p', null, ex.join(' · ')));
    var hold = el('div'); hold.appendChild(el('p', 'note', '공급 표를 불러오는 중입니다.')); td.appendChild(hold);
    det(it.sd).then(function (m) {
      hold.textContent = ''; var x = m[it.id]; if (!x) return;
      if (x.models && x.models.length) {
        hold.appendChild(el('b', null, '주택형별 공급(청약홈)'));
        hold.appendChild(mini(['주택형', '전용면적(㎡)', '공급면적(㎡)', '일반공급', '특별공급', it.kind === '임대' ? '공급금액' : '분양가(최고)'], x.models.map(function (r) { return [r[0], nv(r[1], 2), nv(r[2], 2), nv(r[3]), nv(r[4]), r[5] ? won(r[5]) : '']; }), 1));
      }
      if (x.lh && x.lh.length) { // LH 공급정보: 줄 종류마다 표 하나
        var grp = {}; x.lh.forEach(function (r) { (grp[r[0]] = grp[r[0]] || []).push(r); });
        Object.keys(grp).forEach(function (g) {
          var R = grp[g];
          hold.appendChild(el('b', null, ({ '필지': '공급 필지', '지역': '모집 지역', '호': '공급 주택(호)', '상가': '공급 상가(호)' }[g] || '공급 주택형') + '(LH)'));
          if (g === '필지') hold.appendChild(mini(['소재지', '지번', '용도', '면적(㎡)', '가격'], R.map(function (r) { return [r[1], r[2], r[3], nv(r[4], 1), r[5] ? won(r[5]) + (r[6] ? '(' + r[6] + ')' : '') : '']; }), 3));
          else if (g === '지역') hold.appendChild(mini(['지역·주택', '주택형', '공급 호수', '모집 인원'], R.map(function (r) { return [r[1], r[2], nv(r[3]), nv(r[4])]; }), 2));
          else if (g === '호') hold.appendChild(mini(['주소', '주택', '층·호', '전용면적(㎡)'], R.map(function (r) { return [r[4], r[1], r[2], nv(r[3], 2)]; }), 3));
          else if (g === '상가') hold.appendChild(mini(['단지', '층·호', '전용면적(㎡)', '계약·분양면적(㎡)', '예정가격', '임대보증금', '월임대료', '용도'], R.map(function (r) { return [r[1], r[2], nv(r[3], 2), nv(r[4], 2), r[5] ? won(r[5]) : '', r[6] ? won(r[6]) : '', r[7] ? won(r[7]) : '', r[8]]; }), 2));
          else hold.appendChild(mini(['단지', '주택형', '전용면적(㎡)', '공급면적(㎡)', '세대수', '금회 공급', '평균분양가', '임대보증금', '월임대료'], R.map(function (r) { return [r[1], r[2], nv(r[3], 2), nv(r[4], 2), nv(r[5]), nv(r[6]), r[7] ? won(r[7]) : '', typeof r[8] === 'number' ? won(r[8]) : r[8] || '', typeof r[9] === 'number' ? won(r[9]) : r[9] || '']; }), 2));
        });
      }
      if (x.cmp && x.cmp.length) {
        hold.appendChild(el('b', null, '청약 경쟁률(청약홈 공개값)'));
        hold.appendChild(mini(['주택형', '구분', '공급 세대', '접수 건수', '경쟁률'], x.cmp.map(function (r) { return [r[0], r[1], nv(r[2]), nv(r[3]), r[4]]; }), 2));
      }
      if (x.score && x.score.length) {
        hold.appendChild(el('b', null, '당첨 가점(청약홈 공개값)'));
        hold.appendChild(mini(['주택형', '거주 지역', '최저', '최고', '평균'], x.score.map(function (r) { return [r[0], r[1], nv(r[2]), nv(r[3]), nv(r[4], 2)]; }), 2));
      }
      if (x.sched && x.sched.length && it.src === 'lh') {
        hold.appendChild(el('b', null, '공급 일정(LH)'));
        hold.appendChild(mini(['구분', '접수 시작', '접수 끝', '발표', '계약 시작', '계약 끝'], x.sched.map(function (r) { return [r[0] || '–', r[1], r[2], r[3], r[4], r[5]]; }), 9));
      }
      if (x.files && x.files.length) { var fa = el('p'); x.files.slice(0, 3).forEach(function (f, i) { if (i) fa.appendChild(document.createTextNode(' · ')); var a = el('a', null, f[0] + ' ↗'); a.href = f[1]; a.target = '_blank'; a.rel = 'noopener'; fa.appendChild(a); }); hold.appendChild(fa); }
    });
    var ob = el('a', 'btn rt-oblink', (it.src === 'ch' ? '청약홈' : 'LH청약플러스') + '에서 원문 공고 보기 ↗'); ob.href = it.url; ob.target = '_blank'; ob.rel = 'noopener'; td.appendChild(ob);
    if (it.lh && it.lh.url) { var o2 = el('a', 'btn rt-oblink', 'LH청약플러스 공고 ↗'); o2.href = it.lh.url; o2.target = '_blank'; o2.rel = 'noopener'; o2.style.marginLeft = '8px'; td.appendChild(o2); }
  }

  function listCard(cards, all) {
    var list = pick(all), t = today();
    var c = K.card(cards, '진행 중인 분양·임대 공고', '', true);
    var area = st.sgg ? sdName(st.sgg.slice(0, 2)) + (st.sgg === '36110' ? '' : ' ' + sgName(st.sgg)) : st.sd ? sdName(st.sd) : '전국';
    var by = {}; list.forEach(function (it) { by[it.kind] = (by[it.kind] || 0) + 1; });
    var nOpen = list.filter(function (it) { return isOpen(it.st2); }).length;
    c.querySelector('.card-top').after(el('p', 'sub', area + (st.kind ? ' ' + st.kind : '') + ' 공고 ' + K.fmt(list.length) + '건' + (list.length ? '(' + KINDS.filter(function (k) { return by[k]; }).map(function (k) { return k + ' ' + K.fmt(by[k]); }).join(' · ') + ') · 접수 중·예정 ' + K.fmt(nOpen) + '건, 당첨 발표·계약 단계 ' + K.fmt(list.length - nOpen) + '건' : '') + ' · 마감 가까운 순. 줄을 누르면 주택형·공급 표와 일정, 원문 공고 연결이 열립니다.'));
    var body = el('div', 'ec-body'); c.appendChild(body);
    var bar = el('div', 'rt-ctl'), inp = el('input', 'rt-q'); inp.type = 'search'; inp.placeholder = '공고·단지명·지역으로 찾기'; inp.setAttribute('aria-label', '공고 찾기'); inp.value = st.q; inp.autocomplete = 'off';
    var cnt = el('span', 'rt-cnt'); bar.appendChild(inp); bar.appendChild(cnt); body.appendChild(bar);
    var H = ['마감', '구분', '공고·단지명', '위치', '공급·면적', '가격', '일정', '원문'];
    var numC = [0, 0, 0, 0, 0, 0, 0, 0];
    var wrap = el('div', 'mini-wrap rt-tbl bn-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    H.forEach(function (h, i) { var e = el('th', numC[i] ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); tb.appendChild(bd); wrap.appendChild(tb); body.appendChild(wrap);
    var more = el('button', 'rt-more', '더 보기'); more.type = 'button'; body.appendChild(more);
    var shown = st.more, rep = [];
    function fl() { var q = st.q.replace(/\s+/g, ''); return !q ? list : list.filter(function (it) { return [it.name, it.type, it.kind, where(it), (it.locs || []).map(function (x) { return x.addr || x.nm || ''; }).join(' ')].join(' ').replace(/\s+/g, '').indexOf(q) >= 0; }); }
    function fill() {
      var lst = fl(); bd.textContent = ''; rep = [];
      lst.slice(0, shown).forEach(function (it) {
        var d = it.dt || {}, rr = el('tr', 'rt-row');
        var c0 = el('td'); c0.appendChild(el('b', 'bn-dd', when(it, t))); rr.appendChild(c0);
        var c1 = el('td'); c1.appendChild(el('em', 'bnt k-' + KINDS.indexOf(it.kind), it.kind)); c1.appendChild(document.createTextNode(' ' + it.type)); rr.appendChild(c1);
        rr.appendChild(el('td', 'bn-nm', it.name));
        rr.appendChild(el('td', 'bn-w', where(it)));
        rr.appendChild(el('td', 'bn-w', [it.hh ? K.fmt(it.hh) + (it.kind === '토지' || it.kind === '상가' ? '' : '세대') : it.lots ? K.fmt(it.lots) + '필지' : '', ar(it.ar)].filter(Boolean).join(' · ')));
        rr.appendChild(el('td', 'bn-w', price(it)));
        rr.appendChild(el('td', 'bn-w', ['접수 ' + (d.re === '9999-12-31' ? '상시' : rng2(d.rs, d.re) || '–'), d.wn ? '발표 ' + md(d.wn) : '', d.cs || d.ce ? '계약 ' + rng2(d.cs, d.ce) : ''].filter(Boolean).join(' · ')));
        var lc = el('td'), la = el('a', 'rt-ob', (it.src === 'ch' ? '청약홈' : 'LH') + ' ↗'); la.href = it.url; la.target = '_blank'; la.rel = 'noopener'; la.title = '원문 공고 보기(새 창)'; la.addEventListener('click', function (e) { e.stopPropagation(); }); lc.appendChild(la); rr.appendChild(lc);
        rr.tabIndex = 0; rr.setAttribute('aria-expanded', 'false');
        var tog = function () {
          var nx = rr.nextSibling; if (nx && nx.className === 'rt-sub') { nx.remove(); rr.setAttribute('aria-expanded', 'false'); return; }
          var sr = el('tr', 'rt-sub'), td = el('td'); td.colSpan = H.length; detail(td, it); sr.appendChild(td); bd.insertBefore(sr, rr.nextSibling); rr.setAttribute('aria-expanded', 'true');
        };
        rr.addEventListener('click', tog); rr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(); } });
        bd.appendChild(rr);
        rep.push([when(it, t), it.kind + ' ' + it.type, it.name, where(it), it.hh ? K.fmt(it.hh) : '', price(it), d.re === '9999-12-31' ? '상시' : [dot(d.rs), dot(d.re)].filter(Boolean).join('~')]);
      });
      if (!lst.length) { var e = el('tr'), td = el('td', null, st.q ? '찾는 공고가 없습니다.' : '지금 이 조건에 진행 중인 공고가 없습니다.'); td.colSpan = H.length; e.appendChild(td); bd.appendChild(e); }
      cnt.textContent = (st.q ? '찾은 공고 ' : '전체 ') + K.fmt(lst.length) + '건' + (lst.length > shown ? ' 가운데 ' + K.fmt(shown) + '건 표시' : '');
      more.hidden = lst.length <= shown;
    }
    more.addEventListener('click', function () { shown += 60; st.more = shown; fill(); });
    var tmr = null; inp.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { st.q = inp.value; fill(); }, 150); });
    fill();
    var dl = el('div', 'rt-dl'); c.appendChild(dl);
    K.csvBtn(dl, '공고 목록 CSV', area + '_분양임대공고_' + built().slice(0, 10), HEAD, function () { return csvRows(fl()); });
    var src = el('p', 'src', '자료: ' + SRC + ' · 매일 06시 40분 갱신 · 기준 ' + built() + ' · 접수 마감일이 지났고 계약 기간도 끝난 공고(계약 일정이 없으면 접수 마감일)는 빠집니다 · 신청 전 원문 공고 확인 필요');
    c.appendChild(src); c._rep = { src: SRC, note: '' };
    return { c: c, area: area, list: list, rep: function () { return rep.slice(0, 60); } };
  }

  function draw(body) {
    var all = live(), t = today();
    var sds = {}; all.forEach(function (it) { var s = {}; if (it.sd) s[it.sd] = 1; (it.locs || []).forEach(function (x) { if (x.sgg) s[x.sgg.slice(0, 2)] = 1; }); Object.keys(s).forEach(function (k) { sds[k] = (sds[k] || 0) + 1; }); });
    if (st.sd && !sds[st.sd]) { st.sd = ''; st.sgg = ''; }
    var sel = el('div', 'ec-bar-top rt-bar-top');
    var lab = el('label', 'rt-pick'); lab.appendChild(el('span', 'ec-bar-l', '시도'));
    var s1 = el('select', 'ec-sel'); s1.setAttribute('aria-label', '시도 고르기');
    var o0 = el('option', null, '전국 (' + K.fmt(all.length) + '건)'); o0.value = ''; s1.appendChild(o0);
    SD_ORDER.concat(Object.keys(sds).filter(function (k) { return SD_ORDER.indexOf(k) < 0; })).forEach(function (k) { if (!sds[k]) return; var o = el('option', null, sdName(k) + ' (' + K.fmt(sds[k]) + '건)'); o.value = k; if (k === st.sd) o.selected = true; s1.appendChild(o); });
    s1.addEventListener('change', function () { var v = s1.value, f = function () { st.sd = v; st.sgg = ''; st.q = ''; if (Q && st.sd) Q.reg.set(Q.code(sdName(st.sd)) || sdName(st.sd)); K.redraw(); }; if (Q && Q.later) Q.later(s1, f, true); else f(); }); // 고른 시도는 「조회」를 누를 때 반영
    lab.appendChild(s1); sel.appendChild(lab);
    if (st.sd) {
      var sgs = {}; all.forEach(function (it) { if (!inSd(it, st.sd)) return; var s = {}; (it.locs || []).forEach(function (x) { if (x.sgg && x.sgg.slice(0, 2) === st.sd) s[x.sgg] = 1; }); Object.keys(s).forEach(function (k) { sgs[k] = (sgs[k] || 0) + 1; }); });
      if (st.sgg && !sgs[st.sgg]) st.sgg = '';
      var lab2 = el('label', 'rt-pick'); lab2.appendChild(el('span', 'ec-bar-l', '시군구'));
      var s2 = el('select', 'ec-sel'); s2.setAttribute('aria-label', '시군구 고르기');
      var p0 = el('option', null, '전체'); p0.value = ''; s2.appendChild(p0);
      Object.keys(sgs).sort(function (a, b) { return sgName(a) < sgName(b) ? -1 : 1; }).forEach(function (k) { var o = el('option', null, (k === '36110' ? '세종특별자치시' : sgName(k)) + ' (' + K.fmt(sgs[k]) + '건)'); o.value = k; if (k === st.sgg) o.selected = true; s2.appendChild(o); });
      s2.addEventListener('change', function () { var v = s2.value, f = function () { st.sgg = v; st.q = ''; K.redraw(); }; if (Q && Q.later) Q.later(s2, f, true); else f(); });
      lab2.appendChild(s2); sel.appendChild(lab2);
    }
    K.chips(sel, [['', '전체']].concat(KINDS.map(function (k) { return [k, k]; })), st.kind, function (v) { st.kind = v; K.redraw(); }, '구분');
    K.chips(sel, STAGES, st.stage, function (v) { st.stage = v; K.redraw(); }, '단계');
    var mapA = el('a', 'rt-map', '지도에서 보기'); mapA.href = 'land/' + (st.sgg ? '#apt/' + st.sgg : st.sd ? '#apt/' + st.sd : ''); mapA.title = '부동산 지도의 「분양·임대」 표시로 공고 위치를 봅니다'; sel.appendChild(mapA);
    if (Q && Q.path) { // 지역 경로 줄(assets/site.js GBQ.path): 공고 자료의 시도 코드(법정동 앞 두 자리) ↔ 사이트 시도 코드
      var toC = function (k) { return Q.code(sdName(k)) || (k === '36' ? '29' : ''); }, ofC = function (c) { var f = Object.keys(sds).filter(function (k) { return toC(k) === c; })[0]; return f || ''; };
      var sgOf = function (k) { var g = {}; all.forEach(function (it) { if (!inSd(it, k)) return; (it.locs || []).forEach(function (x) { if (x.sgg && x.sgg.slice(0, 2) === k) g[x.sgg] = 1; }); }); return Object.keys(g).sort(function (a, b) { return sgName(a) < sgName(b) ? -1 : 1; }); };
      Q.path(body, { grpLink: false, at: st.sgg ? 'sg' : st.sd ? 'sd' : 'all', sd: st.sd ? toC(st.sd) : null, sg: st.sgg ? { code: st.sgg, name: st.sgg === '36110' ? '세종특별자치시' : sgName(st.sgg) } : null,
        has: { all: true, sd: true, sg: true }, sds: Object.keys(sds).map(toC).filter(Boolean),
        kids: function (c) { var k = ofC(c); return k ? sgOf(k).map(function (g) { return [g, g === '36110' ? '세종특별자치시' : sgName(g)]; }) : []; },
        go: function (lv, c) {
          if (lv === 'all') { st.sd = ''; st.sgg = ''; } else if (lv === 'sd') { st.sd = ofC(c); st.sgg = ''; if (st.sd) Q.reg.set(c); } else { st.sgg = c; }
          st.q = ''; var y = window.scrollY; K.redraw(); window.scrollTo(0, y);
        },
        depth: '공고마다 공급 위치(시군구) 기준 · 접수 예정부터 계약까지 진행 중인 공고' });
    }
    var cond = el('div', 'ec-cond rt-cond'); cond.appendChild(sel); body.appendChild(cond);
    if (Q) Q.bar(sel, { key: 'bunyang', before: mapA, apply: function () { var y = window.scrollY; K.redraw(); window.scrollTo(0, y); },
      describe: function () { return [st.sgg ? sdName(st.sgg.slice(0, 2)) + ' ' + sgName(st.sgg) : st.sd ? sdName(st.sd) : '전국', st.kind, st.stage ? STAGES.filter(function (x) { return x[0] === st.stage; })[0][1] : ''].filter(Boolean).join(' · '); } });
    var cov = el('p', 'rt-cov'); cov.appendChild(el('b', null, '분양·임대 공고'));
    var nCh = all.filter(function (it) { return it.src === 'ch'; }).length;
    cov.appendChild(document.createTextNode(' · 지금 진행 중인 공고 전국 ' + K.fmt(all.length) + '건(청약홈 ' + K.fmt(nCh) + ' · LH ' + K.fmt(all.length - nCh) + ') · 기준 ' + built() + ' · 매일 06시 40분 갱신 · 오늘(' + dot(t) + ') 기준으로 접수 마감·계약 종료가 지난 공고는 뺐습니다'));
    body.appendChild(cov);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    var L = listCard(cards, all);
    if (window.GBX && GBX.reportButton) GBX.reportButton(body, '이 화면을 보고서로 저장(한글, 공고 목록 포함)', function () {
      return GBX.pageReport({ title: L.area + ' 분양·임대 공고(' + built().slice(0, 10) + ' 기준)', sub: '한국부동산원 청약홈·한국토지주택공사 공고(공공데이터포털 오픈API)', root: cards,
        lead: [{ h: L.area + ' 진행 중인 공고', lines: [L.area + (st.kind ? ' ' + st.kind : '') + ' 공고 ' + K.fmt(L.list.length) + '건(' + dot(t) + ' 기준, 접수 마감·계약 종료 전)'], src: SRC }],
        tables: [{ h: '공고 목록(마감 가까운 순, 앞 60건)', head: ['마감', '구분', '공고·단지명', '위치', '공급 세대', '가격', '접수'], widths: [10, 12, 24, 16, 8, 18, 12], rows: L.rep(), src: SRC }],
        notes: ['단계와 남은 날은 보고서를 만든 날(한국 시각) 기준입니다.', '청약 자격·공급 조건은 원문 공고(청약홈·LH청약플러스)에서 확인해야 합니다.'] });
    });
  }
  function regIn() { // 주소의 r=(시도 이름·코드)·s=(시군구 코드), 없으면 마지막으로 고른 시도
    var hq = Q ? Q.hq(K.raw || '') : {}, codeOf = function (nm) { nm = String(nm || ''); if (/^\d{2}$/.test(nm) && B.sdn && B.sdn[nm]) return nm; var f = Q ? Q.full(nm) : nm; var hit = ''; Object.keys(B.sdn || {}).forEach(function (k) { if (B.sdn[k] === nm || B.sdn[k] === f) hit = k; }); return hit; };
    if (hq.s && /^\d{5}$/.test(hq.s)) { st.sgg = hq.s; st.sd = hq.s.slice(0, 2); }
    else if (hq.r) { var c = codeOf(hq.r); if (c && c !== st.sd) { st.sd = c; st.sgg = ''; } }
    else if (!st.init && Q) { var g = Q.reg.get(); if (g && g !== '00') { var c2 = codeOf(g); if (c2) st.sd = c2; } }
    st.init = 1;
    if (Q) Q.hset('realty/bunyang', { r: st.sd ? (Q.code(sdName(st.sd)) || sdName(st.sd)) : '', s: st.sgg });
  }
  function pendingBox(body) {
    var b = el('section', 'ec-hero rt-pend'), t = el('div', 'ec-hero-t');
    t.appendChild(el('h3', null, '분양·임대 공고 자료를 준비하고 있습니다'));
    t.appendChild(el('p', null, '한국부동산원 청약홈 분양정보·경쟁률과 한국토지주택공사 분양·임대 공고(공공데이터포털 오픈API)를 매일 아침 받아 정리합니다. 준비되면 이 자리에 지금 진행 중인 공고 목록이 나타나고, 줄마다 원문 공고로 연결됩니다.'));
    b.appendChild(t); body.appendChild(b);
  }
  function show(body, kit) {
    K = kit;
    var root = document.getElementById('realty-root');
    if (root) root.setAttribute('data-bunyang', '1');
    if (B) { regIn(); draw(body); return; }
    body.appendChild(el('p', 'note', '분양·임대 공고를 불러오는 중입니다.'));
    load().then(function () { body.textContent = ''; regIn(); draw(body); }, function () { body.textContent = ''; pendingBox(body); });
  }
  window.GBB = { show: show };
  // realty.js 가 먼저 이 탭을 열었으면 다시 그린다
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h.indexOf('realty/bunyang') === 0 && window.GBT) window.GBT.show(h.slice(7));
})();
