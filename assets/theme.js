/* 화면 밝기(자동·밝게·어둡게): 첫 화면을 그리기 전에 저장된 선택을 적용해 깜빡임을 막는다.
   자동은 기기 설정(밝은·어두운 화면)을 따른다. 선택은 이 브라우저에만 저장된다. */
(function () {
  var KEY = 'gbstat-theme', root = document.documentElement;
  function read() { try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch (e) { return 'auto'; } }
  function apply(m) {
    if (m === 'light' || m === 'dark') root.setAttribute('data-theme', m); else root.removeAttribute('data-theme');
    var dark = m === 'dark' || (m === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', dark ? '#0E141A' : '#1D5674');
  }
  apply(read());
  // 글자 크기(보통·크게·아주 크게): 화면 글자 전체를 같은 비율로 키운다
  var FKEY = 'gbstat-fs';
  function readFs() { try { var v = localStorage.getItem(FKEY); return v === 'l' || v === 'xl' ? v : 'm'; } catch (e) { return 'm'; } }
  function applyFs(v) { if (v === 'l' || v === 'xl') root.setAttribute('data-fs', v); else root.removeAttribute('data-fs'); }
  applyFs(readFs());
  window.gbFont = {
    get: readFs,
    set: function (v) {
      try { if (v === 'l' || v === 'xl') localStorage.setItem(FKEY, v); else localStorage.removeItem(FKEY); } catch (e) { /* 저장만 안 될 뿐 */ }
      applyFs(v);
      try { window.dispatchEvent(new CustomEvent('gbthemechange', { detail: 'fs' })); } catch (e) { /* 옛 브라우저 */ }
    }
  };
  window.gbTheme = {
    get: read,
    set: function (m) {
      try { if (m === 'light' || m === 'dark') localStorage.setItem(KEY, m); else localStorage.removeItem(KEY); } catch (e) { /* 저장만 안 될 뿐 */ }
      apply(m);
      try { window.dispatchEvent(new CustomEvent('gbthemechange', { detail: m })); } catch (e) { /* 옛 브라우저 */ }
    }
  };
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    var on = function () { if (read() === 'auto') { apply('auto'); try { window.dispatchEvent(new CustomEvent('gbthemechange', { detail: 'auto' })); } catch (e) { /* 무시 */ } } };
    if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on);
  }
})();
