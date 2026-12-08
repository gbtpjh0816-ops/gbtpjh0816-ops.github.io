/* 부동산 정밀분석(realty-lab.html, 관리자 전용) — 아파트 단지 하나를 고르면 50여 개 지표를 전국·시도 순위와 함께 보여 준다.
 * 자료: data/rtms/dossier/ix.json.gz(검색 색인)·<시도>.json.gz·meta.json(scripts/build_dossier.py), data/rtms/grade.json(시군구·법정동),
 *       data/rtms/cx/<시군구>.json(면적대별 매매·전월세, scripts/build_invest.py), data/rtms/sgg/<시군구>/cx_apt.json.gz(해마다 ㎡당 중위·층별, scripts/build_rtms.py)
 * 공개된 산식으로 계산한 연구용 정보이며 매수·매도 판단을 하지 않는다. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  var PY = 3.3058, TYPES = ["가치형", "성장형", "임대수익형", "방어형"];
  var VC = ["y1", "y3", "y5", "y10", "cagr", "cagr0", "vol", "pkpy", "pky", "dd", "nq", "dn", "jpy", "jn", "jchg", "jr", "wn", "wdep", "wrent", "yld"];
  var RK = ["py", "chg", "y1", "y3", "y5", "y10", "cagr", "vol", "dd", "n", "dn", "jpy", "jchg", "jr", "yld", "by"];
  var SC = ["val", "gro", "inc", "def", "inv", "liv"];
  var SCN = { val: "가치형", gro: "성장형", inc: "임대수익형", def: "방어형", inv: "투자형", liv: "실거주형" };
  var SCX = {
    val: "같은 연식 시군구 안에서 싼 정도 · 법정동 연식 보정 입지 점수 · 고점 대비 낙폭(클수록) · 전세가율",
    gro: "1년·3년 가격 변화 · 법정동 3년 변화 · 시군구 10년 인구 변화 · 시군구 종사자 증감",
    inc: "임대수익률 · 전세가율 · 최근 12개월 전월세 거래 건수",
    def: "고점 대비 낙폭(작을수록) · 해마다 변동성(작을수록) · 시군구 하락 방어율 · 연식 보정 입지 점수",
    inv: "가치형 · 성장형 · 임대수익형 점수 평균",
    liv: "연식 보정 입지 점수 · 방어형 · 신축 정도 · 최근 12개월 매매 건수"
  };
  var IX = null, G = null, META = null, DOS = {}, CXR = {}, RAW = {}, SD = {}, SGGN = {};
  var TF = "", MODE = "all", PER = 10, CUR = null;
  function esc(t) { return window.GB && GB.escapeHtml ? GB.escapeHtml(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function JQ(u) { return J(u).catch(function () { return null; }); }
  function ok(v) { return v !== null && v !== undefined && isFinite(v); }
  function fmt(v, d) { if (!ok(v)) return "–"; return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function pc(v, d) { if (!ok(v)) return "–"; var s = fmt(v, d == null ? 1 : d); return (v > 0 ? '<span class="up">+' + s : v < 0 ? '<span class="dn">' + s : "<span>" + s) + "%</span>"; }
  function man(v) { if (!ok(v)) return "–"; return v >= 10000 ? fmt(Math.floor(v / 10000)) + "억" + (v % 10000 ? " " + fmt(v % 10000) : "") + "만 원" : fmt(v) + "만 원"; }
  function gd(t) { return t ? '<span class="gd ' + esc(t) + '">' + esc(t) + "</span>" : "–"; }
  function top(p) { return ok(p) ? "상위 " + fmt(p, 1) + '%<span class="pb" aria-hidden="true"><i style="width:' + Math.max(2, 100 - p) + '%"></i></span>' : "–"; }
  function rkt(a) { return a ? "상위 " + fmt(a[2], 1) + "% <small class=\"note\">(" + fmt(a[0]) + " / " + fmt(a[1]) + "위)</small>" : "–"; }
  function thin(n) { return ok(n) && n < 10 ? " ※" : ""; }
  function parts(sid) { var p = String(sid).split("|"); return { dong: p[0], jb: p[1], nm: p.slice(2).join("|") }; }
  // 시군구 비교용 백분위(값이 큰 순서, 가운데 순위) — scripts/build_grade.py top_pct와 같은 식
  var SGP = {};
  function sgTop(key, get) {
    if (!SGP[key]) {
      var xs = Object.keys(G.sgg).map(function (c) { return [c, get(G.sgg[c])]; }).filter(function (x) { return ok(x[1]); }).sort(function (a, b) { return b[1] - a[1]; });
      var cnt = {}; xs.forEach(function (x) { cnt[x[1]] = (cnt[x[1]] || 0) + 1; });
      var out = {}, rk = 0, prev = null;
      xs.forEach(function (x, i) { if (x[1] !== prev) { rk = i + 1; prev = x[1]; } var num = (2 * rk - 2 + cnt[x[1]]) * 1000, den = 2 * xs.length; out[x[0]] = Math.floor((2 * num + den) / (2 * den)) / 10; });
      SGP[key] = out;
    }
    return SGP[key];
  }

  /* ── 검색 ── */
  function search() {
    var q = $("q").value.trim().toLowerCase().split(/\s+/).filter(Boolean), sd = $("sd").value, L = [];
    if (!q.length && !sd && TF === "") { $("hits").innerHTML = '<p class="empty">단지명이나 동네를 넣거나, 시도·주 유형을 고르면 목록이 나옵니다.</p>'; return; } // verify-xss: 확인(고정 문구)
    for (var i = 0; i < IX.length && L.length < 400; i++) {
      var x = IX[i];
      if (sd && x[0].slice(0, 2) !== sd) continue;
      if (TF !== "" && String(x[4]) !== TF) continue;
      if (q.length) {
        var hay = x.h || (x.h = ((SD[x[0].slice(0, 2)] || "") + " " + (SGGN[x[0]] || "") + " " + x[1].split("|").join(" ")).toLowerCase());
        var hit = true; for (var j = 0; j < q.length; j++) if (hay.indexOf(q[j]) < 0) { hit = false; break; }
        if (!hit) continue;
      }
      L.push(x);
    }
    L.sort(function (a, b) { return (b[3] || 0) - (a[3] || 0); });
    var more = L.length > 60;
    var h = '<table class="wt"><tr><th class="l">단지명</th><th class="l">시군구</th><th class="l">법정동·지번</th><th>준공</th><th>평당가(만 원)</th><th>주 유형</th></tr>';
    L.slice(0, 60).forEach(function (x) {
      var p = parts(x[1]);
      h += '<tr class="rw" data-k="' + esc(x[0] + "#" + x[1]) + '"><td class="l"><b>' + esc(p.nm) + '</b></td><td class="l">' + esc((SD[x[0].slice(0, 2)] || "") + " " + (SGGN[x[0]] || x[0])) + '</td><td class="l">' + esc(p.dong + " " + p.jb) +
        "</td><td>" + (x[2] || "–") + "</td><td>" + fmt(x[3]) + "</td><td>" + (x[4] == null ? "–" : esc(TYPES[x[4]])) + "</td></tr>";
    });
    $("hits").innerHTML = L.length ? h + "</table>" + (more ? '<p class="note">' + (L.length >= 400 ? "400곳 넘게" : fmt(L.length) + "곳이") + " 찾아졌습니다. 평당가가 높은 앞의 60곳만 보입니다 — 낱말을 더 넣어 좁혀 주십시오.</p>" : "") : '<p class="empty">찾은 단지가 없습니다. 낱말을 줄이거나 띄어 써 보십시오.</p>'; // verify-xss: 확인(이스케이프된 값·숫자)
  }

  /* ── 정밀분석 ── */
  function open(key, push) {
    var i = key.indexOf("#"); if (i < 0) return;
    var code = key.slice(0, i), sid = key.slice(i + 1), sd = code.slice(0, 2);
    CUR = { code: code, sid: sid, sd: sd };
    if (push !== false) { try { history.replaceState(null, "", "#c=" + encodeURIComponent(key)); } catch (e) { /* 그대로 */ } }
    $("dos").innerHTML = '<div class="panel"><p class="empty">불러오는 중…</p></div>'; // verify-xss: 확인(고정 문구)
    Promise.all([DOS[sd] || (DOS[sd] = J("data/rtms/dossier/" + sd + ".json.gz")), CXR[code] || (CXR[code] = JQ("data/rtms/cx/" + code + ".json")), RAW[code] || (RAW[code] = JQ("data/rtms/sgg/" + code + "/cx_apt.json.gz"))])
      .then(function (a) { if (CUR && CUR.code === code && CUR.sid === sid) draw(a[0], a[1], a[2]); })
      .catch(function (e) { console.error(e); $("dos").innerHTML = '<div class="panel"><p class="empty">자료를 불러오지 못했습니다. 잠시 뒤 다시 눌러 주십시오.</p></div>'; }); // verify-xss: 확인(고정 문구)
  }
  function draw(dz, cxr, raw) {
    var code = CUR.code, sid = CUR.sid, row = ((dz.s || {})[code] || {})[sid];
    if (!row) { $("dos").innerHTML = '<div class="panel"><p class="empty">이 단지의 정밀분석 자료가 없습니다.</p></div>'; return; } // verify-xss: 확인(고정 문구)
    var v = {}, rn = {}, rs = {}, sc = {}, sn = {};
    VC.forEach(function (c, i) { v[c] = row[0][i]; });
    RK.forEach(function (c, i) { rn[c] = row[1][i]; rs[c] = row[2][i]; });
    SC.forEach(function (c, i) { sc[c] = row[3][i]; sn[c] = row[4][i]; });
    var g = row[7], type = row[5], tin = row[6], p = parts(sid);
    var sg = G.sgg[code] || {}, sx = sg.x || {}, ext = sg.ext || {}, dg = (G.dong[code] || {})[p.dong] || {};
    var c = ((cxr || {}).c || {})[sid] || {}, rw = (raw || {})[sid] || {};
    var nmSd = SD[CUR.sd] || "", nmSg = SGGN[code] || code;
    var h = "";
    /* 머리 */
    h += '<div class="panel head"><p class="nm">' + esc(p.nm) + '</p><p class="ad">' + esc(nmSd + " " + nmSg + " " + p.dong + " " + p.jb) + " · 준공 " + (g[1] || "–") + "년(" + (ok(g[2]) ? g[2] + "년 차" : "–") + ") · 최근 12개월 매매 " + fmt(g[5]) + "건" + thin(g[5]) + "</p>" +
      '<div class="bd"><span>평당가 <b>' + fmt(g[4]) + "만 원</b></span><span>시도 급지" + gd(g[14]) + "</span><span>연식 보정 급지" + gd(g[15]) + "</span><span>법정동 급지(시도 안)" + gd(dg.t) + "</span><span>시군구 급지 전국" + gd(sg.tn && sg.tn[0]) + " 권역" + gd(sg.tr && sg.tr[0]) + "</span>" +
      "<span>주 유형 <b>" + (type == null ? "–" : esc(TYPES[type])) + "</b>" + (ok(tin) ? " (같은 유형 안 상위 " + fmt(tin, 1) + "%)" : "") + "</span></div></div>";
    /* 유형 점수 */
    h += '<div class="panel"><h2>유형 점수<small>전국 아파트 단지 ' + fmt(META.n) + "곳 기준 · 연구용 조건 점수(추천 아님)</small></h2><div class=\"scs\">";
    SC.forEach(function (k, i) {
      h += '<div class="sc' + (i === type ? " on" : "") + '"><div class="st">' + SCN[k] + (i === type ? " · 주 유형" : "") + '</div><div class="sv">' + (ok(sc[k]) ? fmt(sc[k], 1) : "–") + "<small> / 100</small></div>" +
        '<div class="sb"><i style="width:' + (ok(sc[k]) ? sc[k] : 0) + '%"></i></div><p class="sx">전국 ' + (ok(sn[k]) ? "상위 " + fmt(sn[k], 1) + "%" : "–") + "<br>" + esc(SCX[k]) + "</p></div>";
    });
    h += '</div><p class="note">전국 비중: ' + META.share.map(function (s) { return esc(s[0]) + " " + fmt(s[1]) + "곳(" + fmt(s[2], 1) + "%)"; }).join(" · ") + "</p></div>";
    /* 지표 표 */
    var R = [];
    function grp(t) { R.push(["g", t]); }
    function it(lbl, val, n, s, why, key) { R.push(["r", lbl, val, n, s, why, key]); }
    grp("1. 가격·입지");
    it("평당가(최근 12개월 매매 중위)", fmt(g[4]) + "만 원" + thin(g[5]), rn.py, rs.py, "전용 ㎡당 가격 중위 × 3.3058", 1);
    it("전국 안 순위", rkt(g[7]), null, null, "전국 아파트 단지 평당가 순위(최근 12개월 거래 3건 이상)");
    it("시도 안 순위", rkt(g[8]), null, null, "같은 시도 아파트 단지 평당가 순위");
    it("시군구 안 순위", rkt(g[9]), null, null, "같은 시군구 아파트 단지 평당가 순위");
    it("법정동 안 순위", rkt(g[10]), null, null, "같은 법정동 아파트 단지 평당가 순위");
    it("같은 연식 — 전국", rkt(g[13]), null, null, "준공연도대(5년) " + (g[3] || "") + " 단지끼리");
    it("같은 연식 — 시도", rkt(g[11]), null, null, "같은 준공연도대·같은 시도 단지끼리");
    it("같은 연식 — 시군구", rkt(g[12]), null, null, "같은 준공연도대·같은 시군구 단지끼리");
    it("시도 급지 / 연식 보정 급지", gd(g[14]) + " / " + gd(g[15]), null, null, "시도 안 평당가 상위 %, 같은 연식 시도 상위 %로 S 10·A 30·B 70·C 90·D 100%", 1);
    it("연식 보정 입지 점수", ok(g[16]) ? fmt(g[16], 1) + " / 100" : "–", null, null, "같은 연식대 시도 백분위(높을수록 비쌈) — 오래된 단지도 비싸게 거래되면 높음", 1);
    it("법정동 급지(가격 / 연식 보정)", gd(dg.t) + " / " + gd(dg.tl), null, null, "시도 안 법정동 아파트 평당가·연식 보정 입지 점수 순위");
    grp("2. 가격 추이");
    it("앞 12개월 대비(㎡당)", pc(g[6]), rn.chg, rs.chg, "최근 12개월 ㎡당 중위 ÷ 앞 12개월 − 1", 1);
    [1, 3, 5, 10].forEach(function (k) { it(k + "년 변화(" + (META.L - k) + "→" + META.L + "년)", pc(v["y" + k]), rn["y" + k], rs["y" + k], "해마다 ㎡당 중위(거래 3건 이상인 해)", k === 1 || k === 5); });
    it("연평균 상승률", ok(v.cagr) ? pc(v.cagr) + ' <small class="note">(' + v.cagr0 + "→" + META.L + "년)</small>" : "–", rn.cagr, rs.cagr, "첫 해부터 마지막 완결 연도까지(5년 이상)", 1);
    it("고점 평당가", ok(v.pkpy) ? fmt(v.pkpy) + "만 원 <small class=\"note\">(" + v.pky + "년)</small>" : "–", null, null, "해마다 ㎡당 중위 가운데 가장 높은 해");
    it("고점 뒤 지난 해", ok(v.pky) ? (META.refy - v.pky === 0 ? "올해가 고점" : (META.refy - v.pky) + "년") : "–", null, null, "올해(" + META.refy + "년) − 고점 해");
    it("고점 대비(최근 12개월)", pc(v.dd), rn.dd, rs.dd, "최근 12개월 ㎡당 중위 ÷ 고점 해 ㎡당 중위 − 1 (값이 클수록 고점에 가까움)", 1);
    it("해마다 변동성", ok(v.vol) ? fmt(v.vol, 1) + "%p" : "–", rn.vol, rs.vol, "이어진 두 해 변화율의 표준편차(값이 클수록 출렁임이 큼)");
    grp("3. 거래 동향");
    it("최근 12개월 매매 건수", fmt(g[5]) + "건" + thin(g[5]), rn.n, rs.n, "해제 신고 제외", 1);
    it("앞 12개월 매매 건수", fmt(v.nq) + "건", null, null, "");
    it("거래 증감", pc(v.dn), rn.dn, rs.dn, "최근 12개월 건수 ÷ 앞 12개월 − 1(앞 12개월 3건 이상)");
    var fl = rw.fl || {}, fk = ["1~3층", "4~10층", "11~20층", "21층 이상"].filter(function (k) { return fl[k]; });
    var mo = ext.mo || [], mt = mo.filter(function (m) { return ok(m[1]); }).sort(function (a, b) { return b[1] - a[1]; });
    it("이사철 — 거래가 많은 달(시군구)", mt.length ? mt.slice(0, 3).map(function (m) { return m[0] + "월 " + fmt(m[1], 1) + "%"; }).join(" · ") : "–", null, null, "마지막 완결 5개 해 달별 아파트 매매 비중(12달 합 100%)");
    it("법인·개인 매수(시군구)", ext.by ? Object.keys(ext.by).map(function (k) { var tot = 0; Object.keys(ext.by).forEach(function (z) { tot += ext.by[z]; }); return esc(k) + " " + fmt(ext.by[k] / tot * 100, 1) + "%"; }).join(" · ") : "–", null, null, "최근 12개월 아파트 매매 매수자 구분");
    it("등기 미완료 비율(시군구)", ext.rg && ext.rg[0] ? fmt(ext.rg[1] / ext.rg[0] * 100, 1) + '% <small class="note">(' + fmt(ext.rg[1]) + " / " + fmt(ext.rg[0]) + "건)</small>" : "–", null, null, "계약 뒤 3개월 넘은 매매 가운데 등기일이 비어 있는 거래");
    it("층별 가격 차이", fk.length ? fk.map(function (k) { return esc(k) + " " + pc(fl[k][1], 1) + '<small class="note">(' + fl[k][0] + "건)</small>"; }).join(" · ") : "–", null, null, "같은 단지·면적대(거래 5건 이상) ㎡당 중위 대비 층 묶음별 차이의 중위(최근 24개월)");
    grp("4. 임대 시장");
    it("전세 평당가", ok(v.jpy) ? fmt(v.jpy) + "만 원" : "–", rn.jpy, rs.jpy, "최근 12개월 전세 보증금 ㎡당 중위 × 3.3058", 1);
    it("전세 거래 건수", fmt(v.jn) + "건", null, null, "최근 12개월");
    it("전세 앞 12개월 대비", pc(v.jchg), rn.jchg, rs.jchg, "양쪽 3건 이상");
    it("전세가율", ok(v.jr) ? fmt(v.jr, 1) + "%" : "–", rn.jr, rs.jr, "전세 중위 ÷ 매매 중위(같은 단지·면적)", 1);
    it("월세 거래 / 보증금 / 월세", fmt(v.wn) + "건" + (ok(v.wdep) ? " · " + man(v.wdep) + " / " + fmt(v.wrent, 0) + "만 원" : ""), null, null, "최근 12개월 중위");
    it("임대수익률(세전)", ok(v.yld) ? fmt(v.yld, 2) + "%" : "–", rn.yld, rs.yld, "월세 × 12 ÷ (매매 중위 − 월세 보증금)", 1);
    var ex = ext.ex || [], exn = 0; ex.forEach(function (e) { exn += e[1] || 0; });
    it("전세 만기 도래(시군구, 앞으로 12개월)", ex.length ? fmt(exn) + '건 <small class="note">(' + fmtYm(ex[0][0]) + "~" + fmtYm(ex[ex.length - 1][0]) + ")</small>" : "–", null, null, "2년 전 체결된 아파트 전세 계약(계약기간 기재분은 그 만기)이 돌아오는 달별 건수의 합");
    it("시군구 전월세 전환율", ext.cv && ok(ext.cv[1]) ? fmt(ext.cv[1], 2) + '% <small class="note">(월세 ' + fmt(ext.cv[0]) + "건)</small>" : "–", null, null, "월세 × 12 ÷ (같은 단지·면적 전세 중위 − 월세 보증금)의 중위");
    grp("5. 단지 특성");
    it("준공연도", (g[1] || "–") + "년 · " + esc(g[3] || "–"), rn.by, rs.by, "값이 클수록 신축(상위 %가 작을수록 새 단지)", 1);
    var bands = Object.keys(c.b || {}).filter(function (k) { return k !== "전체"; });
    it("면적대 구성(최근 12개월 매매)", bands.length ? bands.map(function (k) { var b = c.b[k]; return esc(k) + "㎡ " + fmt(b.s ? b.s[0] : 0) + "건"; }).join(" · ") : "–", null, null, "전용면적 기준");
    grp("6. 지역 현황·역량분석 — " + nmSg + " / " + p.dong);
    var P = function (k, get) { return sgTop(k, get)[code]; };
    it("시군구 급지(전국 / 권역)", gd(sg.tn && sg.tn[0]) + " / " + gd(sg.tr && sg.tr[0]) + ' <small class="note">점수 ' + fmt(sg.sc, 1) + "</small>", P("sc", function (o) { return o.sc; }), null, "가격 수준 75(매매 2 : 전세 1) + 연식 보정 입지 25 — 전국 시군구 순위", 1);
    it("시군구 아파트 평당가(매매 / 전세)", (ok(sx.su) ? fmt(sx.su * PY, 0) : "–") + " / " + (ok(sx.ju) ? fmt(sx.ju * PY, 0) : "–") + "만 원", P("su", function (o) { return o.x && o.x.su; }), null, "시군구 최근 12개월 ㎡당 중위 × 3.3058(10건 이상) — 전국 순위는 매매 기준");
    it("수요 역량 점수", ok(sg.pw) ? fmt(sg.pw, 1) + " / 100" : "–", P("pw", function (o) { return o.pw; }), null, "거래·인구·일자리 백분위 평균", 1);
    it("하락 방어 점수", ok(sg.pt && sg.pt.def) ? fmt(sg.pt.def, 1) + " / 100" : "–", P("def", function (o) { return o.pt && o.pt.def; }), null, "직전 고점 대비·변동성 백분위 평균");
    it("시군구 직전 고점 대비 / 변동성", pc(sx.dd) + " / " + (ok(sx.vol) ? fmt(sx.vol, 2) : "–"), null, null, "아파트 매매가격지수(없으면 실거래) 직전 고점 대비, 월 변화 표준편차");
    it("하락 방어율 / 상승 참여율", (ok(sx.capd) ? fmt(sx.capd, 2) : "–") + " / " + (ok(sx.capu) ? fmt(sx.capu, 2) : "–"), null, null, "지난 10년 전국 평균이 내린 달·오른 달의 이 지역 변화 합 ÷ 평균 변화 합(내린 달은 1보다 작을수록 덜 내림)", 1);
    it("아파트 매매가격지수 1·3·5년", [1, 3, 5].map(function (k) { return pc(sx["s" + k]); }).join(" · "), P("s3", function (o) { return o.x && o.x.s3; }), null, "한국부동산원 전국주택가격동향조사(전국 순위는 3년 기준)");
    it("아파트 전세가격지수 1·3·5년", [1, 3, 5].map(function (k) { return pc(sx["j" + k]); }).join(" · "), null, null, "한국부동산원");
    it("지가 누적 1·3·5·10년", [1, 3, 5, 10].map(function (k) { return pc(sx["l" + k], 2); }).join(" · "), P("l5", function (o) { return o.x && o.x.l5; }), null, "한국부동산원 지가변동률 누적(전국 순위는 5년 기준)");
    it("인구 10년 변화", pc(sx.g10), P("g10", function (o) { return o.x && o.x.g10; }), null, "행정안전부 주민등록인구", 1);
    it("종사자 5년 연평균 증감", pc(sx.c5, 2), P("c5", function (o) { return o.x && o.x.c5; }), null, "국가데이터처 전국사업체조사");
    it("국민연금 가입자 순증(한 달)", pc(sx.netp, 2), P("netp", function (o) { return o.x && o.x.netp; }), null, "국민연금공단 가입 사업장 내역 — (신규 취득 − 상실 가입자) ÷ 가입자 수, 최근 공표 달");
    it("인구 1천 명당 매매 / 거래 증감", (ok(sx.dpk) ? fmt(sx.dpk, 2) + "건" : "–") + " / " + pc(sx.dch), P("dpk", function (o) { return o.x && o.x.dpk; }), null, "최근 12개월 아파트 매매 ÷ 인구 × 1,000, 앞 12개월 대비");
    it("법정동 같은 단지 변화(앞 12개월 · 1 · 3 · 5년)", [dg.chg, dg.y1, dg.y3, dg.y5].map(function (x) { return pc(x); }).join(" · "), null, null, "법정동 안 단지별 변화의 중앙값(새 단지 편입 효과 제외)");
    it("신고가 · 직거래 비율 / 해제 신고(시군구)", [ext.nh, ext.dt].map(function (a) { return a && a[1] ? fmt(a[0] / a[1] * 100, 1) + "%" : "–"; }).join(" · ") + (ext.cx ? " / " + fmt(ext.cx[0]) + '건 <small class="note">(유효 ' + fmt(ext.cx[1]) + "건)</small>" : ""), null, null, "최근 12개월 아파트 매매: 같은 단지·면적대 앞선 최고가를 넘은 거래, 중개 없이 신고된 거래, 계약 뒤 해제된 거래");
    it("지역 성격", (sg.traits || []).map(function (t) { return "<b>" + esc(t[0]) + "</b> " + esc(t[1]); }).join("<br>") || "–", null, null, "규칙과 근거 숫자: 재테크 점검 급지 판정과 같은 기준");
    // 그리기
    var t = '<table class="wt kv nosort"><tr><th class="l">지표</th><th class="l">값</th><th>전국</th><th>시도</th><th class="l">근거·산식</th></tr>';
    R.forEach(function (x) {
      if (x[0] === "g") { t += '<tr class="grp"><td colspan="5">' + esc(x[1]) + "</td></tr>"; return; }
      if (MODE === "sum" && !x[6]) return;
      t += '<tr><td class="l">' + esc(x[1]) + '</td><td class="l">' + x[2] + '</td><td class="pn' + (ok(x[3]) ? "" : " na") + '">' + top(x[3]) + '</td><td class="ps' + (ok(x[4]) ? "" : " na") + '">' + top(x[4]) + '</td><td class="x">' + esc(x[5]) + "</td></tr>";
    });
    var nrow = R.filter(function (x) { return x[0] === "r"; }).length;
    h += '<div class="panel"><h2>지표 ' + (MODE === "sum" ? "핵심 " + R.filter(function (x) { return x[0] === "r" && x[6]; }).length + "개" : nrow + "개") + '<small>상위 % = 값이 큰 순서 · 전국은 아파트 단지(지역 지표는 시군구) 기준</small></h2>' +
      '<div class="chips" id="md"><span class="lb">보기</span><button data-v="sum"' + (MODE === "sum" ? ' class="on"' : "") + '>핵심만</button><button data-v="all"' + (MODE === "all" ? ' class="on"' : "") + ">전체</button></div>" +
      '<div class="scroll">' + t + "</table></div></div>";
    /* 추이 그림 */
    h += '<div class="panel"><h2>해마다 평당가<small>거래 3건 이상인 해 · 막대는 거래 건수</small></h2><div class="chips" id="pr"><span class="lb">기간</span>' +
      [5, 10, 0].map(function (k) { return '<button data-v="' + k + '"' + (PER === k ? ' class="on"' : "") + ">" + (k ? "최근 " + k + "년" : "전체") + "</button>"; }).join("") + '</div><div id="chart"></div></div>';
    /* 면적대별 */
    var bt = '<table class="wt"><tr><th class="l">면적대(전용)</th><th>매매 건수</th><th>매매 중위</th><th>평당가</th><th>중위 금액 변화</th><th>전세 건수</th><th>전세 중위</th><th>전세가율</th><th>월세 건수</th><th>보증금 / 월세</th><th>임대수익률</th></tr>';
    var nb = 0;
    Object.keys(c.b || {}).forEach(function (k) {
      var b = c.b[k], s = b.s, r = b.r; nb++;
      bt += '<tr><td class="l">' + esc(k === "전체" ? "전체" : k + "㎡") + "</td><td>" + fmt(s ? s[0] : null) + "</td><td>" + (s && s[0] >= 3 ? man(s[1]) : "–") + "</td><td>" + (s && s[0] >= 3 && s[2] ? fmt(s[2] * PY, 0) + "만 원" : "–") + "</td><td>" + pc(b.chg) +
        "</td><td>" + fmt(r ? r[0] : null) + "</td><td>" + (r && r[0] >= 3 ? man(r[1]) : "–") + "</td><td>" + (ok(b.jr) ? fmt(b.jr, 1) + "%" : "–") + "</td><td>" + fmt(r ? r[3] : null) + "</td><td>" + (r && r[3] >= 3 ? man(r[4]) + " / " + fmt(r[5], 0) + "만 원" : "–") + "</td><td>" + (ok(b.yld) ? fmt(b.yld, 2) + "%" : "–") + "</td></tr>";
    });
    h += '<div class="panel"><h2>면적대별 매매·전월세<small>최근 12개월 · 거래 3건 미만은 값을 비움 · 중위 금액 변화는 앞 12개월 매매 중위 금액 대비(위 표의 ㎡당 변화와 다를 수 있음)</small></h2>' + (nb ? '<div class="scroll">' + bt + "</table></div>" : '<p class="empty">최근 12개월 거래가 없습니다.</p>') + "</div>";
    $("dos").innerHTML = h; // verify-xss: 확인(이스케이프된 값·숫자·고정 문구)
    chart(rw);
    if (window.hallAsof) window.hallAsof("기준: 최근 12개월 " + fmtYm(G.meta.win[0]) + "~" + fmtYm(G.meta.win[1]) + " · 마지막 완결 연도 " + META.L + "년 · 계산 " + META.built);
  }
  function fmtYm(s) { s = String(s); return s.slice(0, 4) + "." + s.slice(4, 6); }
  function chart(rw) {
    var ys = (rw.y || []).filter(function (y) { return y[1] >= 3 && y[3]; }).map(function (y) { return [y[0], y[1], y[3] * PY]; });
    var box = $("chart"); if (!box) return;
    if (PER) { var y0 = (META.L + 1) - PER; ys = ys.filter(function (y) { return y[0] >= y0; }); }
    if (ys.length < 2) { box.innerHTML = '<p class="empty">그릴 만한 해가 2개 미만입니다.</p>'; return; } // verify-xss: 확인(고정 문구)
    var W = 960, H = 270, L = 64, Rm = 16, T = 26, B = 34, a = ys[0][0], z = ys[ys.length - 1][0];
    var mx = Math.max.apply(null, ys.map(function (y) { return y[2]; })), mn = Math.min.apply(null, ys.map(function (y) { return y[2]; }));
    var lo = Math.max(0, mn - (mx - mn) * 0.15), hi = mx + (mx - mn) * 0.1 || mx * 1.1, nmx = Math.max.apply(null, ys.map(function (y) { return y[1]; }));
    var X = function (y) { return L + (W - L - Rm) * (z === a ? 0.5 : (y - a) / (z - a)); }, Y = function (v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="해마다 평당가 추이">';
    for (var i = 0; i <= 4; i++) { var v = lo + (hi - lo) * i / 4, yy = Y(v); s += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + yy + '" y2="' + yy + '" stroke="#e3e6ea"/><text x="' + (L - 6) + '" y="' + (yy + 4) + '" font-size="11" text-anchor="end" fill="#666">' + fmt(v) + "</text>"; }
    var bw = Math.max(4, Math.min(26, (W - L - Rm) / Math.max(1, z - a + 1) * 0.5));
    ys.forEach(function (y) { var bh = (H - T - B) * 0.28 * y[1] / nmx; s += '<rect x="' + (X(y[0]) - bw / 2) + '" y="' + (H - B - bh) + '" width="' + bw + '" height="' + bh + '" fill="#d5dbe4"><title>' + y[0] + "년 " + y[1] + "건</title></rect>"; });
    var d = "", prev = null;
    ys.forEach(function (y) { d += (prev !== null && y[0] - prev === 1 ? "L" : "M") + X(y[0]).toFixed(1) + " " + Y(y[2]).toFixed(1); prev = y[0]; });
    s += '<path d="' + d + '" fill="none" stroke="#1d3557" stroke-width="2.2"/>';
    ys.forEach(function (y) { s += '<circle cx="' + X(y[0]) + '" cy="' + Y(y[2]) + '" r="3.2" fill="#1d3557"><title>' + y[0] + "년 평당 " + fmt(y[2]) + "만 원(" + y[1] + "건)</title></circle>"; });
    var step = Math.max(1, Math.ceil((z - a + 1) / 12));
    for (var yr = a; yr <= z; yr += step) s += '<text x="' + X(yr) + '" y="' + (H - B + 16) + '" font-size="11" text-anchor="middle" fill="#555">' + yr + "</text>";
    s += '<text x="' + L + '" y="11" font-size="11" fill="#666">평당가(만 원)</text></svg>';
    box.innerHTML = s + '<p class="note">이어지지 않은 해(거래 3건 미만)는 선을 끊었습니다. ' + META.refy + "년은 " + fmtYm(G.meta.win[1]) + "까지의 거래입니다. 점에 마우스를 올리면 값이 나옵니다.</p>"; // verify-xss: 확인(숫자·고정 문구)
  }

  /* ── 시작 ── */
  if (!(window.GB && GB.vault && GB.vault.unlocked())) return; // 관리자 전용(hall.js 가 로그인 창을 띄움)
  Promise.all([J("data/rtms/dossier/ix.json.gz"), J("data/rtms/grade.json"), J("data/rtms/dossier/meta.json")]).then(function (a) {
    IX = a[0].r; G = a[1]; META = a[2];
    Object.keys(G.sgg).forEach(function (c) { SGGN[c] = G.sgg[c].n; SD[c.slice(0, 2)] = G.sgg[c].sd; });
    var sds = Object.keys(SD).sort(); $("sd").innerHTML = '<option value="">전국</option>' + sds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(SD[k]) + "</option>"; }).join(""); // verify-xss: 확인(이스케이프된 값)
    $("ixt").textContent = "전국 아파트 단지 " + fmt(META.n) + "곳 · 계산 " + META.built;
    $("src").textContent = META.src;
    $("q").addEventListener("input", search); $("sd").addEventListener("change", search);
    $("tf").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; TF = b.getAttribute("data-v"); Array.prototype.forEach.call($("tf").querySelectorAll("button"), function (x) { x.classList.toggle("on", x === b); }); search(); });
    $("hits").addEventListener("click", function (e) { var tr = e.target.closest("tr.rw"); if (tr) { open(tr.getAttribute("data-k")); $("dos").scrollIntoView({ behavior: "smooth", block: "start" }); } });
    $("dos").addEventListener("click", function (e) {
      var b = e.target.closest("#md button"); if (b) { MODE = b.getAttribute("data-v"); open(CUR.code + "#" + CUR.sid, false); return; }
      b = e.target.closest("#pr button"); if (b) { PER = +b.getAttribute("data-v"); Array.prototype.forEach.call($("pr").querySelectorAll("button"), function (x) { x.classList.toggle("on", x === b); }); RAW[CUR.code].then(function (raw) { chart((raw || {})[CUR.sid] || {}); }); }
    });
    var m = /[#&]c=([^&]+)/.exec(location.hash);
    if (m) { var key = decodeURIComponent(m[1]); var x = key.split("#"); $("q").value = parts(x[1] || "").nm; search(); open(key, false); }
    else { $("q").value = ""; search(); if (window.hallAsof) window.hallAsof("기준: 최근 12개월 " + fmtYm(G.meta.win[0]) + "~" + fmtYm(G.meta.win[1]) + " · 계산 " + META.built); }
  }).catch(function (e) { if (window.hallFail) window.hallFail(e); });
})();
