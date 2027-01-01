/* 달밤 스튜디오 홈페이지(dalbamstudio.com) 미러링 방지 스크립트 — 모든 화면의 <head> 맨 앞에 넣는다.
 *   <script src="/dalbamstudio-guard.js"></script>   (또는 아래 내용을 <script> … </script> 로 그대로 붙여 넣기)
 * 하는 일
 *   1) 다른 도메인에 통째로 복사해 올린 사이트·중간에서 받아 내주는 프록시 미러·내려받아 파일(file:)로 연 사본에서 열리면
 *      내용을 숨기고 원래 사이트(https://dalbamstudio.com)로 보낸다.
 *   2) 다른 사이트가 <iframe> 으로 끼워 넣으면 그 창을 원래 사이트로 바꾼다.
 * 허용 주소는 HOSTS 에 적는다(미리보기·개발용 주소가 따로 있으면 추가). 검색 엔진·공유 미리보기에는 영향이 없다.
 */
(function (root) {
  "use strict";
  var HOME = "https://dalbamstudio.com";
  var HOSTS = ["dalbamstudio.com", "www.dalbamstudio.com", "localhost", "127.0.0.1", "[::1]"];
  var doc = root.document, loc = root.location;
  if (!doc || !loc) return;
  function go(to) { doc.documentElement.style.visibility = "hidden"; try { loc.replace(to); } catch (e) { try { root.location.href = to; } catch (e2) { /* 막힌 창: 숨긴 채 둔다 */ } } }
  /* 1) 미러·사본 */
  var proto = String(loc.protocol || ""), host = String(loc.hostname || "").toLowerCase();
  var mirror = (proto !== "https:" && proto !== "http:") || HOSTS.indexOf(host) < 0;
  if (mirror) { go(HOME + (/^https?:$/.test(proto) ? (loc.pathname || "/") + (loc.search || "") + (loc.hash || "") : "/")); return; }
  /* 2) 끼워 넣기 */
  if (root.top !== root.self) {
    var same = false;
    try { same = root.top.location.origin === loc.origin; } catch (e) { same = false; }
    if (!same) { doc.documentElement.style.visibility = "hidden"; try { root.top.location = loc.href; } catch (e) { /* 숨긴 채 둔다 */ } }
  }
})(window);
