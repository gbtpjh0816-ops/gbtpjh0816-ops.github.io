/* 큰 자료 저장소 연결
 * 부동산 실거래(data/rtms)·관리자 시세(data/mv)·원자료(data/raw)는 용량이 커서 GitHub 대신
 * Cloudflare R2 저장소에 두고, 자료 전달 주소(DATA_ORIGIN)에서 받는다.
 * 이 파일은 각 화면의 다른 스크립트보다 먼저 읽혀, 위 세 폴더로 가는 요청(fetch·XHR·내려받기 링크)만
 * 자료 전달 주소로 바꿔 보낸다. 그 밖의 요청은 손대지 않는다.
 */
(function () {
  'use strict';
  var DATA_ORIGIN = 'https://gbstatistics-site.gbtpjh0816.workers.dev';
  var MOVED = /^\/data\/(rtms|mv|raw)\//;
  // gbstatistics.kr 은 Cloudflare Worker가 화면과 큰 자료를 같은 주소로 내준다(2026.12.28. 전환).
  // GitHub Pages 백업 주소(github.io)에서 열었을 때만 큰 자료를 자료 전달 주소로 보낸다.
  window.gbDataUrl = function (u) { return u; };
  if (!/\.github\.io$/.test(location.hostname)) return;

  function remap(u) {
    try {
      var url = new URL(u, location.href);
      if (url.origin !== location.origin || !MOVED.test(url.pathname)) return null;
      return DATA_ORIGIN + url.pathname + url.search + url.hash;
    } catch (e) { return null; }
  }
  window.GB_DATA_ORIGIN = DATA_ORIGIN;
  window.gbDataUrl = function (u) { return remap(u) || u; };

  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      if (typeof input === 'string' || input instanceof URL) {
        var r = remap(String(input));
        if (r) return nativeFetch.call(this, r, init);
      } else if (input && typeof input.url === 'string') {
        var r2 = remap(input.url);
        if (r2) return nativeFetch.call(this, new Request(r2, input), init);
      }
      return nativeFetch.call(this, input, init);
    };
  }

  var nativeOpen = window.XMLHttpRequest && XMLHttpRequest.prototype.open;
  if (nativeOpen) {
    XMLHttpRequest.prototype.open = function (method, u) {
      var r = typeof u === 'string' || u instanceof URL ? remap(String(u)) : null;
      if (r) { var a = Array.prototype.slice.call(arguments); a[1] = r; return nativeOpen.apply(this, a); }
      return nativeOpen.apply(this, arguments);
    };
  }

  // 원자료 내려받기 링크: 누르는 순간 자료 전달 주소로 바꾼다.
  function fixLink(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var r = remap(a.getAttribute('href'));
    if (r) a.href = r;
  }
  document.addEventListener('click', fixLink, true);
  document.addEventListener('auxclick', fixLink, true);
  document.addEventListener('contextmenu', fixLink, true);
})();
