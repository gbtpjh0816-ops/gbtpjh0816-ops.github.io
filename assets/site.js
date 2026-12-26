/* 박종혁의 지역산업·공간정보 스마트 분석 — 화면 전환, 그래프, 계산기 */
(function () {
  'use strict';

  var VIEWS = ['home', 'greeting', 'analysis', 'indicators', 'econ', 'realty', 'rmarket', 'sanhak', 'taxcalc', 'explorer', 'books', 'about', 'app', 'manual', 'guide', 'privacy', 'sources'];
  var SITE = '박종혁의 지역산업·공간정보 스마트 분석';
  var NS = 'http://www.w3.org/2000/svg';
  var DATA = null;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function fmt(n, d) { return Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function signed(n, d) { return (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n), d); }

  /* ───────── 화면 전환 ───────── */
  var shown = null;
  function current() {
    var h = '';
    try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
    if (!h || h === 'top') return { view: 'home' };
    var slash = h.indexOf('/');
    if (slash > 0 && VIEWS.indexOf(h.slice(0, slash)) >= 0) return { view: h.slice(0, slash), param: h.slice(slash + 1).split('/').filter(function (p) { return !/^v=/.test(p); }).join('/') }; // v=…(카드 보기 설정)는 화면이 아닌 GBQ 가 읽는다
    if (VIEWS.indexOf(h) >= 0) return { view: h };
    var el = document.getElementById(h);
    var v = el && el.closest ? el.closest('.view') : null;
    return v ? { view: v.getAttribute('data-view'), target: el } : { view: 'home' };
  }
  var lastParam = null;
  function route() {
    if (typeof GBQ !== 'undefined' && GBQ && GBQ.vparse) GBQ.vparse(); // 공유 링크의 카드 보기(v=…)는 화면이 주소를 고치기 전에 읽어 둔다
    var c = current();
    var changed = c.view !== shown;
    if (changed) {
      document.documentElement.setAttribute('data-view', c.view);
      $$('.view').forEach(function (v) {
        var on = v.getAttribute('data-view') === c.view;
        v.hidden = !on;
        v.classList.remove('enter');
        if (on) { void v.offsetWidth; v.classList.add('enter'); }
      });
      $$('.nav a, .nav button[data-fam], .tabbar a, .msheet a').forEach(function (a) {
        if (a.getAttribute('href') === '#' + c.view) {
          a.setAttribute('aria-current', 'page');
          var row = a.parentNode; // 휴대폰: 한 줄 메뉴에서 지금 화면 단추가 가려지지 않게 옆으로 민다
          if (row && row.classList && row.classList.contains('nav-row') && row.scrollWidth > row.clientWidth + 2) { var ra = a.getBoundingClientRect(), rr = row.getBoundingClientRect(); row.scrollLeft += (ra.left - rr.left) - (rr.width - ra.width) / 2; }
        } else a.removeAttribute('aria-current');
      });
      $$('[data-views]').forEach(function (b) { if (b.getAttribute('data-views').split(' ').indexOf(c.view) >= 0) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
      var link = $('.nav a[href="#' + c.view + '"]');
      var lb = link && link.querySelector('b');
      document.title = c.view === 'home' || !link ? SITE : (lb ? lb.textContent : link.textContent) + ' · ' + SITE;
      if (window.GB && GB.setPageMeta) { // 화면별 설명: 그 화면 머리 설명 → 메뉴 설명 → 사이트 설명(해시 화면은 검색엔진에 한 주소라 canonical 은 첫 화면)
        var vh = document.querySelector('#' + c.view + ' .sec-head p'), ls = link && link.querySelector('span');
        GB.setPageMeta({ title: document.title, description: (vh && vh.textContent) || (ls && ls.textContent && (lb ? lb.textContent + ': ' : '') + ls.textContent) || (document.querySelector('meta[name="description"]') || {}).content, canonicalPath: '/' });
      }
      shown = c.view;
    }
    var keepScroll = (c.view === 'analysis' || c.view === 'indicators' || c.view === 'econ' || c.view === 'realty' || c.view === 'rmarket' || c.view === 'sanhak' || c.view === 'taxcalc' || c.view === 'explorer') && !!c.param && !changed;
    if (c.target) {
      if (c.target.tagName === 'DETAILS') c.target.open = true;
      requestAnimationFrame(function () { c.target.scrollIntoView({ block: 'start' }); });
    } else if (!keepScroll) {
      window.scrollTo(0, 0);
    }
    var tabView = /^(econ|realty|rmarket|sanhak)$/.test(c.view);
    var seg0 = (c.param || '').split('/')[0], prevSeg0 = (lastParam || '').split('/')[0];
    if (keepScroll && tabView && seg0 !== prevSeg0) { // 세부 탭을 바꾸면 보던 아래쪽에 머물지 않고 탭 줄(새 화면의 시작)로 올린다
      requestAnimationFrame(function () {
        var tb = document.querySelector('#' + c.view + ' .ec-tabs');
        if (!tb) return;
        var hh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 0;
        var top = tb.getBoundingClientRect().top + window.scrollY - hh - 8;
        if (window.scrollY > top + 4) window.scrollTo(0, Math.max(0, top));
      });
    }
    lastParam = c.param || '';
    // 화면별 모듈은 그 화면을 열 때 불러온다(assets/gb-core.js GB.need). 불러오는 동안 같은 화면이면 그때 그린다
    (window.GB && GB.need ? GB.need(c.view) : Promise.resolve()).then(function () {
      var cc = current(); if (cc.view !== c.view || (cc.param || '') !== (c.param || '')) return;
      if (c.view === 'analysis' && window.GBX) window.GBX.show(c.param || '');
      if (c.view === 'indicators') { initCalcs(); if (window.GBI) window.GBI.show(c.param || ''); }
      if (c.view === 'econ' && window.GBE) window.GBE.show(c.param || '');
      if (c.view === 'realty' && window.GBT) window.GBT.show(c.param || '');
      if (c.view === 'sanhak' && window.GBS) window.GBS.show(c.param || '');
      if (c.view === 'rmarket' && window.GBM) window.GBM.show(c.param || '');
      if (c.view === 'taxcalc' && window.GBTX) window.GBTX.show(c.param || '');
      if (c.view === 'explorer' && window.GBEX) window.GBEX.show(c.param || '');
    });
    if (c.view === 'sources') fillSources();
    freshNote(c.view);
  }
  window.addEventListener('hashchange', route);
  /* 자료 갱신 자동 점검(scripts/check_freshness.py → data/check/freshness.json): 이 메뉴가 쓰는 자동 갱신이 늦어지면 맨 위에 안내 */
  var FRESH = null, freshP = null;
  function freshNote(view) {
    if (!freshP) freshP = fetch('data/check/freshness.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { FRESH = d; return d; }, function () { return null; });
    freshP.then(function (d) {
      var v = document.querySelector('.view[data-view="' + view + '"]'); if (!v) return;
      var old = v.querySelector(':scope > .fresh-warn'); if (old) old.remove();
      if (!d || !d.items) return;
      var late = d.items.filter(function (x) { return x.stale && (x.menus || []).indexOf(view) >= 0; });
      if (!late.length) return;
      var p = el('p', 'fresh-warn'); p.setAttribute('role', 'status');
      var day = function (t) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t || ''); return m ? +m[1] + '년 ' + (+m[2]) + '월 ' + (+m[3]) + '일' : '알 수 없음'; };
      p.textContent = late.map(function (x) { return '「' + x.name + '」 자동 갱신이 늦어지고 있습니다(마지막으로 받은 날 ' + day(x.ok_at || x.data_at) + ')'; }).join(' · ') + '. 화면의 숫자는 그때 받은 자료이며, 관리자에게 알림이 갔습니다.';
      v.insertBefore(p, v.firstChild);
    });
  }
  /* 큰 숫자 칸 맞춤: 종사자·사업체처럼 자릿수가 많은 값이 좁은 칸(휴대폰·글자 크게)에서 넘치지 않게 글자를 칸에 맞춰 줄인다 */
  var FIT_SEL = '.stat .v, .kpi .v, .stat-v, .po-num, .j65-num';
  function fitNums(root) {
    $$(FIT_SEL, root || document).forEach(function (v) {
      if (!v.offsetParent) return;
      v.style.fontSize = '';
      var cs = getComputedStyle(v), size = parseFloat(cs.fontSize), min = Math.max(12, size * 0.55), guard = 0;
      var box = v.clientWidth || (v.parentNode && v.parentNode.clientWidth) || 0; if (!box) return;
      while (v.scrollWidth > v.clientWidth + 1 && size > min && guard++ < 20) { size = Math.max(min, size * 0.93); v.style.fontSize = size.toFixed(1) + 'px'; }
    });
  }
  window.gbFit = fitNums;
  (function () {
    var t = null, run = function () { clearTimeout(t); t = setTimeout(function () { fitNums(); }, 120); };
    var main = document.querySelector('main') || document.body;
    if (window.MutationObserver) new MutationObserver(run).observe(main, { childList: true, subtree: true });
    window.addEventListener('resize', run); window.addEventListener('gbthemechange', run); window.addEventListener('load', run);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
  })();
  /* 방문 수: 화면(주소의 # 뒤까지)마다 한 번 세고, 오늘·누적 방문자 수를 아래쪽에 보여 준다(개인정보 없음, GoatCounter) */
  (function () {
    var last = null, tries = 0;
    function count() {
      var gc = window.goatcounter; if (!gc || !gc.count) { if (tries++ < 20) setTimeout(count, 500); return; }
      var path = location.pathname + (location.hash || '');
      path = path.replace(/[?&].*$/, '').slice(0, 200); if (path === last) return; last = path;
      try { gc.count({ path: path, title: document.title }); } catch (e) { /* 집계만 안 될 뿐 */ }
    }
    window.addEventListener('hashchange', function () { setTimeout(count, 300); });
    window.addEventListener('load', function () { setTimeout(count, 300); });
    var box = document.querySelector('[data-visits]'); if (!box) return;
    var base = 'https://gbstatistics.goatcounter.com/counter/TOTAL.json';
    var d = new Date(Date.now() + 9 * 3600e3), today = d.toISOString().slice(0, 10); // 한국 날짜
    function num(u) { return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { return j.count_unique || j.count || '0'; }); }
    Promise.all([num(base + '?start=' + today), num(base)]).then(function (v) {
      box.querySelector('[data-v="today"]').textContent = v[0]; box.querySelector('[data-v="total"]').textContent = v[1]; box.hidden = false;
    }).catch(function () { /* 숫자를 못 받으면 칸을 숨긴 채로 둔다 */ });
  })();
  /* 내려받기 횟수: 어떤 자료를 몇 번 받았는지만 센다(누가 받았는지는 남기지 않음, GoatCounter 이벤트) */
  (function () {
    var SEL = 'button.csv, .png-btn, .raw-dl, #raw-all, .rx-rep, .ip-bar .btn, a[download]';
    function kind(b) {
      if (b.id === 'raw-all') return '원자료 전체(ZIP)';
      if (b.classList.contains('raw-xl')) return '원자료(정리된 엑셀)';
      if (b.classList.contains('raw-dl')) return '원자료(CSV)';
      if (b.classList.contains('csv')) return '표(CSV)';
      if (b.classList.contains('png-btn')) return '그림(PNG)';
      if (b.classList.contains('rx-rep')) return '화면 보고서(한글)';
      if (b.closest('.ip-bar')) { var t = b.textContent; return /hwpx|한글/.test(t) ? '스마트 분석 보고서(한글)' : /xlsx|엑셀/.test(t) ? '스마트 분석 보고서(엑셀)' : null; }
      if (b.tagName === 'A') { var u = b.getAttribute('href') || ''; if (/^(blob|data):/.test(u)) return null; return /\.pdf$/i.test(u) ? '사용 매뉴얼(PDF)' : '파일'; } // 저장용으로 잠깐 만든 링크는 이미 센 것
      return null;
    }
    function what(b) {
      if (b.classList.contains('raw-dl')) return (b.getAttribute('aria-label') || '').replace(/\s*(원자료 CSV( 원본)? 내려받기|정리된 엑셀\(설명·표·그래프\) 내려받기)$/, '');
      var c = b.closest('.chart-card, .card, section'), h = c && c.querySelector('h4, h3, h2');
      var t = (h ? h.textContent : '') || document.title;
      return t.replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest(SEL) : null; if (!b || b.disabled) return;
      var k = kind(b); if (!k) return;
      var gc = window.goatcounter; if (!gc || !gc.count) return;
      var w = what(b), page = (location.hash || '#home').slice(1).split('/')[0] || 'home';
      try { gc.count({ path: '내려받기/' + k + '/' + page + '/' + w, title: '내려받기 · ' + k + ' · ' + w, event: true }); } catch (err) { /* 집계만 안 될 뿐 */ }
    }, true);
  })();
  /* 펼침 메뉴·휴대폰 바로 가기의 하위 화면(예: 산업테마 › 성장엔진)도 지금 화면이면 표시 */
  function markSub() {
    var h = location.hash || '';
    $$('.nav-sub a:not([data-fam]), .ms-chips a').forEach(function (a) {
      var u = a.getAttribute('href') || '';
      var on = u.charAt(0) === '#' && (h === u || h.indexOf(u + '/') === 0);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange', markSub); markSub();
  /* 휴대폰: 화면 머리 설명이 길면 세 줄만 보이고 '설명 펼치기'로 연다(세부 탭마다 같은 설명이 길게 반복돼 내용이 아래로 밀리던 것) */
  (function () {
    $$('.view .sec-head > p').forEach(function (p) {
      if ((p.textContent || '').length < 90) return;
      p.classList.add('sec-clamp');
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'sec-more'; b.textContent = '설명 펼치기'; b.setAttribute('aria-expanded', 'false');
      b.addEventListener('click', function () { var o = p.classList.toggle('open'); b.textContent = o ? '설명 접기' : '설명 펼치기'; b.setAttribute('aria-expanded', o ? 'true' : 'false'); });
      p.parentNode.insertBefore(b, p.nextSibling);
    });
  })();
  /* 머리글 높이(메뉴 줄 수에 따라 바뀜)를 고정 요소 위치에 반영 */
  (function () {
    var head = document.querySelector('.site-head');
    if (!head) return;
    function setH() { // 머리글이 붙어 있지 않으면(휴대폰 가로처럼 낮은 화면) 0: 고정 요소·이동 위치가 빈 자리만큼 밀리지 않게
      var pos = getComputedStyle(head).position;
      document.documentElement.style.setProperty('--head-h', (pos === 'sticky' || pos === 'fixed' ? Math.round(head.getBoundingClientRect().height) : 0) + 'px');
    }
    setH();
    if (window.ResizeObserver) new ResizeObserver(setH).observe(head);
    window.addEventListener('resize', setH);
  })();
  /* 글자 배율: 카카오톡 등 앱 안 브라우저나 휴대폰 설정에서 글자를 키우면 메뉴 글자가 겹치므로, 키운 배율을 재서(--tz) 메뉴 글자만 원래 크기로 맞춘다.
     같은 글자를 화면(배율 적용)과 캔버스(배율 미적용)에서 잰 너비의 비율이 배율이다 */
  (function () {
    function measure() {
      try {
        var t = '가나다라마바사아자차', sp = document.createElement('span');
        sp.textContent = t; sp.setAttribute('aria-hidden', 'true');
        sp.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font:400 100px/1 sans-serif;letter-spacing:0';
        document.body.appendChild(sp);
        var w = sp.getBoundingClientRect().width; sp.remove();
        var cx = document.createElement('canvas').getContext('2d'); cx.font = '400 100px sans-serif';
        var w0 = cx.measureText(t).width, tz = w0 ? w / w0 : 1;
        if (!(tz > 0.7 && tz < 3)) tz = 1;
        tz = Math.max(1, Math.min(1.7, tz));
        if (tz > 1.06) document.documentElement.style.setProperty('--tz', tz.toFixed(3));
        else document.documentElement.style.removeProperty('--tz');
      } catch (e) { /* 재지 못하면 그대로 둔다 */ }
    }
    measure();
    window.addEventListener('resize', function () { clearTimeout(measure._t); measure._t = setTimeout(measure, 300); });
  })();
  /* 휴대폰 전체 메뉴 판: 오른쪽 위 네모 단추나 아래 '전체 메뉴' 탭으로 열고, 메뉴를 고르거나 바깥·닫기·Esc로 닫는다 */
  (function () {
    var sheet = document.getElementById('msheet'); if (!sheet) return;
    var openers = $$('[data-msheet]'), last = null;
    function set(open) {
      sheet.hidden = !open;
      document.documentElement.classList.toggle('ms-open', open);
      openers.forEach(function (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
      if (open) { var x = $('.msheet-x', sheet); if (x) x.focus(); }
      else if (last) { try { last.focus({ preventScroll: true }); } catch (e) { last.focus(); } }
    }
    openers.forEach(function (b) { b.setAttribute('aria-expanded', 'false'); b.addEventListener('click', function () { last = b; set(sheet.hidden); }); });
    $$('[data-close]', sheet).forEach(function (b) { b.addEventListener('click', function () { set(false); }); });
    $$('a', sheet).forEach(function (a) { a.addEventListener('click', function () { last = null; set(false); }); });
    document.addEventListener('keydown', function (e) {
      if (sheet.hidden) return;
      if (e.key === 'Escape') { set(false); return; }
      if (e.key === 'Tab') { // 판 안에서만 이동
        var f = $$('a, button', sheet).filter(function (x) { return x.offsetParent !== null; }); if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    window.addEventListener('hashchange', function () { if (!sheet.hidden) { last = null; set(false); } });
    window.matchMedia('(min-width: 721px)').addEventListener('change', function (m) { if (m.matches && !sheet.hidden) set(false); });
  })();
  /* 보기 설정(화면 밝기·글자 크기): 머리글 단추로 여닫는 작은 판. 바꾸면 지금 화면을 같은 위치에서 다시 그린다 */
  (function () {
    var box = document.getElementById('disp'); if (!box) return;
    var btns = $$('[data-disp]'), last = null;
    var FS = ['m', 'l', 'xl'], FSN = ['보통', '크게', '아주 크게'];
    var rng = $('#disp-fs', box), outp = $('.disp-fsv', box), ticks = $$('.disp-ticks button', box), ths = $$('.disp-th button', box);
    function mark() {
      var th = window.gbTheme ? window.gbTheme.get() : 'auto', fs = window.gbFont ? window.gbFont.get() : 'm', i = Math.max(0, FS.indexOf(fs));
      ths.forEach(function (b) { var on = b.getAttribute('data-v') === th; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
      if (rng) { rng.value = i; rng.style.setProperty('--p', (i * 50) + '%'); rng.setAttribute('aria-valuetext', FSN[i]); }
      if (outp) outp.textContent = FSN[i];
      ticks.forEach(function (t, k) { t.setAttribute('aria-current', k === i ? 'true' : 'false'); });
    }
    function place(btn) {
      var r = btn.getBoundingClientRect(), w = Math.min(360, innerWidth - 24);
      box.style.width = w + 'px';
      box.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w)) + 'px';
      box.style.top = (r.bottom + 8) + 'px';
      box.style.maxHeight = Math.max(240, innerHeight - r.bottom - 20) + 'px'; box.style.overflowY = 'auto';
    }
    function set(open, btn) {
      box.hidden = !open;
      btns.forEach(function (b) { b.setAttribute('aria-expanded', open && b === btn ? 'true' : 'false'); });
      if (open) { last = btn; mark(); place(btn); var f = $('.disp-th button[aria-checked="true"]', box); if (f) f.focus(); }
    }
    btns.forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); set(box.hidden || last !== b, b); }); });
    // 화면 밝기: 누른 카드 자리에서 새 색이 원으로 퍼진다(지원 브라우저). 움직임 줄이기 설정이면 바로 바꾼다
    function theme(v, from) {
      if (!window.gbTheme || window.gbTheme.get() === v) { mark(); return; }
      var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, root = document.documentElement;
      if (document.startViewTransition && !calm && from) {
        var r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        var R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
        var tr = document.startViewTransition(function () { window.gbTheme.set(v); mark(); });
        tr.ready.then(function () {
          root.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + R + 'px at ' + x + 'px ' + y + 'px)'] }, { duration: 560, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' });
        }).catch(function () { /* 효과만 생략 */ });
        return;
      }
      if (!calm) { root.classList.add('th-fade'); setTimeout(function () { root.classList.remove('th-fade'); }, 420); }
      window.gbTheme.set(v); mark();
    }
    ths.forEach(function (b, k) {
      b.addEventListener('click', function () { theme(b.getAttribute('data-v'), b); });
      b.addEventListener('keydown', function (e) { // 방향키로 옮겨 고르기(라디오 묶음)
        var d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (!d) return;
        e.preventDefault(); var n = ths[(k + d + ths.length) % ths.length]; n.focus(); theme(n.getAttribute('data-v'), n);
      });
    });
    function font(i) { i = Math.max(0, Math.min(2, i | 0)); if (window.gbFont && window.gbFont.get() !== FS[i]) window.gbFont.set(FS[i]); mark(); if (!box.hidden && last) place(last); }
    if (rng) { rng.addEventListener('input', function () { font(+rng.value); }); }
    ticks.forEach(function (t, k) { t.addEventListener('click', function () { font(k); if (rng) rng.focus(); }); });
    var x = $('.disp-x', box); if (x) x.addEventListener('click', function () { set(false); if (last) last.focus(); });
    document.addEventListener('click', function (e) { if (!box.hidden && !box.contains(e.target)) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) { set(false); if (last) last.focus(); } });
    window.addEventListener('resize', function () { if (!box.hidden && last) place(last); });
    window.addEventListener('hashchange', function () { if (!box.hidden) set(false); });
    // 색·글자 크기에 맞춰 그림(지도 이름표 색, 그래프 글자 배치)을 다시 그린다
    var t = null;
    window.addEventListener('gbthemechange', function () {
      clearTimeout(t);
      t = setTimeout(function () {
        var y = window.scrollY, c = current();
        if (c.view === 'analysis' && window.GBX) window.GBX.show(c.param || '');
        else if (c.view === 'indicators' && window.GBI) window.GBI.show(c.param || '');
        else if (c.view === 'econ' && window.GBE) window.GBE.show(c.param || '');
        else if (c.view === 'realty' && window.GBT) window.GBT.show(c.param || '');
        else if (c.view === 'sanhak' && window.GBS) window.GBS.show(c.param || '');
        else if (c.view === 'rmarket' && window.GBM) window.GBM.show(c.param || '');
        else if (c.view === 'explorer' && window.GBEX) window.GBEX.show(c.param || '');
        setTimeout(function () { window.scrollTo(0, y); }, 400);
      }, 60);
    });
  })();
  /* 지역통계 분석 펼침 메뉴: 단추를 누르면 열고 닫는다. 메뉴를 고르거나 바깥을 누르거나 Esc를 누르면 닫는다 */
  (function () {
    $$('.nav-grp').forEach(function (g) {
      var btn = $('.nav-grp-btn', g), sub = $('.nav-sub', g);
      if (!btn) return;
      function fit() { // 넓은 펼침 메뉴가 화면 밖으로 나가면 옆으로 민다(화살표는 단추 아래 그대로)
        if (!sub) return;
        sub.style.marginLeft = ''; sub.style.removeProperty('--sub-dx');
        var r = sub.getBoundingClientRect(); if (!r.width) return;
        var vw = document.documentElement.clientWidth, dx = r.left < 12 ? 12 - r.left : r.right > vw - 12 ? vw - 12 - r.right : 0;
        if (dx) { sub.style.marginLeft = dx + 'px'; sub.style.setProperty('--sub-dx', dx + 'px'); }
      }
      g.addEventListener('mouseenter', function () { requestAnimationFrame(fit); });
      g.addEventListener('focusin', function () { requestAnimationFrame(fit); });
      function set(open) { g.classList.toggle('open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); if (open) requestAnimationFrame(fit); }
      btn.addEventListener('click', function () { g.classList.remove('shut'); set(!g.classList.contains('open')); });
      $$('.nav-sub a', g).forEach(function (a) {
        a.addEventListener('click', function () { set(false); g.classList.add('shut'); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
      });
      g.addEventListener('mouseleave', function () { g.classList.remove('shut'); });
      document.addEventListener('click', function (e) { if (!g.contains(e.target)) set(false); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Escape' && g.classList.contains('open')) { set(false); btn.focus(); } });
      g.addEventListener('focusout', function (e) { if (!g.contains(e.relatedTarget)) set(false); });
    });
  })();

  /* ───────── 자료 불러오기 ───────── */
  function load() {
    fetch('data/gb-industry-2024.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { DATA = d; fillStats(); })
      .catch(function () {
        $$('[data-stats]').forEach(function (b) { b.textContent = '자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'; });
      });
  }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function fillStats() {
    var g = DATA.gb, n = DATA.nat;
    var tiles = [
      ['제조업 종사자', fmt(g.mfg), '명', '17개 시도 중 ' + g.rankMfg + '위'],
      ['제조업 비중', fmt(g.mfgShare, 1), '%', '전국 ' + fmt(n.mfgShare, 1) + '%'],
      ['제조업 입지계수', fmt(g.lq, 2), '', '17개 시도 중 ' + g.rankLQ + '위'],
      ['전국 제조업 종사자 중 비중', fmt(g.natShare, 1), '%', '경상북도가 차지하는 몫']
    ];
    $$('[data-stats]').forEach(function (box) {
      box.textContent = '';
      tiles.forEach(function (t) {
        var s = el('div', 'stat');
        s.appendChild(el('div', 'l', t[0]));
        var v = el('div', 'v', t[1]);
        if (t[2]) v.appendChild(el('small', null, t[2]));
        s.appendChild(v);
        s.appendChild(el('div', 'd', t[3]));
        box.appendChild(s);
      });
    });
  }
  /* ───────── 그래프 도구 ───────── */
  function S(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function T(parent, x, y, text, cls, anchor) {
    var t = S('text', { x: x, y: y, 'class': cls || '', 'text-anchor': anchor || 'start' }, parent);
    t.textContent = text;
    return t;
  }
  var mctx = document.createElement('canvas').getContext('2d');
  function tw(s, size, weight) {
    mctx.font = (weight || 400) + ' ' + (size || 12) + 'px "IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    return mctx.measureText(s).width;
  }
  // 그림(PNG)·한글 보고서로 옮길 때는 시스템 글꼴(맑은 고딕 등)로 그려져 글자가 더 넓을 수 있어, 두 글꼴 중 넓은 폭을 쓴다
  var EXPORT_FONT = "'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
  function twx(s, size, weight) {
    var a = tw(s, size, weight);
    mctx.font = (weight || 400) + ' ' + (size || 12) + 'px ' + EXPORT_FONT;
    return Math.max(a, mctx.measureText(s).width);
  }
  function hbar(x0, y, w, h, r) {
    if (w <= 0.5) return '';
    r = Math.min(r, w, h / 2);
    return 'M' + x0 + ',' + y + 'H' + (x0 + w - r) + 'Q' + (x0 + w) + ',' + y + ' ' + (x0 + w) + ',' + (y + r) +
      'V' + (y + h - r) + 'Q' + (x0 + w) + ',' + (y + h) + ' ' + (x0 + w - r) + ',' + (y + h) + 'H' + x0 + 'Z';
  }
  function tip(box) {
    var t = $('.tip', box);
    if (!t) { t = el('div', 'tip'); t.hidden = true; box.appendChild(t); }
    return t;
  }
  function showTip(box, info, x, y) {
    var t = tip(box);
    t.textContent = '';
    t.appendChild(el('b', null, info.title));
    info.rows.forEach(function (r) {
      var row = el('div', 'r');
      row.appendChild(el('span', null, r[0]));
      row.appendChild(el('span', null, r[1]));
      t.appendChild(row);
    });
    t.hidden = false;
    var bw = box.clientWidth, w = t.offsetWidth, h = t.offsetHeight;
    var left = x + 14; if (left + w > bw) left = Math.max(0, x - w - 14);
    var top = y - h - 10; if (top < 0) top = y + 16;
    t.style.left = left + 'px'; t.style.top = top + 'px';
  }
  function hideTip(box) { var t = $('.tip', box); if (t) t.hidden = true; }
  function bindTip(box, node, info, onEnter, onLeave) {
    function on(e) {
      var r = box.getBoundingClientRect(), x, y;
      if (e.type !== 'focus' && e.clientX != null) { x = e.clientX - r.left; y = e.clientY - r.top; }
      else { var nb = node.getBoundingClientRect(); x = nb.left - r.left + nb.width / 2; y = nb.top - r.top + 4; }
      if (onEnter) onEnter();
      showTip(box, typeof info === 'function' ? info() : info, x, y);
    }
    function off() { hideTip(box); if (onLeave) onLeave(); }
    node.addEventListener('pointermove', on);
    node.addEventListener('focus', on);
    node.addEventListener('pointerleave', off);
    node.addEventListener('blur', off);
  }
  function fresh(box) { $$('svg', box).forEach(function (s) { s.remove(); }); hideTip(box); }
  function niceTicks(max, count) {
    var raw = max / count, mag = Math.pow(10, Math.floor(Math.log10(raw))), step;
    var f = raw / mag; step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
    var out = []; for (var v = 0; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  }

  /* 가로 막대 */
  function barChart(box, items, o) {
    fresh(box);
    var W = box.clientWidth; if (!W) return;
    var need = Math.max.apply(null, items.map(function (i) { return twx(i.label, 12, i.strong ? 600 : 400); })) + 16;
    var narrow = need > W * 0.42 || W < 300;
    var labelW = narrow ? 0 : need;
    var valW = o.valW || Math.max(44, Math.max.apply(null, items.map(function (i) { return tw(o.valFmt(i.value), 12, 600); })) + 12);
    var rowH = narrow ? 40 : 26, bh = 14, top = o.ref != null ? 18 : 8, axisH = 22;
    var plotX = labelW, plotW = W - labelW - valW;
    var max = o.max;
    function x(v) { return plotX + v / max * plotW; }
    var H = top + items.length * rowH + axisH;
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': o.aria });
    var lastR = -1e9; // 눈금 글자가 좁은 화면에서 서로 붙으면 건너뛴다(선은 그대로)
    o.ticks.forEach(function (t) {
      S('line', { x1: x(t), x2: x(t), y1: top - 4, y2: H - axisH + 2, 'class': 'grid' }, svg);
      var lb = o.tickFmt(t), lw = tw(lb, 12);
      if (x(t) - lw / 2 < lastR + 8) return;
      T(svg, x(t), H - 6, lb, '', 'middle'); lastR = x(t) + lw / 2;
    });
    items.forEach(function (it, i) {
      var y0 = top + i * rowH;
      var g = S('g', { 'class': 'row', tabindex: 0, 'aria-label': it.aria }, svg);
      var by = narrow ? y0 + 18 : y0 + (rowH - bh) / 2;
      if (narrow) T(g, plotX, y0 + 12, it.label, it.strong ? 'strong' : 'ink');
      else T(g, labelW - 10, by + bh / 2 + 4, it.label, it.strong ? 'strong' : 'ink', 'end');
      S('path', { d: hbar(x(0), by, x(it.value) - x(0), bh, 4), 'class': 'bar ' + it.cls }, g);
      T(g, x(it.value) + 6, by + bh / 2 + 4, o.valFmt(it.value), it.strong ? 'strong' : '');
      S('rect', { x: 0, y: y0, width: W, height: rowH, 'class': 'hit' }, g);
      bindTip(box, g, it.tip);
      if (it.onClick) {
        g.classList.add('golink');
        g.setAttribute('role', 'button');
        g.addEventListener('click', it.onClick);
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); it.onClick(); } });
      }
    });
    if (o.ref != null) {
      S('line', { x1: x(o.ref), x2: x(o.ref), y1: top - 10, y2: H - axisH + 4, 'class': 'ref' }, svg);
      T(svg, x(o.ref) + 4, top - 8, o.refLabel, 'ink');
    }
    box.appendChild(svg);
  }

  /* 점 비교(경상북도와 전국) */
  function dotChart(box, items, o) {
    fresh(box);
    var W = box.clientWidth; if (!W) return;
    var narrow = W < 520;
    var labelW = narrow ? 0 : Math.min(Math.max.apply(null, items.map(function (i) { return twx(i.label); })) + 16, W * 0.38);
    var rowH = narrow ? 38 : 24, top = 8, axisH = 22, R = 16;
    var plotX = labelW + 6, plotW = W - plotX - R;
    function x(v) { return plotX + v / o.max * plotW; }
    var H = top + items.length * rowH + axisH;
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': o.aria });
    var lastR = -1e9;
    o.ticks.forEach(function (t) {
      S('line', { x1: x(t), x2: x(t), y1: top - 2, y2: H - axisH + 2, 'class': 'grid' }, svg);
      var lb = o.tickFmt(t), lw = tw(lb, 12);
      if (x(t) - lw / 2 < lastR + 8) return;
      T(svg, x(t), H - 6, lb, '', 'middle'); lastR = x(t) + lw / 2;
    });
    items.forEach(function (it, i) {
      var y0 = top + i * rowH, cy = narrow ? y0 + 26 : y0 + rowH / 2;
      var g = S('g', { 'class': 'row', tabindex: 0, 'aria-label': it.aria }, svg);
      if (narrow) T(g, plotX - 6, y0 + 12, it.label, 'ink'); else T(g, labelW - 8, cy + 4, it.label, 'ink', 'end');
      S('line', { x1: x(Math.min(it.a, it.b)), x2: x(Math.max(it.a, it.b)), y1: cy, y2: cy, 'class': 'grid' }, g);
      S('circle', { cx: x(it.b), cy: cy, r: 5, 'class': 'm-b ring' }, g);
      S('circle', { cx: x(it.a), cy: cy, r: 5, 'class': 'm-a ring' }, g);
      S('rect', { x: 0, y: y0, width: W, height: rowH, 'class': 'hit' }, g);
      bindTip(box, g, it.tip);
    });
    box.appendChild(svg);
  }

  /* 거품 산점도(업종 포트폴리오) */
  function bubbleChart(box, items, o) {
    o = o || {};
    fresh(box);
    var W = box.clientWidth; if (!W) return;
    var H = Math.max(320, Math.min(480, Math.round(W * 0.58)));
    var L = 46, R = 16, Tp = 14, B = 40;
    var xmax = Math.ceil(Math.max.apply(null, items.map(function (i) { return i.lq; })) * 2 + 0.4) / 2;
    var ym = Math.max.apply(null, items.map(function (i) { return Math.abs(i.diff); }));
    var ymax = Math.ceil(ym + 0.6);
    function X(v) { return L + v / xmax * (W - L - R); }
    function Y(v) { return Tp + (ymax - v) / (2 * ymax) * (H - Tp - B); }
    var smax = Math.max.apply(null, items.map(function (i) { return i.size; }));
    var rmax = W < 520 ? 18 : 26;
    function rad(s) { return 4 + (rmax - 4) * Math.sqrt(s / smax); }
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': o.aria || '업종의 입지계수와 성장 격차' });
    for (var t = 0; t <= xmax + 1e-9; t += 0.5) {
      S('line', { x1: X(t), x2: X(t), y1: Tp, y2: H - B, 'class': 'grid' }, svg);
      T(svg, X(t), H - B + 16, fmt(t, 1), '', 'middle');
    }
    var ystep = ymax <= 4 ? 1 : 2;
    for (var v = -ymax; v <= ymax + 1e-9; v += ystep) {
      S('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), 'class': 'grid' }, svg);
      T(svg, L - 6, Y(v) + 4, signed(v, 0), '', 'end');
    }
    T(svg, (L + W - R) / 2, H - 6, o.xLabel || '입지계수(전국 평균 = 1.0)', '', 'middle');
    var yl = T(svg, 12, (Tp + H - B) / 2, o.yLabel || '성장 격차(%p)', '', 'middle');
    yl.setAttribute('transform', 'rotate(-90 12 ' + ((Tp + H - B) / 2) + ')');
    S('line', { x1: X(1), x2: X(1), y1: Tp, y2: H - B, 'class': 'ref' }, svg);
    S('line', { x1: L, x2: W - R, y1: Y(0), y2: Y(0), 'class': 'ref' }, svg);
    T(svg, W - R - 4, Tp + 14, '선도', 'quad', 'end');
    T(svg, L + 6, Tp + 14, '성장유망', 'quad');
    T(svg, W - R - 4, H - B - 8, '성숙', 'quad', 'end');
    T(svg, L + 6, H - B - 8, '정체', 'quad');
    var order = items.slice().sort(function (a, b) { return b.size - a.size; });
    var placed = [];
    function hits(bx) { return placed.some(function (p) { return !(bx.x2 < p.x1 || bx.x1 > p.x2 || bx.y2 < p.y1 || bx.y1 > p.y2); }); }
    order.forEach(function (it) {
      var cx = X(it.lq), cy = Y(it.diff), r = rad(it.size);
      var g = S('g', { 'class': 'pt', tabindex: 0, 'aria-label': it.aria }, svg);
      S('circle', { cx: cx, cy: cy, r: r, 'class': 'bub m-b' }, g);
      S('circle', { cx: cx, cy: cy, r: Math.max(r + 6, 12), 'class': 'hit' }, g);
      bindTip(box, g, it.tip);
      if (it.onClick) { g.classList.add('golink'); g.setAttribute('role', 'button'); g.addEventListener('click', it.onClick); g.addEventListener('keydown', function (e) { if (e.key === 'Enter') it.onClick(); }); }
      placed.push({ x1: cx - r, x2: cx + r, y1: cy - r, y2: cy + r });
    });
    var labelled = 0;
    order.forEach(function (it) {
      if (labelled >= (W < 520 ? 5 : 8)) return;
      var cx = X(it.lq), cy = Y(it.diff), r = rad(it.size), w = tw(it.short) + 4;
      var cands = [[cx + r + 4, cy + 4, 'start'], [cx - r - 4, cy + 4, 'end'], [cx, cy - r - 7, 'middle'], [cx, cy + r + 15, 'middle'],
        [cx + r + 4, cy - 12, 'start'], [cx + r + 4, cy + 20, 'start'], [cx - r - 4, cy - 12, 'end'], [cx - r - 4, cy + 20, 'end']];
      for (var c = 0; c < cands.length; c++) {
        var p = cands[c], x1 = p[2] === 'start' ? p[0] : p[2] === 'end' ? p[0] - w : p[0] - w / 2;
        var bx = { x1: x1 - 2, x2: x1 + w + 2, y1: p[1] - 13, y2: p[1] + 5 };
        if (bx.x1 < L || bx.x2 > W - R || bx.y1 < Tp || bx.y2 > H - B) continue;
        if (hits(bx)) continue;
        T(svg, p[0], p[1], it.short, 'ink', p[2]);
        placed.push(bx); labelled++; break;
      }
    });
    box.appendChild(svg);
  }


  /* ───────── 자료 출처: 자동 갱신 현황 ───────── */
  var srcDone = false;
  function fillSources() {
    if (srcDone) return; srcDone = true;
    var NAMES = { 'DT_1K52F01': '전국사업체조사(시도·산업)', 'DT_1K52F01(분류목록)': '산업분류 목록(제11차)', 'DT_1FS1101': '광업·제조업조사(시군구)',
      'DT_118N_SAUPN78': '사업체노동실태현황(9개도, 2017~2023)', 'DT_118N_SAUPN75': '사업체노동실태현황(8개시, 2017~2023)',
      'DT_118N_SAUPM78': '사업체노동실태현황(9개도, 2024)', 'DT_118N_SAUPM75': '사업체노동실태현황(8개시, 2024)', 'DT_H10005': '경상북도 사업체조사(시군·소분류)' };
    fetch('data/region/index.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (ix) {
      var tb = $('#src-status tbody'); if (!tb) return; tb.textContent = '';
      Object.keys(ix.kosis_tables || {}).forEach(function (k) {
        var t = ix.kosis_tables[k], tr = el('tr');
        tr.appendChild(el('td', null, NAMES[k] || k));
        tr.appendChild(el('td', null, t.org || ''));
        tr.appendChild(el('td', null, t.last_change || '–'));
        tr.appendChild(el('td', null, t.rows != null ? fmt(t.rows) : '–'));
        tb.appendChild(tr);
      });
      var b = $('#src-built'); if (b && ix.built) b.textContent = '지역통계 화면 자료를 마지막으로 묶은 날: ' + ix.built.slice(0, 10) + '.';
    }).catch(function () { srcDone = false; });
    fillRaw();
  }
  /* ───────── 원자료 내려받기: 압축(.gz)을 브라우저에서 풀어 엑셀이 바로 여는 CSV(UTF-8, BOM)로 저장 ───────── */
  function mb(n) { return n >= 1000000 ? fmt(n / 1048576, 1) + 'MB' : fmt(Math.max(1, Math.round(n / 1024))) + 'KB'; }
  function saveFile(blob, name) {
    var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 3000);
  }
  function rawText(path) { // .gz는 풀어서, 아니면 그대로 글자로
    return fetch(path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      if (!/\.gz$/.test(path)) return r.text();
      if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축 풀기를 지원하지 않습니다');
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
    }).then(function (t) { return t.charCodeAt(0) === 0xFEFF ? t : '\uFEFF' + t; });
  }
  // 여러 조각(예: 부동산 실거래가 연도별 파일)을 한 CSV로: 머리글이 같으면 이어 붙이고, 다르면 첫 조각의 열 순서에 맞춰(없는 열은 덧붙여) 옮긴다
  function csvSplit(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (q) { if (ch === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out;
  }
  function csvJoin(a) { return a.map(function (c) { c = c == null ? '' : String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }
  function rawBlob(f) {
    if (!f.parts || f.parts.length < 2) return rawText(f.path).then(function (t) { return new Blob([t], { type: 'text/csv;charset=utf-8' }); });
    var head = null, cols = null, chunks = ['﻿', ''];
    return f.parts.reduce(function (p, path) {
      return p.then(function () { return rawText(path); }).then(function (t) {
        t = t.replace(/^﻿/, ''); var k = t.indexOf('\n'), h = (k < 0 ? t : t.slice(0, k)).replace(/\r$/, ''), body = k < 0 ? '' : t.slice(k + 1);
        if (head === null) { head = h; cols = csvSplit(h); }
        if (h === head) { if (body) chunks.push(body.charAt(body.length - 1) === '\n' ? body : body + '\n'); return; }
        var map = csvSplit(h).map(function (c) { var j = cols.indexOf(c); if (j < 0) { cols.push(c); j = cols.length - 1; } return j; }), out = [];
        body.split('\n').forEach(function (ln) { if (!ln) return; var v = csvSplit(ln.replace(/\r$/, '')), row = []; for (var i = 0; i < cols.length; i++) row.push(''); map.forEach(function (j, i) { row[j] = v[i]; }); out.push(csvJoin(row)); });
        if (out.length) chunks.push(out.join('\n') + '\n');
      });
    }, Promise.resolve()).then(function () {
      chunks[1] = csvJoin(cols) + '\n'; // 머리글(나중 조각에서 늘어난 열 포함). 앞 조각 줄의 빈 열은 끝에 있으므로 그대로 읽힌다
      return new Blob(chunks, { type: 'text/csv;charset=utf-8' });
    });
  }
  var JSZP = null;
  function jszip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (!JSZP) JSZP = new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = 'assets/vendor/jszip-3.10.1.min.js'; sc.onload = function () { res(window.JSZip); }; sc.onerror = function () { JSZP = null; rej(new Error('압축 도구를 불러오지 못했습니다')); }; document.head.appendChild(sc); });
    return JSZP;
  }
  var GBXP = null;
  function gbxlsx() { // 정리된 엑셀 만드는 도구(assets/xlsx.js): 처음 누를 때 한 번만 불러온다
    if (window.GBXLSX) return Promise.resolve(window.GBXLSX);
    if (!GBXP) GBXP = new Promise(function (res, rej) {
      var me = document.querySelector('script[src*="assets/site.js"]'), v = me && /[?&]v=([^&]+)/.exec(me.getAttribute('src'));
      var sc = document.createElement('script'); sc.src = 'assets/xlsx.js' + (v ? '?v=' + v[1] : '');
      sc.onload = function () { window.GBXLSX ? res(window.GBXLSX) : rej(new Error('엑셀 도구를 불러오지 못했습니다')); };
      sc.onerror = function () { GBXP = null; rej(new Error('엑셀 도구를 불러오지 못했습니다')); }; document.head.appendChild(sc);
    });
    return GBXP;
  }
  var rawDone = false;
  /* ───────── 자료 출처 스마트 검색: 주제·기관·지역 단위로 거르고 글자로 찾기 ───────── */
  var SF_COL = { '산업·사업체': 'var(--g-1)', '고용': 'var(--g-7)', '인구·지역': 'var(--g-2)', '입지·산업단지': 'var(--g-3)', '무역': 'var(--g-4)', '물가·금융·경기': 'var(--g-8)', '농림수산·식품': 'var(--g-6)', '산학연': 'var(--g-5)', '부동산': 'var(--g-5)', '생활 인프라': 'var(--g-3)', '기타': 'var(--muted)' };
  var SF_SYN = { '종사자': ['종사자', '고용', '일자리', '인력'], '일자리': ['종사자', '고용'], '인구': ['인구', '주민등록', '추계'], '출산': ['출생', '출산'], '고령': ['고령', '노인'], '수출': ['수출', '수입', '관세'], '공장': ['공장', '산업단지'], '물가': ['물가', '소비자물가', '생산자물가'], '금리': ['금리', '대출', '연체'], '대출': ['대출', '연체'], '농업': ['농가', '작물', '축', '과실', '채소', '논벼'], '수산': ['어업', '수산'], '식품': ['식품', '가공', '식료품'], '기업': ['사업체', '상장', '법인', '벤처'], '빈집': ['빈집', '미거주'] };
  function unitOf(f) { var t = f.scope + ' ' + f.stat; return /읍면동|행정동/.test(t) ? '읍면동' : /시군구|시\/군\/구|시군|시군별|시도\(시군구\)/.test(t) ? '시군구' : /시도|17개/.test(t) ? '시도' : '전국'; }
  function smartFind(m, guide) {
    var GD = (guide && guide.files) || {};
    var files = m.files.map(function (f) { var o = Object.assign({}, f), g = GD[f.path] || GD['name:' + f.name] || {}; o.grp = f.grp || '기타'; o.unit = unitOf(f); o.g = g; o.hay = (f.org + ' ' + f.stat + ' ' + f.scope + ' ' + f.period + ' ' + o.grp + ' ' + (f.sub || '') + ' ' + f.name + ' ' + (g.what || '') + ' ' + (g.use || '')).toLowerCase(); return o; });
    var sel = { grp: null, sub: null, org: null, unit: null, q: '' };
    var q = $('#sf-q'), list = $('#sf-list'), n = $('#sf-n');
    var orgName = function (o) { return o.replace(/\(.*\)$/, '').replace('국가통계포털', '국가통계포털'); };
    function count(key, val) { return files.filter(function (f) { return match(f, key, val); }).length; }
    function terms() { var t = sel.q.trim().toLowerCase().split(/\s+/).filter(Boolean); return t.map(function (w) { var syn = SF_SYN[w]; return syn ? syn.map(function (x) { return x.toLowerCase(); }).concat([w]) : [w]; }); }
    function match(f, skip, val) {
      var g = skip === 'grp' ? val : sel.grp, sb = skip === 'sub' ? val : skip === 'grp' ? null : sel.sub, o = skip === 'org' ? val : sel.org, u = skip === 'unit' ? val : sel.unit;
      if (g && f.grp !== g) return false;
      if (sb && f.sub !== sb) return false;
      if (o && orgName(f.org) !== o) return false;
      if (u && f.unit !== u) return false;
      return terms().every(function (alts) { return alts.some(function (w) { return f.hay.indexOf(w) >= 0; }); });
    }
    function chips(box, key, label, vals) {
      box.textContent = '';
      if (label) box.appendChild(el('span', 'sfind-l', label));
      [[null, '전체']].concat(vals.map(function (v) { return [v, v]; })).forEach(function (x) {
        var c = x[0] == null ? files.filter(function (f) { return match(f, key, null); }).length : count(key, x[0]);
        if (x[0] != null && !c && sel[key] !== x[0]) return;
        var b = el('button', 'sf-chip'); b.type = 'button'; b.setAttribute('aria-pressed', sel[key] === x[0] ? 'true' : 'false');
        if (key === 'grp' && x[0]) { var dot = el('i'); dot.style.background = SF_COL[x[0]] || 'var(--muted)'; b.appendChild(dot); }
        b.appendChild(document.createTextNode(x[1])); b.appendChild(el('small', null, String(c)));
        b.addEventListener('click', function () { sel[key] = sel[key] === x[0] ? null : x[0]; if (key === 'grp') sel.sub = null; draw(); });
        box.appendChild(b);
      });
    }
    function hl(parent, text) { // 찾는 말에 형광 표시
      var ws = terms().reduce(function (a, b) { return a.concat(b); }, []).filter(function (w) { return w.length >= 1; });
      if (!ws.length) { parent.appendChild(document.createTextNode(text)); return; }
      var re = new RegExp('(' + ws.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
      String(text).split(re).forEach(function (p, i) { if (!p) return; if (i % 2) parent.appendChild(el('mark', 'sf-hl', p)); else parent.appendChild(document.createTextNode(p)); });
    }
    function card(f) {
      var c = el('article', 'sf-card');
      var tg = el('span', 'sf-tag'), dot = el('i'); dot.style.background = SF_COL[f.grp] || 'var(--muted)'; tg.appendChild(dot); tg.appendChild(document.createTextNode(f.grp + (f.sub && f.sub !== '기타' ? ' › ' + f.sub : '') + ' · ' + f.unit + ' 단위')); c.appendChild(tg);
      var h = el('h4'); hl(h, f.stat); c.appendChild(h);
      var og = el('p', 'sf-org'); hl(og, f.org); c.appendChild(og);
      var mt = el('p', 'sf-meta'); hl(mt, f.scope); mt.appendChild(document.createTextNode(' · ')); var pb = el('b', null, f.period || '–'); mt.appendChild(pb); mt.appendChild(document.createTextNode(' · ' + fmt(f.rows) + '행')); c.appendChild(mt);
      if (f.g && f.g.what) { // 이 자료는: 무엇인지·무엇을 알 수 있는지, 알아둘 점은 접어서
        var ab = el('div', 'sf-about'), p1 = el('p');
        p1.appendChild(el('b', null, '이 자료는 ')); hl(p1, f.g.what); ab.appendChild(p1);
        if (f.g.use) { var p2 = el('p'); p2.appendChild(el('b', null, '쓰임 ')); hl(p2, f.g.use); ab.appendChild(p2); }
        if (f.g.note) { var nd = el('details', 'sf-note'); nd.appendChild(el('summary', null, '알아둘 점')); nd.appendChild(el('p', null, f.g.note)); ab.appendChild(nd); }
        c.appendChild(ab);
      }
      if (f.lic) c.appendChild(el('p', 'sf-lic', '이용 조건: ' + f.lic));
      var act = el('div', 'sf-act');
      if (f.links && f.links.length) { // 큰 원자료(부동산 실거래가 전국): GitHub Release 자산을 연도별로 바로 받는다
        var rl = el('a', 'btn primary raw-dl'); rl.href = f.release; rl.target = '_blank'; rl.rel = 'noopener';
        rl.innerHTML = '<svg aria-hidden="true"><use href="#i-dl"/></svg>'; rl.appendChild(document.createTextNode('연도별 CSV(압축) · 모두 ' + mb(f.bytes))); act.appendChild(rl);
        var ld = el('details', 'sf-years'), lsm = el('summary', null, '연도별로 받기(' + f.links.length + '개, 압축 파일)'), lg = el('div', 'sf-years-g');
        ld.appendChild(lsm);
        f.links.forEach(function (x) { var a = el('a', 'sf-y', x[0]); a.href = x[1]; a.setAttribute('download', ''); a.title = x[0] + ' · ' + mb(x[2]); lg.appendChild(a); });
        ld.appendChild(lg);
        if (f.url) { var u1 = el('a'); u1.href = f.url; u1.target = '_blank'; u1.rel = 'noopener'; u1.innerHTML = '<svg aria-hidden="true"><use href="#i-ext"/></svg>'; u1.appendChild(document.createTextNode('원 사이트')); act.appendChild(u1); }
        if (f.page && f.page_name) { var u2 = el('a'); u2.href = f.page; u2.appendChild(document.createTextNode(f.page_name + ' 화면 →')); act.appendChild(u2); }
        c.appendChild(act); c.appendChild(ld);
        return c;
      }
      var xb = el('button', 'btn primary raw-dl raw-xl'); xb.type = 'button'; xb.setAttribute('aria-label', f.stat + ' 정리된 엑셀(설명·표·그래프) 내려받기');
      xb.title = '원자료 값을 그대로 옮겨 설명·표·그래프로 정리한 엑셀(.xlsx)을 이 기기에서 만들어 받습니다';
      xb.innerHTML = '<svg aria-hidden="true"><use href="#i-chart"/></svg>'; xb.appendChild(document.createTextNode('정리된 엑셀'));
      var xmsg = null;
      xb.addEventListener('click', function () {
        var t0 = xb.lastChild.nodeValue; xb.disabled = true; xb.setAttribute('aria-busy', 'true'); xb.lastChild.nodeValue = '엑셀 만드는 중…';
        if (xmsg) { xmsg.remove(); xmsg = null; }
        var done = function () { xb.lastChild.nodeValue = t0; xb.disabled = false; xb.removeAttribute('aria-busy'); };
        gbxlsx().then(function (GX) {
          return GX.build(f, f.g || {}, { progress: function (t) { if (t) xb.lastChild.nodeValue = t; } });
        }).then(function (blob) { saveFile(blob, f.name + '_정리.xlsx'); done(); },
          function (e) { done(); console.warn(e); xmsg = el('p', 'sf-err', '정리된 엑셀을 만들지 못했습니다' + (e && e.message ? '(' + e.message + ')' : '') + '. 「CSV 원본」으로 받아 주세요.'); act.parentNode.insertBefore(xmsg, act.nextSibling); });
      });
      act.appendChild(xb);
      var bt = el('button', 'btn ghost raw-dl raw-csv'); bt.type = 'button'; bt.setAttribute('aria-label', f.stat + ' 원자료 CSV 원본 내려받기');
      bt.title = '기관이 공개한 값 그대로의 원본(CSV, 한 줄에 값 하나인 꼴 포함)';
      bt.innerHTML = '<svg aria-hidden="true"><use href="#i-dl"/></svg>'; bt.appendChild(document.createTextNode('CSV 원본 · ' + mb(f.bytes)));
      bt.addEventListener('click', function () {
        var t0 = bt.lastChild.nodeValue; bt.disabled = true; bt.lastChild.nodeValue = '받는 중…';
        rawBlob(f).then(function (b) { saveFile(b, f.name + '.csv'); bt.lastChild.nodeValue = t0; bt.disabled = false; },
          function (e) { bt.lastChild.nodeValue = t0; bt.disabled = false; var a = el('a', null, '압축 파일로 받기'); a.href = f.path; a.setAttribute('download', ''); act.appendChild(a); console.warn(e); });
      });
      act.appendChild(bt);
      var yd = null;
      if (f.parts && f.parts.length > 1) { // 연도별 파일(부동산 실거래가): 전체가 크면 필요한 해만 받는다
        yd = el('details', 'sf-years'); var ys = el('summary', null, '연도별로 받기(' + f.parts.length + '개)'), yg = el('div', 'sf-years-g');
        yd.appendChild(ys);
        f.parts.forEach(function (path) {
          var y = (path.match(/(\d{4})\.csv\.gz$/) || [])[1] || path, yb = el('button', 'sf-y', y); yb.type = 'button'; yb.setAttribute('aria-label', f.stat + ' ' + y + '년 원자료 CSV 내려받기');
          yb.addEventListener('click', function () {
            yb.disabled = true;
            rawText(path).then(function (t) { saveFile(new Blob([t], { type: 'text/csv;charset=utf-8' }), f.name + '_' + y + '.csv'); yb.disabled = false; }, function (e) { yb.disabled = false; console.warn(e); });
          });
          yg.appendChild(yb);
        });
        yd.appendChild(yg);
      }
      if (f.url) { var a1 = el('a'); a1.href = f.url; a1.target = '_blank'; a1.rel = 'noopener'; a1.innerHTML = '<svg aria-hidden="true"><use href="#i-ext"/></svg>'; a1.appendChild(document.createTextNode('원 사이트')); a1.title = f.org + ' 누리집에서 이 통계 보기(새 창)'; act.appendChild(a1); } // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
      if (f.page && f.page_name) { var a2 = el('a'); a2.href = f.page; a2.appendChild(document.createTextNode(f.page_name + ' 화면 →')); act.appendChild(a2); }
      c.appendChild(act);
      if (yd) c.appendChild(yd);
      return c;
    }
    function draw() {
      var grps = []; files.forEach(function (f) { if (grps.indexOf(f.grp) < 0) grps.push(f.grp); });
      var orgs = []; files.forEach(function (f) { var o = orgName(f.org); if (orgs.indexOf(o) < 0) orgs.push(o); });
      chips($('#sf-theme'), 'grp', '큰 분류', grps);
      var sbox = $('#sf-sub'), subs = []; files.forEach(function (f) { if (sel.grp && f.grp === sel.grp && f.sub && subs.indexOf(f.sub) < 0) subs.push(f.sub); });
      if (sbox) { sbox.hidden = !sel.grp || subs.length < 2; if (!sbox.hidden) chips(sbox, 'sub', '세부 분류', subs); }
      chips($('#sf-org'), 'org', '기관', orgs);
      chips($('#sf-unit'), 'unit', '지역 단위', ['전국', '시도', '시군구', '읍면동'].filter(function (u) { return files.some(function (f) { return f.unit === u; }); }));
      var hit = files.filter(function (f) { return match(f); });
      n.textContent = ''; n.appendChild(document.createTextNode('자료 ' + files.length + '개 가운데 ')); n.appendChild(el('b', null, hit.length + '개')); n.appendChild(document.createTextNode(sel.q || sel.grp || sel.sub || sel.org || sel.unit ? ' 찾음' : ' · 주제나 기관을 누르거나 찾는 말을 넣어 좁혀 보세요'));
      list.textContent = '';
      if (!hit.length) { list.appendChild(el('p', 'sf-empty', '맞는 자료가 없습니다. 찾는 말을 줄이거나 다른 주제를 골라 보세요.')); return; }
      hit.forEach(function (f) { list.appendChild(card(f)); });
    }
    var tmr = null;
    q.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { sel.q = q.value; draw(); }, 120); });
    draw();
  }
  function fillRaw() {
    var list = $('#sf-list'), all = $('#raw-all'), note = $('#raw-all-note'); if (!list || rawDone) return; rawDone = true;
    fetch('data/region/raw-files.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (m) {
      fetch('data/check/readings.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
        var pv = $('#src-verify'); if (!pv) return;
        if (!v) { pv.textContent = '그래프 해설 자동 검증: 첫 검증을 준비 중입니다.'; return; }
        pv.textContent = '그래프 해설 자동 검증(매일 아침, 자료 갱신 직후): 마지막 검증 ' + v.checked_at + ' · 해설 문장 ' + fmt(v.sentences) + '개 가운데 원자료 재계산·표 대조로 확인 ' + fmt(v.verified) + '개, 틀린 문장 ' + fmt(v.fail.length) + '개' + (v.fail.length ? '(바로잡는 중)' : '') + '.';
      }).catch(function () {});
      // 자료 갱신 자동 점검 결과(scripts/check_freshness.py, 매일 09:07)
      fetch('data/check/freshness.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (f) {
        var pv = $('#src-verify'); if (!pv || !f || !f.items) return;
        var p2 = $('#src-fresh') || el('p', 'src-note'); p2.id = 'src-fresh';
        var late = f.items.filter(function (x) { return x.stale; });
        p2.textContent = '자료 갱신 자동 점검(매일 아침): 마지막 점검 ' + String(f.checked_at || '').replace('T', ' ').slice(0, 16) + ' · 자동 갱신 작업 ' + f.items.length + '개 가운데 ' +
          (late.length ? '늦어진 작업 ' + late.length + '개(' + late.map(function (x) { return x.name; }).join(', ') + ') — 관리자에게 알림이 갔습니다.' : '모두 정해진 주기 안에 받았습니다.');
        if (!p2.parentNode) pv.parentNode.insertBefore(p2, pv.nextSibling);
      }).catch(function () {});
      // 원자료 전수 대조 결과(tools/check/raw_vs_site.py, 매일 아침 해설 검증과 함께)
      fetch('data/check/raw_check.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
        var pv = $('#src-verify'); if (!pv || !c || !c.cells) return;
        var p3 = $('#src-raw') || el('p', 'src-note'); p3.id = 'src-raw';
        var bad = (c.mismatch || 0) + (c.null_mismatch || 0);
        p3.textContent = '원자료 전수 대조(매일 아침): 마지막 대조 ' + String(c.checked_at || '').replace('T', ' ').slice(0, 16) + ' · 기관 원자료 ' + fmt(c.cells) + '칸과 사이트 자료를 칸마다 맞춰 본 결과 ' +
          (bad ? '다른 칸 ' + fmt(bad) + '개 — 관리자에게 알림이 갔습니다.' : '모두 같습니다(비공개 칸 처리 포함).');
        var after = $('#src-fresh') || pv; after.parentNode.insertBefore(p3, after.nextSibling);
      }).catch(function () {});
      // 조합 계산 검증 결과(tools/check/combo_check.py, 매일 아침): 화면 계산 엔진 ↔ 지역 자료를 따로 읽어 다시 계산한 값
      fetch('data/check/combo.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
        var pv = $('#src-verify'); if (!pv || !c || !c.combos) return;
        var p4 = $('#src-combo') || el('p', 'src-note'); p4.id = 'src-combo';
        var bad = (c.fail || 0) + (c.cmp_fail || 0);
        p4.textContent = '계산 검증(매일 아침): 마지막 검증 ' + String(c.checked_at || '').replace('T', ' ').slice(0, 16) + ' · 지역·업종 묶음·기간·통계를 조합한 ' + fmt(c.computed || c.combos) + '건과 비교 지역 ' + fmt(c.cmp) + '건을 별도 프로그램으로 다시 계산해 화면 계산과 맞춰 본 결과 ' +
          (bad ? '다른 값 ' + fmt(bad) + '건 — 관리자에게 알림이 갔습니다.' : '모두 같습니다.');
        var after = $('#src-raw') || $('#src-fresh') || pv; after.parentNode.insertBefore(p4, after.nextSibling);
      }).catch(function () {});
      var cy = $('#src-cycle tbody');
      if (cy && m.updates) {
        cy.textContent = '';
        m.updates.forEach(function (u) {
          var tr = el('tr'); tr.appendChild(el('td', null, u.what)); tr.appendChild(el('td', u.how === '수동' ? 'muted' : null, u.how || '자동')); tr.appendChild(el('td', null, u.cycle));
          tr.appendChild(el('td', u.last ? null : 'muted', u.last || '첫 자료 준비 중')); cy.appendChild(tr);
        });
      }
      fetch('data/region/raw-guide.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (g) { smartFind(m, g); });
      var total = 0; m.files.forEach(function (f) { total += f.bytes; });
      var zf = m.files.filter(function (f) { return !f.big; }), big = m.files.length - zf.length, ztot = zf.reduce(function (a, f) { return a + f.bytes; }, 0);
      if (note) note.textContent = m.files.length + '개 파일 · 내려받을 크기 약 ' + mb(total) + '(풀면 더 커짐) · 목록 기준일 ' + m.built + ' · PC에서 받기를 권합니다.' + (big ? ' 부동산 실거래가 ' + big + '개(약 ' + mb(total - ztot) + ')는 크기가 커서 묶음 받기에서 빼고, 아래 목록에서 하나씩 받습니다.' : '');
      if (all) all.addEventListener('click', function () {
        var t0 = all.textContent; all.disabled = true;
        var setT = function (t) { all.lastChild.nodeValue = t; };
        setT('받는 중… 0/' + zf.length);
        jszip().then(function (JSZip) {
          var z = new JSZip(), done = 0, d = new Date(), stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
          var readme = ['박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr) 원자료', '받은 날: ' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' · 목록 기준일 ' + m.built, ''];
          return zf.reduce(function (p, f) {
            return p.then(function () { return f.parts && f.parts.length > 1 ? rawBlob(f).then(function (b) { return b.text(); }) : rawText(f.path); }).then(function (t) { // 여러 조각 자료는 한 CSV로 이어서
              z.file(f.name + '.csv', t); done++; setT('받는 중… ' + done + '/' + zf.length);
              readme.push(f.name + '.csv — ' + f.org + ' 「' + f.stat + '」 · ' + f.scope + ' · ' + (f.period || '') + ' · ' + fmt(f.rows) + '행');
            });
          }, Promise.resolve()).then(function () {
            readme.push('', '값은 각 기관이 공개한 그대로이며, 비공개 칸은 비워 두었습니다. 원 기관의 이용 조건을 따릅니다.');
            if (big) readme.push('부동산 실거래가(국토교통부) 원자료는 크기가 커서 이 묶음에 넣지 않았습니다. 자료 출처 화면의 목록에서 유형별로 받을 수 있습니다.');
            z.file('읽어보기.txt', '\uFEFF' + readme.join('\r\n'));
            setT('압축하는 중…');
            return z.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
          }).then(function (blob) { saveFile(blob, '지역산업통계_원자료_' + stamp + '.zip'); });
        }).then(function () { setT(t0.trim()); all.disabled = false; }, function (e) { setT(t0.trim()); all.disabled = false; if (note) note.textContent = '내려받지 못했습니다(' + (e && e.message ? e.message : e) + '). 표의 파일을 하나씩 받아 주세요.'; });
      });
    }).catch(function () { rawDone = false; list.textContent = ''; list.appendChild(el('p', 'sf-empty', '목록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); });
  }
  /* ───────── 계산기 ───────── */
  function num(input) { var v = parseFloat(String(input.value).replace(/[^0-9.\-]/g, '')); return isFinite(v) ? v : NaN; }
  var calcsReady = false;
  function initCalcs() {
    if (calcsReady) return; calcsReady = true;
    var lq = $('#calc-lq');
    if (lq) {
      var f = {}; $$('input', lq).forEach(function (i) { f[i.getAttribute('data-k')] = i; });
      var upd = function () {
        var a = num(f.a), b = num(f.b), c = num(f.c), d = num(f.d), out = $('[data-out]', lq), why = $('[data-why]', lq);
        if (!(a >= 0 && b > 0 && c > 0 && d > 0)) { out.textContent = '–'; why.textContent = '네 칸 모두 0보다 큰 숫자를 넣어 주세요.'; return; }
        if (a > b || c > d) { out.textContent = '–'; why.textContent = '해당 산업 종사자는 전체 종사자보다 클 수 없습니다.'; return; }
        var sa = a / b, sb = c / d, v = sa / sb, m = Math.max(sa, sb);
        out.textContent = fmt(v, 2);
        $('[data-sa]', lq).textContent = '지역 안 비중 ' + fmt(sa * 100, 1) + '%';
        $('[data-sb]', lq).textContent = '전국 안 비중 ' + fmt(sb * 100, 1) + '%';
        $('[data-fa]', lq).style.width = (sa / m * 100) + '%';
        $('[data-fb]', lq).style.width = (sb / m * 100) + '%';
        why.textContent = v >= 1.25 ? '전국 평균의 ' + fmt(v, 2) + '배로, 뚜렷한 특화(1.25 이상)로 봅니다.' : v >= 1 ? '전국 평균보다 조금 더 모여 있습니다(1.0 이상 1.25 미만).' : '전국 평균보다 덜 모여 있습니다(1.0 미만).';
      };
      bindInputs(lq, upd); upd();
    }
    var cg = $('#calc-cagr');
    if (cg) {
      var g = {}; $$('input', cg).forEach(function (i) { g[i.getAttribute('data-k')] = i; });
      var upd2 = function () {
        var y0 = num(g.y0), y1 = num(g.y1), v0 = num(g.v0), v1 = num(g.v1), out = $('[data-out]', cg), why = $('[data-why]', cg), mini = $('[data-mini]', cg);
        fresh(mini);
        var n = y1 - y0;
        if (!(n > 0 && n <= 100 && v0 > 0 && v1 >= 0)) { out.textContent = '–'; why.textContent = '마지막 연도는 시작 연도보다 커야 하고, 시작 값은 0보다 커야 합니다.'; return; }
        var r = Math.pow(v1 / v0, 1 / n) - 1, total = v1 / v0 - 1;
        out.textContent = signed(r * 100, 2); out.appendChild(el('small', null, '%'));
        why.textContent = '경과 연수 ' + fmt(n) + '년 · 기간 전체 증가율 ' + signed(total * 100, 1) + '%. 이를 연수로 단순히 나눈 ' + signed(total * 100 / n, 1) + '%와는 다릅니다.';
        var W = mini.clientWidth || 260, H = 90, L = 4, R = 4, Tp = 14, B = 16;
        var pts = Math.min(n, 60), vals = [];
        for (var i = 0; i <= pts; i++) vals.push(v0 * Math.pow(1 + r, n * i / pts));
        var lo = Math.min(v0, v1), hi = Math.max(v0, v1); if (hi === lo) { hi = lo + 1; }
        function X(i) { return L + i / pts * (W - L - R); }
        function Y(v) { return Tp + (hi - v) / (hi - lo) * (H - Tp - B); }
        var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': '해마다 같은 비율로 늘어나는 경로' });
        S('line', { x1: L, x2: W - R, y1: H - B, y2: H - B, 'class': 'axis' }, svg);
        S('path', { d: vals.map(function (v, i) { return (i ? 'L' : 'M') + X(i) + ',' + Y(v); }).join(''), 'class': 'l-b' }, svg);
        S('circle', { cx: X(0), cy: Y(v0), r: 4, 'class': 'm-b ring' }, svg);
        S('circle', { cx: X(pts), cy: Y(v1), r: 4, 'class': 'm-b ring' }, svg);
        T(svg, X(0), H - 3, String(y0), '', 'start');
        T(svg, X(pts), H - 3, String(y1), '', 'end');
        mini.appendChild(svg);
      };
      bindInputs(cg, upd2); upd2();
    }
  }
  function bindInputs(root, fn) {
    $$('input', root).forEach(function (i) {
      i.addEventListener('input', fn);
      i.addEventListener('blur', function () {
        var v = num(i); if (!isFinite(v)) return;
        i.value = i.getAttribute('data-k').charAt(0) === 'y' ? String(Math.round(v)) : fmt(v, v % 1 ? 2 : 0);
      });
    });
  }

  /* ───────── 소개: 관심분야 단추를 누르면 설명과 관련 저서 ───────── */
  (function () {
    var btns = $$('.chips-x .chip-x');
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var open = b.getAttribute('aria-expanded') !== 'true';
        btns.forEach(function (o) {
          o.setAttribute('aria-expanded', 'false');
          var p = document.getElementById(o.getAttribute('aria-controls')); if (p) p.hidden = true;
        });
        if (open) {
          b.setAttribute('aria-expanded', 'true');
          var p = document.getElementById(b.getAttribute('aria-controls')); if (p) p.hidden = false;
        }
      });
    });
  })();

  /* ───────── 연락처 복사 ───────── */
  (function () {
    var btn = document.getElementById('copy-email'), addr = document.getElementById('email');
    if (!btn || !addr) return;
    btn.addEventListener('click', function () {
      var text = addr.textContent.trim();
      function selectIt() {
        var r = document.createRange(); r.selectNodeContents(addr);
        var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        btn.textContent = '선택됨';
      }
      try { navigator.clipboard.writeText(text).then(function () { btn.textContent = '복사됨'; }, selectIt); } catch (e) { selectIt(); }
      setTimeout(function () { btn.textContent = '복사'; }, 2000);
    });
  })();

  /* ───────── 앱 설치 ───────── */
  (function () {
    var SITE_URL = 'https://gbstatistics.kr/';
    var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    var ua = navigator.userAgent || '';
    var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var android = /Android/i.test(ua);
    var samsung = /SamsungBrowser/i.test(ua);
    var inApp = /KAKAOTALK|NAVER\(inapp|FBAN|FBAV|Instagram|Line\/|DaumApps|everytimeApp/i.test(ua);
    var os = ios ? 'ios' : android ? 'android' : 'desktop';
    var deferred = null, installed = false;
    var installBtn = $('#app-install'), state = $('#app-state'), shareBtn = $('#app-share'), copyBtn = $('#app-copy'), urlEl = $('#app-url');

    function say(msg, ok) { if (!state) return; state.textContent = msg; state.classList.toggle('ok', !!ok); }
    function setState() {
      if (standalone) return say('지금 앱으로 열려 있습니다. 설치가 끝난 상태입니다.', true);
      if (installed) return say('설치했습니다. 홈 화면(PC는 바탕화면·시작 메뉴)의 ‘지역산업·공간정보’ 아이콘으로 여세요.', true);
      if (inApp) return say('카카오톡·네이버 같은 앱 안에서 연 화면에서는 설치가 되지 않습니다. 화면 위나 아래 메뉴에서 ‘다른 브라우저로 열기’를 누른 뒤 다시 들어와 설치하세요.');
      if (deferred) return say('이 기기에 바로 설치할 수 있습니다. 아래 ‘이 기기에 설치’ 버튼을 누르세요.');
      if (ios) return say('아이폰·아이패드는 사파리의 공유 버튼에서 ‘홈 화면에 추가’를 눌러 설치합니다. 아래 순서를 따라 하세요.');
      if (android) return say(samsung ? '삼성 인터넷은 아래쪽 ≡ 메뉴에서 ‘현재 페이지 추가 → 홈 화면’을 누르면 설치됩니다.' : '크롬 오른쪽 위 ⋮ 메뉴에서 ‘앱 설치’ 또는 ‘홈 화면에 추가’를 누르면 설치됩니다.');
      say('휴대폰에 설치하려면 QR 코드를 휴대폰 카메라로 비추세요. 이 PC에 설치하려면 주소창 오른쪽의 설치 아이콘을 누르세요.');
    }
    // 지금 쓰는 기기 안내를 맨 위로
    var devs = $('.app-devices');
    if (devs) {
      $$('.app-dev', devs).forEach(function (a) { a.classList.toggle('mine', a.getAttribute('data-os') === os); });
      var mine = $('.app-dev.mine', devs);
      if (mine) devs.insertBefore(mine, devs.firstChild);
    }
    // 휴대폰에서는 QR 안내 대신 주소만
    var qr = $('.app-qr');
    if (qr && os !== 'desktop') { var q = $('.qr', qr); if (q) q.style.display = 'none'; var b = $('b', qr); if (b) b.textContent = '사이트 주소'; var t = $('p', qr); if (t) t.textContent = '이 주소를 카카오톡이나 문자로 보내면 다른 휴대폰에서도 같은 방법으로 설치할 수 있습니다.'; qr.style.gridTemplateColumns = 'minmax(0, 1fr)'; }

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferred = e;
      if (installBtn && !standalone) installBtn.hidden = false;
      setState();
    });
    if (installBtn) installBtn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function (c) {
        deferred = null; installBtn.hidden = true;
        if (c && c.outcome === 'accepted') installed = true;
        setState();
      });
    });
    window.addEventListener('appinstalled', function () { installed = true; if (installBtn) installBtn.hidden = true; setState(); });

    if (shareBtn && navigator.share) {
      shareBtn.hidden = false;
      shareBtn.textContent = os === 'desktop' ? '휴대폰으로 보내기' : '링크 보내기';
      shareBtn.addEventListener('click', function () {
        navigator.share({ title: '박종혁의 지역산업·공간정보 스마트 분석', text: '전국·시도·시군구 지역산업 통계를 입체 지도로 봅니다.', url: SITE_URL }).catch(function () {});
      });
    }
    if (copyBtn) copyBtn.addEventListener('click', function () {
      function selectIt() {
        if (!urlEl) return;
        var r = document.createRange(); r.selectNodeContents(urlEl);
        var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
        copyBtn.textContent = '주소를 선택했습니다';
      }
      try { navigator.clipboard.writeText(SITE_URL).then(function () { copyBtn.textContent = '복사했습니다'; }, selectIt); } catch (e) { selectIt(); }
      setTimeout(function () { copyBtn.textContent = '주소 복사'; }, 2200);
    });
    setState();

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    }
  })();

  /* ───────── 조회(모든 화면 공통) ─────────
     GBQ.bar(조건 줄, {key, apply, describe, target})   화면 조건 줄 끝의 「조회」 단추와 한 줄 결과 안내
     GBQ.card(카드, {key, id, fields, label, apply, redraw, note})   그래프·표 카드마다 조건 띠(조건 표시 + 고르기 + 「조회」)
     카드에서 따로 고른 조건은 GBQ.ovOf(key, id)로 읽고, 화면 「조회」를 누르면 모두 화면 조건으로 되돌린다.
     지역은 주소(#화면/탭/r=37)에 넣어 같은 조회를 다시 열 수 있게 하고, 같은 메뉴의 탭을 옮겨도 그대로 둔다. */
  var GBQ = (function () {
    var SIDO = [['00', '전국', '전국'], ['11', '서울', '서울특별시'], ['21', '부산', '부산광역시'], ['22', '대구', '대구광역시'], ['23', '인천', '인천광역시'], ['24', '광주', '광주광역시'],
      ['25', '대전', '대전광역시'], ['26', '울산', '울산광역시'], ['29', '세종', '세종특별자치시'], ['31', '경기', '경기도'], ['32', '강원', '강원특별자치도'], ['33', '충북', '충청북도'],
      ['34', '충남', '충청남도'], ['35', '전북', '전북특별자치도'], ['36', '전남', '전라남도'], ['37', '경북', '경상북도'], ['38', '경남', '경상남도'], ['39', '제주', '제주특별자치도']];
    var ALIAS = { '강원도': '32', '전라북도': '35', '제주도': '39', '세종시': '29' };
    function code(x) {
      if (x == null) return ''; x = String(x).trim();
      for (var i = 0; i < SIDO.length; i++) if (SIDO[i][0] === x || SIDO[i][1] === x || SIDO[i][2] === x) return SIDO[i][0];
      return ALIAS[x] || '';
    }
    function row(c) { c = code(c); return SIDO.filter(function (s) { return s[0] === c; })[0] || null; }
    function short(x) { var r = row(x); return r ? r[1] : String(x || ''); }
    function full(x) { var r = row(x); return r ? r[2] : String(x || ''); }
    /* 메뉴를 옮겨도 이어 쓰는 시도(이 창에서만, 저장소를 못 쓰면 메모리만) */
    var memReg = '';
    function regGet() { var v = memReg; try { v = sessionStorage.getItem('gbq-reg') || v; } catch (e) { /* 저장소 없음 */ } return code(v) || String(v || ''); }
    function regSet(x) { var c = code(x) || String(x || '').trim(); if (!c) return; memReg = c; try { sessionStorage.setItem('gbq-reg', c); } catch (e) { /* 저장소 없음 */ } } // 코드가 없는 지역(전남광주 등)은 이름 그대로
    /* 주소 조각: '#econ/region/r=37/s=47111' → {r:'37', s:'47111'} */
    function hq(param) {
      var o = {}; String(param || '').split('/').forEach(function (p) { var m = /^([a-z]{1,3})=(.*)$/.exec(p); if (m) { try { o[m[1]] = decodeURIComponent(m[2]); } catch (e) { o[m[1]] = m[2]; } } });
      return o;
    }
    function hpath(base, q) {
      var s = '#' + base; Object.keys(q || {}).forEach(function (k) { if (q[k] != null && q[k] !== '') s += '/' + k + '=' + encodeURIComponent(q[k]); });
      return s;
    }
    function now0() { return location.hash; }
    function hset(base, q) { // 화면을 다시 그리지 않고 주소만 바꾼다(같은 화면일 때만)
      if (GHOST) return;
      var vm0 = /\/v=[^/]*/.exec(now0()), want = hpath(base, q) + (vm0 ? vm0[0] : ''), now = location.hash; // 카드 보기(v=…)는 그대로
      var v0 = base.split('/')[0], cur = now.slice(1).split('/')[0];
      try { cur = decodeURIComponent(cur); } catch (e) { /* 그대로 */ }
      if (cur !== v0 || now === want) return;
      try { history.replaceState(null, '', want); } catch (e) { /* 무시 */ }
      vwriteSoon(); // 카드 보기 설정(v=…)을 다시 붙인다
    }
    /* 카드별 조건 */
    var OV = {};
    function ov(key) { return OV[key] || (OV[key] = {}); }
    function ovOf(key, id) { var o = OV[key]; return o && o[id] ? o[id] : null; }
    function setOv(key, id, vals) { var o = ov(key); if (vals) o[id] = vals; else delete o[id]; }
    function clear(key) { var o = OV[key], n = o ? Object.keys(o).length : 0; OV[key] = {}; return n; }
    function merge(base, key, id) { var r = {}, k, o = ovOf(key, id); for (k in base) r[k] = base[k]; if (o) for (k in o) r[k] = o[k]; return r; }
    function headH() { var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')); return isFinite(v) ? v : 92; }
    function calm() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    function when(r, f) { if (r && typeof r.then === 'function') r.then(f, f); else setTimeout(f, 0); }
    function svgIcon(id) { var s = S('svg', { 'aria-hidden': 'true', viewBox: '0 0 24 24' }); S('use', { href: '#' + id }, s); return s; }
    function check() { var s = S('svg', { 'aria-hidden': 'true', viewBox: '0 0 24 24', 'class': 'q-ok' }); S('path', { d: 'M5 12.5l4.2 4.2L19 7', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, s); return s; }
    function visible(e) { return !!(e && (e.offsetParent || e.getClientRects().length)); }
    var RES = '.chart-card, .ec-kpis, .ec-hero, .stats, .rx-title, .rt-cov, .ec-calc-out, .calc, .tx-out, table';
    function firstAfter(node) {
      if (!node || !node.isConnected) return null;
      var scope = node.closest('.view') || document.body, list = scope.querySelectorAll(RES);
      for (var i = 0; i < list.length; i++) { var e = list[i]; if (visible(e) && (node.compareDocumentPosition(e) & 4) && !node.contains(e)) return e; }
      return null;
    }
    function scrollToEl(e) {
      if (!e) return;
      var y = e.getBoundingClientRect().top + window.scrollY - headH() - 14;
      try { window.scrollTo({ top: Math.max(0, y), behavior: calm() ? 'auto' : 'smooth' }); } catch (x) { window.scrollTo(0, Math.max(0, y)); }
    }
    var LAST = {}, BARS = {};
    var PEND_MSG = '조건을 바꿨습니다. 「조회」를 누르면 그래프·표에 반영됩니다.';
    function say(b) {
      if (b.row && b.row._qPend && b.row._qPend.length) { b.st.textContent = ''; b.st.appendChild(svgIcon('i-info')); b.st.appendChild(document.createTextNode(PEND_MSG)); b.st.hidden = false; b.st.classList.add('q-wait'); if (b.btn) b.btn.classList.add('q-dirty'); return; }
      b.st.classList.remove('q-wait'); if (b.btn) b.btn.classList.remove('q-dirty');
      var L = LAST[b.key], d = '';
      try { d = b.o.describe ? b.o.describe() : ''; } catch (e) { d = ''; }
      b.st.textContent = '';
      if (L && L.sig === d) { b.st.appendChild(check()); b.st.appendChild(document.createTextNode(L.msg)); b.st.hidden = false; }
      else b.st.hidden = true;
    }
    /* 화면 조건 줄(「조회」 막대) 안에서 기간·단위를 바꾸면 바로 그리지 않고 모아 두었다가 「조회」를 누를 때 한꺼번에 반영한다(사용 안내의 약속과 같게) */
    var QRUN = false; // 「조회」가 모아 둔 변경을 적용하는 중(이때 생기는 변경은 바로 적용)
    function qdefer(node, fn) {
      var row = !GHOST && !QRUN && node && node.closest ? node.closest('.q-row') : null, b = null, k;
      if (row) for (k in BARS) if (BARS[k].row === row) { b = BARS[k]; break; }
      if (!b) return fn();
      row._qPend = row._qPend || []; if (row._qPend.indexOf(fn) < 0) row._qPend.push(fn);
      say(b);
    }
    /* 조회 줄 바깥의 화면 조건(지역 화면의 「분석 기간」 줄 등)도 같은 화면의 「조회」를 누를 때 반영 */
    function later(node, fn, full) { // full: 이 변경이 화면 전체를 다시 그리므로 「조회」의 기본 다시 그리기를 대신함
      if (full) fn._qFull = 1;
      var vw = !GHOST && !QRUN && node && node.closest ? node.closest('.view') : null, b = null, k;
      if (vw && !node.closest('.qc')) for (k in BARS) { var bb = BARS[k]; if (bb.row && bb.row.isConnected && vw.contains(bb.row) && visible(bb.row)) { b = bb; break; } }
      if (!b) return fn();
      b.row._qPend = b.row._qPend || []; if (b.row._qPend.indexOf(fn) < 0) b.row._qPend.push(fn);
      say(b);
    }
    /* 화면 조건 줄 끝의 「조회」 */
    function bar(rowEl, o) {
      if (!rowEl || GHOST) return null;
      var key = o.key || 'q';
      var btn = rowEl.querySelector(':scope > .q-go');
      if (!btn) {
        btn = el('button', 'q-go'); btn.type = 'button';
        btn.appendChild(svgIcon('i-search')); btn.appendChild(el('span', null, o.label || '조회'));
        if (o.before && o.before.parentNode === rowEl) rowEl.insertBefore(btn, o.before); else rowEl.appendChild(btn);
      }
      rowEl.classList.add('q-row');
      var stEl = o.statusIn || null;
      if (!stEl) {
        stEl = rowEl.nextElementSibling && rowEl.nextElementSibling.classList.contains('q-st') ? rowEl.nextElementSibling : el('p', 'q-st');
        if (!stEl.parentNode) rowEl.parentNode.insertBefore(stEl, rowEl.nextSibling);
      } else stEl.classList.add('q-st');
      stEl.setAttribute('role', 'status'); stEl.setAttribute('aria-live', 'polite');
      var b = { key: key, o: o, row: rowEl, btn: btn, st: stEl };
      BARS[key] = b;
      btn.setAttribute('aria-label', (o.label || '조회') + ': 고른 조건을 이 화면의 모든 그래프·표·지도에 적용');
      function run() {
        var cur = BARS[key] || b, had = clear(key), sig = '', pend = cur.row._qPend || [];
        cur.row._qPend = null;
        var full = false, rs = [];
        QRUN = true; pend.forEach(function (f) { if (f._qFull) full = true; try { var x = f(); if (x && typeof x.then === 'function') rs.push(x); } catch (e) { if (window.console) console.error(e); } }); QRUN = false; // 기다리던 기간·단위·지역 변경을 먼저 적용
        cur = BARS[key] || cur;
        try { sig = cur.o.describe ? cur.o.describe() : ''; } catch (e) { sig = ''; }
        LAST[key] = { sig: sig, msg: cur.o.msg ? cur.o.msg(sig) : (sig ? sig + ' 기준으로 ' : '') + '조회했습니다' + (had ? '(항목별로 바꾼 조건도 이 기준으로 맞춤)' : '') };
        if (cur.o.before) try { cur.o.before(); } catch (e) { /* 무시 */ }
        var r = full ? (rs.length ? Promise.all(rs) : null) : (cur.o.apply ? cur.o.apply() : null);
        when(r, function () {
          var now = BARS[key] || cur;
          if (now.o.describe) { try { var s2 = now.o.describe(); if (s2 !== sig) LAST[key] = { sig: s2, msg: now.o.msg ? now.o.msg(s2) : (s2 ? s2 + ' 기준으로 ' : '') + '조회했습니다' + (had ? '(항목별로 바꾼 조건도 이 기준으로 맞춤)' : '') }; } catch (e) { /* 무시 */ } }
          say(now);
          requestAnimationFrame(function () { scrollToEl((now.o.target && now.o.target()) || firstAfter(now.st && now.st.isConnected ? now.st : now.row)); });
        });
      }
      if (!btn._q) { btn._q = 1; btn.addEventListener('click', function () { (BARS[key] || b)._run(); }); }
      b._run = run;
      if (!rowEl._qk) {
        rowEl._qk = 1;
        rowEl.addEventListener('keydown', function (e) {
          var t = e.target;
          if (e.key !== 'Enter' || e.isComposing || !t || t.tagName !== 'INPUT' || !/^(text|number|search|tel|)$/.test(t.type || '')) return;
          e.preventDefault(); setTimeout(function () { var bb = BARS[key]; if (bb && bb.row === rowEl) bb._run(); }, 0);
        });
        var re = function () { var bb = BARS[key]; if (bb && bb.row === rowEl) say(bb); }; // 조건을 바꾸면 지난 조회 안내는 맞지 않으므로 감춘다
        rowEl.addEventListener('input', re); rowEl.addEventListener('change', re);
      }
      say(b);
      return { btn: btn, st: stEl, run: run };
    }
    /* 카드(세부 항목) 조건 띠 */
    function card(c, o) {
      if (!c) return null;
      var key = o.key, id = o.id, own = !!ovOf(key, id) && o.own !== false, hostEl = o.host || c; // host: 카드 번호를 붙일 바깥 상자(띠는 c 안에)
      hostEl.setAttribute('data-q', key + ':' + id);
      var old = c.querySelector(':scope > .qc'); if (old) old.remove();
      var q = el('div', 'qc' + (own ? ' own' : ''));
      var lab = el('div', 'qc-l');
      lab.appendChild(el('span', 'qc-k', '조회 조건'));
      lab.appendChild(el('b', 'qc-v', o.label || ''));
      if (own) lab.appendChild(el('span', 'qc-own', '이 항목만 따로'));
      q.appendChild(lab);
      (o.fields || []).forEach(function (f) { if (f && f.type === 'unit' && !f.opts) { f.opts = uopts(f.nat || 'M', f.only); f.label = f.label || '단위'; f.aria = f.aria || '시점 단위(월·분기·반기·연)'; f.v = ueff(f.v, f.nat, f.only); } });
      var fields = (o.fields || []).filter(function (f) { return f && ((f.opts && (f.type === 'unit' ? f.opts.length > 1 : f.opts.length)) || f.optsOf || (f.type === 'period' && f.ts && f.ts.length)); });
      var vals = {}; fields.forEach(function (f) { vals[f.k] = f.v == null ? '' : String(f.v); });
      if (fields.length) {
        var tg = el('button', 'qc-t'); tg.type = 'button'; tg.appendChild(el('span', null, '조건 바꾸기')); tg.appendChild(S('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' }));
        S('path', { d: 'M3 4.6l3 3 3-3', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, tg.lastChild);
        var fid = 'qc-' + String(key + '-' + id).replace(/[^a-zA-Z0-9_-]/g, '_');
        tg.setAttribute('aria-controls', fid); tg.setAttribute('aria-expanded', 'false');
        q.appendChild(tg);
        var f = el('div', 'qc-f'); f.id = fid; f.setAttribute('role', 'group'); f.setAttribute('aria-label', (o.title || '이 항목') + ' 조회 조건');
        var sels = {};
        var fill = function (fd, s) {
          var opts = fd.optsOf ? fd.optsOf(vals) : fd.opts, keep = vals[fd.k], hit = false;
          s.textContent = '';
          (opts || []).forEach(function (op) { var x = new Option(op[1], String(op[0])); if (String(op[0]) === keep) { x.selected = true; hit = true; } s.appendChild(x); });
          if (!hit && s.options.length) { s.selectedIndex = 0; vals[fd.k] = s.value; }
          s.disabled = s.options.length < 2;
        };
        var pers = [];
        var mkPer = function (fd, pw) { // 기간 칸(단위를 바꾸면 그 단위에 맞는 빠른 단추로 다시 만든다)
          pw.textContent = ''; if (fd.label) pw.appendChild(el('span', null, fd.label));
          var pv = String(vals[fd.k] || ''), pm = /^p(\d+)$/.exec(pv), ab = pm ? [] : pv.split('-');
          var cu = fd.uk ? vals[fd.uk] : fd.u; // presetsOf·rangeOf: 화면이 단위에 맞춘 빠른 단추를 직접 줄 때(분기 자료를 달 수로 고르는 화면 등)
          var w = period(pw, { ts: fd.ts, freq: fd.freq, a: ab[0], b: ab[1], pre: pm ? +pm[1] : null, presets: fd.presetsOf ? fd.presetsOf(cu) : fd.presets, range: fd.rangeOf ? fd.rangeOf(cu) : fd.range, compact: true, u: fd.presetsOf ? null : cu,
            onChange: function (v) { vals[fd.k] = v.pre != null ? 'p' + v.pre : v.a + '-' + v.b; } });
          if (w) { var g = w.get(); vals[fd.k] = g.pre != null ? 'p' + g.pre : g.a + '-' + g.b; }
        };
        fields.forEach(function (fd) {
          if (fd.type === 'period') { // 기간: 빨리 고르기 + 시작·끝 + 두 손잡이 막대(값은 'p60'처럼 빠른 단추, 또는 '202101-202610')
            var pw = el('div', 'qc-i qc-per'); pers.push([fd, pw]); mkPer(fd, pw);
            f.appendChild(pw); return;
          }
          var l = el('label', 'qc-i' + (fd.join ? ' join' : ''));
          if (fd.label) l.appendChild(el('span', null, fd.label));
          var s = el('select', 'ec-sel qc-sel'); s.setAttribute('aria-label', fd.aria || fd.label || fd.k);
          sels[fd.k] = s; fill(fd, s);
          s.addEventListener('change', function () {
            vals[fd.k] = s.value;
            var pk = fd.lo || fd.hi; // 시작·끝 연도: 거꾸로 고르면 짝을 같은 해로
            if (pk && sels[pk] && (fd.lo ? +vals[fd.k] > +vals[pk] : +vals[fd.k] < +vals[pk])) { vals[pk] = s.value; sels[pk].value = s.value; }
            fields.forEach(function (g) { if (g.optsOf && g !== fd) fill(g, sels[g.k]); });
            if (fd.type === 'unit') pers.forEach(function (p) { if (p[0].uk === fd.k) mkPer(p[0], p[1]); });
          });
          l.appendChild(s); f.appendChild(l);
        });
        var go = el('button', 'qc-go'); go.type = 'button'; go.appendChild(svgIcon('i-search')); go.appendChild(el('span', null, '조회'));
        go.setAttribute('aria-label', '이 항목만 고른 조건으로 조회');
        f.appendChild(go);
        if (own) { var rs = el('button', 'qc-rs lnk', '화면 조건으로'); rs.type = 'button'; f.appendChild(rs); rs.addEventListener('click', function () { act(null); }); }
        q.appendChild(f);
        var setOpen = function (on) { q.classList.toggle('open', on); tg.setAttribute('aria-expanded', on ? 'true' : 'false'); };
        if (o.open) setOpen(true);
        tg.addEventListener('click', function () { setOpen(!q.classList.contains('open')); if (q.classList.contains('open')) { var s0 = f.querySelector('select:not(:disabled)'); if (s0) s0.focus(); } });
        f.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'SELECT') { e.preventDefault(); act(vals); } });
        go.addEventListener('click', function () { act(vals); });
      }
      if (o.note) { var n = el('p', 'qc-n'); n.appendChild(svgIcon('i-info')); n.appendChild(el('span', null, o.note)); q.appendChild(n); }
      function act(v) {
        var top = hostEl.getBoundingClientRect().top, sel = '[data-q="' + (key + ':' + id).replace(/"/g, '\\"') + '"]';
        var base = o.base || {}, diff = null;
        if (v) { diff = {}; Object.keys(v).forEach(function (k) { if (String(base[k] == null ? '' : base[k]) !== String(v[k])) diff[k] = v[k]; }); if (!Object.keys(diff).length) diff = null; }
        var r = o.apply ? o.apply(v, diff) : (setOv(key, id, diff), o.redraw && o.redraw());
        when(r, function () {
          var nc = document.querySelector(sel) || hostEl;
          if (nc.isConnected) {
            var d = nc.getBoundingClientRect().top - top; if (Math.abs(d) > 2) window.scrollTo(0, window.scrollY + d);
            var nq = nc.querySelector('.qc'); if (nq) { nq.classList.remove('flash'); void nq.offsetWidth; nq.classList.add('flash'); }
          }
        });
      }
      var top = c.querySelector(':scope > .card-top') || c.querySelector(':scope > h4, :scope > h3');
      var at = top ? top.nextSibling : c.firstChild;
      if (o.after && o.after.parentNode === c) at = o.after.nextSibling;
      c.insertBefore(q, at);
      if (o.view) vattach(c, q, o); // 보기 설정(지표·보기 방식·값 변환·비교·정렬)
      return q;
    }
    /* 카드별 조건을 화면 전체 그리기 함수로 적용: 조건을 바꾼 카드만 그 조건으로 다시 그려(같은 너비의 보이지 않는 칸에서) 제자리에 바꿔 넣는다.
       host: 카드들이 든 상자(화면 몸통), render(box): 화면을 box에 그리는 함수, set(vals): 상태를 그 카드 조건으로 바꾸고 되돌리는 함수를 돌려준다 */
    var GHOST = false;
    function ghost(key, host, render, set) {
      var o = OV[key]; if (!o || !host || !host.parentNode) return;
      Object.keys(o).forEach(function (id) {
        var sel = '[data-q="' + (key + ':' + id).replace(/"/g, '\\"') + '"]', real = host.querySelector(sel); if (!real) return;
        var g = el('div', host.className); g.setAttribute('aria-hidden', 'true');
        g.style.cssText = 'position:absolute;left:0;top:0;width:' + host.getBoundingClientRect().width + 'px;visibility:hidden;pointer-events:none;';
        host.parentNode.appendChild(g);
        var back = null; GHOST = true;
        try { back = set(o[id]); render(g); } catch (e) { if (window.console) console.error(e); } finally { GHOST = false; if (typeof back === 'function') back(); }
        var gc = g.querySelector(sel);
        if (gc && real.parentNode) real.parentNode.replaceChild(gc, real);
        else if (real.isConnected) { // 고른 조건으로는 이 항목이 만들어지지 않음(기준 지역과 같은 지역 등) → 따로 고른 조건을 지우고 화면 조건 그대로 두되, 그 사실을 알린다
          delete o[id];
          var rq = real.querySelector('.qc');
          if (rq) { rq.classList.remove('own'); Array.prototype.forEach.call(rq.querySelectorAll('.qc-own, .qc-rs'), function (x) { x.remove(); }); }
          var nn = el('p', 'qc-n'); nn.appendChild(svgIcon('i-info')); nn.appendChild(el('span', null, '고르신 조건으로는 이 항목을 만들 수 없어 화면 조건 그대로 보여 드립니다.'));
          if (rq) rq.appendChild(nn); else real.insertBefore(nn, real.firstChild);
        }
        g.remove();
      });
    }
    function note(c, text) { // 카드 안 안내(예: 전국 단위로만 공표)
      var q = c.querySelector(':scope > .qc'), n = el('p', 'qc-n'); n.appendChild(svgIcon('i-info')); n.appendChild(el('span', null, text));
      if (q) q.appendChild(n); else { var t = c.querySelector(':scope > .card-top'); c.insertBefore(n, t ? t.nextSibling : c.firstChild); }
      return n;
    }
    /* 계산기 카드마다 「조회」: 입력 칸 아래 작은 조회 단추(누르거나 입력 칸에서 Enter) → 다시 계산하고 결과로 옮겨 잠깐 강조 */
    function calcs(root) {
      if (!root) return;
      Array.prototype.forEach.call(root.querySelectorAll('.calc'), function (c) {
        var fs = c.querySelector('.fields'), out = c.querySelector('[data-out], .out, .c-out, .cv-out'); if (!fs || c.querySelector('.calc-go')) return;
        var b = el('button', 'qc-go calc-go'); b.type = 'button'; b.appendChild(svgIcon('i-search')); b.appendChild(el('span', null, '조회'));
        b.setAttribute('aria-label', ((c.querySelector('h4') || {}).textContent || '계산기') + ' 조회');
        fs.parentNode.insertBefore(b, fs.nextSibling);
        var run = function () {
          var i = fs.querySelector('input, select');
          if (i) { i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
          var t = out || c;
          var r = t.getBoundingClientRect(); if (r.top < headH() || r.bottom > window.innerHeight) scrollToEl(t);
          t.classList.remove('q-flash'); void t.offsetWidth; t.classList.add('q-flash');
        };
        b.addEventListener('click', run);
        fs.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.target.tagName === 'INPUT') { e.preventDefault(); run(); } });
      });
    }
    /* 기간 고르기(가장 짧은 기간 ~ 자료 전체): 빠른 단추 + 직접 고르기(시작·끝 칸과 두 손잡이 막대)
       o { ts: 시점 키 오름차순('YYYYMM'·'YYYYQn'·'YYYY'), freq: 'M'|'Q'|'Y', a, b: 지금 시작·끝 키, pre: 지금 빠른 단추 값(null이면 직접),
           presets: [[값, 이름]](없으면 주기에 맞춰), range(값) → [시작 칸, 끝 칸](없으면 끝에서 값만큼), onChange({a, b, pre}), compact: 카드 띠용 } */
    function pkLab(k, f) { k = String(k); return f === 'M' ? k.slice(0, 4) + '.' + k.slice(4, 6) : f === 'Q' ? k.slice(0, 4) + '.' + (/^\d{6}$/.test(k) ? Math.ceil(+k.slice(4) / 3) : k.slice(-1)) + '분기' : f === 'H' ? k.slice(0, 4) + ' ' + (/^\d{6}$/.test(k) ? (+k.slice(4) <= 6 ? '상' : '하') : k.slice(-1) === '1' ? '상' : '하') + '반기' : k.slice(0, 4) + '년'; }
    function pkSpan(a, b, f) { if (a == null || b == null) return ''; if (String(a) === String(b)) return pkLab(a, f); return f === 'Y' ? a + '~' + b + '년' : pkLab(a, f) + '~' + pkLab(b, f); }
    function defPresets(f) {
      return f === 'M' ? [[3, '최근 3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년'], [240, '20년'], [0, '전체']]
        : f === 'Q' ? [[4, '최근 1년'], [12, '3년'], [20, '5년'], [40, '10년'], [80, '20년'], [0, '전체']]
          : [[1, '최근 1년'], [3, '3년'], [5, '5년'], [10, '10년'], [20, '20년'], [0, '전체']];
    }
    function period(parent, o) {
      var ts = (o.ts || []).map(String), n = ts.length, f = o.freq || 'M';
      if (!n) return null;
      var cu = o.u && UO.indexOf(o.u) > UO.indexOf(f) ? o.u : null; // 고른 단위가 자료 단위보다 길면 빠른 단추를 그 단위 경계에 맞춘다
      var P = (o.presets || defPresets(f)).filter(function (p) { return !p[0] || (o.range || cu ? true : p[0] < n || p[0] === n); });
      if (cu) P = upresets(P, cu, f);
      var rangeOf = o.range || (cu ? urange(ts, cu, f) : function (v) { return v ? [Math.max(0, n - v), n - 1] : [0, n - 1]; });
      var ia = Math.max(0, ts.indexOf(String(o.a))), ib = ts.indexOf(String(o.b)); if (ib < 0) ib = n - 1; if (ia > ib) ia = ib;
      var pre = o.pre == null ? null : o.pre;
      if (cu && pre != null && !P.some(function (p) { return +p[0] === +pre; })) { // 이 단위로는 시점이 하나뿐인 빠른 단추 → 그보다 긴 가장 짧은 단추
        var up = P.filter(function (p) { return p[0] && p[0] >= pre; }).sort(function (a, b) { return a[0] - b[0]; })[0];
        pre = up ? up[0] : 0;
      }
      var w = el('div', 'qp' + (o.compact ? ' qp-c' : '')); w.setAttribute('role', 'group'); w.setAttribute('aria-label', '기간');
      var chipsEl = null, preSel = null;
      if (o.compact) {
        preSel = el('select', 'ec-sel qc-sel qp-psel'); preSel.setAttribute('aria-label', '기간 빨리 고르기');
        preSel.appendChild(new Option('직접 고른 기간', ''));
        P.forEach(function (p) { preSel.appendChild(new Option(p[1].replace(/^(\d)/, '최근 $1'), String(p[0]))); });
        w.appendChild(preSel);
      } else {
        chipsEl = el('div', 'qp-pre'); chipsEl.setAttribute('role', 'group'); chipsEl.setAttribute('aria-label', '기간 빨리 고르기');
        P.forEach(function (p) { var b = el('button', 'qp-chip', p[1]); b.type = 'button'; b.setAttribute('data-v', p[0]); chipsEl.appendChild(b); });
        w.appendChild(chipsEl);
      }
      var own = el('div', 'qp-own');
      if (!o.compact) own.appendChild(el('span', 'qp-l', '직접 고르기'));
      var s0 = el('select', 'ec-sel' + (o.compact ? ' qc-sel' : '')), s1 = el('select', 'ec-sel' + (o.compact ? ' qc-sel' : ''));
      s0.setAttribute('aria-label', '시작'); s1.setAttribute('aria-label', '끝');
      ts.forEach(function (k) { s0.appendChild(new Option(pkLab(k, f), k)); s1.appendChild(new Option(pkLab(k, f), k)); });
      own.appendChild(s0); own.appendChild(el('span', 'qp-t', '~')); own.appendChild(s1);
      w.appendChild(own);
      var sl = el('div', 'qp-sl'), fill = el('i', 'qp-fill'), r0 = el('input'), r1 = el('input');
      [r0, r1].forEach(function (r, j) { r.type = 'range'; r.min = 0; r.max = n - 1; r.step = 1; r.setAttribute('aria-label', j ? '끝 시점 막대' : '시작 시점 막대'); });
      sl.appendChild(fill); sl.appendChild(r0); sl.appendChild(r1);
      var ends = el('div', 'qp-ends'); ends.appendChild(el('span', null, pkLab(ts[0], f))); ends.appendChild(el('span', null, pkLab(ts[n - 1], f)));
      if (n > 1) { w.appendChild(sl); w.appendChild(ends); }
      function paint() {
        s0.value = ts[ia]; s1.value = ts[ib]; r0.value = ia; r1.value = ib;
        var L = n > 1 ? ia / (n - 1) * 100 : 0, R = n > 1 ? ib / (n - 1) * 100 : 100; fill.style.left = L + '%'; fill.style.width = Math.max(0, R - L) + '%';
        r0.setAttribute('aria-valuetext', pkLab(ts[ia], f)); r1.setAttribute('aria-valuetext', pkLab(ts[ib], f));
        if (chipsEl) Array.prototype.forEach.call(chipsEl.children, function (b) { b.setAttribute('aria-pressed', pre != null && String(pre) === b.getAttribute('data-v') ? 'true' : 'false'); });
        if (preSel) preSel.value = pre == null ? '' : String(pre);
      }
      function emit() { if (o.onChange) { var v = { a: ts[ia], b: ts[ib], pre: pre }; qdefer(parent, function () { o.onChange(v); }); } }
      function usePre(v) { pre = +v; var r = rangeOf(pre); ia = Math.max(0, r[0]); ib = Math.min(n - 1, r[1]); paint(); emit(); }
      if (chipsEl) chipsEl.addEventListener('click', function (e) { var b = e.target.closest('.qp-chip'); if (b) usePre(b.getAttribute('data-v')); });
      if (preSel) preSel.addEventListener('change', function () { if (preSel.value !== '') usePre(preSel.value); else { pre = null; emit(); } });
      s0.addEventListener('change', function () { ia = ts.indexOf(s0.value); if (ia > ib) ib = ia; pre = null; paint(); emit(); });
      s1.addEventListener('change', function () { ib = ts.indexOf(s1.value); if (ib < ia) ia = ib; pre = null; paint(); emit(); });
      r0.addEventListener('input', function () { ia = Math.min(+r0.value, ib); pre = null; paint(); });
      r1.addEventListener('input', function () { ib = Math.max(+r1.value, ia); pre = null; paint(); });
      r0.addEventListener('change', emit); r1.addEventListener('change', emit);
      if (pre != null) { var rr = rangeOf(pre); ia = Math.max(0, rr[0]); ib = Math.min(n - 1, rr[1]); }
      paint();
      parent.appendChild(w);
      return { el: w, get: function () { return { a: ts[ia], b: ts[ib], pre: pre }; } };
    }
    /* ───── 단위(월 → 분기 → 반기 → 연): 자료가 공표하는 가장 짧은 단위부터 연까지 ─────
       묶는 방법(rule)은 화면마다 계열 정의에 적는다(화면이 짐작하지 않음).
         'sum' 합계(거래량·금액·인허가 등 흐름) · 'end' 기말(잔액·재고·미분양 등 잔량) · 'avg' 평균(지수·금리·가격·비율)
         'cum' 누적 변동률(월간 변동률의 (1+r) 곱 − 1) · 'yoy' 1년 전 대비 증감률(원계열 base 를 baseRule('avg'|'end')로 묶은 뒤 1년 전 같은 기간과 견줌)
       자료 시점 키: 'YYYYMM'(월, 분기·반기 자료는 끝 달), 'YYYYQn', 'YYYYHn', 'YYYY'.
       일부 달만 있는 기간(올해 1~9월 등)은 그대로 보이되 이름에 달을 적고(「2026년(1~9월)」), 1년 전과는 같은 달끼리만 견준다. */
    var UN = { M: '월', Q: '분기', H: '반기', Y: '연' }, UO = 'MQHY', UM = { M: 1, Q: 3, H: 6, Y: 12 };
    function units(nat, only) { var i = UO.indexOf(nat || 'M'); return UO.slice(i < 0 ? 0 : i).split('').filter(function (u) { return !only || only.indexOf(u) >= 0; }); }
    function ueff(u, nat, only) { // 고른 단위 → 이 자료로 보일 수 있는 단위(자료보다 짧으면 자료 단위, 없는 단위면 그다음 긴 단위)
      var L = units(nat, only); if (!L.length) return nat || 'M';
      if (!u || UO.indexOf(u) < 0) return L[0];
      for (var j = 0; j < L.length; j++) if (UO.indexOf(L[j]) >= UO.indexOf(u)) return L[j];
      return L[L.length - 1];
    }
    function kp(k, nat) { // 시점 키 → {y, s: 그해 안 순번(자료 단위), e: 끝 달}
      k = String(k); var m;
      if ((m = /^(\d{4})(\d{2})$/.exec(k))) { var mo = +m[2]; return { y: +m[1], s: nat === 'Q' ? Math.ceil(mo / 3) : nat === 'H' ? (mo <= 6 ? 1 : 2) : mo, e: mo }; }
      if ((m = /^(\d{4})\.?[Qq](\d)$/.exec(k))) return { y: +m[1], s: +m[2], e: 3 * m[2] };
      if ((m = /^(\d{4})\.?[Hh](\d)$/.exec(k))) return { y: +m[1], s: +m[2], e: 6 * m[2] };
      if ((m = /^(\d{4})$/.exec(k))) return { y: +m[1], s: 1, e: 12 };
      return null;
    }
    function pOf(e, u) { return u === 'M' ? e : u === 'Q' ? Math.ceil(e / 3) : u === 'H' ? (e <= 6 ? 1 : 2) : 1; }
    function slotsOf(q, u, nat) { var a = UM[u] * (q - 1) + 1, b = UM[u] * q, out = []; for (var s = 1; s <= 12 / UM[nat]; s++) { var e = s * UM[nat]; if (e >= a && e <= b) out.push(s); } return out; }
    function pkey(y, q, u) { return u === 'M' ? y + (q < 10 ? '0' : '') + q : u === 'Q' ? y + 'Q' + q : u === 'H' ? y + 'H' + q : String(y); }
    function plab(y, q, u) { return u === 'M' ? y + '년 ' + q + '월' : u === 'Q' ? y + '년 ' + q + '분기' : u === 'H' ? y + '년 ' + (q === 1 ? '상반기' : '하반기') : y + '년'; }
    function slTxt(sl, nat, end) { // 자료가 있는 달(분기) → '1~9월', '10월 말'
      var w = nat === 'Q' ? '분기' : nat === 'H' ? '반기' : '월', a = sl[0], b = sl[sl.length - 1];
      if (nat === 'H') return (b === 1 ? '상반기' : '하반기') + (end ? ' 말' : '');
      if (end) return b + w + ' 말';
      return a === b ? a + w : sl.length === b - a + 1 ? a + '~' + b + w : sl.join('·') + w;
    }
    function cl(v) { return v == null ? null : Math.round(v * 1e9) / 1e9; } // 소수 계산 찌꺼기(91.74999…)를 지워 반올림이 실제 값(91.75 → 91.8)대로 되게
    function rv(rule, a) {
      if (!a.length) return null;
      if (rule === 'sum') return a.reduce(function (x, y) { return x + y; }, 0);
      if (rule === 'end') return a[a.length - 1];
      if (rule === 'cum') return (a.reduce(function (x, y) { return x * (1 + y / 100); }, 1) - 1) * 100;
      return a.reduce(function (x, y) { return x + y; }, 0) / a.length;
    }
    /* agg(s, o) o {nat, u, rule, base, baseRule, a, b(자료 시점 키, 그 안의 시점만 묶음)}
       → {u, nat, rule, t:[기간 키], v, lab:[기간 이름], full, n, m:[기간 첫 달 번호(연×12+월−1)], pv:[전 기간 값(다 찬 기간끼리)], py:[1년 전 같은 기간(같은 달) 값], pyl} */
    function agg(s, o) {
      o = o || {};
      var nat = o.nat || 'M', u = ueff(o.u, nat, o.only), rule = o.rule || 'avg', br = o.baseRule || 'avg';
      var out = { u: u, nat: nat, rule: rule, baseRule: o.base ? br : null, t: [], v: [], lab: [], full: [], n: [], m: [], pv: [], py: [], pyl: [] };
      if (!s || !s.t) return out;
      var M = {}, B = {}, G = {}, order = [];
      function put(map, ser) { (ser.t || []).forEach(function (k, i) { var p = kp(k, nat), x = ser.v[i]; if (p && x != null && isFinite(x)) map[p.y * 100 + p.s] = +x; }); }
      put(M, s); if (o.base) put(B, o.base);
      function pick(map, y, sl) { var a = []; for (var i = 0; i < sl.length; i++) { var x = map[y * 100 + sl[i]]; if (x == null) return null; a.push(x); } return a; }
      function valAt(y, sl, q) {
        if (!sl.length) return null;
        if (rule === 'yoy' || rule === 'yoyd') { var c = pick(B, y, sl), p = pick(B, y - 1, sl); if (!c || !p) return null; var pv = rv(br, p); return rule === 'yoyd' ? rv(br, c) - pv : pv ? (rv(br, c) / pv - 1) * 100 : null; }
        if (rule === 'wavg') { // 가중 평균: s 는 가중치(건수), base 는 값(예: 낙찰 건수로 가중한 낙찰가율). 가중치가 0인 달·값이 없는 달은 뺀다
          var nu = 0, de = 0; for (var i = 0; i < sl.length; i++) { var wv = M[y * 100 + sl[i]], bv = B[y * 100 + sl[i]]; if (wv == null) return null; if (bv != null && wv > 0) { nu += bv * wv; de += wv; } }
          return de ? nu / de : null;
        }
        if (rule === 'pop' || rule === 'popd') { // 바로 전 기간 대비(다 찬 기간끼리): 증감률(%) 또는 증감(popd)
          if (sl.length < slotsOf(q, u, nat).length) return null;
          var pq = q - 1, py = y; if (pq < 1) { pq = 12 / UM[u]; py--; }
          var c2 = pick(B, y, sl), p2 = pick(B, py, slotsOf(pq, u, nat)); if (!c2 || !p2) return null; var pw = rv(br, p2); return rule === 'popd' ? rv(br, c2) - pw : pw ? (rv(br, c2) / pw - 1) * 100 : null;
        }
        var a = pick(M, y, sl); return a ? rv(rule, a) : null;
      }
      var A = o.a != null ? kp(o.a, nat) : null, Z = o.b != null ? kp(o.b, nat) : null, ia = A ? A.y * 100 + A.s : -1, iz = Z ? Z.y * 100 + Z.s : 1e9;
      Object.keys(M).map(Number).sort(function (a, b) { return a - b; }).forEach(function (id) {
        if (id < ia || id > iz) return;
        var y = Math.floor(id / 100), sl = id % 100, q = pOf(sl * UM[nat], u), gk = y * 100 + q;
        if (!G[gk]) { G[gk] = { y: y, q: q, sl: [] }; order.push(gk); }
        G[gk].sl.push(sl);
      });
      order.forEach(function (gk) {
        var g = G[gk], sl = g.sl, all = slotsOf(g.q, u, nat), full = sl.length >= all.length, v = cl(valAt(g.y, sl, g.q));
        if (v == null) return;
        var end = rule === 'end' || (/^(yoy|yoyd|pop|popd)$/.test(rule) && br === 'end');
        out.t.push(pkey(g.y, g.q, u)); out.v.push(v); out.full.push(full); out.n.push(sl.length);
        out.lab.push(plab(g.y, g.q, u) + (full ? '' : '(' + slTxt(sl, nat, end) + ')'));
        out.m.push(g.y * 12 + UM[u] * (g.q - 1));
        var pq = g.q - 1, pyr = g.y; if (pq < 1) { pq = 12 / UM[u]; pyr--; }
        out.pv.push(full && u !== 'Y' ? cl(valAt(pyr, slotsOf(pq, u, nat), pq)) : null);
        out.py.push(cl(valAt(g.y - 1, sl, g.q)));
        out.pyl.push(full ? plab(g.y - 1, g.q, u) : (g.y - 1) + '년 ' + slTxt(sl, nat, end));
      });
      return out;
    }
    function ruleLab(u, rule, br, bn) { // '분기 합계', '연말 기준', '연평균', '반기 누적 변동률'
      if (u === 'M' || !u) return '';
      var w = UN[u];
      if (rule === 'sum') return (u === 'Y' ? '연간' : w) + ' 합계';
      if (rule === 'end') return (u === 'Y' ? '연말' : w + '말') + ' 기준';
      if (rule === 'cum') return (u === 'Y' ? '연간' : w) + ' 누적 ' + (bn || '변동률');
      if (rule === 'wavg') return (u === 'Y' ? '연간' : w) + ' ' + (bn || '건수') + ' 가중 평균';
      var bp = br === 'end' ? (u === 'Y' ? '연말' : w + '말') + ' ' + (bn || '값') : br === 'sum' ? (u === 'Y' ? '연간' : w) + ' 합계' : (u === 'Y' ? '연평균' : w + ' 평균') + (bn ? ' ' + bn : ''); // 견주는 바탕 값
      if (rule === 'yoy') return bp + '의 1년 전 대비';
      if (rule === 'yoyd') return bp + '의 1년 전 대비 증감';
      if (rule === 'pop') return bp + '의 ' + (u === 'Y' ? '전년' : '전 ' + w) + ' 대비';
      return u === 'Y' ? '연평균' : w + ' 평균';
    }
    /* 카드 이름표: '분기 · 분기 합계', 계열마다 묶는 방법이 다르면 '분기 · 수출 분기 합계, 무역수지 분기 합계' */
    function ulab(u, rules) {
      if (!u || u === 'M') return '월';
      var L = (rules || []).map(function (x) { return [x[0], ruleLab(u, x[1], x[2], x[3])]; }), d = {};
      L.forEach(function (x) { d[x[1]] = 1; });
      var ks = Object.keys(d).filter(Boolean);
      return UN[u] + (ks.length === 1 ? ' · ' + ks[0] : ks.length ? ' · ' + L.map(function (x) { return x[0] + ' ' + x[1]; }).join(', ') : '');
    }
    function uopts(nat, only) { return units(nat, only).map(function (u) { return [u, UN[u]]; }); }
    /* 그래프 읽기(단위를 바꿨을 때): 기간마다 묶은 값으로 최근 기간·전 기간·1년 전 같은 기간·고른 기간 최고·최저
       list [{name, A(agg 결과), d, unit, kind: 'amount'(증가·감소 %)|'price'(상승·하락 %)|'rate'(%p)|'index'(p)}], o {span, max} */
    function ufmt(n, d) { return window.GBR ? window.GBR.fmt(n, d) : fmt(n, d); }
    function urd(x, d) { var p = Math.pow(10, d || 0), a = Math.round(Math.abs(x) * p + 1e-9) / p; return x < 0 ? -a : a; }
    function ukind(x) { return x.kind || (x.unit === '%' || x.A.rule === 'yoy' || x.A.rule === 'cum' || x.A.rule === 'pop' ? 'rate' : x.A.rule === 'yoyd' ? 'diff' : x.A.rule === 'sum' || x.A.rule === 'end' ? 'amount' : 'price'); }
    function uchg(kind, a, b, d, word, u) {
      var J = window.GBR || { jo: function (w, x) { return w + x; } };
      if (b == null) return '';
      var bl = word + '(' + ufmt(b, d) + u + ')';
      if ((kind === 'amount' || kind === 'price') && (b <= 0 || a < 0)) kind = 'diff'; // 0 이하 값끼리는 증감률 대신 차이
      if (kind === 'amount' || kind === 'price') {
        var p = (a / b - 1) * 100;
        return urd(p, 1) === 0 ? J.jo(bl, '과', '와') + ' 같은 수준' : bl + ' 대비 ' + ufmt(Math.abs(p), 1) + '% ' + (p > 0 ? (kind === 'amount' ? '증가' : '상승') : (kind === 'amount' ? '감소' : '하락'));
      }
      var g = urd(urd(a, d) - urd(b, d), d);
      if (kind === 'diff') return g === 0 ? J.jo(bl, '과', '와') + ' 같음' : bl + '보다 ' + ufmt(Math.abs(g), d) + u + ' ' + (g > 0 ? '증가' : '감소');
      return g === 0 ? J.jo(bl, '과', '와') + ' 같음' : bl + '보다 ' + ufmt(Math.abs(g), d) + (kind === 'rate' ? '%p' : 'p') + ' ' + (g > 0 ? '상승' : '하락');
    }
    function uread(list, o) {
      o = o || {};
      var J = window.GBR, out = [];
      if (!J) return out;
      list.slice(0, o.max || 4).forEach(function (x, si) {
        var A = x.A, n = A.v.length, d = x.d == null ? 1 : x.d, u = x.unit || '', kind = ukind(x), U = A.u;
        if (!n) return;
        var stepW = U === 'Q' ? '전 분기' : U === 'H' ? '전 반기' : U === 'M' ? '전월' : '전년', yW = U === 'Y' ? '전년' : U === 'M' ? '1년 전 같은 달' : '1년 전 같은 ' + UN[U];
        var lf = -1; for (var i = n - 1; i >= 0; i--) if (A.full[i]) { lf = i; break; }
        if (!A.full[n - 1]) { // 일부 달만 있는 마지막 기간: 1년 전 같은 달끼리만
          var p0 = A.py[n - 1], s0 = A.lab[n - 1] + ' ' + J.jo(x.name, '은', '는') + ' **' + ufmt(A.v[n - 1], d) + u + '**';
          out.push(p0 != null ? J.ro(s0) + ' ' + uchg(kind, A.v[n - 1], p0, d, '1년 전 같은 기간 ' + A.pyl[n - 1], u) : s0 + '임');
        }
        if (lf >= 0) {
          var parts = [], s1 = A.lab[lf] + ' ' + J.jo(x.name, '은', '는') + ' **' + ufmt(A.v[lf], d) + u + '**';
          if (U !== 'Y' && A.pv[lf] != null) parts.push(uchg(kind, A.v[lf], A.pv[lf], d, stepW, u));
          if (A.py[lf] != null) parts.push(uchg(kind, A.v[lf], A.py[lf], d, yW, u));
          parts = parts.filter(Boolean);
          out.push(parts.length ? J.ro(s1) + ' ' + parts.join(', ') : s1 + '임');
        }
        if (si === 0) {
          var F = []; for (var j = 0; j < n; j++) if (A.full[j]) F.push(j);
          if (F.length >= 3) {
            var ix = F[0], im = F[0];
            F.forEach(function (j) { if (urd(A.v[j], d) > urd(A.v[ix], d)) ix = j; if (urd(A.v[j], d) < urd(A.v[im], d)) im = j; });
            var part = A.full.filter(function (f) { return !f; }).length;
            out.push('고른 기간(' + (o.span || '') + ') ' + (part ? '자료가 다 있는 ' + (U === 'Y' ? '해' : UN[U]) + ' ' + F.length + '개 가운데 ' : '') + x.name + ' 최고는 ' + A.lab[ix] + ' ' + ufmt(A.v[ix], d) + u + ', 최저는 ' + A.lab[im] + ' ' + ufmt(A.v[im], d) + u);
          }
        }
      });
      return out;
    }
    /* CSV(단위를 바꿨을 때): 첫 줄에 단위와 묶는 방법, 둘째 줄 열 이름, 그다음 기간마다 한 줄(자료 전체 기간) */
    function ucsv(list, u) {
      var ks = {}, lab = {}, maps = list.map(function (x) { var m = {}; x.A.t.forEach(function (k, i) { ks[k] = 1; lab[k] = x.A.lab[i]; m[k] = x.A.v[i]; }); return m; });
      var head = ['단위: ' + UN[u] + ' · 묶는 방법: ' + list.map(function (x) { return x.name + ' ' + ruleLab(u, x.A.rule, x.A.baseRule, x.bn); }).join(', ') + ' · 일부 달만 있는 기간은 기간 이름 뒤 괄호에 그 달을 적음'];
      var rows = [['기간', '기간 이름'].concat(list.map(function (x) { return x.name + (x.unit ? '(' + x.unit + ')' : ''); }))];
      Object.keys(ks).sort().forEach(function (k) { rows.push([k, lab[k]].concat(maps.map(function (m) { return m[k] == null ? '' : Math.round(m[k] * 10000) / 10000; }))); });
      return { head: head, rows: rows };
    }
    /* 자동 검증용 기록(카드마다): 화면이 쓴 원계열과 묶는 방법 → tools/check/verify_readings.py 가 따로 묶어 해설을 다시 만든다 */
    function ureg(card, x, span) {
      if (!card) return;
      var R = card.__gbqu || (card.__gbqu = { span: span || '', s: [] });
      if (span) R.span = span;
      R.s.push({ name: x.name, u: x.A.u, nat: x.A.nat, rule: x.A.rule, br: x.A.baseRule, d: x.d == null ? 1 : x.d, unit: x.unit || '', kind: ukind(x), t: x.src.t, v: x.src.v, bt: x.base ? x.base.t : null, bv: x.base ? x.base.v : null, a: x.a || null, b: x.b || null });
    }
    function u0() { var m = /[?&#/]u=([MQHY])(?![A-Za-z])/.exec(location.search + location.hash); return m ? m[1] : ''; } // 주소에 적힌 단위(공유 링크·자동 검증)
    /* 화면 조건 줄의 단위 고르기: o {v, nat, only, onChange(u)} */
    function ubar(parent, o) {
      var l = el('label', 'q-unit'); l.appendChild(el('span', 'ec-bar-l', '단위'));
      var s = el('select', 'ec-sel'); s.setAttribute('aria-label', '시점 단위(월·분기·반기·연)');
      uopts(o.nat || 'M', o.only).forEach(function (x) { var op = new Option(x[1], x[0]); if (x[0] === ueff(o.v, o.nat, o.only)) op.selected = true; s.appendChild(op); });
      s.addEventListener('change', function () { var v = s.value; if (o.onChange) qdefer(parent, function () { o.onChange(v); }); });
      l.appendChild(s); parent.appendChild(l);
      return s;
    }
    /* 단위에 맞춘 빠른 단추: 고른 단위로 2개 시점 이상 되는 것만(월 3개월·분기 6개월·반기 1년·연 3년부터) */
    function upresets(P, u, freq) {
      var k = UM[u] / UM[freq || 'M'];
      if (!k || k <= 1) return P;
      return P.filter(function (p) { return !p[0] || (p[0] % k === 0 && p[0] / k >= 2); });
    }
    function upre(pre, P, u, freq) { // 빠른 단추 값이 이 단위로는 시점 하나뿐이면 그보다 긴 가장 짧은 단추
      if (pre == null || !u) return pre;
      var L = upresets(P, u, freq); if (L.some(function (p) { return +p[0] === +pre; })) return pre;
      var up = L.filter(function (p) { return p[0] && p[0] >= pre; }).sort(function (a, b) { return a[0] - b[0]; })[0];
      return up ? up[0] : 0;
    }
    function urange(ts, u, freq) { // 빠른 단추 값(자료 단위 시점 수) → 고른 단위의 기간 경계에 맞춘 [시작 칸, 끝 칸]
      var k = UM[u] / UM[freq || 'M'], n = ts.length;
      return function (v) {
        if (!v) return [0, n - 1];
        if (!(k > 1)) return [Math.max(0, n - v), n - 1];
        var L = kp(ts[n - 1], freq), q = pOf(L.e, u), y = L.y, cnt = v / k;
        q -= cnt - 1; while (q < 1) { q += 12 / UM[u]; y--; }
        var start = y * 100 + slotsOf(q, u, freq)[0];
        for (var i = 0; i < n; i++) { var p = kp(ts[i], freq); if (p.y * 100 + p.s >= start) return [i, n - 1]; }
        return [0, n - 1];
      };
    }
    /* ───── 데이터 고르기: 그래프·표 카드마다 같은 모양의 「데이터 고르기」(지표 고르기 · 보기 방식 · 값 변환 · 비교 지역 · 정렬과 상위 N) ─────
       화면은 카드마다 고를 수 있는 지표와 그 성격을 적어 준다(화면이 짐작하지 않음). 처음 열면 카드는 지금 그대로이고,
       무엇이든 바꾸면 이 공통 그리기가 그 카드의 그래프·표·그래프 읽기·CSV·보고서 그림을 맡는다(조건 띠 이름표와 주소도 함께 바뀜).
       GBQ.card(카드, {..., view: spec})
       시계열 spec { kind:'ts', nat:'M'|'Q'|'Y'(자료 단위), u:지금 단위, win:[시작 키, 끝 키], span:'2021.11~2026.10', reg:지역 코드, regName, regs:[[코드, 이름]](비교 후보), nat0:전국 코드,
                    popKey(코드)→인구 자료 코드, ms:[{k, name, unit, d, type, rule, ser(코드)→[{name, t, v}], parts, pc:1|10000, pcu, pcd, src}], m, g, t }
       한 시점 비교 spec { kind:'xs', at:'2026년 10월', focus:코드, popKey, py:인구 연도, ms:[{k, name, unit, d, type, rows()→[{k, name, v, pv}], pc, natV, total, src}], m, g, t, s, n }
       지표 종류(type)마다 쓸 수 있는 값 변환: flow 합계형(거래량·금액) · stock 잔량형(잔액·인구·사업체 수) · price 가격·환율 · index 지수(기준=100) · rate 비율(%) · chg 변동률(%) · pt 점수(BSI 등) */
    var VTF = { flow: ['raw', 'yoy', 'pop', 'r12', 'r12y', 'idx', 'cum', 'share', 'pc', 'nr'], stock: ['raw', 'yoy', 'pop', 'idx', 'share', 'pc', 'nr'], price: ['raw', 'yoy', 'pop', 'idx'], index: ['raw', 'yoy', 'pop', 'idx'],
      rate: ['raw', 'yoyd', 'popd'], chg: ['raw', 'r12c', 'cum'], pt: ['raw', 'yoyd', 'popd'] }; // r12·r12y·r12c: 그 달까지 12개월 합계·그 합계의 1년 전 대비·12개월 누적 변동률(월 자료를 월로 볼 때만)
    var XTF = { flow: ['raw', 'share', 'pc', 'nr', 'yoy', 'yoyd'], stock: ['raw', 'share', 'pc', 'nr', 'yoy', 'yoyd'], price: ['raw', 'nr', 'yoy'], index: ['raw', 'yoy'], rate: ['raw', 'yoyd'], chg: ['raw'], pt: ['raw', 'yoyd'] };
    var VS = {}, VSP = {}, VSH = null, VOPEN = {}, VWT = null, VFOC = null, VSPT = 0;
    function vcode(k) { var h = 5381; for (var i = 0; i < k.length; i++) h = ((h << 5) + h + k.charCodeAt(i)) >>> 0; return h.toString(36); }
    function vparse() { // 주소의 v 조각(공유 링크) → 카드 코드별 보기 상태
      var raw = hq(location.hash.slice(1)).v || '';
      if (raw === VSH) return;
      if (!raw && VSH && Date.now() - VSPT < 5000) return; // 화면이 막 열리며 주소를 v= 없이 다시 쓴 경우(공유 링크): 아직 카드에 쓰지 않은 보기는 잠깐 지킨다(곧 vwrite가 다시 붙임)
      VSH = raw; VSP = {}; VSPT = raw ? Date.now() : 0;
      raw.split('!').forEach(function (e) {
        var f = e.split('~'), o = {}; if (!f[0]) return;
        f.slice(1).forEach(function (x) { var k = x.charAt(0), v = x.slice(1); if (k === 'c') o.c = v.split(','); else if (k === 'n') o.n = +v || 0; else if ('mgtbsqf'.indexOf(k) >= 0) o[k] = v; });
        VSP[f[0]] = o;
      });
    }
    function vdef(sp) { // 처음 보기: 화면이 정한 값(그 단위·지표로 쓸 수 없는 값이면 원값 — 처음 보기는 늘 화면이 그린 그대로)
      if (sp.kind === 'list') return { m: sp.ms[0].k, g: 'table', t: 'raw', b: '', c: [], s: sp.s || '', n: sp.n == null ? 20 : +sp.n, q: '', f: '' }; // 목록: 정렬·보이기·검색·필터만
      var m0 = vms(sp, sp.m || (sp.ms[0] && sp.ms[0].k)), g0 = sp.g || (sp.kind === 'xs' ? 'rank' : 'line'), t0 = sp.t || 'raw';
      if (vtfs(sp, m0).indexOf(t0) < 0) t0 = 'raw';
      if (vviews(sp, m0).map(function (x) { return x[0]; }).indexOf(g0) < 0) g0 = sp.kind === 'xs' ? 'rank' : 'line';
      return { m: m0.k, g: g0, t: t0, b: '', c: vmulti(sp, m0) || sp.kind !== 'ts' ? [] : (sp.c0 || []).map(String).filter(function (x) { return x !== String(sp.reg) && (sp.regs || []).some(function (r) { return String(r[0]) === x; }); }).slice(0, 4), s: sp.s || 'd', n: sp.n == null ? 0 : +sp.n, q: '', f: '' }; } // c0: 화면이 처음부터 함께 그리는 비교 지역(예: 전국)
    function vms(sp, k) { return sp.ms.filter(function (m) { return m.k === k; })[0] || sp.ms[0]; }
    function vmulti(sp, m) { return !!(m.multi || m.parts); } // 계열이 여럿인 지표(비교 지역을 더하지 않음)
    function vtfs(sp, m) { // 이 지표로 쓸 수 있는 값 변환(지표 종류와 자료가 있는 것만)
      if (sp.kind === 'list') return ['raw'];
      var L = (sp.kind === 'xs' ? XTF : VTF)[m.type] || ['raw'];
      if (m.tf) L = L.filter(function (t) { return m.tf.indexOf(t) >= 0; });
      return L.filter(function (t) {
        if (t === 'share') return sp.kind === 'xs' ? m.sum !== false : !!m.parts;
        if (t === 'pc') return !!m.pc && !!sp.popKey;
        if (t === 'nr') return sp.kind === 'xs' ? m.natV != null : !!sp.nat0 && !vmulti(sp, m) && sp.reg !== sp.nat0 && !!(m.ser(sp.nat0) || []).length;
        if (t === 'yoy' || t === 'yoyd') return sp.kind !== 'xs' || !!m.prev;
        if (/^r12/.test(t)) return sp.kind !== 'xs' && sp.nat === 'M' && sp.u === 'M';
        return true;
      });
    }
    function vviews(sp, m) { return sp.kind === 'list' ? [['table', '표']] : sp.kind === 'xs' ? [['rank', '순위 막대'], ['table', '표']] : [['line', '선'], ['bar', '막대'], ['table', '표']].concat(sp.regs && sp.regs.length >= 3 && !(m && vmulti(sp, m)) ? [['rank', '지역 순위']] : []); } // 선·막대·표는 데이터 탐색기와 같은 말 // 계열이 여럿인 지표는 지역 순위 없음
    function vget(kid, sp) { // 지금 보기 상태(화면이 바뀌어 맞지 않는 값은 기본값으로)
      var d = vdef(sp), o = VS[kid] || {}, k;
      for (k in o) if (o[k] != null) d[k] = o[k];
      var m = vms(sp, d.m); d.m = m.k;
      if (vviews(sp, m).map(function (x) { return x[0]; }).indexOf(d.g) < 0) d.g = vviews(sp, m).map(function (x) { return x[0]; }).indexOf(sp.g || '') >= 0 ? sp.g : 'line';
      if (vtfs(sp, m).indexOf(d.t) < 0) d.t = vtfs(sp, m).indexOf(sp.t) >= 0 ? sp.t : 'raw';
      var ok = (sp.regs || []).map(function (r) { return String(r[0]); });
      d.c = sp.kind === 'ts' && !vmulti(sp, m) ? (d.c || []).slice(0, 4).map(function (x) { return x && ok.indexOf(String(x)) >= 0 && String(x) !== String(sp.reg) ? String(x) : ''; }) : [];
      while (d.c.length && !d.c[d.c.length - 1]) d.c.pop();
      return d;
    }
    function vsame(a, b) { return a.m === b.m && a.g === b.g && a.t === b.t && (a.t !== 'idx' || !a.b) && a.c.filter(Boolean).join(',') === b.c.filter(Boolean).join(',') && a.s === b.s && +a.n === +b.n && (a.q || '') === (b.q || '') && (a.f || '') === (b.f || ''); }
    function venc(kid, sp) {
      var s = vget(kid, sp), d = vdef(sp), f = [];
      if (vsame(s, d)) return '';
      if (s.m !== d.m) f.push('m' + s.m); if (s.g !== d.g) f.push('g' + s.g); if (s.t !== d.t) f.push('t' + s.t); if (s.t === 'idx' && s.b) f.push('b' + s.b);
      if (s.c.filter(Boolean).join(',') !== d.c.filter(Boolean).join(',')) f.push('c' + s.c.join(',')); if (s.s !== d.s) f.push('s' + s.s); if (+s.n !== +d.n) f.push('n' + s.n);
      if (s.q) f.push('q' + String(s.q).replace(/[~!\/]/g, ' ')); if (s.f) f.push('f' + String(s.f).replace(/[~!\/]/g, ' '));
      return vcode(kid) + '~' + f.join('~');
    }
    function vwrite() { // 주소에 지금 화면 카드들의 보기 상태(v=…)를 적는다(공유 링크가 같은 보기로 열리게)
      VWT = null; if (GHOST) return;
      var ent = []; Array.prototype.forEach.call(document.querySelectorAll('[data-gv]'), function (c) { var vw = c.closest('.view'); if (c.__gv && c.isConnected && !(vw && vw.hidden)) { var e = venc(c.__gv.kid, c.__gv.sp); if (e && ent.indexOf(e) < 0) ent.push(e); } });
      var v = ent.join('!'), parts = location.hash.slice(1).split('/').filter(function (p) { return p && !/^v=/.test(p); });
      if (!parts.length) return;
      if (v) parts.push('v=' + encodeURIComponent(v));
      var want = '#' + parts.join('/'); VSH = v;
      if (want !== location.hash) try { VWIN = true; history.replaceState(null, '', want); } catch (e) { /* 무시 */ } finally { VWIN = false; }
    }
    var VWIN = false;
    (function () { // 화면이 주소를 바꿔도(지역·비교 지역 등) 카드 보기(v=…)를 다시 붙인다
      try {
        var RS = history.replaceState;
        history.replaceState = function () { var r = RS.apply(history, arguments); if (!VWIN && VSH) vwriteSoon(); return r; };
      } catch (e) { /* 무시 */ }
      window.addEventListener('hashchange', function () { if (VSH && !/\/v=/.test(location.hash)) vwriteSoon(); });
    })();
    function vwriteSoon() { if (!VWT) VWT = setTimeout(vwrite, 60); }
    /* 인구(1인당·인구 1만 명당): 행정안전부 주민등록인구(연말), data/pop/pop.json */
    var POP = null, POPL = null;
    function popLoad() {
      if (POP) return Promise.resolve(POP);
      if (!POPL) { var vs = (document.querySelector('script[src*="assets/site.js"]') || {}).src || '', vm = /[?&]v=([^&]+)/.exec(vs); POPL = fetch('data/pop/pop.json' + (vm ? '?v=' + vm[1] : ''), { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { POP = j; return j; }); }
      return POPL;
    }
    function popOf(pk) { // 인구 자료 코드(여럿이면 해마다 더함, 예: 통합 전 광주+전남)
      if (!POP || !pk) return null; var ks = [].concat(pk); if (ks.some(function (k) { return !POP.r[k] || !POP.r[k].pop; })) return null;
      return { y: POP.meta.years.map(Number), v: POP.meta.years.map(function (y, i) { var t = 0; for (var j = 0; j < ks.length; j++) { var x = POP.r[ks[j]].pop[i]; if (x == null) return null; t += x; } return t; }) };
    }
    function popYear(y) { if (!POP) return null; var ys = POP.meta.years.map(Number).filter(function (x) { return x <= +y; }); return ys.length ? ys[ys.length - 1] : null; } // 자료 연도 이전의 가장 최근 인구 연도
    var POPSRC = '행정안전부 「주민등록인구현황」 연말 인구';
    /* 값 변환 이름 */
    function vstep(u) { return u === 'M' ? '전월' : u === 'Q' ? '전 분기' : u === 'H' ? '전 반기' : '전년'; }
    function pcl(m) { return m.pcl || (m.pc === 1 ? '1인당' : '인구 1만 명당'); }
    function vtfShort(t, m, sp) {
      var pp = m.unit === '%' ? '%p' : m.unit || 'p', nn = sp.natName || '전국';
      return { raw: '원값', yoy: '1년 전 대비', pop: vstep(sp.u) + ' 대비', yoyd: '1년 전 대비 증감', popd: vstep(sp.u) + ' 대비 증감', idx: '지수(기준=100)', r12: '12개월 합계', r12y: '12개월 합계 1년 전 대비', r12c: '12개월 누적',
        cum: '누적', share: '구성비', pc: pcl(m), nr: nn + ' 대비' }[t] || t; // 데이터 탐색기(assets/explorer.js)와 같은 말
    }
    function vtfLong(t, m, sp, bl) {
      var pp = m.unit === '%' ? '%p' : m.unit || 'p', nn = sp.natName || '전국';
      if (sp.kind === 'xs' && t === 'yoy') return '1년 전 대비 증감률(%)';
      return { raw: '원값', yoy: '1년 전 대비 증감률(%)', pop: vstep(sp.u) + ' 대비 증감률(%)', yoyd: '1년 전 대비 증감(' + pp + ')', popd: vstep(sp.u) + ' 대비 증감(' + pp + ')', r12: '최근 12개월 합계(그 달까지)', r12y: '최근 12개월 합계의 1년 전 대비 증감률(%)', r12c: '최근 12개월 누적 변동률(%)',
        idx: '지수(' + (bl || '기준 시점') + '=100)', cum: m.type === 'chg' ? '고른 기간 누적 변동률(%)' : '고른 기간 누적 합계', share: '구성비(%)', pc: pcl(m) + '(연말 주민등록인구로 나눔)', nr: nn + ' 대비 비율(%)' }[t] || t;
    }
    function vtfWord(t, m, sp) { // 문장 속 값 이름(괄호 단위 없이)
      return { raw: '', yoy: '1년 전 대비 증감률', pop: vstep(sp.u) + ' 대비 증감률', yoyd: '1년 전 대비 증감', popd: vstep(sp.u) + ' 대비 증감', idx: '지수', r12: '최근 12개월 합계', r12y: '최근 12개월 합계 1년 전 대비 증감률', r12c: '최근 12개월 누적 변동률', cum: m.type === 'chg' ? '누적 변동률' : '누적 합계', share: '구성비', pc: pcl(m), nr: (sp.natName || '전국') + ' 대비 비율' }[t] || '';
    }
    function vunit(t, m) { // 변환한 값의 단위·소수 자리·읽는 방법
      if (t === 'yoy' || t === 'pop' || t === 'share' || t === 'nr' || t === 'r12y') return { u: '%', d: 1, k: 'rate' };
      if (t === 'r12') return { u: m.unit || '', d: m.d == null ? 0 : m.d, k: 'amount' };
      if (t === 'r12c') return { u: '%', d: 2, k: 'rate' };
      if (t === 'yoyd' || t === 'popd') return m.unit === '%' ? { u: '%p', d: m.d == null ? 1 : m.d, k: 'rate' } : { u: m.unit || '', d: m.d == null ? 1 : m.d, k: 'index' };
      if (t === 'idx') return { u: '', d: 1, k: 'index' };
      if (t === 'cum') return m.type === 'chg' ? { u: '%', d: m.d == null ? 2 : m.d, k: 'rate' } : { u: m.unit || '', d: m.d == null ? 0 : m.d, k: m.kind || 'amount' };
      if (t === 'pc') return { u: m.pcu != null ? m.pcu : (m.unit || ''), d: m.pcd == null ? 1 : m.pcd, k: m.kind || 'amount' };
      return { u: m.unit || '', d: m.d == null ? 1 : m.d, k: m.kind || ({ flow: 'amount', stock: 'amount', price: 'price', index: 'price', rate: 'rate', chg: 'rate', pt: 'index' }[m.type] || 'price') };
    }
    /* 시계열 한 줄을 고른 단위로 묶고 값 변환(1년 전·전기 대비는 원값 수준끼리, 지수는 고른 기준 시점, 누적은 고른 기간 처음부터) */
    function vroll(s, tf) { // 그 달까지 12개월 합계(r12)·그 합계의 1년 전 대비(r12y)·12개월 누적 변동률(r12c): 12개월이 모두 있는 달만
      var mp = {}, out = { t: [], v: [] }, cm = tf === 'r12c';
      function key(mm) { var y = Math.floor(mm / 12), mo = mm % 12 + 1; return y + (mo < 10 ? '0' : '') + mo; }
      function mi2(k) { return +String(k).slice(0, 4) * 12 + (+String(k).slice(4, 6)) - 1; }
      s.t.forEach(function (k, i) { if (s.v[i] != null && isFinite(s.v[i])) mp[k] = +s.v[i]; });
      s.t.forEach(function (k) { var tot = cm ? 1 : 0, m0 = mi2(k); for (var j = 0; j < 12; j++) { var x = mp[key(m0 - j)]; if (x == null) return; tot = cm ? tot * (1 + x / 100) : tot + x; } out.t.push(k); out.v.push(cm ? (tot - 1) * 100 : tot); });
      if (tf !== 'r12y') return out;
      var rm = {}, y = { t: [], v: [] }; out.t.forEach(function (k, i) { rm[k] = out.v[i]; });
      out.t.forEach(function (k, i) { var b = rm[key(mi2(k) - 12)]; if (b) { y.t.push(k); y.v.push((out.v[i] / b - 1) * 100); } });
      return y;
    }
    function vtf(sp, m, st, s, X) {
      var tf = st.t;
      if (/^r12/.test(tf)) { var AR = agg(vroll(s, tf), { nat: 'M', u: 'M', rule: 'avg', a: sp.win[0], b: sp.win[1] }), o2 = { t: [], lab: [], v: [], full: [] }; AR.t.forEach(function (k, j) { o2.t.push(k); o2.lab.push(AR.lab[j]); o2.v.push(cl(AR.v[j])); o2.full.push(AR.full[j]); }); return o2; }
      var o = { nat: sp.nat, u: sp.u, rule: s.rule || m.rule || 'avg', a: sp.win[0], b: sp.win[1] };
      if (s.base) { o.base = s.base; o.baseRule = s.br || 'avg'; } // 계열마다 묶는 방법이 다른 지표(예: 물가 상승률은 지수를 묶어 1년 전과 견줌)
      if (/^(yoy|pop|yoyd|popd)$/.test(tf)) { o.base = s; o.baseRule = s.rule || m.rule || 'avg'; o.rule = tf; }
      var A = agg(s, o), out = { t: [], lab: [], v: [], full: [] }, i;
      var put = function (j, v) { if (v == null || !isFinite(v)) return; out.t.push(A.t[j]); out.lab.push(A.lab[j]); out.v.push(cl(v)); out.full.push(A.full[j]); };
      if (tf === 'idx') {
        var bi = -1; for (i = 0; i < A.t.length; i++) if (A.t[i] === st.bk) { bi = i; break; }
        if (bi < 0 || !A.full[bi] || !(A.v[bi] > 0)) return out;
        for (i = 0; i < A.t.length; i++) put(i, A.v[i] / A.v[bi] * 100);
      } else if (tf === 'cum') {
        var acc = m.type === 'chg' ? 1 : 0;
        for (i = 0; i < A.t.length; i++) { acc = m.type === 'chg' ? acc * (1 + A.v[i] / 100) : acc + A.v[i]; put(i, m.type === 'chg' ? (acc - 1) * 100 : acc); }
      } else if (tf === 'pc') {
        var P = X && X.pop; if (!P) return out;
        for (i = 0; i < A.t.length; i++) { var pj = P.y.indexOf(+String(A.t[i]).slice(0, 4)), pv = pj < 0 ? null : P.v[pj]; put(i, pv ? A.v[i] / pv * m.pc : null); }
      } else if (tf === 'nr') {
        var NA = X && X.nr ? agg(X.nr, { nat: sp.nat, u: sp.u, rule: m.rule || 'avg', a: sp.win[0], b: sp.win[1] }) : null; if (!NA) return out;
        var nm = {}; NA.t.forEach(function (k, j) { nm[k] = NA.v[j]; });
        for (i = 0; i < A.t.length; i++) put(i, nm[A.t[i]] ? A.v[i] / nm[A.t[i]] * 100 : null);
      } else for (i = 0; i < A.t.length; i++) put(i, A.v[i]);
      return out;
    }
    function vshare(lines) { // 구성비: 기간마다 모든 계열 값이 있는 기간만, 계열 합계 대비(%)
      var ks = {}; lines.forEach(function (L) { L.t.forEach(function (k, i) { (ks[k] = ks[k] || []).push(L.v[i]); }); });
      return lines.map(function (L) {
        var o = { t: [], lab: [], v: [], full: [] };
        L.t.forEach(function (k, i) { var a = ks[k]; if (a.length !== lines.length) return; var tot = a.reduce(function (x, y) { return x + y; }, 0); if (!(tot > 0)) return; o.t.push(k); o.lab.push(L.lab[i]); o.v.push(cl(L.v[i] / tot * 100)); o.full.push(L.full[i]); });
        o.name = L.name; o.slot = L.slot; o.code = L.code; return o;
      });
    }
    /* 그래프 읽기(보기 설정으로 바꾼 그래프): 보이는 숫자로만, 정해진 꼴로(tools/check/unit_check.py 가 따로 다시 만들어 맞춰 본다) */
    function vread(R) {
      var J = window.GBR, out = []; if (!J) return out;
      R.lines.slice(0, 5).forEach(function (L, i) {
        var n = L.v.length, u = L.lu != null ? L.lu : R.unit, d = L.ld != null ? L.ld : R.d; if (!n) return; // 단위가 다른 지표를 따로 그린 경우(작은 그래프 여럿)는 계열마다 제 단위로
        var s = L.lab[n - 1] + ' ' + J.jo(L.name, '은', '는') + ' **' + ufmt(L.v[n - 1], d) + u + '**';
        out.push(i === 0 && n > 1 ? J.ro(s) + ' ' + uchg(R.kind, L.v[n - 1], L.v[0], d, '고른 기간 첫 시점 ' + L.lab[0], u) : s + '임');
      });
      var L0 = R.lines[0], u = L0 && L0.lu != null ? L0.lu : R.unit, d = L0 && L0.ld != null ? L0.ld : R.d;
      if (L0 && L0.v.length >= 3) {
        var ix = 0, im = 0; L0.v.forEach(function (x, j) { if (urd(x, d) > urd(L0.v[ix], d)) ix = j; if (urd(x, d) < urd(L0.v[im], d)) im = j; });
        out.push('고른 기간(' + R.span + ') ' + L0.name + ' 최고는 ' + L0.lab[ix] + ' ' + ufmt(L0.v[ix], d) + u + ', 최저는 ' + L0.lab[im] + ' ' + ufmt(L0.v[im], d) + u);
      }
      if (L0 && R.lines.length >= 2 && L0.v.length && !R.nocmp) {
        var K = L0.t[L0.t.length - 1], KL = L0.lab[L0.lab.length - 1], it = [];
        R.lines.forEach(function (L) { var j = L.t.indexOf(K); if (j >= 0) it.push({ name: L.name, v: L.v[j], d: L.ld != null ? L.ld : R.d }); });
        if (it.length >= 2) {
          var srt = it.slice().sort(function (a, b) { return urd(b.v, b.d) - urd(a.v, a.d); }), w = R.cmp ? '곳' : '것', A1 = srt[0], Z1 = srt[srt.length - 1];
          if (urd(A1.v, A1.d) !== urd(Z1.v, Z1.d)) out.push(KL + ' 기준 가장 높은 ' + w + '은 ' + A1.name + '(' + ufmt(A1.v, A1.d) + R.unit + '), 가장 낮은 ' + w + '은 ' + Z1.name + '(' + ufmt(Z1.v, Z1.d) + R.unit + ')');
        }
      }
      return out;
    }
    function vrread(items, o) { // 순위: 상위 3곳·가장 낮은 곳, 고른 지역 순위
      var J = window.GBR, out = []; if (!J) return out;
      var d = o.d, u = o.unit, it = items.filter(function (x) { return x.v != null && isFinite(x.v); });
      if (it.length < 3) { // 값이 있는 곳이 두 곳 이하: 순위 대신 있는 곳을 그대로 적는다
        var w = o.item ? '개' : '곳', s2 = it.slice().sort(function (a, b) { return urd(b.v, d) - urd(a.v, d); });
        out.push(it.length ? o.lab + ' 기준 ' + o.what + ' 값이 있는 ' + (o.item ? '항목' : '곳') + '은 ' + s2.map(function (x) { return x.name + '(' + ufmt(x.v, d) + u + ')'; }).join(', ') + ' ' + (it.length === 1 ? '한 ' : '두 ') + w + '뿐'
          : o.lab + ' 기준 ' + o.what + ' 값이 있는 ' + (o.item ? '항목' : '곳') + '이 없음(공표하지 않았거나 없음)');
        return out;
      }
      var srt = it.slice().sort(function (a, b) { return urd(b.v, d) - urd(a.v, d); }), k = Math.min(3, srt.length - 1);
      out.push(o.lab + ' 기준 ' + o.what + ' 상위는 ' + srt.slice(0, k).map(function (x) { return x.name + '(' + ufmt(x.v, d) + u + ')'; }).join(', ') + (o.item ? ', 가장 낮은 것은 ' : ', 가장 낮은 곳은 ') + srt[srt.length - 1].name + '(' + ufmt(srt[srt.length - 1].v, d) + u + ')');
      var me = srt.filter(function (x) { return String(x.k) === String(o.focus); })[0];
      if (me) { // 보이는 값(반올림)이 같으면 같은 순위(공동)
        var mv = urd(me.v, d), pos = srt.filter(function (x) { return urd(x.v, d) > mv; }).length + 1, tie = srt.some(function (x) { return x !== me && urd(x.v, d) === mv; });
        out.push(J.jo(me.name, '은', '는') + ' ' + srt.length + (o.item ? '개' : '곳') + ' 가운데 **' + (tie ? '공동 ' : '') + pos + '위**(' + ufmt(me.v, d) + u + ')');
      }
      return out;
    }
    /* 그리기: 선 · 막대(기간마다) · 표 · 순위 막대. 색은 사이트 공통 범주 색(--g-1~--g-8, 밝은·어두운 화면 모두 검증한 순서) */
    function vticks(lo, hi, n) {
      var raw = (hi - lo) / n || 1, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
      var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
      for (var v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(8));
      return out;
    }
    function vtd(tks) { for (var d = 0; d < 3; d++) if (tks.every(function (t) { return Math.abs(t * Math.pow(10, d) - Math.round(t * Math.pow(10, d))) < 1e-6; })) return d; return 3; }
    function vshort(k, u) { k = String(k); return u === 'M' ? k.slice(2, 4) + '.' + k.slice(4, 6) : u === 'Q' ? k.slice(2, 4) + '.' + k.slice(-1) + '분기' : u === 'H' ? k.slice(2, 4) + '.' + (k.slice(-1) === '1' ? '상' : '하') : k.slice(0, 4); }
    function vlegend(box, lines) {
      if (lines.length < 2) return;
      var lg = el('div', 'legend gv-lg');
      lines.forEach(function (L) { var s = el('span'); s.appendChild(el('i', 'line gv-c' + L.slot)); s.appendChild(document.createTextNode(L.name)); lg.appendChild(s); });
      box.appendChild(lg);
    }
    function vchart(box, R, bars) { // 선(bars=false) 또는 기간마다 묶은 막대
      var keys = {}, lab = {}; R.lines.forEach(function (L) { L.t.forEach(function (k, i) { keys[k] = 1; lab[k] = L.lab[i]; }); });
      var K = Object.keys(keys).sort(), n = K.length; if (!n) { box.appendChild(el('p', 'note', '고른 조건에는 그릴 자료가 없습니다.')); return; }
      var W = Math.max(R.small ? 240 : 290, Math.round(box.clientWidth || 560)), narrow = W < 520, H = R.small ? 170 : narrow ? 230 : 260, top = 14, bot = 26, d = R.d, u = R.unit;
      var all = []; R.lines.forEach(function (L) { all = all.concat(L.v); });
      if (bars && R.stack) all = [0, 100];
      var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
      if (bars || R.zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
      var pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.05 || 1; hi += pad; if (lo < 0 || !(bars || R.zero)) lo -= (bars || R.zero) && lo === 0 ? 0 : pad;
      var tks = vticks(lo, hi, narrow ? 4 : 5), td = Math.max(vtd(tks), 0);
      lo = Math.min(lo, tks[0]); hi = Math.max(hi, tks[tks.length - 1]);
      var endL = bars || narrow || R.small ? [] : R.lines.map(function (L) { var m = L.v.length; return m ? L.name + ' ' + ufmt(L.v[m - 1], L.ld != null ? L.ld : d) + u : ''; });
      var rw = endL.length ? Math.min(180, Math.max.apply(null, endL.map(function (x) { return twx(x, 12, 600); })) + 14) : 10;
      var lw = Math.max.apply(null, tks.map(function (t) { return tw(ufmt(t, td), 12); })) + 12;
      var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': R.aria || '' }, box);
      var x0 = lw, x1 = W - rw, cw = (x1 - x0) / (bars ? n : Math.max(1, n - 1));
      function X(i) { return bars ? x0 + cw * (i + 0.5) : n === 1 ? (x0 + x1) / 2 : x0 + i * cw; }
      function Y(v) { return top + (hi - v) / (hi - lo) * (H - top - bot); }
      tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, ufmt(t, td), '', 'end'); });
      // 가로 눈금: 해가 바뀌는 기간마다(글자가 겹치면 건너뜀), 기간이 짧으면 기간마다
      var yrs = []; K.forEach(function (k, i) { if (i === 0 || String(k).slice(0, 4) !== String(K[i - 1]).slice(0, 4)) yrs.push(i); });
      if (yrs.length >= 3 && R.u !== 'Y' && !/^(\d{4})(01|Q1|H1)$/.test(String(K[0]))) yrs.shift(); // 첫 기간이 그해 처음이 아니면 첫해 이름은 빼고 다음 해부터
      var tix = R.u === 'Y' || yrs.length < 3 ? K.map(function (k, i) { return i; }) : yrs, lastX = -1e9;
      tix.forEach(function (i) {
        var x = X(i), lb = R.u === 'Y' || tix === yrs ? String(K[i]).slice(0, 4) : vshort(K[i], R.u), w2 = tw(lb, 12);
        S('line', { x1: x, x2: x, y1: H - bot, y2: H - bot + 4, 'class': 'axis' }, svg);
        if (x - w2 / 2 < lastX + 8 || x + w2 / 2 > W) return;
        T(svg, x, H - 8, lb, '', 'middle'); lastX = x + w2 / 2;
      });
      var y0 = Y(Math.max(lo, Math.min(hi, 0)));
      if (lo < 0 && hi > 0 || bars) S('line', { x1: x0, x2: x1, y1: y0, y2: y0, 'class': 'axis' }, svg);
      var nl = R.lines.length, ends = [];
      if (bars && R.stack) { // 구성비: 기간마다 쌓은 막대(합 100%), 조각 사이 1px 바탕색 틈
        var sw = Math.max(1, Math.min(cw * 0.72, 26)), acc = {};
        R.lines.forEach(function (L) {
          L.t.forEach(function (k, j) { var i = K.indexOf(k), a0 = acc[k] || 0, a1 = a0 + L.v[j]; acc[k] = a1; var ya = Y(a1), yb = Y(a0); S('rect', { x: X(i) - sw / 2, y: ya, width: sw, height: Math.max(0, yb - ya - (a0 > 0 ? 1 : 0)), 'class': 'gv-bar gv-f' + L.slot }, svg); });
        });
      } else if (bars) {
        var gw = Math.min(cw * 0.78, 18 * nl + 2 * (nl - 1)), bw = Math.max(1, (gw - 2 * (nl - 1)) / nl);
        R.lines.forEach(function (L, li) {
          L.t.forEach(function (k, j) {
            var i = K.indexOf(k), v = L.v[j], x = X(i) - gw / 2 + li * (bw + (bw > 3 ? 2 : 0)), ya = Y(v), hh = Math.abs(ya - y0), r = Math.min(3, bw / 2, hh);
            var up = v >= 0, yt = up ? ya : y0, dd = hh < 0.6 ? 'M' + x + ',' + (y0 - 0.5) + 'h' + bw + 'v1h' + (-bw) + 'Z'
              : up ? 'M' + x + ',' + y0 + 'V' + (yt + r) + 'Q' + x + ',' + yt + ' ' + (x + r) + ',' + yt + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + yt + ' ' + (x + bw) + ',' + (yt + r) + 'V' + y0 + 'Z'
                : 'M' + x + ',' + y0 + 'V' + (ya - r) + 'Q' + x + ',' + ya + ' ' + (x + r) + ',' + ya + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + ya + ' ' + (x + bw) + ',' + (ya - r) + 'V' + y0 + 'Z';
            S('path', { d: dd, 'class': 'gv-bar gv-f' + L.slot }, svg);
          });
        });
      } else {
        R.lines.forEach(function (L) {
          if (!L.v.length) return;
          var dd = '', prev = -2;
          L.t.forEach(function (k, j) { var i = K.indexOf(k), x = X(i), y = Y(L.v[j]); dd += (i === prev + 1 && dd ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1); prev = i; });
          S('path', { d: dd, 'class': 'gv-l gv-c' + L.slot }, svg);
          var m = L.v.length, xe = X(K.indexOf(L.t[m - 1])), ye = Y(L.v[m - 1]);
          if (m === 1 || L.t.length < 40) L.t.forEach(function (k, j) { S('circle', { cx: X(K.indexOf(k)), cy: Y(L.v[j]), r: m === 1 ? 4 : 2.2, 'class': 'gv-d gv-c' + L.slot }, svg); });
          S('circle', { cx: xe, cy: ye, r: 4, 'class': 'gv-d gv-c' + L.slot }, svg);
          ends.push({ y: ye, t: endL[R.lines.indexOf(L)] });
        });
        if (endL.length) { ends.sort(function (a, b) { return a.y - b.y; }); for (var e = 1; e < ends.length; e++) if (ends[e].y - ends[e - 1].y < 15) ends[e].y = ends[e - 1].y + 15; ends.forEach(function (x) { if (x.t) T(svg, x1 + 8, x.y + 4, x.t, 'strong', 'start'); }); }
      }
      // 마우스·손가락·방향 키를 따라가는 세로선과 값 상자
      var hair = S('line', { x1: 0, x2: 0, y1: top, y2: H - bot, 'class': 'hair' }, svg); hair.style.display = 'none';
      var hit = S('rect', { x: x0, y: top, width: Math.max(1, x1 - x0), height: H - top - bot, 'class': 'hit', tabindex: 0 }, svg), cur = null;
      hit.setAttribute('aria-label', (R.aria || '') + ': 방향 키로 기간을 옮기며 값 보기');
      function at(i) {
        cur = i; var x = X(i); hair.style.display = ''; hair.setAttribute('x1', x); hair.setAttribute('x2', x);
        var info = { title: lab[K[i]], rows: R.lines.map(function (L) { var j = L.t.indexOf(K[i]); return [L.name, j < 0 ? '–' : ufmt(L.v[j], L.ld != null ? L.ld : d) + u]; }) };
        var bx = box.getBoundingClientRect(), sv = svg.getBoundingClientRect(), k2 = sv.width / W;
        showTip(box, info, x * k2 + (sv.left - bx.left), (top + 4) * k2 + (sv.top - bx.top));
      }
      function off() { cur = null; hair.style.display = 'none'; hideTip(box); }
      function move(e) { var sv = svg.getBoundingClientRect(), x = (e.clientX - sv.left) * (W / sv.width), i = bars ? Math.floor((x - x0) / cw) : Math.round((x - x0) / cw); i = Math.max(0, Math.min(n - 1, n === 1 ? 0 : i)); if (i !== cur) at(i); }
      hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', off);
      hit.addEventListener('focus', function () { at(n - 1); }); hit.addEventListener('blur', off);
      hit.addEventListener('keydown', function (e) { var s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!s) return; e.preventDefault(); at(Math.max(0, Math.min(n - 1, (cur == null ? n - 1 : cur) + s))); });
    }
    function vtable(box, head, rows, numFrom) {
      var wrap = el('div', 'table-wrap gv-tw'), tb = el('table', 'mini gv-tbl'), th = el('thead'), tr = el('tr');
      head.forEach(function (x, i) { var e = el('th', i >= numFrom ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
      var bd = el('tbody'); rows.forEach(function (r) { var rr = el('tr', r.on ? 'on' : null); r.cells.forEach(function (x, i) { rr.appendChild(el('td', i >= numFrom ? 'num' : null, x)); }); bd.appendChild(rr); });
      tb.appendChild(bd); wrap.appendChild(tb); box.appendChild(wrap);
    }
    function vrank(box, items, o) { // 가로 순위 막대: items [{name, v, slot(강조 색) | 0}]
      var W = Math.max(290, Math.round(box.clientWidth || 560)), rh = 24, bh = 14, top = 6, d = o.d, u = o.unit;
      var lw = Math.max.apply(null, items.map(function (r) { return twx(r.name, 12, r.slot ? 700 : 400); })) + 12;
      var vw = Math.max.apply(null, items.map(function (r) { return twx(ufmt(r.v, d) + u, 12, 600); })) + 10;
      var lo = Math.min(0, Math.min.apply(null, items.map(function (r) { return r.v; }))), hi = Math.max(0, Math.max.apply(null, items.map(function (r) { return r.v; }))); if (hi === lo) hi = lo + 1;
      var H = top + items.length * rh + 6, svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.aria || '' }, box), x0 = lw, x1 = W - vw;
      function X(v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); }
      var xb = X(0);
      items.forEach(function (r, i) {
        var y = top + i * rh + (rh - bh) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
        S('rect', { x: 0, y: top + i * rh, width: W, height: rh, 'class': 'hit' }, g);
        T(g, x0 - 8, y + bh / 2 + 4, r.name, r.slot ? 'strong' : 'ink', 'end');
        var xa = Math.min(X(r.v), xb), xz = Math.max(X(r.v), xb), bw = Math.max(1, xz - xa), rr = Math.min(4, bw / 2, bh / 2), pos = r.v >= 0;
        var dd = pos ? 'M' + xa + ',' + y + 'H' + (xz - rr) + 'Q' + xz + ',' + y + ' ' + xz + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xz + ',' + (y + bh) + ' ' + (xz - rr) + ',' + (y + bh) + 'H' + xa + 'Z'
          : 'M' + xz + ',' + y + 'H' + (xa + rr) + 'Q' + xa + ',' + y + ' ' + xa + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xa + ',' + (y + bh) + ' ' + (xa + rr) + ',' + (y + bh) + 'H' + xz + 'Z';
        S('path', { d: dd, 'class': 'gv-bar ' + (r.slot ? 'gv-f' + r.slot : 'gv-mu') }, g);
        T(g, pos ? xz + 6 : xb + 6, y + bh / 2 + 4, ufmt(r.v, d) + u, r.slot ? 'strong' : 'ink halo', 'start');
        bindTip(box, g, { title: r.name, rows: [[o.what, ufmt(r.v, d) + u]].concat(r.raw != null && o.rawName ? [[o.rawName, ufmt(r.raw, o.rawD) + o.rawU]] : []) });
      });
      S('line', { x1: xb, x2: xb, y1: top - 2, y2: top + items.length * rh, 'class': 'axis' }, svg);
    }
    function vsort(items, s, n) {
      var it = items.slice();
      if (s === 'k') it.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ko'); });
      else it.sort(function (a, b) { return s === 'a' ? a.v - b.v : b.v - a.v; });
      return n ? it.slice(0, n) : it;
    }
    function vcsv(name, head, rows) {
      var lines = head.concat(rows).map(function (r) { return r.map(function (x) { x = x == null ? '' : String(x); return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(','); });
      var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      var a = el('a'); a.href = url; a.download = String(name).replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    }
    function r6(x) { return x == null || !isFinite(x) ? '' : Math.round(x * 1e6) / 1e6; }
    function vprop(c, k) { // 보고서·자동 검증이 읽는 카드 값(_read·_rep·_tbl): 보기 설정을 쓰는 동안만 그 값으로
      if (c['__gvp' + k]) return;
      var keep = c[k];
      try {
        Object.defineProperty(c, k, { configurable: true, get: function () { return this.classList.contains('gv-on') && this['__gv' + k] !== undefined ? this['__gv' + k] : this['__m' + k]; }, set: function (v) { this['__m' + k] = v; } });
        c['__m' + k] = keep; c['__gvp' + k] = 1;
      } catch (e) { /* 무시 */ }
    }
    /* 카드 하나를 지금 보기 상태로 다시 그린다(기본이면 화면이 그린 그대로 되돌린다) */
    function vapply(c) {
      var G = c.__gv; if (!G || !c.isConnected && !GHOST) return;
      var sp = G.sp, st = vget(G.kid, sp), d0 = vdef(sp), m = vms(sp, st.m), q = G.q;
      var old = c.querySelector(':scope > .gv-out'); if (old) old.remove();
      ['_read', '_rep', '_tbl'].forEach(function (k) { vprop(c, k); c['__gv' + k] = undefined; });
      c.__gbqv = null;
      var lv = q && q.querySelector('.qc-v');
      if (vsame(st, d0)) { c.classList.remove('gv-on', 'gv-src'); if (lv) lv.textContent = G.label0 || ''; vpanel(c); return; }
      var out = el('div', 'gv-out'); out.setAttribute('aria-live', 'polite');
      if (q && q.parentNode === c) c.insertBefore(out, q.nextSibling); else { var tp = c.querySelector(':scope > .card-top'); c.insertBefore(out, tp ? tp.nextSibling : c.firstChild); }
      c.classList.add('gv-on'); c.classList.toggle('gv-src', !!m.src);
      if (m.need) { // 아직 받지 않은 지역 자료가 있으면 받은 뒤 다시 그린다
        var cds = sp.kind === 'ts' ? [sp.reg].concat(st.c.filter(Boolean), st.g === 'rank' ? (sp.regs || []).map(function (r) { return String(r[0]); }).filter(function (x) { return !sp.rankRegs || sp.rankRegs.indexOf(x) >= 0; }) : [], st.t === 'nr' && sp.nat0 ? [sp.nat0] : []) : [];
        var pr = m.need(cds);
        if (pr && typeof pr.then === 'function') { out.appendChild(el('p', 'note', '고른 지역 자료를 불러오는 중입니다.')); pr.then(function () { vapply(c); }, function () { out.textContent = ''; out.appendChild(el('p', 'note', '자료를 불러오지 못했습니다. 잠시 뒤 다시 골라 주세요.')); }); vpanel(c); return; }
      }
      var need = st.t === 'pc' && !POP;
      if (need) { out.appendChild(el('p', 'note', '인구 자료를 불러오는 중입니다.')); popLoad().then(function () { vapply(c); }, function () { out.textContent = ''; out.appendChild(el('p', 'note', '인구 자료를 불러오지 못했습니다. 잠시 뒤 다시 골라 주세요.')); }); vpanel(c); return; }
      try { (sp.kind === 'list' ? vdrawL : sp.kind === 'xs' ? vdrawX : vdrawT)(c, out, sp, st, m); } catch (e) { if (window.console) console.error(e); out.textContent = ''; out.appendChild(el('p', 'note', '이 조건으로는 그릴 수 없습니다. 「처음 보기로」를 눌러 주세요.')); }
      vpanel(c);
    }
    /* 목록(이름 목록·명단): 화면이 그린 표의 줄을 그대로 받아 정렬·보이기·검색·필터(바꾸는 값은 없음) */
    function vtxt(x) { return x == null ? '' : typeof x === 'object' ? String(x.text != null ? x.text : '') : String(x); }
    function vnum(x) { var m0 = String(x).replace(/,/g, '').replace(/\u2212/g, '-').match(/-?\d+(\.\d+)?/); return m0 ? parseFloat(m0[0]) : null; }
    function vlist(c, sp) { var D = sp.data ? sp.data(c) : c.__list; return D && D.head && D.rows ? { head: D.head.map(vtxt), nT: D.nText || 1, rows: D.rows.map(function (r) { return (r.cells || r).map(vtxt); }) } : null; }
    function vlrun(L, st) { // 검색·필터·정렬(같은 값이면 화면 순서, 빈 값은 뒤로)
      var q = String(st.q || '').trim().toLowerCase(), fm = /^(\d+)=(.*)$/.exec(st.f || ''), fi = fm ? +fm[1] : -1, fv = fm ? fm[2] : '';
      if (fi >= L.head.length) fi = -1;
      var rows = L.rows.filter(function (r) { return (!q || r.some(function (x) { return x.toLowerCase().indexOf(q) >= 0; })) && (fi < 0 || r[fi] === fv); });
      var sm = /^(\d+):([ad])$/.exec(st.s || ''), si = sm ? +sm[1] : -1, sd = sm ? sm[2] : 'd', num = false;
      if (si >= 0 && si < L.head.length) {
        num = si >= L.nT && rows.some(function (r) { return vnum(r[si]) != null; });
        var k = rows.map(function (r, i) { return { r: r, i: i, v: num ? vnum(r[si]) : r[si] }; });
        k.sort(function (a, b) {
          if (a.v == null || a.v === '') return b.v == null || b.v === '' ? a.i - b.i : 1; if (b.v == null || b.v === '') return -1;
          var d = num ? a.v - b.v : (a.v < b.v ? -1 : a.v > b.v ? 1 : 0); return (sd === 'd' ? -d : d) || a.i - b.i;
        });
        rows = k.map(function (x) { return x.r; });
      } else si = -1;
      return { rows: rows, q: q, fi: fi, fv: fv, si: si, sd: sd, num: num };
    }
    function vlread(L, R, st, unit, nm) {
      var J = window.GBR, out = []; if (!J) return out;
      var cond = []; if (R.q) cond.push('‘' + String(st.q).trim() + '’ 검색'); if (R.fi >= 0) cond.push(L.head[R.fi] + ' ' + R.fv);
      out.push(cond.length ? '조건(' + cond.join(', ') + ')에 맞는 ' + J.jo(nm, '은', '는') + ' **' + ufmt(R.rows.length, 0) + unit + '**(전체 ' + ufmt(L.rows.length, 0) + unit + ')' : J.jo(nm, '은', '는') + ' 전체 **' + ufmt(L.rows.length, 0) + unit + '**');
      if (R.si >= 0 && R.num) { var tp = R.rows.filter(function (r) { return vnum(r[R.si]) != null; }).slice(0, 3); if (tp.length) out.push(L.head[R.si] + (R.sd === 'd' ? ' 큰 순' : ' 작은 순') + ' 앞쪽은 ' + tp.map(function (r) { return r[0] + '(' + r[R.si] + ')'; }).join(', ')); }
      return out;
    }
    function vdrawL(c, out, sp, st, m) {
      var L = vlist(c, sp);
      if (!L) { out.appendChild(el('p', 'note', c.__list === null ? '이 조건에는 목록이 없습니다. 「처음 보기로」를 눌러 주세요.' : '목록을 불러오는 중입니다.')); c.__gvwait = 1; return; }
      var R = vlrun(L, st), unit = sp.unitWord || '건', shown = st.n ? R.rows.slice(0, st.n) : R.rows.slice(0, 500);
      G_label(c, lab(c.__gv.label0 || '', R.q ? '‘' + String(st.q).trim() + '’ 검색' : '', R.fi >= 0 ? L.head[R.fi] + ' ' + R.fv : '', R.si >= 0 ? L.head[R.si] + (R.sd === 'd' ? ' 내림차순' : ' 오름차순') : '', st.n ? '앞 ' + st.n + unit : ''));
      out.appendChild(el('p', 'gv-cap', '전체 ' + ufmt(L.rows.length, 0) + unit + ' 가운데 조건에 맞는 ' + ufmt(R.rows.length, 0) + unit + (shown.length < R.rows.length ? ' · 표에는 앞 ' + ufmt(shown.length, 0) + unit + '(CSV에는 모두)' : '')));
      vtable(out, L.head, shown.map(function (r) { return { cells: r }; }), L.nT); out.lastChild.classList.add('gv-ltw');
      var reads = vlread(L, R, st, unit, m.name);
      c.__gbqv = { kind: 'list', head: L.head, nT: L.nT, rows: L.rows, q: st.q || '', f: st.f || '', s: st.s || '', unit: unit, name: m.name, read: null };
      c.__gv_tbl = { head: L.head, widths: L.head.map(function (x, i) { return i < L.nT ? 2.2 : 1.4; }), rows: R.rows.slice(0, 40) };
      c.__gvcsv = function () {
        vcsv((G_title(c) || '목록') + '_목록', [['목록: ' + (G_title(c) || '') + (R.q ? ' · 검색: ' + String(st.q).trim() : '') + (R.fi >= 0 ? ' · 필터: ' + L.head[R.fi] + ' ' + R.fv : '') + (R.si >= 0 ? ' · 정렬: ' + L.head[R.si] + (R.sd === 'd' ? ' 내림차순' : ' 오름차순') : '') + ' · 전체 ' + L.rows.length + '건 중 ' + R.rows.length + '건'], L.head], R.rows);
      };
      vfoot(c, out, m, function () { c.__gvcsv(); }, G_title(c) || '목록', '');
      vbox(c, reads, out);
      c.__gv_read = reads.map(function (x) { return x.replace(/\*\*/g, ''); }); c.__gbqv.read = c.__gv_read;
      c.__gv_rep = { note: '', src: (c.__m_rep && c.__m_rep.src) || '', y: null };
    }
    function vlistSet(c, D) { // 화면이 목록 표를 그릴 때 그 줄을 남긴다(「데이터 고르기」가 켜져 있으면 다시 그림)
      if (!c) return; c.__list = D;
      if (c.__gv && c.classList.contains('gv-on')) { c.__gvwait = 0; setTimeout(function () { vapply(c); }, 0); }
      else if (c.__gv && VOPEN[c.__gv.kid]) vpanel(c); // 펼쳐 둔 칸에 필터·정렬 목록을 채운다
    }
    function vfoot(c, out, m, csvFn, csvName, extra) {
      var f = el('div', 'gv-foot');
      var b = el('button', 'csv gv-csv', 'CSV'); b.type = 'button'; b.title = '지금 보이는 변환 값으로 자료 전체를 CSV로 내려받기'; b.setAttribute('aria-label', csvName + ' CSV 내려받기');
      b.addEventListener('click', csvFn); f.appendChild(b);
      if (m.src) f.appendChild(el('p', 'src gv-s', '자료: ' + m.src.replace(/^자료\s*:\s*/, '')));
      else Array.prototype.forEach.call(c.querySelectorAll('p.src'), function (p) { if (!p.closest('.gv-out') && p.textContent.trim()) f.appendChild(el('p', 'src gv-s', p.textContent.trim())); }); // 화면이 적은 자료 줄을 그대로
      if (extra) f.appendChild(el('p', 'src gv-s', extra));
      out.appendChild(f);
    }
    function vdrawT(c, out, sp, st, m) {
      var cmpC = st.c.filter(Boolean), cmp = cmpC.length > 0, codes = [sp.reg].concat(st.c), RN = {};
      (sp.regs || []).forEach(function (r) { RN[String(r[0])] = r[1]; }); RN[String(sp.reg)] = RN[String(sp.reg)] || sp.regName || String(sp.reg);
      var U = vunit(st.t, m), raw = [], miss = [];
      // 지수 기준 시점: 고른 기간 안 다 찬 기간(첫 지역 기준)
      var A0 = agg((m.ser(sp.reg) || [])[0] || { t: [], v: [] }, { nat: sp.nat, u: sp.u, rule: m.rule || 'avg', a: sp.win[0], b: sp.win[1] }), bks = [];
      A0.t.forEach(function (k, i) { if (A0.full[i] && A0.v[i] > 0) bks.push([k, A0.lab[i]]); });
      st.bk = st.t === 'idx' ? (bks.filter(function (x) { return x[0] === st.b; })[0] || bks[0] || [''])[0] : '';
      var bl = (bks.filter(function (x) { return x[0] === st.bk; })[0] || [0, ''])[1];
      var dropN = /^(flow|stock)$/.test(m.type) && /^(raw|cum)$/.test(st.t) && sp.nat0 && String(sp.reg) !== String(sp.nat0) ? (sp.regs || []).filter(function (r) { return String(r[0]) === String(sp.nat0); }).map(function (r) { return r[1]; })[0] || '' : '';
      codes.forEach(function (code, ci) {
        if (ci > 0 && !code) return;
        if (ci > 0 && dropN && String(code) === String(sp.nat0)) return; // 합계·잔량의 원값은 전국 합계와 크기가 달라 한 눈금에 그리지 않는다
        var S0 = m.ser(code) || [];
        if (!S0.length) { if (ci > 0) miss.push(RN[code] || code); return; }
        (cmp || !vmulti(sp, m) ? S0.slice(0, 1) : S0.slice(0, 8)).forEach(function (s, si) {
          var pk = sp.popKey ? sp.popKey(code) : null, X = { pop: st.t === 'pc' ? popOf(pk) : null, nr: st.t === 'nr' ? (m.ser(sp.nat0) || [])[0] : null };
          var L = vtf(sp, m, st, s, X); L.name = cmp || (!vmulti(sp, m) && sp.cmpName) ? RN[code] || code : vmulti(sp, m) ? s.name : (m.short || m.name); L.code = code; L.slot = cmp ? (ci === 0 ? 1 : ci + 1) : si + 1;
          if (m.sm && st.t === 'raw') { L.lu = s.unit != null ? s.unit : (m.unit || ''); L.ld = s.d != null ? s.d : (m.d == null ? 1 : m.d); } // 단위·크기가 다른 계열: 원값은 작은 그래프 여럿으로
          else if (st.t === 'raw' && s.d != null) L.ld = s.d; // 계열마다 소수 자리가 다른 원값(예: 물가 상승률 1자리·기준금리 2자리)
          L.src = s; L.pop = X.pop; L.nrs = X.nr; L.pk = pk;
          if (!L.v.length && ci > 0) miss.push(RN[code] || code);
          raw.push(L);
        });
      });
      var lines = st.t === 'share' ? vshare(raw).map(function (L, i) { L.src = raw[i].src; return L; }) : raw;
      lines = lines.filter(function (L, i) { return L.v.length || i === 0; });
      var mainName = RN[String(sp.reg)] || '', regLab = cmp ? codes.filter(Boolean).map(function (x) { return RN[x] || x; }).join('·') : mainName;
      var tfl = vtfLong(st.t, m, sp, bl), uLab = sp.u === sp.nat ? UN[sp.u] : ulab(sp.u, [[m.name, m.rule || 'avg']]); // 자료 단위 그대로면 단위 이름만
      G_label(c, lab(regLab, sp.span, uLab, m.short || m.name, st.t === 'raw' ? '' : vtfShort(st.t, m, sp)));
      var sub = el('p', 'sub gv-sub'); sub.textContent = m.name + (st.t === 'raw' ? '' : ' · ' + tfl) + (st.t === 'pc' ? ' · ' + POPSRC : '') + (st.t === 'nr' ? ' · ' + (sp.natName || '전국') + ' 값 = 100' : '') + (st.t === 'idx' ? ' · 기준 시점은 「데이터 고르기」에서 고릅니다' : '');
      out.appendChild(sub);
      if (miss.length) out.appendChild(el('p', 'note gv-miss', miss.join('·') + '는 이 지표 자료가 없어 그래프에서 뺐습니다.'));
      if (dropN && st.c.indexOf(String(sp.nat0)) >= 0 && st.g !== 'rank') out.appendChild(el('p', 'note gv-miss', dropN + ' 값은 지역 값과 크기가 달라 원값·누적 그래프에서는 뺐습니다. ' + dropN + '과 견주려면 값을 「' + (sp.natName || '전국') + ' 대비(%)」·「지수」' + (m.pc ? '·「' + pcl(m) + '」' : '') + '·「1년 전 대비(%)」로 바꿔 보세요.'));
      var SM = !!(m.sm && st.t === 'raw' && lines.length > 1);
      var R = { lines: lines, unit: U.u, d: U.d, kind: U.k, span: sp.span, cmp: cmp, u: sp.u, aria: regLab + ' ' + m.name + ' ' + tfl, zero: st.t === 'share', stack: st.t === 'share' && lines.length > 1, nocmp: SM };
      var reads;
      if (st.g === 'rank') {
        var K = lines[0] && lines[0].t.length ? lines[0].t[lines[0].t.length - 1] : null, KL = lines[0] && lines[0].lab.length ? lines[0].lab[lines[0].lab.length - 1] : '';
        var items = [], recs = [];
        var RR = (sp.regs || []).filter(function (r) { return !sp.rankRegs || sp.rankRegs.indexOf(String(r[0])) >= 0; });
        RR.forEach(function (r) {
          var code = String(r[0]); if (code === String(sp.nat0)) return;
          var s = (m.ser(code) || [])[0]; if (!s) return;
          var pk = sp.popKey ? sp.popKey(code) : null, X = { pop: st.t === 'pc' ? popOf(pk) : null, nr: st.t === 'nr' ? (m.ser(sp.nat0) || [])[0] : null };
          var L = vtf(sp, m, st, s, X), j = L.t.indexOf(K); if (j < 0) return;
          var ci = codes.indexOf(code), slot = ci === 0 ? 1 : ci > 0 ? ci + 1 : 0;
          items.push({ k: code, name: r[1], v: L.v[j], slot: slot }); recs.push({ k: code, name: r[1], t: s.t, v: s.v, pop: X.pop, nr: X.nr ? { t: X.nr.t, v: X.nr.v } : null });
        });
        (sp.dedupe || []).forEach(function (dd) { if (items.some(function (x) { return x.k === dd[0]; })) { items = items.filter(function (x) { return dd[1].indexOf(x.k) < 0; }); recs = recs.filter(function (x) { return dd[1].indexOf(x.k) < 0; }); } }); // 통합 지역이 있으면 통합 전 지역은 뺀다
        var what = (m.short || m.name) + (st.t === 'raw' ? '' : ' ' + vtfWord(st.t, m, sp));
        out.appendChild(el('p', 'gv-cap', KL + ' 기준 · ' + items.length + '개 지역 · ' + (st.s === 'a' ? '작은 값부터' : st.s === 'k' ? '이름순' : '큰 값부터') + (st.n ? ' 상위 ' + st.n + '곳' : '')));
        var bx = el('div', 'chart gv-chart'); out.appendChild(bx);
        vrank(bx, vsort(items, st.s, st.n), { d: U.d, unit: U.u, what: what, aria: KL + ' ' + what + ' 지역 순위' });
        reads = vrread(items, { lab: KL, what: what, focus: sp.reg, d: U.d, unit: U.u });
        c.__gbqv = { kind: 'rank', tf: st.t, nat: sp.nat, u: sp.u, a: sp.win[0], b: sp.win[1], rule: m.rule || 'avg', type: m.type, d: U.d, unit: U.u, pc: m.pc || 0, bk: st.bk, K: K, lab: KL, what: what, focus: String(sp.reg), items: recs, lines: lines.map(function (L) { return { name: L.name, code: L.code }; }) };
        c.__gv_tbl = { head: ['순위', '지역', what + (U.u ? '(' + U.u + ')' : '')], widths: [1, 3, 3], rows: vsort(items, st.s, 0).map(function (x, i) { return [String(i + 1), x.name, ufmt(x.v, U.d) + U.u]; }) };
        c.__gvcsv = function () {
          var srt = vsort(items, 'd', 0);
          vcsv((G_title(c) || m.name) + '_' + KL + '_지역순위', [['지표: ' + m.name + ' · 값: ' + tfl + ' · 단위: ' + (uLab || '월') + ' · 기준 시점: ' + KL + (st.t === 'pc' ? ' · 인구: ' + POPSRC : '') + (m.src ? ' · 자료: ' + m.src.replace(/^자료\s*:\s*/, '') : '')], ['순위', '지역', what + (U.u ? '(' + U.u + ')' : '')]],
            srt.map(function (x, i) { return [i + 1, x.name, r6(x.v)]; }));
        };
      } else {
        if (!SM) vlegend(out, lines);
        if (st.g === 'table') {
          var keys = {}, lb = {}; lines.forEach(function (L) { L.t.forEach(function (k, i) { keys[k] = 1; lb[k] = L.lab[i]; }); });
          var KS = Object.keys(keys).sort(); if (st.s !== 'a') KS.reverse();
          var hu = function (L) { var uu = L.lu != null ? L.lu : U.u; return L.name + (uu ? '(' + uu + ')' : ''); }, cv = function (L, k) { var j = L.t.indexOf(k); return j < 0 ? '–' : ufmt(L.v[j], L.ld != null ? L.ld : U.d); };
          vtable(out, ['기간'].concat(lines.map(hu)), KS.map(function (k) { return { cells: [lb[k]].concat(lines.map(function (L) { return cv(L, k); })) }; }), 1);
          c.__gv_tbl = { head: ['기간'].concat(lines.map(hu)), widths: [2].concat(lines.map(function () { return 2; })), rows: KS.slice(0, 40).map(function (k) { return [lb[k]].concat(lines.map(function (L) { return cv(L, k); })); }) };
        } else if (SM) { // 작은 그래프 여럿(계열마다 제 단위·눈금)
          var gr = el('div', 'gv-sm'); out.appendChild(gr);
          lines.map(function (L) { // 칸을 모두 붙인 뒤에 그려야 그림이 칸 너비에 맞는다
            var cell = el('div', 'gv-smi'), n2 = L.v.length, uu = L.lu || '';
            var hd = el('p', 'gv-smh'); hd.appendChild(el('b', null, L.name)); if (n2) hd.appendChild(el('span', null, L.lab[n2 - 1] + ' ' + ufmt(L.v[n2 - 1], L.ld) + (uu ? ' ' + uu : ''))); cell.appendChild(hd);
            var bx3 = el('div', 'chart gv-chart'); cell.appendChild(bx3); gr.appendChild(cell);
            return [bx3, L, uu];
          }).forEach(function (x) {
            var L = x[1], uu = x[2], L2 = {}; for (var k2 in L) L2[k2] = L[k2]; L2.slot = 1;
            vchart(x[0], { lines: [L2], unit: uu ? ' ' + uu : '', d: L.ld, u: sp.u, aria: L.name + (uu ? '(' + uu + ')' : ''), small: true }, st.g === 'bar');
          });
        } else { var bx2 = el('div', 'chart gv-chart'); out.appendChild(bx2); vchart(bx2, R, st.g === 'bar'); }
        reads = vread(R);
        c.__gbqv = { kind: 'ts', tf: st.t, nat: sp.nat, u: sp.u, a: sp.win[0], b: sp.win[1], rule: m.rule || 'avg', type: m.type, d: U.d, unit: U.u, rk: U.k, pc: m.pc || 0, bk: st.bk, span: sp.span, cmp: cmp,
          nocmp: SM, lines: raw.map(function (L) { return { name: L.name, t: L.src.t, v: L.src.v, rule: L.src.rule || null, bt: L.src.base ? L.src.base.t : null, bv: L.src.base ? L.src.base.v : null, br: L.src.br || null, lu: L.lu == null ? null : L.lu, ld: L.ld == null ? null : L.ld, pop: L.pop, nr: L.nrs ? { t: L.nrs.t, v: L.nrs.v } : null }; }) };
        c.__gvcsv = function () { // 자료 전체 기간(누적은 고른 기간 처음부터)
          var sp2 = {}; for (var k in sp) sp2[k] = sp[k]; if (st.t !== 'cum') sp2.win = [null, null];
          var full = raw.map(function (L) { var F = vtf(sp2, m, st, L.src, { pop: L.pop, nr: L.nrs }); F.name = L.name; return F; });
          if (st.t === 'share') full = vshare(full).map(function (F, i) { F.name = full[i].name; return F; });
          var ks = {}, lb2 = {}; full.forEach(function (F) { F.t.forEach(function (k, i) { ks[k] = 1; lb2[k] = F.lab[i]; }); });
          vcsv((G_title(c) || m.name) + '_' + (st.t === 'raw' ? '원값' : vtfShort(st.t, m, sp).replace(/[()%]/g, '')), [['지표: ' + m.name + ' · 지역: ' + regLab + ' · 값: ' + tfl + ' · 단위: ' + (uLab || '월') + ' · 묶는 방법: ' + (ruleLab(sp.u, m.rule || 'avg') || '자료 그대로') + (st.t === 'cum' ? ' · 기간: ' + sp.span : ' · 기간: 자료 전체') + (st.t === 'pc' ? ' · 인구: ' + POPSRC : '') + (m.src ? ' · 자료: ' + m.src.replace(/^자료\s*:\s*/, '') : '')],
            ['기간', '기간 이름'].concat(full.map(function (F) { return F.name + (U.u ? '(' + U.u + ')' : ''); }))],
            Object.keys(ks).sort().map(function (k) { return [k, lb2[k]].concat(full.map(function (F) { var j = F.t.indexOf(k); return j < 0 ? '' : r6(F.v[j]); })); }));
        };
      }
      vfoot(c, out, m, function () { c.__gvcsv(); }, G_title(c) || m.name, st.t === 'pc' ? '인구: ' + POPSRC + '(그해 값으로 나눔).' : '');
      vbox(c, reads, out);
      c.__gv_read = (reads || []).map(function (x) { return x.replace(/\*\*/g, ''); });
      c.__gv_rep = { note: m.name + ' · ' + tfl + (st.t === 'pc' ? '(' + POPSRC + ')' : ''), src: m.src ? m.src.replace(/^자료\s*:\s*/, '') : (c.__m_rep && c.__m_rep.src) || '', y: null };
      if (c.__gbqv) c.__gbqv.read = c.__gv_read;
    }
    function vdrawX(c, out, sp, st, m) {
      var U = vunit(st.t, m), rows = (m.rows() || []).filter(function (r) { return r.v != null && isFinite(r.v); }), AT = m.at || sp.at, PY = m.py || sp.py || (st.t === 'pc' ? popYear(m.y || sp.y || 9999) : null);
      var tot = m.total != null ? m.total : rows.reduce(function (a, r) { return a + r.v; }, 0), recs = [];
      var items = rows.map(function (r) {
        var v = r.v, pk = sp.popKey ? sp.popKey(r.k) : null, P = st.t === 'pc' ? popOf(pk) : null, pv = null;
        if (st.t === 'share') v = tot > 0 ? r.v / tot * 100 : null;
        else if (st.t === 'nr') v = m.natV ? r.v / m.natV * 100 : null;
        else if (st.t === 'pc') { var j = P ? P.y.indexOf(+PY) : -1; pv = j < 0 ? null : P.v[j]; v = pv ? r.v / pv * m.pc : null; }
        else if (st.t === 'yoy') v = r.pv > 0 && r.v >= 0 ? (r.v / r.pv - 1) * 100 : null;
        else if (st.t === 'yoyd') v = r.pv != null ? r.v - r.pv : null;
        recs.push({ k: String(r.k), name: r.name, v: r.v, pv: r.pv == null ? null : r.pv, pop: pv });
        return { k: String(r.k), name: r.name, v: v == null ? null : cl(v), raw: r.v, slot: String(r.k) === String(sp.focus) ? 1 : 0 };
      }).filter(function (x) { return x.v != null && isFinite(x.v); });
      var tfl = vtfLong(st.t, m, sp, ''), what = (m.short || m.name) + (st.t === 'raw' ? '' : ' ' + vtfWord(st.t, m, sp));
      G_label(c, lab(c.__gv.label0 || '', m.k !== vdef(sp).m ? m.short || m.name : '', st.t === 'raw' ? '' : vtfShort(st.t, m, sp), st.n ? '상위 ' + st.n : '', st.s === 'a' ? '작은 값부터' : st.s === 'k' ? '이름순' : ''));
      var sub = el('p', 'sub gv-sub'); sub.textContent = m.name + (st.t === 'raw' ? '' : ' · ' + tfl) + ' · ' + AT + ' 기준' + (st.t === 'share' ? ' · 합계 = 100' : '') + (st.t === 'nr' ? ' · ' + (sp.natName || '전국') + ' 값 = 100' : '') + (st.t === 'pc' ? ' · ' + PY + '년 ' + POPSRC : '');
      out.appendChild(sub);
      out.appendChild(el('p', 'gv-cap', items.length + '개 ' + (sp.unitWord || '지역') + ' · ' + (st.s === 'a' ? '작은 값부터' : st.s === 'k' ? '이름순' : '큰 값부터') + (st.n ? ' 상위 ' + Math.min(st.n, items.length) + '개' : ' 전체')));
      var shown = vsort(items, st.s, st.n);
      if (st.g === 'table') {
        vtable(out, ['순위', sp.colName || '지역', what + (U.u ? '(' + U.u + ')' : '')].concat(st.t === 'raw' ? [] : [(m.short || m.name) + (m.unit ? '(' + m.unit + ')' : '')]),
          shown.map(function (x) { var rk = vsort(items, 'd', 0).indexOf(x) + 1; return { on: !!x.slot, cells: [String(rk), x.name, ufmt(x.v, U.d)].concat(st.t === 'raw' ? [] : [ufmt(x.raw, m.d == null ? 0 : m.d)]) }; }), 2);
      } else { var bx = el('div', 'chart gv-chart'); out.appendChild(bx); vrank(bx, shown, { d: U.d, unit: U.u, what: what, rawName: st.t === 'raw' ? '' : m.name, rawD: m.d == null ? 0 : m.d, rawU: m.unit || '', aria: AT + ' ' + what }); }
      var ITEM = !/(지역|시도|시군|시군구|권역|곳)$/.test(sp.unitWord || '지역'); // 업종·품목처럼 장소가 아닌 것은 '것·개'
      var reads = vrread(items, { lab: AT, what: what, focus: sp.focus, d: U.d, unit: U.u, item: ITEM });
      c.__gbqv = { kind: 'xs', item: ITEM, tf: st.t, d: U.d, unit: U.u, pc: m.pc || 0, py: PY, lab: AT, what: what, focus: String(sp.focus), total: m.total == null ? null : m.total, natV: m.natV == null ? null : m.natV, items: recs, read: null };
      c.__gv_tbl = { head: ['순위', sp.colName || '지역', what + (U.u ? '(' + U.u + ')' : '')], widths: [1, 3, 3], rows: vsort(items, 'd', 0).map(function (x, i) { return [String(i + 1), x.name, ufmt(x.v, U.d) + U.u]; }) };
      c.__gvcsv = function () {
        vcsv((G_title(c) || m.name) + '_' + AT + (st.t === 'raw' ? '' : '_' + vtfShort(st.t, m, sp).replace(/[()%]/g, '')), [['지표: ' + m.name + ' · 값: ' + tfl + ' · 기준: ' + AT + (st.t === 'pc' ? ' · 인구: ' + PY + '년 ' + POPSRC : '') + (st.t === 'share' ? ' · 합계: ' + r6(tot) : '') + (st.t === 'nr' ? ' · ' + (sp.natName || '전국') + ': ' + r6(m.natV) : '') + (m.src ? ' · 자료: ' + m.src.replace(/^자료\s*:\s*/, '') : '')],
          ['순위', sp.colName || '지역', what + (U.u ? '(' + U.u + ')' : ''), (m.short || m.name) + (m.unit ? '(' + m.unit + ')' : '')].concat(st.t === 'pc' ? ['인구(명)'] : st.t === 'yoy' || st.t === 'yoyd' ? ['1년 전 값'] : [])],
          vsort(items, 'd', 0).map(function (x, i) { var r = recs.filter(function (y) { return y.k === x.k; })[0]; return [i + 1, x.name, r6(x.v), r6(x.raw)].concat(st.t === 'pc' ? [r.pop] : st.t === 'yoy' || st.t === 'yoyd' ? [r6(r.pv)] : []); }));
      };
      vfoot(c, out, m, function () { c.__gvcsv(); }, G_title(c) || m.name, st.t === 'pc' ? '인구: ' + PY + '년 ' + POPSRC + '.' : '');
      vbox(c, reads, out);
      c.__gv_read = (reads || []).map(function (x) { return x.replace(/\*\*/g, ''); });
      c.__gv_rep = { note: what, src: m.src ? m.src.replace(/^자료\s*:\s*/, '') : (c.__m_rep && c.__m_rep.src) || '', y: null };
      c.__gbqv.read = c.__gv_read;
    }
    function vbox(c, reads, out) { var keep = c.__m_read; if (window.GBR) window.GBR.box(c, reads, { before: out.querySelector('.gv-foot') }); c.__m_read = keep; } // 화면이 남긴 해설(기본 보기용)은 그대로 둔다
    function G_title(c) { var h = c.querySelector('h4, h3'); return h ? h.textContent.trim() : ''; }
    function G_label(c, text) { var lv = c.__gv && c.__gv.q && c.__gv.q.querySelector('.qc-v'); if (lv) lv.textContent = text; }
    /* 「데이터 고르기」 칸(조건 띠 안, 펼치면 띠 아래로) */
    function vseg(parent, label, opts, val, on, aria) {
      var row = el('div', 'qv-r'); row.appendChild(el('span', 'qv-k', label));
      var g = el('div', 'ec-chips qv-seg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', aria || label);
      opts.forEach(function (o) { var b = el('button', 'ec-chip qv-b', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(o[0]) === String(val) ? 'true' : 'false'); if (o[2]) b.title = o[2]; b.addEventListener('click', function () { if (String(o[0]) !== String(val)) { VFOC = '.qv-seg[aria-label="' + (aria || label) + '"] [aria-pressed="true"]'; on(o[0]); } }); g.appendChild(b); });
      row.appendChild(g); parent.appendChild(row); return row;
    }
    function vsel(parent, label, opts, val, on, aria) {
      var row = el('div', 'qv-r'); row.appendChild(el('span', 'qv-k', label));
      var s = el('select', 'ec-sel qc-sel qv-sel'); s.setAttribute('aria-label', aria || label);
      opts.forEach(function (o) { var x = new Option(o[1], String(o[0])); if (String(o[0]) === String(val)) x.selected = true; if (o[2]) x.disabled = true; s.appendChild(x); });
      s.addEventListener('change', function () { VFOC = 'select[aria-label="' + (aria || label) + '"]'; on(s.value); }); row.appendChild(s); parent.appendChild(row); return row;
    }
    function vset(c, patch) {
      var G = c.__gv, st = vget(G.kid, G.sp), k, wasM = vmulti(G.sp, vms(G.sp, st.m)); for (k in patch) st[k] = patch[k];
      if (patch.m && wasM && !vmulti(G.sp, vms(G.sp, st.m)) && !st.c.filter(Boolean).length) st.c = (G.sp.c0 || []).map(String).filter(function (x) { return x !== String(G.sp.reg); }); // 묶음에서 한 지표로 옮기면 화면이 처음 견주던 지역(예: 전국)을 함께
      var keepY = c.getBoundingClientRect().top;
      VS[G.kid] = st; vapply(c); vwriteSoon();
      var d = c.getBoundingClientRect().top - keepY; if (Math.abs(d) > 2) window.scrollTo(0, window.scrollY + d);
      var p = c.querySelector('.qv'), f = p && VFOC ? p.querySelector(VFOC) : null; VFOC = null;
      if (f && (document.activeElement === document.body || !document.activeElement || !document.activeElement.isConnected)) f.focus({ preventScroll: true });
    }
    function vpanel(c) {
      var G = c.__gv, sp = G.sp, q = G.q; if (!q) return;
      var st = vget(G.kid, sp), d0 = vdef(sp), m = vms(sp, st.m), on = !vsame(st, d0), open = !!VOPEN[G.kid];
      var tg = q.querySelector(':scope > .qv-t');
      if (!tg) {
        tg = el('button', 'qv-t'); tg.type = 'button';
        var ic = S('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, tg);
        S('path', { d: 'M4 7h9M17 7h3M4 17h3M11 17h9', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }, ic);
        S('circle', { cx: 15, cy: 7, r: 2.2, fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }, ic); S('circle', { cx: 9, cy: 17, r: 2.2, fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }, ic);
        tg.appendChild(el('span', null, '데이터 고르기'));
        var fid = 'qv-' + vcode(G.kid); tg.setAttribute('aria-controls', fid);
        q.insertBefore(tg, q.querySelector(':scope > .qc-n'));
        tg.addEventListener('click', function () { VOPEN[G.kid] = !VOPEN[G.kid]; vpanel(c); if (VOPEN[G.kid]) { var b = q.querySelector('.qv [aria-pressed="true"], .qv select'); if (b) b.focus({ preventScroll: true }); } });
      }
      tg.setAttribute('aria-expanded', open ? 'true' : 'false'); tg.classList.toggle('on', on);
      var oldB = tg.querySelector('.qv-dot'); if (oldB) oldB.remove(); if (on) { var dot = el('i', 'qv-dot'); dot.setAttribute('aria-hidden', 'true'); tg.appendChild(dot); }
      tg.title = on ? '고른 지표·보기로 보는 중(처음 보기와 다름)' : '지표·보기 방식·값 변환·비교 지역·정렬 고르기';
      var p = q.querySelector(':scope > .qv'); if (p) p.remove();
      q.classList.toggle('qv-open', open);
      if (!open) return;
      p = el('div', 'qv'); p.id = 'qv-' + vcode(G.kid); p.setAttribute('role', 'group'); p.setAttribute('aria-label', (G.title || '이 그래프') + ' 데이터 고르기');
      if (sp.ms.length > 1) {
        var mo = sp.ms.map(function (x) { return [x.k, x.short || x.name]; });
        (mo.length <= 4 && mo.every(function (x) { return x[1].length <= 12; }) ? vseg : vsel)(p, '지표', mo, st.m, function (v) { vset(c, { m: v }); }, '지표 고르기');
      }
      if (sp.kind === 'list') vlpanel(c, p, sp, st);
      else vseg(p, '보기', vviews(sp, m), st.g, function (v) { vset(c, { g: v }); }, '보기 방식');
      var tfs = vtfs(sp, m);
      if (tfs.length > 1) vseg(p, '값', tfs.map(function (t) { return [t, vtfShort(t, m, sp), vtfLong(t, m, sp)]; }), st.t, function (v) { vset(c, { t: v }); }, '값 변환');
      if (st.t === 'idx' && sp.kind === 'ts') {
        var A0 = agg((m.ser(sp.reg) || [])[0] || { t: [], v: [] }, { nat: sp.nat, u: sp.u, rule: m.rule || 'avg', a: sp.win[0], b: sp.win[1] }), bo = [];
        A0.t.forEach(function (k, i) { if (A0.full[i] && A0.v[i] > 0) bo.push([k, A0.lab[i]]); });
        if (bo.length) vsel(p, '기준', bo, st.b || bo[0][0], function (v) { vset(c, { b: v }); }, '지수 기준 시점(=100)');
      }
      if (sp.kind === 'ts' && sp.regs && sp.regs.length > 1 && !vmulti(sp, m) && st.g !== 'rank') {
        var row = el('div', 'qv-r qv-cmp'); row.appendChild(el('span', 'qv-k', '비교'));
        var box = el('div', 'qv-chips');
        var me = el('span', 'qv-me'); me.appendChild(el('i', 'gv-c1')); me.appendChild(document.createTextNode((sp.regs.filter(function (r) { return String(r[0]) === String(sp.reg); })[0] || [0, sp.regName || sp.reg])[1])); box.appendChild(me);
        st.c.forEach(function (x, i) {
          if (!x) return; var nm = (sp.regs.filter(function (r) { return String(r[0]) === x; })[0] || [0, x])[1];
          var b = el('button', 'qv-chip'); b.type = 'button'; b.appendChild(el('i', 'gv-c' + (i + 2))); b.appendChild(document.createTextNode(nm)); b.appendChild(el('span', 'qv-x', '×'));
          b.setAttribute('aria-label', nm + ' 비교에서 빼기'); b.addEventListener('click', function () { var cc = st.c.slice(); cc[i] = ''; vset(c, { c: cc }); }); box.appendChild(b);
        });
        var free = st.c.filter(Boolean).length < 4;
        if (free) {
          var s = el('select', 'ec-sel qc-sel qv-add'); s.setAttribute('aria-label', '비교할 지역 더하기(4곳까지)');
          s.appendChild(new Option('+ 지역 더하기', ''));
          sp.regs.forEach(function (r) { var k = String(r[0]); if (k === String(sp.reg) || st.c.indexOf(k) >= 0) return; s.appendChild(new Option(r[1], k)); });
          s.addEventListener('change', function () { if (!s.value) return; var cc = st.c.slice(), at2 = cc.indexOf(''); if (at2 < 0) at2 = cc.length; cc[at2] = s.value; vset(c, { c: cc }); });
          box.appendChild(s);
          if (sp.nat0 && String(sp.reg) !== String(sp.nat0) && st.c.indexOf(String(sp.nat0)) < 0 && sp.regs.some(function (r) { return String(r[0]) === String(sp.nat0); })) {
            var nb = el('button', 'qv-chip qv-q', '+ ' + ((sp.regs.filter(function (r) { return String(r[0]) === String(sp.nat0); })[0] || [])[1] || '전국')); nb.type = 'button';
            nb.addEventListener('click', function () { var cc = st.c.slice(), at3 = cc.indexOf(''); if (at3 < 0) at3 = cc.length; cc[at3] = String(sp.nat0); vset(c, { c: cc }); }); box.appendChild(nb);
          }
        } else box.appendChild(el('span', 'qv-hint', '4곳까지 더할 수 있습니다'));
        row.appendChild(box); p.appendChild(row);
      }
      if (sp.kind === 'list') { /* 목록 칸은 위에서 */ } else if (st.g === 'rank' || sp.kind === 'xs') {
        vseg(p, '정렬', [['d', '큰 값부터'], ['a', '작은 값부터'], ['k', '이름순']], st.s, function (v) { vset(c, { s: v }); }, '정렬');
        var NO = [5, 10, 20]; if (sp.n && NO.indexOf(+sp.n) < 0) NO.push(+sp.n); NO.sort(function (a, b) { return a - b; });
        vseg(p, '보이기', NO.map(function (x, i) { return [x, (i ? '' : '상위 ') + x]; }).concat([[0, '전체']]), st.n, function (v) { vset(c, { n: +v }); }, '상위 몇 개를 보일지');
      } else if (st.g === 'table') vseg(p, '순서', [['d', '최근부터'], ['a', '처음부터']], st.s === 'a' ? 'a' : 'd', function (v) { vset(c, { s: v }); }, '표 순서');
      var ft2 = el('div', 'qv-f');
      ft2.appendChild(el('p', 'qv-h', on ? '고른 지표·보기는 이 카드에만 적용되고, 링크를 보내면 같은 보기로 열립니다.' : '고르면 바로 이 카드에 적용됩니다. 처음 보기는 화면이 정한 그대로입니다.'));
      if (on) { var rs = el('button', 'qv-rs', '처음 보기로'); rs.type = 'button'; rs.addEventListener('click', function () { delete VS[G.kid]; vapply(c); vwriteSoon(); var b = q.querySelector('.qv-t'); if (b) b.focus({ preventScroll: true }); }); ft2.appendChild(rs); }
      p.appendChild(ft2);
      q.insertBefore(p, q.querySelector(':scope > .qc-n'));
    }
    function vlpanel(c, p, sp, st) { // 목록: 검색 · 필터 · 정렬(열·순서) · 보이기
      var L = vlist(c, sp);
      var row = el('div', 'qv-r'); row.appendChild(el('span', 'qv-k', '검색'));
      var fw = el('div', 'qv-find'), inp = el('input', 'qv-in'); inp.type = 'search'; inp.value = st.q || ''; inp.placeholder = '이름·주소·업종 등 글자로 찾기'; inp.setAttribute('aria-label', '목록에서 찾기');
      var go = el('button', 'ec-chip qv-b', '찾기'); go.type = 'button';
      var run = function () { VFOC = 'input.qv-in'; vset(c, { q: inp.value.replace(/[~!\/]/g, ' ').trim() }); };
      go.addEventListener('click', run); inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
      fw.appendChild(inp); fw.appendChild(go); row.appendChild(fw); p.appendChild(row);
      if (!L) { p.appendChild(el('p', 'qv-h', '목록을 다 불러오면 정렬·필터를 고를 수 있습니다.')); return; }
      (sp.fcols || []).forEach(function (h) {
        var fi = L.head.indexOf(h); if (fi < 0) return;
        var cnt = {}; L.rows.forEach(function (r) { if (r[fi]) cnt[r[fi]] = (cnt[r[fi]] || 0) + 1; });
        var vals = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a] || (a < b ? -1 : a > b ? 1 : 0); }).slice(0, 60);
        var cur = /^(\d+)=(.*)$/.exec(st.f || '');
        if (cur && +cur[1] === fi && vals.indexOf(cur[2]) < 0) vals.push(cur[2]); // 고른 값은 늘 보이게
        vsel(p, '필터', [['', h + ' 전체']].concat(vals.map(function (x) { return [fi + '=' + x, h + ': ' + x + ' (' + (cnt[x] || 0) + ')']; })), cur && +cur[1] === fi ? st.f : '', function (v) { vset(c, { f: v }); }, h + '로 거르기');
      });
      var sm = /^(\d+):([ad])$/.exec(st.s || '');
      vsel(p, '정렬', [['', '화면 순서']].concat(L.head.map(function (h, i) { return [String(i), h]; })), sm ? sm[1] : '', function (v) { vset(c, { s: v === '' ? '' : v + ':' + (sm ? sm[2] : (+v >= L.nT ? 'd' : 'a')) }); }, '정렬 기준 열');
      if (sm) vseg(p, '순서', [['d', '내림차순'], ['a', '오름차순']], sm[2], function (v) { vset(c, { s: sm[1] + ':' + v }); }, '정렬 순서');
      var NO = [10, 20, 50]; if (sp.n && NO.indexOf(+sp.n) < 0) NO.push(+sp.n); NO.sort(function (a, b) { return a - b; });
      vseg(p, '보이기', NO.map(function (x, i) { return [x, (i ? '' : '앞 ') + x]; }).concat([[0, '전체']]), st.n, function (v) { vset(c, { n: +v }); }, '몇 줄을 보일지');
    }
    /* 자동 검증(tools/check/verify_readings.py): 카드마다 대표 조합(값 변환 전부·다른 지표·비교·순위·표·정렬)을 차례로 그려 본다 */
    function vcombos(c) {
      var G = c && c.__gv; if (!G) return [];
      var sp = G.sp, d = vdef(sp), m0 = vms(sp, d.m), out = [], seen = {};
      if (sp.kind === 'list') {
        var L = vlist(c, sp); if (!L || !L.rows.length) return [];
        var nc = -1; for (var i = L.nT; i < L.head.length; i++) if (L.rows.some(function (r) { return vnum(r[i]) != null; })) { nc = i; break; }
        var mk = function (o) { var s2 = {}, k; for (k in d) s2[k] = d[k]; s2.c = []; for (k in o) s2[k] = o[k]; return s2; };
        out.push(mk({ s: nc >= 0 ? nc + ':d' : '0:a', n: 10 }));
        var w = L.rows[Math.min(2, L.rows.length - 1)][0].replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|[\s()\[\]·.,*※-]+/g, ''); if (w) out.push(mk({ q: w.slice(0, Math.min(2, w.length)), n: 0 }));
        var fi = (sp.fcols || []).map(function (h) { return L.head.indexOf(h); }).filter(function (x) { return x >= 0; })[0];
        if (fi != null && L.rows[0][fi]) out.push(mk({ f: fi + '=' + L.rows[0][fi], s: '0:d' }));
        return out;
      }
      function add(o) { var s2 = {}, k; for (k in d) s2[k] = d[k]; s2.c = d.c.slice(); for (k in o) s2[k] = o[k]; VS['__t'] = s2; var g = vget('__t', sp); delete VS['__t']; var key = JSON.stringify(g); if (vsame(g, d) || seen[key]) return; seen[key] = 1; out.push(g); }
      var g0 = sp.kind === 'xs' ? 'rank' : 'line';
      vtfs(sp, m0).forEach(function (t) { add({ t: t, g: t === d.t ? (sp.kind === 'xs' ? 'table' : 'bar') : g0 }); });
      sp.ms.filter(function (m) { return m.k !== m0.k; }).slice(0, 3).forEach(function (m) { var ts = vtfs(sp, m); add({ m: m.k, t: 'raw' }); if (ts.length > 1) add({ m: m.k, t: ts[ts.length > 2 ? 2 : 1] }); });
      if (sp.kind === 'ts' && sp.regs && sp.regs.length > 2 && !vmulti(sp, m0)) {
        var oth = sp.regs.map(function (r) { return String(r[0]); }).filter(function (x) { return x !== String(sp.reg) && d.c.indexOf(x) < 0; });
        add({ c: d.c.concat(oth.slice(0, 2)) });
        if (vtfs(sp, m0).indexOf('pc') >= 0) add({ c: d.c.concat(oth.slice(0, 1)), t: 'pc' });
        if (vtfs(sp, m0).indexOf('idx') >= 0) add({ c: d.c.concat(oth.slice(0, 1)), t: 'idx' });
        if (sp.regs.length >= 3) { add({ g: 'rank' }); ['nr', 'pc', 'yoy'].forEach(function (t) { if (vtfs(sp, m0).indexOf(t) >= 0) add({ g: 'rank', t: t }); }); }
      }
      if (sp.kind === 'ts') add({ g: 'table', s: 'a' });
      else { add({ s: 'a', n: 5 }); add({ s: 'k', n: 10, g: 'table' }); }
      return out;
    }
    function vtest(c, st) { // 상태 하나로 그리고 다 그려지면(인구·지역 자료를 받는 경우 포함) 기록을 돌려준다
      var G = c && c.__gv; if (!G) return Promise.resolve(null);
      if (st) VS[G.kid] = st; else delete VS[G.kid];
      vapply(c);
      return new Promise(function (res) { var n = 0; (function wait() { if (!st || c.__gbqv || ++n > 60) res(c.__gbqv ? JSON.parse(JSON.stringify(c.__gbqv)) : null); else setTimeout(wait, 100); })(); });
    }
    function vattach(c, q, o) {
      var sp = o.view; if (!sp || !sp.ms || !sp.ms.length) return;
      var kid = o.key + '|' + o.id;
      vparse(); var code = vcode(kid); if (VSP[code] && !VSP[code]._u) { VS[kid] = VSP[code]; VSP[code]._u = 1; }
      c.setAttribute('data-gv', kid);
      c.__gv = { sp: sp, kid: kid, q: q, label0: o.label || '', title: o.title || G_title(c) };
      var st = vget(kid, sp);
      vpanel(c);
      if (!vsame(st, vdef(sp))) { c.classList.add('gv-on'); setTimeout(function () { if (c.__gv && c.__gv.sp === sp) vapply(c); }, 0); }
      else { var old = c.querySelector(':scope > .gv-out'); if (old) old.remove(); c.classList.remove('gv-on'); }
      vwriteSoon();
    }
    /* ── 지역 경로 줄(모든 메뉴 공통): 전국 › 5극3특 권역 › 시도 › 시군구 ──
       윗줄의 단계를 누르면 그 단계로 올라가고(위로), 아랫줄의 지역을 누르면 내려간다(아래로).
       화면이 그 단계 자료를 갖지 않으면(예: 권역 합계가 없는 메뉴) 그 단계를 눌렀을 때 아랫줄에 그 아래 지역만 펼친다.
       o {at: 'all'|'grp'|'sd'|'sg', sd: 시도 코드, grp: 권역 id, sg: {code, name},
          has: {all, grp, sd, sg}(이 화면이 보여 줄 수 있는 단계), sds: [시도 코드](자료가 있는 시도), kids: function (시도) → [[코드, 이름]],
          go: function (단계, 코드), href: function (단계, 코드) → 주소(있으면 링크), depth: 공표 깊이 안내, refs: 연구자료 잇기, label} */
    var GRP = [['sudo', '수도권', ['11', '23', '31']], ['dongnam', '동남권', ['21', '26', '38']], ['daegyeong', '대경권', ['22', '37']],
      ['jungbu', '중부권', ['25', '29', '33', '34']], ['honam', '호남권', ['24', '36']], ['3t', '3특', ['32', '35', '39']]]; // 3특: 강원·전북·제주 특별자치도
    function grpOf(sd) { for (var i = 0; i < GRP.length; i++) if (GRP[i][2].indexOf(sd) >= 0) return GRP[i]; return sd === '19' ? GRP[4] : null; } // 19: 전남광주(통합)
    function grpById(id) { for (var i = 0; i < GRP.length; i++) if (GRP[i][0] === id) return GRP[i]; return null; }
    var REFS = [ // 지역을 다룬 저서(저서 화면의 책 id) — at: 시도 코드, 권역 id, '시도|시군구 이름'. 앞에 둔 것부터 보인다
      ['bk-mobility', '미래모빌리티 부품 특화 지역의 도약(경북·대구 자동차부품산업)', '저서', ['daegyeong', '22', '37']],
      ['bk-auto20', '통계로 읽는 자동차산업 20년(경상북도와 대경권에서 바라본 전국)', '저서', ['daegyeong', '37']],
      ['bk-food', '경상북도 식품산업 20년의 변화와 과제', '저서', ['37']]];
    function refsOf(key) { return REFS.filter(function (r) { return r[3].indexOf(key) >= 0; }); }
    function path(host, o) {
      if (!host || GHOST) return null;
      o = o || {};
      var has = o.has || {}, canSd = has.sd !== false, sds = o.sds || SIDO.slice(1).map(function (s) { return s[0]; });
      var nmSd = function (c) { return c === '19' ? '전남광주통합특별시' : full(c); }, shSd = function (c) { return c === '19' ? '전남광주' : short(c); };
      var g0 = o.at === 'grp' ? grpById(o.grp) : o.sd ? grpOf(o.sd) : null;
      var old = host.querySelector(':scope > .gpath'); if (old) old.remove();
      var nav = el('nav', 'gpath'); nav.setAttribute('aria-label', '지역 경로: 누르면 위 단계, 아랫줄을 누르면 아래 지역으로');
      var top = el('div', 'rgp-top'); nav.appendChild(top);
      top.appendChild(el('span', 'rgp-l', o.label || '지역'));
      var ol = el('ol', 'rgp-ol'); top.appendChild(ol);
      var kidsBox = el('div', 'rgp-k'); nav.appendChild(kidsBox);
      var steps = [['all', '00', '전국']];
      if (g0 && (o.at === 'grp' || o.at === 'sd' || o.at === 'sg')) steps.push(['grp', g0[0], g0[0] === '3t' ? '3특(특별자치도)' : g0[1]]);
      if (o.sd && (o.at === 'sd' || o.at === 'sg')) steps.push(['sd', o.sd, nmSd(o.sd)]);
      if (o.sg && o.at === 'sg') steps.push(['sg', o.sg.code, o.sg.name]);
      if (o.at === 'all') steps.length = 1;
      if (o.tail) steps.push(['tail', '', o.tail]); // 지역 아래의 화면(예: 산업단지): 지역 단계는 모두 링크
      var browse = null; // 화면이 보여 주지 못하는 단계를 누르면 그 아래 지역을 아랫줄에 펼친다
      function can(lv, code) { return lv === 'all' ? !!has.all : lv === 'grp' ? !!has.grp && code !== '3t' : lv === 'sd' ? canSd && sds.indexOf(code) >= 0 : !!has.sg; }
      function act(lv, code, label, cls) { // 링크(주소가 있는 화면) 또는 단추
        var u = can(lv, code) && o.href ? o.href(lv, code) : null, a;
        if (u) { a = el('a', cls, label); a.href = u; return a; }
        a = el('button', cls, label); a.type = 'button';
        a.addEventListener('click', function () {
          if (can(lv, code)) { if (o.go) o.go(lv, code); return; }
          browse = [lv, code]; kids(); // 이 화면에 없는 단계: 아래 지역만 펼친다
          var f = kidsBox.querySelector('button, a'); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* 무시 */ }
        });
        if (!can(lv, code)) a.setAttribute('aria-expanded', 'false');
        return a;
      }
      steps.forEach(function (s, i) {
        var li = el('li', 'rgp-i'); ol.appendChild(li);
        if (i === steps.length - 1) { li.appendChild(el('b', 'rgp-cur', s[2])); li.setAttribute('aria-current', 'location'); }
        else li.appendChild(act(s[0], s[1], s[2], 'rgp-a'));
      });
      if (o.depth) top.appendChild(el('span', 'rgp-d', o.depth));
      function chip(lv, code, label, on) { var b = act(lv, code, label, 'rgp-c' + (on ? ' on' : '')); if (on) b.setAttribute('aria-current', 'true'); return b; }
      function kids() {
        kidsBox.textContent = '';
        var lv = browse ? browse[0] : o.at, code = browse ? browse[1] : (o.at === 'grp' ? o.grp : o.at === 'sd' || o.at === 'sg' ? o.sd : '00');
        if (lv === 'sg') { kidsBox.hidden = true; return; }
        if (browse) { var h0 = el('p', 'rgp-h', (lv === 'all' ? '전국' : lv === 'grp' ? (grpById(code) || [0, ''])[1] : nmSd(code)) + ' 자료는 이 화면에 없어 아래 지역만 펼쳤습니다. 고르면 그 지역으로 바뀝니다.'); kidsBox.appendChild(h0); }
        var row = el('div', 'rgp-row'); kidsBox.appendChild(row);
        if (lv === 'all') { // 5극3특 권역별로 묶은 시도
          row.appendChild(el('span', 'rgp-kl', '5극3특 권역 · 시도'));
          GRP.forEach(function (g) {
            var gs = g[2].filter(function (c) { return sds.indexOf(c) >= 0; }).concat(g[0] === 'honam' && sds.indexOf('19') >= 0 ? ['19'] : []);
            if (!gs.length) return;
            var w = el('span', 'rgp-g'); row.appendChild(w);
            if (can('grp', g[0])) w.appendChild(chip('grp', g[0], g[1], o.at === 'grp' && o.grp === g[0])); else w.appendChild(el('span', 'rgp-gn', g[0] === '3t' ? '3특' : g[1]));
            gs.forEach(function (c) { w.appendChild(chip('sd', c, shSd(c), o.sd === c && o.at !== 'all' && o.at !== 'grp')); });
          });
        } else if (lv === 'grp') {
          var g = grpById(code); if (!g) { kidsBox.hidden = true; return; }
          row.appendChild(el('span', 'rgp-kl', g[1] + ' 시도'));
          g[2].concat(g[0] === 'honam' && sds.indexOf('19') >= 0 ? ['19'] : []).filter(function (c) { return sds.indexOf(c) >= 0; }).forEach(function (c) { row.appendChild(chip('sd', c, nmSd(c), o.sd === c)); });
          if (has.grp === false && code !== '3t' && o.grpLink !== false) { var ga = el('a', 'rgp-x', g[1] + ' 산업 분석 보기'); ga.href = '#analysis/' + g[0]; row.appendChild(ga); }
        } else if (lv === 'sd') {
          var ks = has.sg && o.kids ? o.kids(code) || [] : [];
          if (!ks.length) { kidsBox.hidden = true; return; }
          row.appendChild(el('span', 'rgp-kl', nmSd(code) + ' 시군구'));
          ks.forEach(function (k) { row.appendChild(chip('sg', k[0], k[1], o.sg && o.sg.code === k[0])); });
        }
        kidsBox.hidden = !row.childNodes.length;
        ol.querySelectorAll('[aria-expanded]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
        if (browse) ol.querySelectorAll('.rgp-a').forEach(function (b, i) { if (steps[i] && steps[i][0] === browse[0] && steps[i][1] === browse[1]) b.setAttribute('aria-expanded', 'true'); });
      }
      kids();
      if (o.refs) { // 이 지역을 다룬 저서
        var key = o.at === 'grp' ? o.grp : o.at === 'sg' && o.sg ? o.sd + '|' + o.sg.name : o.at === 'sd' ? o.sd : null, rs = key ? refsOf(key) : [];
        if (rs.length) {
          var rb = el('div', 'rgp-ref'); nav.appendChild(rb);
          rb.appendChild(el('span', 'rgp-kl', '이 지역을 다룬 저서'));
          var rest = [];
          rs.forEach(function (r, i) { var a = el('a', 'rgp-rf'); a.href = '#' + r[0]; a.appendChild(el('span', null, r[1])); a.appendChild(el('small', null, r[2])); rb.appendChild(a); if (rs.length > 3 && i >= 2) { a.hidden = true; rest.push(a); } });
          if (rest.length) { // 많으면 둘만 보이고 나머지는 「더 보기」
            var mb = el('button', 'rgp-more', rest.length + '건 더 보기'); mb.type = 'button'; mb.setAttribute('aria-expanded', 'false'); rb.appendChild(mb);
            mb.addEventListener('click', function () { rest.forEach(function (a) { a.hidden = false; }); mb.remove(); var f = rest[0]; if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } });
          }
        }
      }
      if (o.before && o.before.parentNode === host) host.insertBefore(nav, o.before); else if (o.first) host.insertBefore(nav, host.firstChild); else host.appendChild(nav);
      return nav;
    }
    function years(a, b) { var out = []; for (var y = +b; y >= +a; y--) out.push([y, y + '년']); return out; }
    function span(y0, y1) { return y0 == null || y1 == null ? '' : +y0 === +y1 ? y0 + '년' : y0 + '~' + y1 + '년'; }
    function lab() { return Array.prototype.slice.call(arguments).filter(function (x) { return x != null && x !== ''; }).join(' · '); }
    return { SIDO: SIDO, code: code, short: short, full: full, reg: { get: regGet, set: regSet }, hq: hq, hpath: hpath, hset: hset,
      path: path, grpOf: grpOf, GRP: GRP,
      say: function (k) { if (BARS[k] && BARS[k].st && BARS[k].st.isConnected) say(BARS[k]); }, // 화면이 바뀐 뒤 지난 조회 안내가 맞는지 다시 본다
      later: later, period: period, pkLab: pkLab, pkSpan: pkSpan, calcs: calcs, ov: ov, ovOf: ovOf, setOv: setOv, clear: clear, merge: merge, bar: bar, card: card, note: note, ghost: ghost, ghosting: function () { return GHOST; }, years: years, span: span, lab: lab, scrollTo: scrollToEl,
      UN: UN, UM: UM, units: units, ueff: ueff, uopts: uopts, agg: agg, ruleLab: ruleLab, ulab: ulab, uread: uread, ucsv: ucsv, ureg: ureg, u0: u0, ubar: ubar, upresets: upresets, upre: upre, urange: urange, plab: plab, kp: kp,
      vparse: vparse, vapply: vapply, vstate: function (key, id) { return VS[key + '|' + id] || null; }, popLoad: popLoad, popOf: popOf, vcombos: vcombos, vtest: vtest, vlistSet: vlistSet };
  })();
  window.GBQ = GBQ;

  // 사이트 소개 영상: 안내 아나운서 한 명(여성)·배속 고르기, 좁은 화면(휴대폰)은 세로판. 판·아나운서가 바뀌면 보던 자리에서 이어 본다. 표지는 화면 가까이 왔을 때만 받는다.
  (function () {
    var boxes = document.querySelectorAll('[data-gv]'); if (!boxes.length) return;
    var mq = window.matchMedia('(max-width: 860px)');
    var rate = 1, who = 'f1', WHO = { f1: 1 };
    try { var st = JSON.parse(localStorage.getItem('gb-gv') || 'null') || {}; rate = +st.rate || 1; if (WHO[st.who]) who = st.who; } catch (e) { /* 저장 못 해도 됨 */ }
    function save() { try { localStorage.setItem('gb-gv', JSON.stringify({ rate: rate, who: who })); } catch (e2) { /* 무시 */ } }
    var all = [], loaders = [];
    [].forEach.call(boxes, function (box) {
      var v = box.querySelector('.gv-video'), rb = box.querySelector('.gv-rate'), wb = box.querySelector('.gv-who'), near = false;
      function press() { [].forEach.call(rb.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-rate') === rate)); });
        if (wb) [].forEach.call(wb.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-who') === who)); }); }
      function load(keep) {
        var mob = mq.matches, m = mob ? 'mob' : 'pc', src = 'video/guide-' + m + '-' + who + '.mp4?v=20261211d';
        v.classList.toggle('is-mob', mob);
        if (near) v.poster = 'video/poster-' + m + (who === 'f1' ? '' : '-' + who) + '.jpg';
        if (v.getAttribute('data-cur') === src) { v.playbackRate = rate; return; }
        var t = keep ? v.currentTime : 0, playing = keep && !v.paused;
        v.setAttribute('data-cur', src);
        var tr = v.querySelector('track'); if (tr) v.removeChild(tr);
        tr = document.createElement('track'); tr.kind = 'captions'; tr.srclang = 'ko'; tr.label = '한국어 자막'; tr.src = 'video/guide-' + m + '-' + who + '.vtt?v=20261211d';
        v.src = src; v.appendChild(tr);
        if (keep && t > 0) { v.preload = 'auto'; v.addEventListener('loadedmetadata', function once() { v.removeEventListener('loadedmetadata', once); try { v.currentTime = t; } catch (e) { /* 무시 */ } v.playbackRate = rate; if (playing) v.play().catch(function () {}); }); v.load(); }
        v.playbackRate = rate;
      }
      rb.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; rate = +b.getAttribute('data-rate'); all.forEach(function (o) { o.playbackRate = rate; }); [].forEach.call(document.querySelectorAll('[data-gv] .gv-rate'), function (g) { [].forEach.call(g.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', String(+x.getAttribute('data-rate') === rate)); }); });
        save(); });
      if (wb) wb.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.getAttribute('data-who') === who) return; who = b.getAttribute('data-who'); save();
        loaders.forEach(function (f) { f(); }); });
      v.addEventListener('play', function () { v.playbackRate = rate; all.forEach(function (o) { if (o !== v && !o.paused) o.pause(); }); });
      press(); load(false);
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { near = true; io.disconnect(); load(false); } }, { rootMargin: '600px 0px' });
        io.observe(box);
      } else { near = true; load(false); }
      if (mq.addEventListener) mq.addEventListener('change', function () { load(true); }); else if (mq.addListener) mq.addListener(function () { load(true); });
      all.push(v); loaders.push(function () { press(); load(true); });
    });
    window.addEventListener('hashchange', function () { all.forEach(function (v) { if (!v.paused) v.pause(); }); });
  })();

  window.GBV = { $: $, $$: $$, el: el, fmt: fmt, signed: signed, S: S, T: T, tw: tw, twx: twx, EXPORT_FONT: EXPORT_FONT, hbar: hbar, bindTip: bindTip, showTip: showTip, hideTip: hideTip,
    fresh: fresh, niceTicks: niceTicks, barChart: barChart, dotChart: dotChart, bubbleChart: bubbleChart, route: route };
  route();
  markSub(); // route()가 지운 펼침 메뉴 하위 화면 표시를 처음 열 때도 다시 붙인다
  load();
})();
