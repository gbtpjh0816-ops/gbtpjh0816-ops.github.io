/* 카카오 지도 SDK 불러오기: 카카오 JavaScript 키는 등록한 사이트 주소에서만 열린다.
   본 사이트(gbstatistics.kr·github.io)는 처음 키를, 예비 사이트(gbstatistics.pages.dev)는 예비 사이트용으로 만든 앱의 키를 쓴다.
   (JavaScript 키는 원래 웹 페이지에 그대로 드러나는 공개 키이며, 등록한 주소 밖에서는 쓸 수 없다.) */
(function () {
  var host = location.hostname;
  var key = /(^|\.)gbstatistics\.pages\.dev$/.test(host) ? 'b0d77d6af5c62613a436862380283463' : 'd5b3b127095e20b6fcda6420233a9f82';
  window.KAKAO_SDK = new Promise(function (res) {
    var s = document.createElement('script');
    s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + key + '&autoload=false&libraries=services';
    s.onload = function () { res(true); }; s.onerror = function () { res(false); };
    document.head.appendChild(s);
  });
})();
