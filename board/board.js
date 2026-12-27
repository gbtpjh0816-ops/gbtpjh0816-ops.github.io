// 게시판 화면 글자 크기 조절(작게·기본·크게). 선택은 이 기기 브라우저에만 저장한다.
(function () {
  var KEY = "gb-board-fs";
  var root = document.documentElement;
  function apply(v) {
    root.setAttribute("data-fs", String(v));
    var btns = document.querySelectorAll(".bd-fs [data-fs]");
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute("aria-pressed", btns[i].getAttribute("data-fs") === String(v) ? "true" : "false");
  }
  var saved = "0";
  try { saved = localStorage.getItem(KEY) || "0"; } catch (e) {}
  apply(saved);
  document.addEventListener("DOMContentLoaded", function () {
    apply(root.getAttribute("data-fs") || "0");
    var btns = document.querySelectorAll(".bd-fs [data-fs]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        var v = this.getAttribute("data-fs");
        apply(v);
        try { localStorage.setItem(KEY, v); } catch (e) {}
      });
    }
  });
})();
