/* 사이트 운영 공지 팝업: 처음 방문 때 띄우고 '오늘 하루 보지 않기'를 누르면 그날은 다시 띄우지 않는다.
 * 바닥글의 [운영 공지] 링크(data-site-notice)로 언제든 다시 연다. */
(function () {
  "use strict";
  var KEY = "gbs.siteNotice";
  function today() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function open(force) {
    if (!force) { try { if (localStorage.getItem(KEY) === today() || sessionStorage.getItem(KEY) === "1") return; } catch (e) {} }
    if (document.querySelector(".sn-ov")) return;
    var ov = document.createElement("div"); ov.className = "sn-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "sn-t");
    ov.innerHTML = '<div class="sn-box"><div class="sn-body"><p class="sn-k">공지</p><h2 id="sn-t">사이트 운영 안내</h2>' +
      '<p class="sn-lead"><b>비영리 개인 연구 사이트</b>입니다. 공공기관이 공개한 자료를 다시 집계·분석해 <b>출처와 기준 시점</b>을 함께 싣습니다. 소속 기관의 공식 입장이 아니며 <b>투자 등 의사결정을 권유하지 않습니다</b>.</p>' +
      '<details class="sn-more"><summary>자세히 보기</summary><dl class="sn-l">' +
      '<div><dt>운영</dt><dd>이 사이트는 <b>비영리</b>로 운영합니다. 도메인 등 <b>운영비는 개발자가 자부담</b>합니다. 개인 저서도 <b>판매가 무료</b>이며 어떠한 수익도 취하지 않습니다.</dd></div>' +
      '<div><dt>개설 목적</dt><dd>운영자 박종혁의 전공 분야인 <b>경제금융학(경제학사)과 지역개발 및 부동산학(행정학박사)</b>의 연구 주제를 다루는 사이트입니다. <b>졸업 후 이어 가는 연구 활동의 연장선</b>에서, 개인 학습과 연구를 위해 개설했습니다.</dd></div>' +
      '<div><dt>연구 방법</dt><dd>국가통계포털·한국은행 경제통계시스템·공공데이터포털·전자공시시스템 등 <b>공개 데이터베이스(DB)를 활용한 연구</b>이며, 원자료를 내려받아 다시 집계·분석한 결과를 공개합니다.</dd></div>' +
      '<div><dt>자료</dt><dd>이곳의 모든 정보는 국가데이터처·한국은행·중앙부처·금융위원회·금융감독원 등 공공기관이 공개한 <b>공개정보를 바탕으로 제작</b>했으며, 수치마다 출처와 기준 시점을 적었습니다.</dd></div>' +
      '<div><dt>유의</dt><dd>분석과 해설은 개발자 개인의 학습 결과로, 소속 기관이나 관련 기관의 공식 입장이 아니며 투자 등 의사결정을 권유하지 않습니다.</dd></div>' +
      "</dl></details></div>" +
      '<div class="sn-b"><button type="button" class="sn-day">오늘 하루 보지 않기</button><button type="button" class="sn-ok">닫기</button></div></div>';
    document.body.appendChild(ov); document.documentElement.classList.add("sn-lock");
    var ok = ov.querySelector(".sn-ok"); ok.focus();
    function close(day) { ov.remove(); document.documentElement.classList.remove("sn-lock"); try { if (day) localStorage.setItem(KEY, today()); sessionStorage.setItem(KEY, "1"); } catch (e) {} document.removeEventListener("keydown", key); }
    function key(e) { if (e.key === "Escape") close(false); }
    ok.onclick = function () { close(false); }; ov.querySelector(".sn-day").onclick = function () { close(true); };
    ov.addEventListener("click", function (e) { if (e.target === ov) close(false); });
    document.addEventListener("keydown", key);
  }
  document.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("[data-site-notice]"); if (a) { e.preventDefault(); open(true); } });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { open(false); }); else open(false);
  window.siteNotice = open;
})();
