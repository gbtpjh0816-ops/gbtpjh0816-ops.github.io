/* 증시 특별관 공통 지역 범위: 전국 → 5극3특 권역 → 시도 → 시군구
   선택은 주소(?r=)와 브라우저 저장소에 남아 특별관 화면끼리 이어진다. */
(function (root) {
  var K = root.KW53, SIDO = K.sido, KEY = "gbs.region";
  var st = { kw: "", sido: "", sgg: "" }, hosts = [], rows = [], subs = [], opt = {};
  function enc() { return st.sgg ? "sgg." + st.sido + "." + st.sgg : st.sido ? "sido." + st.sido : st.kw ? "kw." + st.kw : ""; }
  function dec(v) {
    var o = { kw: "", sido: "", sgg: "" }; if (!v) return o; var a = v.split(".");
    if (a[0] === "kw" && K.by[a[1]]) o.kw = a[1];
    else if (a[0] === "sido" && SIDO[a[1]]) { o.sido = a[1]; o.kw = K.of(a[1]); }
    else if (a[0] === "sgg" && SIDO[a[1]] && a[2]) { o.sido = a[1]; o.kw = K.of(a[1]); o.sgg = a.slice(2).join("."); }
    return o;
  }
  (function init() {
    var q = null; try { q = new URLSearchParams(location.search).get("r"); } catch (e) {}
    if (q === null) { try { q = localStorage.getItem(KEY); } catch (e) {} }
    st = dec(q || "");
  })();
  function save() {
    var v = enc(); try { localStorage.setItem(KEY, v); } catch (e) {}
    try { var u = new URL(location.href); if (v) u.searchParams.set("r", v); else u.searchParams.delete("r"); history.replaceState(null, "", u); } catch (e) {}
  }
  function test(o) {
    if (st.sgg) return o.sido === st.sido && (o.sgg || "") === st.sgg;
    if (st.sido) return o.sido === st.sido;
    if (st.kw) return K.of(o.sido) === st.kw;
    return true;
  }
  function level() { return st.sgg ? "sgg" : st.sido ? "sido" : st.kw ? "kw" : "all"; }
  function label(full) {
    if (st.sgg) return (full ? K.name(st.kw) + " › " : "") + SIDO[st.sido] + " " + st.sgg;
    if (st.sido) return (full ? K.name(st.kw) + " › " : "") + SIDO[st.sido];
    if (st.kw) return K.name(st.kw);
    return "전국";
  }
  /* 다음 단계로 묶는 열쇠: 전국→권역, 권역→시도, 시도→시군구, 시군구→시군구 */
  function child(o) {
    var l = level();
    if (l === "all") { var k = K.of(o.sido); return k ? [k, K.name(k)] : null; }
    if (l === "kw") return SIDO[o.sido] ? [o.sido, SIDO[o.sido]] : null;
    return SIDO[o.sido] ? [o.sido + "|" + (o.sgg || ""), SIDO[o.sido] + " " + (o.sgg || "(시군구 미상)")] : null;
  }
  function childName() { return ({ all: "권역", kw: "시도", sido: "시군구", sgg: "시군구" })[level()]; }
  function set(o) { st = { kw: o.kw || "", sido: o.sido || "", sgg: o.sgg || "" }; if (st.sido && !st.kw) st.kw = K.of(st.sido); save(); render(); subs.forEach(function (f) { f(st); }); }
  function pick(key) { /* child() 열쇠로 한 단계 내려가기 */
    var l = level();
    if (l === "all") set({ kw: key }); else if (l === "kw") set({ sido: key }); else if (key.indexOf("|") > 0) { var a = key.split("|"); set({ sido: a[0], sgg: a[1] }); }
  }
  function render() {
    hosts.forEach(function (h) {
      var cnt = {}, cap = 0, n = 0; rows.forEach(function (o) { if (test(o)) { n += o.w || 1; cap += o.cap || 0; } });
      var b = '<span class="rf-t">지역 범위</span><span class="rf-c"><button data-k=""' + (!st.kw ? ' class="on"' : "") + ">전국</button>";
      ["5극", "3특"].forEach(function (t) {
        b += '<i>' + t + "</i>";
        K.list.filter(function (x) { return x.t === t; }).forEach(function (x) { b += '<button data-k="' + x.k + '"' + (st.kw === x.k ? ' class="on"' : "") + ' title="' + x.s.map(function (c) { return SIDO[c]; }).join("·") + '">' + (x.sh || x.nm) + "</button>"; });
      });
      b += "</span>";
      var sids = st.kw ? K.by[st.kw].s : Object.keys(SIDO);
      b += '<select class="rf-s"><option value="">' + (st.kw ? K.name(st.kw) + " 전체 시도" : "시도 선택") + "</option>" + sids.map(function (c) { var m = rows.reduce(function (s, o) { return s + (o.sido === c ? o.w || 1 : 0); }, 0); return '<option value="' + c + '"' + (st.sido === c ? " selected" : "") + ">" + SIDO[c] + " (" + m.toLocaleString("ko-KR") + ")</option>"; }).join("") + "</select>";
      if (st.sido) {
        var g = {}; rows.forEach(function (o) { if (o.sido === st.sido) { var k = o.sgg || ""; g[k] = (g[k] || 0) + (o.w || 1); } });
        b += '<select class="rf-g"><option value="">' + SIDO[st.sido] + " 전체 시군구</option>" + Object.keys(g).filter(function (k) { return k; }).sort(function (a, c) { return g[c] - g[a] || (a < c ? -1 : 1); }).map(function (k) { return '<option value="' + k + '"' + (st.sgg === k ? " selected" : "") + ">" + k + " (" + g[k].toLocaleString("ko-KR") + ")</option>"; }).join("") + "</select>";
      }
      b += '<span class="rf-n"><b>' + label(true) + "</b> · " + (opt.unit || "상장기업") + " " + n.toLocaleString("ko-KR") + (opt.suf || "개") + (cap && !opt.unit ? " · 시가총액 " + (cap >= 10000 ? (cap / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "조" : Math.round(cap).toLocaleString("ko-KR") + "억") + " 원" : "") + "</span>";
      h.innerHTML = b;
      Array.prototype.forEach.call(h.querySelectorAll(".rf-c button"), function (x) { x.onclick = function () { set({ kw: x.getAttribute("data-k") }); }; });
      h.querySelector(".rf-s").onchange = function () { this.value ? set({ sido: this.value }) : set({ kw: st.kw }); };
      var gs = h.querySelector(".rf-g"); if (gs) gs.onchange = function () { set({ sido: st.sido, sgg: this.value }); };
    });
  }
  function mount(host, data, onChange, o) {
    if (o) opt = o;
    if (typeof host === "string") host = document.getElementById(host);
    if (!host) return; host.classList.add("rf"); hosts.push(host); if (data) rows = data; if (onChange) subs.push(onChange); render();
  }
  root.RegionFilter = { mount: mount, test: test, level: level, label: label, child: child, childName: childName, pick: pick, set: set, state: function () { return { kw: st.kw, sido: st.sido, sgg: st.sgg }; }, kwOf: K.of, kwName: K.name, src: K.src, param: function () { var v = enc(); return v ? "r=" + encodeURIComponent(v) : ""; }, refresh: render, setRows: function (d) { rows = d; render(); }, setOpt: function (o) { opt = o || {}; render(); } };
})(window);
