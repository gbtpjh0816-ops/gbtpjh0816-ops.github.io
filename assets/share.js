/* 카카오톡 공유: 지금 보고 있는 화면을 제목·요약(그 화면의 첫 '그래프 읽기' 문장)·주소가 담긴 카드로 보낸다.
   카카오 JavaScript SDK(공식 배포본, 무결성 확인)를 한가할 때 미리 불러 두고, 누르는 순간 바로 보낸다.
   SDK를 못 불러오면 휴대폰 기본 공유 → 주소 복사 순으로 대신한다. 카카오 앱: '지역산업 스마트 분석'(공유 링크 도메인 3개 등록). */
(function () {
  'use strict';
  var KEY = 'b0d77d6af5c62613a436862380283463';
  var SDK = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js';
  var SRI = 'sha384-DKYJZ8NLiK8MN4/C5P2dtSmLQ4KwPaoqAfyA/DfmEc1VDxu4yyC7wy6K1Hs90nka';
  var SITE = '박종혁의 지역산업·공간정보 스마트 분석';
  var ready = null;

  function load() {
    if (ready) return ready;
    ready = new Promise(function (res) {
      if (window.Kakao && window.Kakao.Share) { init(); return res(true); }
      var s = document.createElement('script');
      s.src = SDK; s.integrity = SRI; s.crossOrigin = 'anonymous';
      s.onload = function () { res(init()); };
      s.onerror = function () { res(false); };
      document.head.appendChild(s);
    });
    return ready;
  }
  function init() {
    try { if (!window.Kakao.isInitialized()) window.Kakao.init(KEY); return true; } catch (e) { return false; }
  }
  function ok() { try { return !!(window.Kakao && window.Kakao.isInitialized() && window.Kakao.Share); } catch (e) { return false; } }

  function clean(s) { return String(s || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(); }
  function info() {
    var t = clean(document.title).replace(new RegExp('\\s*·\\s*' + SITE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'), '');
    var title = t && t !== SITE ? t : SITE;
    var desc = '';
    var li = [].slice.call(document.querySelectorAll('.gi-read li')).filter(function (x) { return x.offsetParent; })[0];
    if (li) desc = clean(li.textContent);
    if (!desc) { var m = document.querySelector('meta[name="description"], meta[property="og:description"]'); desc = m ? m.getAttribute('content') : ''; }
    if (desc.length > 110) desc = desc.slice(0, 108) + '…';
    if (title !== SITE) desc = desc ? desc + ' — ' + SITE : SITE;
    return { title: title, desc: desc, url: location.href, img: location.origin + '/og-image.png?v=2' };
  }

  function note(btn, text) {
    if (!btn) return;
    var t0 = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', t0);
    var lab = btn.querySelector('span'); (lab || btn).textContent = text;
    setTimeout(function () { (lab || btn).textContent = t0; }, 2600);
  }
  function fallback(o, btn) {
    if (navigator.share) { navigator.share({ title: o.title, text: o.desc, url: o.url }).catch(function () {}); return; }
    var done = function () { note(btn, '주소를 복사했습니다'); };
    try { navigator.clipboard.writeText(o.url).then(done, function () { prompt0(o.url); }); } catch (e) { prompt0(o.url); }
  }
  function prompt0(url) { // 복사가 막힌 브라우저: 주소를 고를 수 있게 잠시 보여 준다
    var box = document.createElement('input'); box.value = url; box.readOnly = true; box.className = 'kshare-url';
    document.body.appendChild(box); box.select(); setTimeout(function () { box.remove(); }, 8000);
  }

  function share(btn) {
    var o = info();
    if (ok()) {
      try {
        window.Kakao.Share.sendDefault({
          objectType: 'feed',
          content: { title: o.title, description: o.desc, imageUrl: o.img, imageWidth: 1200, imageHeight: 630, link: { mobileWebUrl: o.url, webUrl: o.url } },
          buttons: [{ title: '화면 열기', link: { mobileWebUrl: o.url, webUrl: o.url } }]
        });
        return;
      } catch (e) { /* 아래 대체 방법으로 */ }
    }
    fallback(o, btn);
    load();
  }

  function button(extraClass) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn ghost kshare' + (extraClass ? ' ' + extraClass : '');
    b.title = '지금 보고 있는 화면을 카카오톡으로 보냅니다';
    b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 5.9L6.4 20l3.7-2.4c.6.1 1.2.1 1.9.1 5 0 9-3.1 9-7s-4-6.7-9-6.7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg><span>카카오톡 공유</span>';
    b.addEventListener('click', function () { share(b); });
    return b;
  }

  window.GBShare = { button: button, share: share, load: load };
  (window.requestIdleCallback || function (f) { setTimeout(f, 1800); })(function () { load(); });
})();
