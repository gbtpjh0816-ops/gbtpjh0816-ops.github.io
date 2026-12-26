/* 그래프 읽기: 그래프에 쓰인 공식 숫자를 정해진 규칙으로 읽어 개조식 문장으로 적는다(추측·전망 없음).
   window.GBR (window.GBI 는 주요 경제지표 화면이 씀)
   - box(card, lines)            그래프 카드 안(출처 줄 앞)에 '그래프 읽기' 상자를 넣고 card._read 에 문장을 남긴다(보고서용)
   - trend(o)                    시계열 한 개 → 최근 값·변화·기간 안 위치·연속 흐름·기준선
   - pair(o)                     두 시계열(예: 지역과 전국) → 격차와 위·아래에 있던 기간
   - rank(o)                     여러 지역·항목 비교 → 1~3위, 최하위, 고른 지역 순위, 격차
   - jo(word, '은','는') 등       조사
   문장 안 **굵게** 는 화면에서만 굵게, 보고서에는 글자만 들어간다. */
(function () {
  'use strict';
  var DIG = { 0: 1, 1: 8, 2: 0, 3: 1, 4: 0, 5: 0, 6: 1, 7: 8, 8: 8, 9: 0 }; // 숫자를 읽었을 때 받침(1 있음, 8 ㄹ)
  function bat(w) {
    w = String(w).replace(/\*\*/g, '').replace(/\s+$/, '');
    while (/\([^()]*\)$/.test(w)) w = w.replace(/\s*\([^()]*\)$/, ''); // 괄호 풀이는 건너뛰고 앞말에 조사를 붙인다
    w = w.replace(/[\s)\]」』'"”’.]+$/, '');
    if (!w) return 0;
    var ch = w.charCodeAt(w.length - 1);
    if (ch >= 0xAC00 && ch <= 0xD7A3) { var j = (ch - 0xAC00) % 28; return j === 0 ? 0 : j === 8 ? 8 : 1; }
    var c = w.charAt(w.length - 1);
    if (/[0-9]/.test(c)) { // 10, 100, 1000 … 은 십·백·천·만으로 읽음
      var m = w.match(/[0-9][0-9,]*$/)[0].replace(/,/g, '');
      if (/[1-9]0000$/.test(m)) return 1; // 만
      if (/[1-9]000$/.test(m)) return 1; // 천
      if (/[1-9]00$/.test(m)) return 1; // 백
      if (/[1-9]0$/.test(m)) return 1; // 십
      return DIG[c];
    }
    if (c === '%') return 0; // 퍼센트
    if (/[pP]$/.test(w) && /%p$/.test(w)) return 0; // 퍼센트포인트
    if (/[lmnLMN]/.test(c)) return 1;
    if (/[rR]/.test(c)) return 8;
    return 0;
  }
  function jo(w, a, b) { return w + (bat(w) ? a : b); }
  function ro(w) { var k = bat(w); return w + (k && k !== 8 ? '으로' : '로'); }
  function fmt(n, d) { return n == null || !isFinite(n) ? '–' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).replace(/^-/, '−').replace(/^−(0(\.0+)?)$/, '$1'); } // 음수는 긴 빼기표, −0은 0
  function r(n, d) { var p = Math.pow(10, d || 0), a = Math.round(Math.abs(n) * p + 1e-9) / p; return n < 0 ? -a : a; } // 화면에 보이는 자릿수로 반올림(0.5는 올림)
  function gp(a, b, d) { return r(r(a, d) - r(b, d), d); } // 보이는 값끼리의 차이

  /* o: { name, t:[시점], v:[값], lab(t)→'2026년 10월', unit:'%', d:소수, kind:'rate'|'index'|'amount'|'price',
          step:'전월'|'전분기'|'전년', yoy:12(1년 전 비교 간격, 월별), win:{t,v}(고른 기간), winLab:'2021~2026년',
          ref:{v, label:'물가안정목표(2%)'}, minRun:3 } */
  function trend(o) {
    var t = o.t, v = o.v, n = v.length, d = o.d == null ? 1 : o.d, u = o.unit || '', out = [];
    if (!n) return out;
    var lab = o.lab || function (x) { return x; };
    var kind = o.kind || 'rate', pp = kind === 'rate' ? '%p' : kind === 'index' ? 'p' : u;
    var up = kind === 'amount' ? '증가' : kind === 'price' || kind === 'index' ? '상승' : '높아짐';
    var dn = kind === 'amount' ? '감소' : kind === 'price' || kind === 'index' ? '하락' : '낮아짐';
    var L = v[n - 1], Lt = t[n - 1], val = fmt(L, d) + u;
    function chg(a, b, word) { // a 지금, b 비교 값 → '전월보다 0.3%p 높아짐'
      if (b == null) return '';
      if (kind === 'amount' || kind === 'price') {
        if (!b) return '';
        var p = (a / b - 1) * 100;
        return r(p, 1) === 0 ? jo(word, '과', '와') + ' 같은 수준' : word + ' 대비 ' + fmt(Math.abs(p), 1) + '% ' + (p > 0 ? up : dn);
      }
      var g = gp(a, b, d);
      return g === 0 ? jo(word, '과', '와') + ' 같음' : word + '보다 ' + fmt(Math.abs(g), d) + pp + ' ' + (g > 0 ? up : dn);
    }
    // 1. 최근 값과 바로 전·1년 전
    var s1 = lab(Lt) + ' ' + jo(o.name, '은', '는') + ' **' + val + '**';
    var parts = [];
    if (n > 1 && o.step) parts.push(chg(L, v[n - 2], o.step));
    if (o.yoy && n > o.yoy) parts.push(chg(L, v[n - 1 - o.yoy], '1년 전'));
    parts = parts.filter(Boolean);
    out.push(parts.length ? ro(s1) + ' ' + parts.join(', ') : s1 + '임');
    // 2. 고른 기간 안에서의 위치
    var W = o.win || { t: t, v: v };
    if (W.v.length >= 6) {
      var mx = -Infinity, mn = Infinity, ix = 0, im = 0, sum = 0;
      W.v.forEach(function (x, i) { if (x > mx) { mx = x; ix = i; } if (x < mn) { mn = x; im = i; } sum += x; });
      var wl = o.winLab ? '고른 기간(' + o.winLab + ')' : '이 기간';
      var Wlast = W.v[W.v.length - 1], WlastT = W.t[W.t.length - 1];
      if (WlastT === Lt && r(Wlast, d) === r(mx, d)) out.push(wl + ' 가운데 가장 높은 수준');
      else if (WlastT === Lt && r(Wlast, d) === r(mn, d)) out.push(wl + ' 가운데 가장 낮은 수준');
      else out.push(wl + ' 최고는 ' + lab(W.t[ix]) + '의 ' + fmt(mx, d) + u + ', 최저는 ' + lab(W.t[im]) + '의 ' + fmt(mn, d) + u + (kind === 'amount' ? '' : ', 평균은 ' + fmt(sum / W.v.length, d) + u));
    }
    // 3. 끝에서부터 같은 방향으로 이어진 흐름
    if (n >= 4) {
      var run = 0, dir = 0;
      for (var i = n - 1; i > 0; i--) {
        var g = gp(v[i], v[i - 1], d), s = g > 0 ? 1 : g < 0 ? -1 : 0;
        if (!s) break;
        if (!dir) dir = s;
        if (s !== dir) break;
        run++;
      }
      if (run >= (o.minRun || 3) && run < n - 1) out.push(o.stepUnit ? run + o.stepUnit + ' 연속 ' + (dir > 0 ? up : dn) : '최근 ' + (run + 1) + '개 시점 연속 ' + (dir > 0 ? up : dn));
    }
    // 4. 기준선
    if (o.ref && o.ref.v != null) {
      var gap = gp(L, o.ref.v, d);
      if (gap === 0) out.push(jo(o.ref.label, '과', '와') + ' 같은 수준');
      else {
        var k2 = 0; for (var j = n - 1; j >= 0 && (v[j] - o.ref.v) * gap > 0; j--) k2++;
        out.push(jo(o.ref.label, '을', '를') + ' ' + fmt(Math.abs(gap), d) + pp + ' ' + (gap > 0 ? '웃돎' : '밑돎') + (k2 >= n && n >= 12 ? '(자료가 있는 ' + lab(t[0]) + ' 이후 내내 ' + (gap > 0 ? '웃돎' : '밑돎') + ')' : k2 >= 3 && o.stepUnit ? '(' + k2 + o.stepUnit + ' 연속)' : ''));
      }
    }
    return out;
  }

  /* 두 시계열 견주기 o: { a:{name,t,v}, b:{name,t,v}, lab, unit, d, kind, win:{a:{t,v}, b:{t,v}}, winLab, stepUnit:'개월' } */
  function pair(o) {
    var out = [], d = o.d == null ? 1 : o.d, u = o.unit || '', lab = o.lab || function (x) { return x; };
    var kind = o.kind || 'rate', pp = kind === 'rate' ? '%p' : u;
    var mb = {}; o.b.t.forEach(function (x, i) { mb[x] = o.b.v[i]; });
    var la = o.a.v.length; if (!la) return out;
    var lt = o.a.t[la - 1], va = o.a.v[la - 1], vb = mb[lt];
    if (vb != null) {
      var g = gp(va, vb, d);
      out.push(lab(lt) + ' ' + jo(o.a.name, '은', '는') + ' ' + ro(fmt(va, d) + u) + ' ' + o.b.name + '(' + fmt(vb, d) + u + ')' + (g === 0 ? (bat(o.b.name) ? '과' : '와') + ' 같음' :'보다 **' + fmt(Math.abs(g), d) + pp + ' ' + (g > 0 ? '높음' : '낮음') + '**'));
    }
    var W = o.win || { a: o.a, b: o.b }, hi = 0, tot = 0;
    var wb = {}; W.b.t.forEach(function (x, i) { wb[x] = W.b.v[i]; });
    W.a.t.forEach(function (x, i) { var y = wb[x]; if (y == null) return; tot++; if (r(W.a.v[i], d) > r(y, d)) hi++; });
    if (tot >= 6) {
      var wl = o.winLab ? '고른 기간(' + o.winLab + ') ' : '';
      if (hi === tot) out.push(wl + tot + (o.stepUnit || '개 시점') + ' 내내 ' + o.b.name + '보다 높았음');
      else if (hi === 0) out.push(wl + tot + (o.stepUnit || '개 시점') + ' 내내 ' + o.b.name + '보다 낮았음');
      else out.push(wl + tot + (o.stepUnit || '개 시점') + ' 가운데 ' + jo(hi + (o.stepUnit || '개'), '은', '는') + ' ' + o.b.name + '보다 높았고 ' + jo((tot - hi) + (o.stepUnit || '개'), '은', '는') + ' 같거나 낮았음');
      // 격차가 벌어졌는지 좁혀졌는지(고른 기간 처음과 끝)
      var fa = null, fb = null, ea = null, eb = null, et = null;
      for (var i = 0; i < W.a.t.length; i++) if (wb[W.a.t[i]] != null) { fa = W.a.v[i]; fb = wb[W.a.t[i]]; break; }
      for (var j = W.a.t.length - 1; j >= 0; j--) if (wb[W.a.t[j]] != null) { ea = W.a.v[j]; eb = wb[W.a.t[j]]; et = W.a.t[j]; break; }
      if (fa != null && ea != null) {
        var g0 = gp(fa, fb, d), g1 = gp(ea, eb, d);
        if (Math.abs(g1) > Math.abs(g0) && g0 * g1 >= 0 && g1 !== 0) out.push(jo(o.b.name, '과', '와') + '의 차이가 ' + fmt(Math.abs(g0), d) + pp + '에서 ' + ro(fmt(Math.abs(g1), d) + pp) + ' 벌어짐');
        else if (Math.abs(g1) < Math.abs(g0) && g0 * g1 >= 0) out.push(jo(o.b.name, '과', '와') + '의 차이가 ' + fmt(Math.abs(g0), d) + pp + '에서 ' + ro(fmt(Math.abs(g1), d) + pp) + ' 좁혀짐');
        else if (g0 * g1 < 0) out.push('기간 처음에는 ' + o.b.name + '보다 ' + (g0 > 0 ? '높았으나' : '낮았으나') + ' ' + lab(et) + '에는 ' + (g1 > 0 ? '높음' : '낮음'));
      }
    }
    return out;
  }

  /* 여러 곳 비교 o: { items:[{name, v}], focus:'경북', unit, d, what:'가계 연체율', ref:{name:'전국', v}, n:3, kind } */
  function rank(o) {
    var out = [], d = o.d == null ? 1 : o.d, u = o.unit || '', it = o.items.filter(function (x) { return x.v != null && isFinite(x.v); }).slice();
    if (it.length < 3) return out;
    it.sort(function (a, b) { return b.v - a.v; });
    var pp = (o.kind || 'rate') === 'rate' ? '%p' : u, k = Math.min(o.n || 3, it.length - 1);
    out.push(o.what + ' 상위는 ' + it.slice(0, k).map(function (x) { return x.name + '(' + fmt(x.v, d) + u + ')'; }).join(', ') + ', 가장 낮은 곳은 ' + it[it.length - 1].name + '(' + fmt(it[it.length - 1].v, d) + u + ')');
    if (o.focus) {
      var pos = -1; it.forEach(function (x, i) { if (x.name === o.focus) pos = i; });
      if (pos >= 0) {
        var f = it[pos], s = jo(f.name, '은', '는') + ' ' + it.length + '곳 가운데 **' + (pos + 1) + '위**(' + fmt(f.v, d) + u + ')';
        if (o.ref && o.ref.v != null) { var g = gp(f.v, o.ref.v, d); s += g === 0 ? '로 ' + jo(o.ref.name, '과', '와') + ' 같음' : '로 ' + o.ref.name + '(' + fmt(o.ref.v, d) + u + ')보다 ' + fmt(Math.abs(g), d) + pp + ' ' + (g > 0 ? '높음' : '낮음'); }
        out.push(s);
      }
    }
    var above = o.ref && o.ref.v != null ? it.filter(function (x) { return r(x.v, d) > r(o.ref.v, d); }).length : null;
    if (above != null) out.push(o.ref.name + ' 값보다 높은 곳은 ' + it.length + '곳 가운데 ' + above + '곳');
    return out;
  }

  function box(card, lines, opt) {
    opt = opt || {};
    lines = (lines || []).filter(Boolean);
    var host = opt.into || (opt.before && opt.before.parentNode) || card, old = host.querySelector(':scope > .gi-read'); if (old) old.remove();
    card._read = lines.map(function (x) { return x.replace(/\*\*/g, ''); });
    if (!lines.length) return null;
    var b = document.createElement('div'); b.className = 'gi-read';
    var h = document.createElement('p'); h.className = 'gi-h';
    h.innerHTML = '<svg aria-hidden="true"><use href="#i-spark"/></svg>';
    h.appendChild(document.createTextNode(opt.title || '그래프 읽기'));
    b.appendChild(h);
    var ul = document.createElement('ul');
    lines.forEach(function (x) {
      var li = document.createElement('li');
      String(x).split(/(\*\*[^*]+\*\*)/).forEach(function (p) {
        if (!p) return;
        if (/^\*\*[^*]+\*\*$/.test(p)) { var s = document.createElement('b'); s.textContent = p.slice(2, -2); li.appendChild(s); }
        else li.appendChild(document.createTextNode(p));
      });
      ul.appendChild(li);
    });
    b.appendChild(ul);
    var at = opt.before || (opt.into ? null : card.querySelector(':scope > details.tview, :scope > p.src'));
    if (opt.into) opt.into.appendChild(b); else if (at && at.parentNode) at.parentNode.insertBefore(b, at); else card.appendChild(b);
    return b;
  }

  window.GBR = { box: box, trend: trend, pair: pair, rank: rank, jo: jo, ro: ro, bat: bat, fmt: fmt };
})();
