/* 표 머리글을 누르면 내림차순·오름차순 정렬(증시·상장기업 분석 특별관 공통).
 * 이미 자체 정렬이 있는 표(머리글에 data-c)와 class="nosort" 표는 건드리지 않는다.
 * 묶음 줄(class="grp" 또는 칸 합친 줄)이 있으면 묶음 안에서만 정렬해 분류 구조를 지킨다.
 * 숫자는 '1.2조'·'345억'·'+3.2%'·'1,234원' 같은 표기를 값으로 바꿔 비교하고, '-'·빈칸은 늘 맨 아래로 보낸다. */
(function () {
  "use strict";
  function num(t) {
    t = (t || "").replace(/\s+/g, " ").trim();
    if (!t || t === "-" || t === "–") return null;
    var m = t.replace(/,/g, "").match(/^[+\-−]?\d*\.?\d+/);
    if (!m) return NaN;
    var v = parseFloat(m[0].replace("−", "-"));
    if (/^[+\-−]?[\d.,]+\s*조/.test(t)) v *= 10000;
    return v;
  }
  function cellText(tr, i) { var c = tr.cells[i]; return c ? c.textContent : ""; }
  function isSep(tr) { if (tr.classList.contains("grp")) return true; for (var i = 0; i < tr.cells.length; i++) if (tr.cells[i].colSpan > 1) return true; return false; }
  function enhance(tb) {
    if (tb.dataset.ts || tb.classList.contains("nosort") || tb.closest(".spk") || tb.querySelector("th[data-c]")) return;
    var rows = Array.prototype.slice.call(tb.rows); if (rows.length < 3) return;
    var hi = -1; for (var i = 0; i < rows.length; i++) { if (rows[i].querySelector("th") && !rows[i].querySelector("td")) { hi = i; } else if (hi >= 0) break; }
    if (hi < 0) return;
    var hr = rows[hi], ths = Array.prototype.slice.call(hr.cells);
    if (ths.some(function (c) { return c.colSpan > 1; })) return;
    var data = rows.slice(hi + 1).filter(function (r) { return !r.querySelector("th"); });
    if (data.filter(function (r) { return !isSep(r); }).length < 2) return;
    tb.dataset.ts = "1";
    ths.forEach(function (th, ci) {
      if (!th.textContent.trim()) return;
      th.classList.add("ts"); th.setAttribute("role", "button"); th.setAttribute("tabindex", "0"); th.title = "누르면 내림차순·오름차순으로 정렬";
      function go() {
        var vals = data.filter(function (r) { return !isSep(r); }).map(function (r) { return num(cellText(r, ci)); });
        var numeric = vals.filter(function (v) { return v !== null && !isNaN(v); }).length >= Math.max(1, vals.filter(function (v) { return v !== null; }).length * 0.6);
        var cur = th.classList.contains("desc") ? -1 : th.classList.contains("asc") ? 1 : 0;
        var dir = cur === 0 ? (numeric ? -1 : 1) : -cur;
        ths.forEach(function (x) { x.classList.remove("asc", "desc"); }); th.classList.add(dir > 0 ? "asc" : "desc");
        var body = data[0].parentNode, segs = [[]], seps = [];
        data.forEach(function (r) { if (isSep(r)) { seps.push(r); segs.push([]); } else segs[segs.length - 1].push(r); });
        var key = function (r) { var t = cellText(r, ci); return numeric ? num(t) : (t.trim() === "-" || !t.trim() ? null : t.trim()); };
        var cmp = function (a, b) { var x = key(a), y = key(b), nx = x === null || (numeric && isNaN(x)), ny = y === null || (numeric && isNaN(y)); if (nx && ny) return 0; if (nx) return 1; if (ny) return -1; return (numeric ? x - y : String(x).localeCompare(String(y), "ko")) * dir; };
        var frag = document.createDocumentFragment();
        segs.forEach(function (s, k) { if (k > 0) frag.appendChild(seps[k - 1]); s.slice().sort(cmp).forEach(function (r) { frag.appendChild(r); }); });
        body.appendChild(frag);
      }
      th.addEventListener("click", function (e) { if (e.target.closest("a,button,input,select")) return; go(); });
      th.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }
  function scan() { Array.prototype.forEach.call(document.querySelectorAll(".hall-wrap table"), enhance); }
  var t = 0; new MutationObserver(function () { clearTimeout(t); t = setTimeout(scan, 120); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
})();
