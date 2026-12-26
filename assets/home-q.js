/* 첫 화면 「우리 동네는 어떤가요?」: 시도 → 시군구를 고르면 지역산업 분석(#analysis/지역코드)으로 보낸다.
   지역 목록은 공개 파일 data/region/index.json(지역산업 분석 화면과 같은 목록)을 쓴다. */
(function () {
  'use strict';
  var form = document.querySelector('[data-town]'); if (!form) return;
  var sd = form.querySelector('[data-town-sido]'), sg = form.querySelector('[data-town-sgg]');
  var KIDS = {}, loaded = null;
  function opt(v, t) { var o = document.createElement('option'); o.value = v; o.textContent = t; return o; }
  function load() {
    if (loaded) return loaded;
    loaded = fetch('data/region/index.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (d) {
      var sido = [];
      (d.regions || []).forEach(function (r) {
        if (r.level === 1 && /^\d{2}$/.test(r.id)) sido.push(r);
        else if (r.level === 2 && r.parent) (KIDS[r.parent] = KIDS[r.parent] || []).push(r);
      });
      sido.forEach(function (r) { sd.appendChild(opt(r.id, r.name)); });
      var last = ''; try { last = sessionStorage.getItem('gbq-reg') || ''; } catch (e) { /* 저장소 없음 */ }
      if (last && KIDS[last]) { sd.value = last; fill(); }
    }).catch(function () {
      loaded = null;
      sg.innerHTML = ''; sg.appendChild(opt('', '목록을 불러오지 못했습니다'));
    });
    return loaded;
  }
  function fill() {
    var k = KIDS[sd.value] || [];
    sg.innerHTML = '';
    if (!sd.value) { sg.appendChild(opt('', '시군구 고르기')); sg.disabled = true; return; }
    sg.appendChild(opt('', k.length ? '시도 전체' : '시군구 구분 없음'));
    k.forEach(function (r) { sg.appendChild(opt(r.id, r.name)); });
    sg.disabled = !k.length;
  }
  sd.addEventListener('change', fill);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var id = sg.value || sd.value;
    if (!id) { sd.focus(); return; }
    location.hash = '#analysis/' + id;
  });
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); load(); } });
    io.observe(form);
  } else load();
  sd.addEventListener('focus', load);
})();
