/* 심층 재무(deep-fin.html, 관리자 전용) — data/market/deepfin.json(요약·순위)과 deepfin/<끝 두 자리>.json(10년 시계열), scripts/build_deepfin.py.
 * 이론상 기준(피오트로스키·알트만·베니시·그린블라트)과 대조한 값만 보여 주며 매수·매도 판단을 하지 않는다. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var NS = "http://www.w3.org/2000/svg";
  var D = null, SC = {}, CUR = null, TAB = "mf", MK = "all", MET = "roic";
  var MD = {
    rev: "1년 동안 판 금액", op: "본업(만들고 파는 일)으로 번 이익", nip: "모회사 주주 몫의 최종 이익", ebitda: "영업이익에 감가상각비를 더한 값. 설비가 많은 회사의 현금 창출력을 볼 때 씀",
    fcf: "영업으로 번 현금에서 설비·무형자산 투자를 빼고 남은 현금. 배당·빚 갚기에 쓸 수 있는 돈", gpm: "매출 100원 중 원가를 빼고 남은 몫", opm: "매출 100원 중 본업 이익",
    npm: "매출 100원 중 최종 이익", ebitda_m: "매출 100원 중 EBITDA", roe: "모회사 주주의 돈 100원으로 번 이익", roa: "회사 전체 자산 100원으로 번 이익",
    roic: "사업에 실제로 넣은 돈(자본+순차입금) 100원으로 세후 본업 이익을 얼마나 냈나. 버핏·그린블라트가 중시", sga_r: "매출 100원 중 판매·관리 비용",
    cfo: "본업으로 실제 들어온 현금", fcf_m: "매출 100원 중 남은 잉여현금", cash_conv: "순이익 1원당 실제로 들어온 영업현금. 1배 이상이면 이익이 현금으로 뒷받침됨",
    accrual: "장부상 이익과 실제 현금의 차이. 높으면 이익이 현금보다 앞서 잡혀 있다는 뜻(이익의 질이 낮은 쪽)", capex_r: "매출 대비 설비투자 규모", capex_dep: "1보다 크면 낡는 속도보다 많이 투자하는 중(확장), 작으면 투자를 줄이는 중",
    div_pay: "순이익 중 실제로 현금배당한 비율", cur_r: "1년 안에 갚을 빚 대비 1년 안에 현금화할 자산. 100% 넘으면 단기 지급 여력이 있음", quick: "유동비율에서 팔리기까지 시간이 걸리는 재고를 뺀 것",
    cash_r: "1년 안에 갚을 빚 대비 바로 쓸 수 있는 현금", debt_ib: "은행 차입금·사채·리스부채 등 이자를 내는 빚", netdebt: "이자 내는 빚에서 현금성 자산을 뺀 값. 마이너스면 빚보다 현금이 많음(순현금)",
    nd_ebitda: "지금 버는 속도로 순차입금을 몇 년이면 갚나. 3배 넘으면 부담이 크다고 흔히 봄", int_cov: "영업이익이 이자의 몇 배인가. 1배 미만이면 이자도 못 버는 상태",
    de: "자기 돈 대비 이자 내는 빚", re_ta: "그동안 쌓아 온 이익이 자산에서 차지하는 비중(오래 꾸준히 번 회사일수록 높음)", at: "자산 1원으로 1년에 매출 몇 원을 일으키나",
    dso: "물건을 팔고 돈을 받기까지 걸리는 평균 일수", dio: "재고가 팔리기까지 창고에 머무는 평균 일수", dpo: "물건을 사고 대금을 치르기까지의 평균 일수",
    ccc: "현금이 사업에 묶여 있는 기간(받는 데 걸리는 날 + 재고 기간 − 갚는 데 걸리는 날). 짧을수록 현금 회전이 빠름",
    ev_ebitda: "회사 전체 값(시가총액+순차입금)이 EBITDA의 몇 배인가. 인수·합병에서 흔히 쓰는 값 매김", ev_s: "회사 전체 값이 매출의 몇 배인가", p_fcf: "시가총액이 잉여현금흐름의 몇 배인가",
    per_p: "시가총액 ÷ 지배주주 순이익", pbr_p: "시가총액 ÷ 지배주주 자본", ey: "회사 전체 값 대비 본업 이익(마법공식의 ‘싼 정도’)", fcf_y: "시가총액 대비 잉여현금흐름"
  };
  var FD = ["작년에 흑자를 냈는가", "본업에서 현금이 실제로 들어왔는가", "자산 대비 이익률이 좋아졌는가", "이익이 현금으로 뒷받침되는가(현금 > 장부 이익)", "장기 빚 부담이 줄었는가", "단기 지급 여력이 좋아졌는가", "주식을 새로 찍어 주주 몫을 묽히지 않았는가", "원가 대비 값을 더 잘 받게 됐는가", "자산을 더 효율적으로 돌렸는가"];
  var ZX = { "Z(제조업)": ["순운전자본÷총자산(단기 지급 여력)", "이익잉여금÷총자산(쌓아 온 이익)", "영업이익÷총자산(자산의 수익력)", "시가총액÷부채총계(시장이 보는 완충력)", "매출÷총자산(자산 회전)"], "Z''(비제조업)": ["순운전자본÷총자산", "이익잉여금÷총자산", "영업이익÷총자산", "자본총계÷부채총계"] };
  var MX = { DSRI: "매출채권이 매출보다 빨리 늘었나(외상 매출 부풀리기)", GMI: "매출총이익률이 나빠졌나", AQI: "형체 없는 자산 비중이 늘었나(비용을 자산으로 미룸)", SGI: "매출 성장 속도", DEPI: "감가상각 속도를 늦췄나", SGAI: "판관비 비중이 늘었나", TATA: "이익 중 현금이 아닌 부분(발생액)", LVGI: "부채 비중이 늘었나" };
  function esc(t) { return window.GB && GB.escapeHtml ? GB.escapeHtml(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function fmt(v, d) { if (v === null || v === undefined || !isFinite(v)) return "-"; return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function val(v, u) { if (v === null || v === undefined) return "-"; if (u === "억 원") return (Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + "조" : fmt(v, 0) + "억"); if (u === "%") return fmt(v, 1) + "%"; if (u === "배" || u === "회") return fmt(v, 2) + u; if (u === "일") return fmt(v, 0) + "일"; return fmt(v, 1); }
  function el(p, n, a, t) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; p.appendChild(e); return e; }

  function gauge(v, lo, hi, cuts, txt) {
    var at = function (x) { return Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100)); };
    var bg = cuts.map(function (c) { return c[2] + " " + at(c[0]).toFixed(1) + "% " + at(c[1]).toFixed(1) + "%"; }).join(",");
    return '<div class="gz"><div class="gzb" style="background:linear-gradient(90deg,' + bg + ')"><i style="left:' + at(v).toFixed(1) + '%"><b>' + txt + "</b></i></div></div>";
  }
  function scores(S, s) {
    var h = "";
    if (S.fin) { $("score").innerHTML = '<p class="note">금융업(은행·보험·증권 등)은 예금·보험부채 때문에 아래 세 점수의 전제가 맞지 않아 계산하지 않습니다.</p>'; return; }
    var f = S.f, z = S.z, m = S.mb;
    h += '<div class="sc"><div class="st">피오트로스키 F점수<small>재무 체력이 좋아지는 중인가</small></div>' + (f ? '<div class="sv">' + f.score + "<small> / " + f.n + "점</small></div>" + gauge(f.score / Math.max(1, f.n) * 9, 0, 9, [[0, 3, "#c9d8f1"], [3, 7, "#e3e6eb"], [7, 9, "#cfd9cf"]], f.score + "점") +
      '<ul class="ck">' + f.items.map(function (it, i) { return '<li class="' + (it[1] === true ? "y" : it[1] === false ? "n" : "u") + '"><b>' + (it[1] === true ? "✓" : it[1] === false ? "✗" : "–") + "</b>" + esc(FD[i]) + "</li>"; }).join("") + "</ul>" +
      '<p class="sx">9개 질문에 ‘예’가 몇 개인지 센 점수입니다. 피오트로스키(2000)는 주가순자산비율이 낮은 기업 중 8~9점을 고르면 성과가 좋았고 0~2점은 나빴다고 보고했습니다.</p>' : '<p class="note">두 해 이상 자료가 있어야 계산합니다.</p>') + "</div>";
    h += '<div class="sc"><div class="st">알트만 Z점수<small>부도 위험이 큰 쪽인가</small></div>' + (z ? '<div class="sv">' + fmt(z.z, 2) + '<small> · ' + esc(z.zone) + " 구간</small></div>" + gauge(z.z, 0, z.cut[1] * 1.8, [[0, z.cut[0], "#c9d8f1"], [z.cut[0], z.cut[1], "#e3e6eb"], [z.cut[1], z.cut[1] * 1.8, "#cfd9cf"]], fmt(z.z, 2)) +
      '<table class="mini noxl">' + z.x.map(function (x, i) { return "<tr><td class='l'>X" + (i + 1) + " " + esc((ZX[z.kind] || [])[i] || "") + "</td><td>" + fmt(x, 3) + "</td></tr>"; }).join("") + "</table>" +
      '<p class="sx">' + esc(z.kind) + " 기준 " + fmt(z.cut[0], 2) + " 미만은 위험, " + fmt(z.cut[1], 2) + " 초과는 안전 구간입니다(알트만 1968, 비제조업은 1995년 수정식). 미국 기업 자료로 만든 식이라 국내 기업에는 참고용입니다.</p>" : '<p class="note">필요한 계정이 없어 계산하지 않았습니다.</p>') + "</div>";
    h += '<div class="sc"><div class="st">베니시 M점수<small>회계 이익을 부풀렸을 가능성 신호</small></div>' + (m ? '<div class="sv">' + fmt(m.m, 2) + "<small> · " + (m.flag ? "주의 신호(−1.78 초과)" : "기준 이하") + "</small></div>" + gauge(m.m, -4, 0, [[-4, -1.78, "#e3e6eb"], [-1.78, 0, "#f1d9d6"]], fmt(m.m, 2)) +
      '<table class="mini noxl">' + Object.keys(m.v).map(function (k) { return "<tr><td class='l'>" + k + " " + esc(MX[k]) + "</td><td>" + fmt(m.v[k], 3) + "</td></tr>"; }).join("") + "</table>" +
      '<p class="sx">여덟 가지 회계 비율로 이익 조작 가능성을 가늠하는 식(베니시 1999)입니다. −1.78보다 크면 주의 신호로 보지만, 빠르게 성장하는 회사도 높게 나올 수 있어 확정 판단이 아닙니다.' + (m.fill.length ? " " + m.fill.join("·") + "는 자료가 없어 중립값 1로 두었습니다." : "") + "</p>" : '<p class="note">필요한 계정이 없어 계산하지 않았습니다.</p>') + "</div>";
    h += '<div class="sc"><div class="st">그린블라트 마법공식<small>좋은 사업을 싸게 사는가</small></div>' + (s.mf ? '<div class="sv">' + fmt(s.mf) + "위<small> / " + fmt(D.meta.n_mf) + "곳</small></div>" +
      '<table class="mini noxl"><tr><td class="l">이익수익률(본업 이익÷회사 전체 값)</td><td>' + val(s.v.ey, "%") + '</td></tr><tr><td class="l">투하자본수익률(본업 이익÷운전자본·설비)</td><td>' + val(s.roc, "%") + "</td></tr></table>" +
      '<p class="sx">‘싼 정도’와 ‘사업의 질’ 두 순위를 더해 다시 줄 세운 순위입니다(그린블라트 2005, 금융업 제외). 숫자가 작을수록 두 기준을 함께 만족합니다.</p>' : '<p class="note">이익이 적자이거나 필요한 계정이 없어 순위에서 빠졌습니다.</p>') + "</div>";
    $("score").innerHTML = h; // verify-xss: 확인(이스케이프된 값·숫자)
    window.HALL_EXTRA = window.HALL_EXTRA || {};
    window.HALL_EXTRA.score = function () {
      var R = [["점수", "항목", "값·판정", "풀이"]];
      if (f) { R.push(["피오트로스키 F점수", "합계", f.score + " / " + f.n, "9개 질문 중 ‘예’의 수"]); f.items.forEach(function (it, i) { R.push(["", it[0], it[1] === true ? "예" : it[1] === false ? "아니오" : "자료 없음", FD[i]]); }); }
      if (z) { R.push(["알트만 " + z.kind, "Z점수", z.z, z.zone + " 구간(" + z.cut[0] + " 미만 위험, " + z.cut[1] + " 초과 안전)"]); z.x.forEach(function (x, i) { R.push(["", "X" + (i + 1), x, (ZX[z.kind] || [])[i] || ""]); }); }
      if (m) { R.push(["베니시 M점수", "M점수", m.m, m.flag ? "주의 신호(−1.78 초과)" : "기준 이하"]); Object.keys(m.v).forEach(function (k) { R.push(["", k, m.v[k], MX[k]]); }); }
      if (s.mf) R.push(["그린블라트 마법공식", "순위", s.mf + " / " + D.meta.n_mf, "이익수익률 " + s.v.ey + "%, 투하자본수익률 " + s.roc + "%"]);
      return { name: "네 가지 점수 상세", title: s.name + " 네 가지 건강 점검(" + s.fy + "년)", rows: R, opt: { viz: false, widths: [22, 34, 16, 70] } };
    };
  }
  function table(S, s) {
    var Y = S.years, M = D.meta.metrics, grp = "", h = '<table class="wt"><tr><th class="l">지표</th>' + Y.map(function (y) { return "<th>" + y + "</th>"; }).join("") + '<th>전체 시장 위치<br><small>(좋은 쪽 100)</small></th></tr>';
    M.forEach(function (m) {
      var k = m[0], v = S.v[k]; if (!v || v.every(function (x) { return x === null; })) return;
      if (m[2] !== grp) { grp = m[2]; h += '<tr class="grp"><td colspan="' + (Y.length + 2) + '">' + esc(grp) + "</td></tr>"; }
      var p = s.p && s.p[k];
      h += '<tr><td class="l"><b>' + esc(m[1]) + "</b>" + (m[4] === false ? ' <span class="note">(낮을수록 좋음)</span>' : "") + '<br><small class="ad">' + esc(MD[k] || "") + "</small></td>" + v.map(function (x) { return '<td class="' + (x < 0 ? "dn" : "") + '">' + val(x, m[3]) + "</td>"; }).join("") + "<td>" + (p === undefined || p === null ? "-" : '<div class="bar"><i style="width:' + Math.max(1, p) + '%"></i><b>' + fmt(p) + "</b></div>") + "</td></tr>";
    });
    $("tbl").innerHTML = h + "</table>"; // verify-xss: 확인(이스케이프된 값·숫자)
  }
  function chart(S) {
    var s = $("cfC"); while (s.firstChild) s.removeChild(s.firstChild);
    var Y = S.years, A = [["nip", "순이익", "#8d96a3"], ["cfo", "영업활동 현금흐름", "#1d3557"], ["fcf", "잉여현금흐름", "#b07a2a"]];
    var all = []; A.forEach(function (a) { (S.v[a[0]] || []).forEach(function (x) { if (x !== null) all.push(x); }); });
    if (!all.length) return;
    var W = 960, H = 260, m = { l: 64, r: 10, t: 12, b: 26 }, lo = Math.min(0, Math.min.apply(null, all)), hi = Math.max(0, Math.max.apply(null, all)), pad = (hi - lo) * 0.08 || 1; lo -= lo < 0 ? pad : 0; hi += pad;
    var y = function (v) { return m.t + (H - m.t - m.b) * (hi - v) / (hi - lo); }, gw = (W - m.l - m.r) / Y.length, bw = gw * 0.24;
    for (var k = 0; k <= 4; k++) { var v = lo + (hi - lo) * k / 4; el(s, "line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: "#e3e5e9" }); el(s, "text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#555" }, val(v, "억 원")); }
    el(s, "line", { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: "#666" });
    Y.forEach(function (yy, i) {
      var x0 = m.l + gw * i + gw * 0.14;
      A.forEach(function (a, j) { var v = (S.v[a[0]] || [])[i]; if (v === null || v === undefined) return; var t = y(Math.max(v, 0)), b = y(Math.min(v, 0)); el(s, "rect", { x: x0 + j * bw, y: t, width: bw - 2, height: Math.max(0.5, b - t), fill: a[2] }); });
      el(s, "text", { x: m.l + gw * i + gw / 2, y: H - 6, "text-anchor": "middle", "font-size": 11, fill: "#555" }, yy);
    });
  }
  function show(code) {
    var s = D.s[code]; if (!s) { $("msg").textContent = "이 종목은 상세 재무 자료가 아직 없습니다."; return; }
    var sh = code.slice(-2);
    if (!SC[sh]) SC[sh] = J("data/market/deepfin/" + sh + ".json");
    SC[sh].then(function (o) {
      var S = o.s[code]; if (!S) return;
      CUR = code; $("msg").textContent = ""; $("out").hidden = false;
      $("nm").textContent = s.name; $("meta").textContent = code + " · " + (s.m === "0" ? "유가증권시장" : "코스닥") + " · 재무 " + s.fy + "년 " + ((S.fs[String(s.fy)] || "CFS") === "CFS" ? "연결" : "별도") + " 기준 · " + S.years[0] + "~" + S.years[S.years.length - 1] + "년";
      scores(S, s); table(S, s); chart(S);
      history.replaceState(null, "", "?code=" + code);
      if (window.GB && GB.setPageMeta) GB.setPageMeta({ title: s.name + " 심층 재무" });
    });
  }
  function lists() {
    var L = Object.keys(D.s).map(function (c) { var s = D.s[c]; s.code = c; return s; }).filter(function (s) { return MK === "all" || s.m === MK; }), rows = [], cols = [], t = "";
    if (TAB === "mf") { rows = L.filter(function (s) { return s.mf; }).sort(function (a, b) { return a.mf - b.mf; }).slice(0, 50); t = "마법공식 순위 상위 50(금융업 제외)"; cols = [["mf", "순위", ""], ["ey", "이익수익률", "%"], ["roc", "투하자본수익률", "%"], ["per_p", "PER", "배"], ["f", "F점수", ""]]; }
    else if (TAB === "f") { rows = L.filter(function (s) { return s.f >= 8 && s.fn >= 8; }).sort(function (a, b) { return b.f - a.f || (a.v.pbr_p || 99) - (b.v.pbr_p || 99); }); t = "F점수 8~9점(9개 항목 중 8개 이상 계산된 회사)"; cols = [["f", "F점수", ""], ["pbr_p", "PBR", "배"], ["roe", "ROE", "%"], ["cash_conv", "현금 전환율", "배"]]; }
    else if (TAB === "z") { rows = L.filter(function (s) { return s.zone === "위험"; }).sort(function (a, b) { return a.z - b.z; }); t = "알트만 Z점수 위험 구간"; cols = [["z", "Z점수", ""], ["zk", "식", ""], ["int_cov", "이자보상배율", "배"], ["nd_ebitda", "순차입금÷EBITDA", "배"]]; }
    else if (TAB === "m") { rows = L.filter(function (s) { return s.mb !== null && s.mb > -1.78; }).sort(function (a, b) { return b.mb - a.mb; }); t = "베니시 M점수 주의 신호(−1.78 초과)"; cols = [["mb", "M점수", ""], ["accrual", "발생액 비율", "%"], ["cash_conv", "현금 전환율", "배"], ["rev", "매출", "억 원"]]; }
    else { var mm = D.meta.metrics.filter(function (x) { return x[0] === MET; })[0]; rows = L.filter(function (s) { return s.p && s.p[MET] !== undefined; }).sort(function (a, b) { return b.p[MET] - a.p[MET]; }).slice(0, 50); t = mm[1] + " 좋은 쪽 상위 50"; cols = [[MET, mm[1], mm[3]], ["roic", "ROIC", "%"], ["f", "F점수", ""]]; }
    var g = function (s, k) { return s.v && s.v[k] !== undefined ? s.v[k] : s[k]; };
    $("lt").textContent = t + " · " + fmt(rows.length) + "곳";
    $("lst").innerHTML = '<table class="wt"><tr><th class="l">종목</th>' + cols.map(function (c) { return "<th>" + esc(c[1]) + "</th>"; }).join("") + "<th>재무 연도</th></tr>" + rows.slice(0, 300).map(function (s) {
      return '<tr class="rw" data-c="' + esc(s.code) + '"><td class="l"><b>' + esc(s.name) + '</b> <small class="cd">' + esc(s.code) + "</small></td>" + cols.map(function (c) { var v = g(s, c[0]); return "<td>" + (typeof v === "string" ? esc(v) : c[2] ? val(v, c[2]) : fmt(v, c[0] === "mf" || c[0] === "f" ? 0 : 2)) + "</td>"; }).join("") + "<td>" + s.fy + "</td></tr>";
    }).join("") + "</table>"; // verify-xss: 확인(이스케이프된 값·숫자)
    Array.prototype.forEach.call($("lst").querySelectorAll("tr.rw"), function (tr) { tr.onclick = function () { show(tr.getAttribute("data-c")); $("out").scrollIntoView({ behavior: "smooth" }); }; });
  }
  function chips(id, cur, set) { Array.prototype.forEach.call($(id).querySelectorAll("button"), function (x) { x.className = x.getAttribute("data-v") === cur ? "on" : ""; x.onclick = function () { set(x.getAttribute("data-v")); chips(id, x.getAttribute("data-v"), set); }; }); }

  J("data/market/deepfin.json").then(function (d) {
    D = d;
    $("asof").textContent = fmt(D.meta.n) + "종목 · 계산 " + D.meta.built + " · 시가총액 기준일 " + D.meta.date.slice(0, 4) + "." + D.meta.date.slice(4, 6) + "." + D.meta.date.slice(6) + ".";
    $("met").innerHTML = D.meta.metrics.filter(function (m) { return m[4] !== null; }).map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === MET ? " selected" : "") + ">" + esc(m[2] + " · " + m[1]) + "</option>"; }).join("");
    $("met").onchange = function () { MET = this.value; TAB = "metric"; chips("tab", TAB, function (v) { TAB = v; lists(); }); lists(); };
    chips("tab", TAB, function (v) { TAB = v; lists(); });
    chips("mk", MK, function (v) { MK = v; lists(); });
    lists();
    $("q").oninput = function () {
      var q = this.value.trim(); if (!q) { $("hits").innerHTML = ""; return; }
      var hit = Object.keys(D.s).filter(function (c) { return D.s[c].name.indexOf(q) >= 0 || c.indexOf(q) >= 0; }).slice(0, 15);
      $("hits").innerHTML = hit.map(function (c) { return '<a data-c="' + esc(c) + '">' + esc(D.s[c].name) + " (" + esc(c) + ")</a>"; }).join("") || '<span class="note">찾는 종목이 없습니다.</span>';
      Array.prototype.forEach.call($("hits").querySelectorAll("a"), function (a) { a.onclick = function () { $("hits").innerHTML = ""; show(a.getAttribute("data-c")); }; });
    };
    var p = new URLSearchParams(location.search).get("code");
    show(p && D.s[p] ? p : (D.s["005930"] ? "005930" : Object.keys(D.s)[0]));
  }).catch(function (e) { $("msg").textContent = "상세 재무 자료를 아직 다 모으지 못했습니다. DART 자동 수집이 끝나면 이 화면에 나타납니다." + (e && e.status ? " (" + e.status + ")" : ""); });
})();
