/* 글자 크기 고르기(보통·크게·아주 크게): [data-fs-ctl] 자리에 단추 셋을 넣는다.
   선택은 사이트 전체와 같은 설정(assets/theme.js 의 gbFont)이라 다른 화면에도 함께 적용된다. */
(function () {
  'use strict';
  function build(box) {
    if (!window.gbFont || box.getAttribute('data-built')) return;
    box.setAttribute('data-built', '1');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', '글자 크기');
    var lab = document.createElement('span');
    lab.className = 'fsc-lab';
    lab.textContent = '글자 크기';
    box.appendChild(lab);
    [['m', '보통'], ['l', '크게'], ['xl', '아주 크게']].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = o[1];
      b.setAttribute('data-v', o[0]);
      b.setAttribute('aria-pressed', String(window.gbFont.get() === o[0]));
      b.addEventListener('click', function () {
        window.gbFont.set(o[0]);
        Array.prototype.forEach.call(box.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
      box.appendChild(b);
    });
  }
  function init() { Array.prototype.forEach.call(document.querySelectorAll('[data-fs-ctl]'), build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
