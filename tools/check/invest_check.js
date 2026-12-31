/* 재테크 점검(#realty/invest) 전수 대조
   ① 원자료(실거래 시군구 파일·한국부동산원 지수·미분양·인허가·금리·공매·인구·고용)를 scripts/build_invest.py 와 다른 코드로 다시 계산 = data/rtms/invest.json
   ② 화면(시군구 256곳)에 나온 신호·핵심 숫자 = invest.json
   실행: python3 -m http.server 8765 를 띄운 뒤 node tools/check/invest_check.js [--no-screen]
   결과: tools/check/sim_out/invest_check.json, 틀린 곳이 있으면 종료 코드 1 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const ROOT = path.join(__dirname, '..', '..');
const J = (p) => { const f = path.join(ROOT, 'data', p); if (!fs.existsSync(f)) return null; const b = fs.readFileSync(f); return JSON.parse(p.endsWith('.gz') ? zlib.gunzipSync(b).toString('utf8') : b.toString('utf8')); };
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const INV = J('rtms/invest.json'), S = J('rtms/summary.json'), MAP = J('region/sggmap.json');
const P = J('rmarket/price_sgg.json').sets, SU = J('rmarket/supply_sgg.json').sets, SUP = J('rmarket/supply.json').sets, FI = J('rmarket/finance.json').sets;
const POP = J('pop/pop.json'), W = J('rtms/auction_wins.json'), FAC = J('market/fac.json'), YRS = J('region/index.json').years.moel;
const nz = (s) => String(s == null ? '' : s).replace(/ /g, '');
const toM = (t) => (+t.slice(0, 4)) * 12 + (+t.slice(4, 6)) - 1;
const toT = (m) => String(Math.floor(m / 12)) + String(m % 12 + 1).padStart(2, '0');
const med = (a) => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };
const rd = (v, d) => (v == null || !isFinite(v) ? null : Number(Math.round(Number(Math.abs(v) + 'e' + d)) + 'e-' + d) * Math.sign(v)); // 사사오입(십진 표기로 올려 부동소수 오차 없이)
// 중위 가격끼리의 비율은 분수로 정확히 계산해 사사오입(1.605 같은 딱 .x5 값이 부동소수 1.6049999…로 내려가지 않게 — build_invest.rq 와 같은 방식)
const big = (x) => { const t = Number(x).toFixed(10).replace(/0+$/, '').replace(/\.$/, ''); const [i, f = ''] = t.split('.'); return [BigInt(i + f), f.length]; };
const rq = (num, den, d, m1) => {
  if (num == null || !den) return null;
  const [N, a] = big(num), [D, b] = big(den);
  let P = N * 10n ** BigInt(b) - (m1 ? D * 10n ** BigInt(a) : 0n), Q = D * 10n ** BigInt(a);
  P *= 100n * 10n ** BigInt(d);
  const neg = (P < 0n) !== (Q < 0n); if (P < 0n) P = -P; if (Q < 0n) Q = -Q;
  let q = P / Q; if ((P % Q) * 2n >= Q) q += 1n;
  return Number((neg ? '-' : '') + q.toString() + 'e-' + d);
};
const ser = (set, key) => { if (!set || !key || !set.r[key]) return null; const m0 = toM(set.t0), o = new Map(); set.r[key].forEach((v, i) => { if (v != null) o.set(m0 + i, v); }); return o; };
function splice(nw, old) { if (!nw) return old; if (!old) return nw; const f = Math.min(...nw.keys()); if (!old.has(f) || !old.get(f)) return nw; const k = nw.get(f) / old.get(f), o = new Map(); for (const [m, v] of old) if (m < f) o.set(m, v * k); for (const [m, v] of nw) o.set(m, v); return o; }
function phase(s) {
  if (!s || s.size < 25) return null;
  const L = Math.max(...s.keys()), v = s.get(L), d6 = s.has(L - 6) ? (v / s.get(L - 6) - 1) * 100 : null, d12 = s.has(L - 12) ? (v / s.get(L - 12) - 1) * 100 : null;
  const xs = []; for (let m = L - 119; m <= L; m++) if (s.has(m) && s.get(m) > 0) xs.push(m);
  let gap = null;
  if (xs.length >= 60) { const X = xs.map((m) => m - L), Y = xs.map((m) => Math.log(s.get(m))), mx = X.reduce((a, b) => a + b, 0) / X.length, my = Y.reduce((a, b) => a + b, 0) / Y.length; let sxy = 0, sxx = 0; X.forEach((x, i) => { sxy += (x - mx) * (Y[i] - my); sxx += (x - mx) ** 2; }); const a = my - (sxy / sxx) * mx; gap = (v / Math.exp(a) - 1) * 100; }
  let pk = -Infinity, pkm = null; for (const [m, x] of [...s.entries()].sort((p, q) => p[0] - q[0])) if (x > pk) { pk = x; pkm = m; }
  const ch = []; for (let m = L - 119; m <= L; m++) if (s.has(m) && s.has(m - 1) && s.get(m - 1)) ch.push((s.get(m) / s.get(m - 1) - 1) * 100);
  let vol = null; if (ch.length >= 60) { const mu = ch.reduce((a, b) => a + b, 0) / ch.length; vol = Math.sqrt(ch.reduce((a, b) => a + (b - mu) ** 2, 0) / ch.length); }
  const ph = d6 == null || d12 == null ? null : d6 > 0 && d12 < 0 ? '회복' : d6 > 0 ? (gap != null && gap > 10 ? '과열' : '확장') : '수축';
  return { last: toT(L), d6: rd(d6, 2), d12: rd(d12, 2), gap: rd(gap, 2), dd: rd((v / pk - 1) * 100, 2), pk: toT(pkm), vol: rd(vol, 3), ph };
}
function rtSeries(A) { if (!A || !A.u) return null; const m0 = toM(A.t0), done = toM(A.done), o = new Map(); for (let i = 2; i < A.u.length; i++) { const w = A.u.slice(i - 2, i + 1).filter((x) => x); if (w.length === 3 && m0 + i <= done) o.set(m0 + i, med(w)); } return o; }
function findKey(rr, sd, name, kname) {
  if (!rr) return [null, null]; if (sd === '29') { name = '세종시'; kname = '세종시'; }
  const ks = Object.keys(rr).filter((k) => k.split('_')[0] === sd);
  for (const k of ks) { const kn = nz(k.slice(k.indexOf('_') + 1)); if (kn === nz(name) || kn + '구' === nz(name)) return [k, '']; }
  for (const k of ks) if (nz(k.slice(k.indexOf('_') + 1)) === nz(kname)) return [k, '시 전체'];
  return [null, null];
}
const mr = ser(FI.mrate, '00'), mL = Math.max(...mr.keys()), MR = mr.get(mL);
const cagr = (R) => { try { const e = R.moel['0'][1], a = e[YRS.indexOf(2019)], b = e[YRS.indexOf(2024)]; return a && b ? ((b / a) ** 0.2 - 1) * 100 : null; } catch (e) { return null; } };
const NAT = cagr(J('region/r/00.json'));
const wc = W.cols, iD = wc.indexOf('개찰일'), iS = wc.indexOf('시도'), iG = wc.indexOf('시군구'), iU = wc.indexOf('용도 중분류'), iR = wc.indexOf('감정가 대비 낙찰가율(%)');
const lastW = W.rows.reduce((a, x) => (x[iD] > a ? x[iD] : a), ''), lw = toM(lastW.slice(0, 6));
const WR = W.rows.filter((x) => x[iU] === '주거용건물' && x[iR] != null && toM(x[iD].slice(0, 6)) > lw - 12);
const bad = [], res = {}; let cells = 0;
const eq = (code, what, a, b, tol) => { cells++; const ok = (a == null && b == null) || (a != null && b != null && (typeof a === 'number' ? Math.abs(a - b) <= (tol || 1e-6) : JSON.stringify(a) === JSON.stringify(b))); if (!ok) bad.push({ code, what, want: a, got: b }); return ok; };
let SULAST = null; for (const k of Object.keys(SU.unsold.r)) { const s = ser(SU.unsold, k); if (s && s.size) { const t = toT(Math.max(...s.keys())); if (!SULAST || t > SULAST) SULAST = t; } }
const vols = {};
for (const g of S.sgg) {
  const code = g.code, o = INV.s[code]; if (!o) { bad.push({ code, what: '시군구 없음' }); continue; }
  const A = J('rtms/sgg/' + code + '/apt.json.gz'), R = J('rtms/sgg/' + code + '/apt_rent.json.gz');
  const kcs = MAP.l[code] || [], kc = kcs[0], ksd = kc === '29' ? '29' : (MAP.k[kc] || {}).sd, kname = MAP.k[kc] ? MAP.k[kc].n.split(' ').slice(1).join(' ') : g.name;
  // ②④ 면적대
  ['전체', '~60', '60~85', '85~102', '102~135', '135~'].forEach((b) => {
    const sa = b === '전체' ? S.cmp.apt.rows[code] : A && A.band && A.band[b], ra = b === '전체' ? (S.cmp.apt_rent.rows || {})[code] : R && R.bandr && R.bandr[b];
    if (!sa) { eq(code, b + ' 면적대 없음', null, o.bands[b] ? 1 : null); return; }
    const x = o.bands[b] || {};
    const sp = sa.l[1]; let yld = null, jr = null, jrq = null;
    if (ra) { const [nj, dj, , nw, dw, rw] = ra.l; if (sp && rw && dw != null && sp > dw) yld = rq(rw * 12, sp - dw, 2); if (sp && dj) jr = rq(dj, sp, 1); if (sa.q[1] && ra.q[1]) jrq = rq(ra.q[1], sa.q[1], 1); eq(code, b + ' 표본 부족 표시', (sa.l[0] || 0) < 10 || (nw || 0) < 10 || (nj || 0) < 10, x.thin); }
    eq(code, b + ' 임대수익률', yld, x.yld == null ? null : x.yld); eq(code, b + ' 전세가율', jr, x.jr == null ? null : x.jr); eq(code, b + ' 앞 12개월 전세가율', jrq, x.jrq == null ? null : x.jrq);
  });
  // ③ 가격 계열 고르기
  const sr = P.sale_apt.r, cands = [];
  if (ksd) { const [k1, n1] = findKey(sr, ksd, g.name, kname); if (k1) cands.push([k1, 'idx']); const ck = ksd + '_' + kname; if (sr[ck] && ck !== k1) cands.push([ck, 'idx']); }
  cands.push([null, 'rt']);
  let cyc = null, jph = null, kind = null, key = null, sS = null, sJ = null;
  for (const [ck, kd] of cands) {
    const s = kd === 'idx' ? splice(ser(P.sale_apt, ck), ser(P.sale_apt_old, ck)) : rtSeries(A), ph = phase(s);
    const jj = kd === 'idx' ? splice(ser(P.jeon_apt, ck), ser(P.jeon_apt_old, ck)) : null;
    if (ph && (ph.gap != null || (kd === 'rt' && !cyc))) { cyc = ph; kind = kd; key = ck; sS = s; sJ = jj; jph = jj ? phase(jj) : null; break; }
    if (ph && !cyc) { cyc = ph; kind = kd; key = ck; sS = s; sJ = jj; jph = jj ? phase(jj) : null; }
  }
  eq(code, '가격 계열', key + '|' + kind, o.idx ? o.idx.key + '|' + o.idx.kind : 'null|null');
  ['d6', 'd12', 'gap', 'dd', 'vol'].forEach((k) => eq(code, '순환 ' + k, cyc ? cyc[k] : null, o.cyc ? o.cyc[k] : null, 0.011));
  eq(code, '국면', cyc ? cyc.ph : null, o.cyc ? o.cyc.ph : null);
  eq(code, '전세 고점 대비', jph ? jph.dd : null, o.jeon ? o.jeon.dd : null, 0.011);
  if (cyc && cyc.vol != null && kind === 'idx') vols[code] = cyc.vol;
  // ① 공급
  const [uk] = ksd ? findKey(SU.unsold.r, ksd, g.name, kname) : [null];
  const us = ser(SU.unsold, uk);
  if (us && us.size) { const L = Math.max(...us.keys()); eq(code, '미분양', us.get(L), o.sup && o.sup.u); eq(code, '미분양 3개월 전', us.has(L - 3) ? us.get(L - 3) : null, o.sup && o.sup.u3 != null ? o.sup.u3 : null); eq(code, '미분양 12개월 전', us.has(L - 12) ? us.get(L - 12) : null, o.sup && o.sup.u12 != null ? o.sup.u12 : null); let mx = null; for (let m = L - 11; m <= L; m++) if (us.has(m)) mx = mx == null ? us.get(m) : Math.max(mx, us.get(m)); eq(code, '미분양 12개월 최고', mx, o.sup && o.sup.mx12); }
  const pm = ser(SUP.permit, ksd);
  if (pm && pm.size) { const L = Math.max(...pm.keys()); let a = 0, b = 0; for (let m = L - 11; m <= L; m++) a += pm.get(m) || 0; for (let m = L - 23; m <= L - 12; m++) b += pm.get(m) || 0; eq(code, '인허가 12개월', a, o.sup && o.sup.permit && o.sup.permit.a, 0.5); eq(code, '인허가 앞 12개월', b, o.sup && o.sup.permit && o.sup.permit.b, 0.5); }
  // ⑤ 공매
  const mine = WR.filter((x) => x[iS] === g.sido && (nz(x[iG]) === nz(g.name) || nz(x[iG]) === nz(kname))).map((x) => x[iR]), sdA = WR.filter((x) => x[iS] === g.sido).map((x) => x[iR]);
  const av = mine.length >= 10 ? rd(med(mine), 1) : sdA.length >= 10 ? rd(med(sdA), 1) : null;
  eq(code, '공매 낙찰가율', av, o.auc && o.auc.v != null ? o.auc.v : null); eq(code, '공매 건수', mine.length >= 10 ? mine.length : sdA.length >= 10 ? sdA.length : mine.length, o.auc && o.auc.n);
  // ⑥⑦ 인구·고용
  const pp = POP.r[kc]; eq(code, '10년 인구', pp ? pp.g10 : null, o.pop ? o.pop.g10 : null);
  const RR = kc ? J('region/r/' + kc + '.json') : null;
  if (RR) {
    const nps = RR.nps || []; const emp = nps.reduce((a, x) => a + (x.emp || 0), 0), net = nps.reduce((a, x) => a + (x.new || 0) - (x.lost || 0), 0);
    let lf = 0; FAC.f.forEach((f) => { if (MAP.nm[nz(f[3]) + '|' + nz(f[4])] === kc) lf++; });
    eq(code, '종사자 5년', rd(cagr(RR), 2), o.job && o.job.c5); eq(code, '국민연금 순증', net, o.job && o.job.net); eq(code, '순증률', emp ? rd(net / emp * 100, 3) : null, o.job && o.job.netp); eq(code, '상장사 공장', lf, o.job && o.job.lfac); eq(code, '등록공장', (RR.factory || {}).n, o.job && o.job.fac);
  }
  res[code] = { cyc, jph, us, sS, sJ, pm, kind };
}
// 신호 다시 판정(같은 규칙을 따로 구현)
const vs = Object.values(vols).sort((a, b) => a - b), t1 = vs[Math.floor(vs.length / 3)], t2 = vs[Math.floor(2 * vs.length / 3)];
eq('전체', '변동성 3분위', [rd(t1, 3), rd(t2, 3)], INV.meta.vol_t);
eq('전체', '대출 금리', MR, INV.meta.mrate.v);
for (const code of Object.keys(INV.s)) {
  const o = INV.s[code], s = o.sup, sig = {};
  if (!s || s.u == null) sig.sup = '자료 없음';
  else { const pd = s.permit && s.permit.a != null && s.permit.b && s.permit.a < s.permit.b; sig.sup = s.u3 != null && s.u12 != null && s.u > s.u3 && s.u > s.u12 ? '주의' : s.u3 != null && s.u12 != null && s.mx12 != null && s.mx12 > s.u12 && s.u < s.u3 && pd ? '긍정' : '중립'; }
  const mbExp = ['60~85', '~60', '85~102', '전체'].find((b) => o.bands[b] && !o.bands[b].thin && o.bands[b].yld != null) || null;
  eq(code, '판정 면적대', mbExp, o.mb);
  const b = o.bands[o.mb]; sig.cash = !b || b.yld == null ? '자료 없음' : (b.yld - MR >= 1 ? '긍정' : b.yld - MR < 0 ? '주의' : '중립');
  sig.cyc = !o.cyc || !o.cyc.ph ? '자료 없음' : { 회복: '긍정', 확장: '중립', 과열: '주의', 수축: '중립' }[o.cyc.ph];
  const mk = o.mb || ['60~85', '~60', '전체'].find((k) => o.bands[k]), bb = o.bands[mk];
  if (!bb || bb.jr == null || bb.jrq == null || bb.thin) sig.mkt = '자료 없음'; else { const dj = bb.jr - bb.jrq, du = s && s.u != null && s.u12 != null ? s.u - s.u12 : null; sig.mkt = dj > 0 && (du == null || du <= 0) ? '긍정' : dj < 0 && du != null && du > 0 ? '주의' : '중립'; }
  sig.val = !o.cyc ? '자료 없음' : o.cyc.dd <= -10 && o.jeon && o.jeon.dd >= -5 ? '긍정' : '중립';
  const vol = o.cyc && o.idx && o.idx.kind === 'idx' ? o.cyc.vol : null;
  sig.hold = !o.pop || o.pop.g10 == null ? '자료 없음' : vol == null ? (o.pop.g10 <= -5 ? '주의' : '중립') : o.pop.g10 <= -5 || vol >= t2 ? '주의' : o.pop.g10 > 0 && vol <= t1 ? '긍정' : '중립';
  const jb = o.job; sig.job = !jb || jb.c5 == null || jb.netp == null ? '자료 없음' : jb.c5 > (jb.nat5 || 0) && jb.netp > 0 ? '긍정' : jb.c5 < 0 && jb.netp < 0 ? '주의' : '중립';
  Object.keys(sig).forEach((k) => eq(code, '신호 ' + k, sig[k], o.sig[k][0]));
}
// 과거 신호(①③⑤): 달마다 그달까지의 자료로 같은 규칙 — data/rtms/invest/<코드>.json 의 hs
const cut = (m, M) => { if (!M) return null; const o = new Map(); for (const [k, v] of M) if (k <= M2(k, m)) o.set(k, v); return o; };
function M2(k, m) { return m; }
const allm = new Map(), HSR = {};
for (const code of Object.keys(INV.s)) {
  const F = J('rtms/invest/' + code + '.json'), R0 = res[code]; if (!F || !R0) continue;
  if (!F.hs) { eq(code, '과거 신호 있음', true, false); continue; }
  const m0 = toM(F.t0), n = F.sale.length, exp = { sup: [], cyc: [], val: [], f12: [] };
  for (let i = 0; i < n; i++) {
    const m = m0 + i, us = R0.us, pm = R0.pm;
    let sup = '자료 없음';
    if (us && us.has(m)) {
      const u = us.get(m), u3 = us.has(m - 3) ? us.get(m - 3) : null, u12 = us.has(m - 12) ? us.get(m - 12) : null; let mx = null; for (let x = m - 11; x <= m; x++) if (us.has(x)) mx = mx == null ? us.get(x) : Math.max(mx, us.get(x));
      let pd = false; if (pm) { let any = false, a2 = 0, b2 = 0; for (let x = m - 11; x <= m; x++) { if (pm.has(x)) any = true; a2 += pm.get(x) || 0; } for (let x = m - 23; x <= m - 12; x++) b2 += pm.get(x) || 0; pd = any && b2 && a2 < b2; }
      sup = u3 != null && u12 != null && u > u3 && u > u12 ? '주의' : u3 != null && u12 != null && mx != null && mx > u12 && u < u3 && pd ? '긍정' : '중립';
    }
    const cs = R0.sS && R0.sS.has(m) ? cut(m, R0.sS) : null, cj = R0.sJ && R0.sJ.has(m) ? cut(m, R0.sJ) : null;
    const c = cs ? phase(cs) : null, j = cj ? phase(cj) : null;
    const cy = !c || !c.ph ? '자료 없음' : { 회복: '긍정', 확장: '중립', 과열: '주의', 수축: '중립' }[c.ph];
    const va = !c ? '자료 없음' : c.dd <= -10 && j && j.dd >= -5 ? '긍정' : '중립';
    const cd = { 긍정: 1, 중립: 0, 주의: -1 };
    exp.sup.push(cd[sup] == null ? null : cd[sup]); exp.cyc.push(cd[cy] == null ? null : cd[cy]); exp.val.push(cd[va] == null ? null : cd[va]);
    const f = R0.sS && R0.sS.has(m) && R0.sS.has(m + 12) && R0.sS.get(m) ? rd((R0.sS.get(m + 12) / R0.sS.get(m) - 1) * 100, 2) : null; exp.f12.push(f);
    if (F.kind === 'idx' && f != null) { if (!allm.has(m)) allm.set(m, []); allm.get(m).push(f); }
  }
  ['sup', 'cyc', 'val'].forEach((k) => eq(code, '과거 신호 ' + k, exp[k], F.hs[k]));
  exp.f12.forEach((f, i) => eq(code, '12개월 뒤 변화 ' + i, f, F.hs.f12[i], 0.011));
  // 지금 신호와 과거 신호의 마지막(가격 계열의 마지막 달)이 같은지
  if (R0.sS && R0.sS.size) { const L = Math.max(...R0.sS.keys()), i = L - m0; if (i >= 0 && i < n) { const cd = { 긍정: 1, 중립: 0, 주의: -1 }; eq(code, '과거 신호 끝 = 지금 cyc', cd[INV.s[code].sig.cyc[0]] == null ? null : cd[INV.s[code].sig.cyc[0]], F.hs.cyc[i]); } }
  HSR[code] = { F, exp };
}
// 전국 요약 다시 계산
if (INV.meta.bt) {
  const avgm = new Map(); for (const [m, xs] of allm) avgm.set(m, xs.reduce((a, b) => a + b, 0) / xs.length);
  const G = {};
  for (const k of ['sup', 'cyc', 'val']) for (const [lv, cd] of [['긍정', 1], ['중립', 0], ['주의', -1]]) {
    const xs = []; for (const code of Object.keys(HSR)) { const { F, exp } = HSR[code]; if (F.kind !== 'idx') continue; const m0 = toM(F.t0); exp[k].forEach((v, i) => { if (v === cd && exp.f12[i] != null) xs.push([exp.f12[i], exp.f12[i] - avgm.get(m0 + i)]); }); }
    if (xs.length) (G[k] = G[k] || {})[lv] = { n: xs.length, f: rd(xs.reduce((a, x) => a + x[0], 0) / xs.length, 2), ex: rd(xs.reduce((a, x) => a + x[1], 0) / xs.length, 2), up: rd(xs.filter((x) => x[0] > 0).length / xs.length * 100, 1) };
  }
  for (const k of Object.keys(G)) for (const lv of Object.keys(G[k])) for (const f of ['n', 'f', 'ex', 'up']) eq('전체', '과거 신호 요약 ' + k + ' ' + lv + ' ' + f, G[k][lv][f], ((INV.meta.bt.g[k] || {})[lv] || {})[f], 0.011);
}
// 단지별 점검: data/rtms/sgg/<코드>/cx_apt·cx_apt_rent → data/rtms/cx/<코드>.json
let ncx = 0;
for (const code of Object.keys(INV.s)) {
  const SA = J('rtms/sgg/' + code + '/cx_apt.json.gz') || {}, RA = J('rtms/sgg/' + code + '/cx_apt_rent.json.gz') || {}, X = J('rtms/cx/' + code + '.json');
  const ids = [...new Set([...Object.keys(SA), ...Object.keys(RA)])].sort();
  if (!ids.length) { eq(code, '단지 파일 없음', null, X ? 1 : null); continue; }
  if (!X) { eq(code, '단지 파일', 'cx', null); continue; }
  eq(code, '단지 수', ids.length, Object.keys(X.c).length);
  for (const sid of ids) {
    const sa = SA[sid] || {}, ra = RA[sid] || {}, x = X.c[sid]; ncx++;
    if (!x) { eq(code, '단지 ' + sid, 'x', null); continue; }
    for (const bk of ['전체', '~60', '60~85', '85~102', '102~135', '135~']) {
      const s2 = (sa.b || {})[bk], r2 = (ra.b || {})[bk], e = x.b[bk];
      if (!s2 && !r2) { eq(code, sid + ' ' + bk + ' 없음', null, e ? 1 : null); continue; }
      const sp = s2 ? s2[0][1] : null;
      let jr = null, yld = null, chg = null;
      if (s2 && s2[0][1] && s2[1][1]) chg = rq(s2[0][1], s2[1][1], 1, true);
      if (r2 && sp) { const [, dj, , , dw, rw] = r2[0]; if (dj) jr = rq(dj, sp, 1); if (rw && dw != null && sp > dw) yld = rq(rw * 12, sp - dw, 2); }
      eq(code, sid + ' ' + bk + ' 전세가율', jr, e.jr == null ? null : e.jr); eq(code, sid + ' ' + bk + ' 임대수익률', yld, e.yld == null ? null : e.yld); eq(code, sid + ' ' + bk + ' 앞 12개월 대비', chg, e.chg == null ? null : e.chg);
      eq(code, sid + ' ' + bk + ' 표본 표시', [(s2 ? s2[0][0] : 0) < 10, (r2 ? r2[0][0] : 0) < 10, (r2 ? r2[0][3] : 0) < 10], [e.ts, e.tj, e.tw]);
    }
    const yy = (sa.y || []).filter((y) => y[1] >= 3 && y[3]), cur = ((sa.b || {})['전체'] || [[0, null, null]])[0];
    if (yy.length && cur[2]) { const pk = yy.reduce((a, y) => (y[3] > a[3] ? y : a)); eq(code, sid + ' 고점 대비', rq(cur[2], pk[3], 1, true), x.dd); } else eq(code, sid + ' 고점 대비 없음', null, x.dd == null ? null : x.dd);
  }
}
// 전국 단지 목록(관리자 정렬용) = 단지 파일의 가장 거래 많은 면적대 값
const RK = J('rtms/cx_rank.json');
if (RK) {
  const want = [];
  for (const code of Object.keys(INV.s)) { const X = J('rtms/cx/' + code + '.json'); if (!X) continue; for (const sid of Object.keys(X.c).sort()) { const x = X.c[sid]; const bs = Object.keys(x.b).filter((bk) => bk !== '전체' && x.b[bk].s && !x.b[bk].ts); if (!bs.length) continue; const bk = bs.reduce((a, b) => (x.b[b].s[0] > x.b[a].s[0] || (x.b[b].s[0] === x.b[a].s[0] && b > a) ? b : a)); const e = x.b[bk]; want.push([code, sid, x.nm, x.by, bk, e.s[0], e.s[1], e.chg == null ? null : e.chg, e.jr == null ? null : e.jr, e.tj ? null : 1, e.yld == null ? null : e.yld, e.tw ? null : 1, x.dd == null ? null : x.dd]); } }
  eq('전체', '전국 단지 목록 수', want.length, RK.rows.length);
  const key = (r) => r[0] + '|' + r[1], got = new Map(RK.rows.map((r) => [key(r), r]));
  want.forEach((r) => eq(r[0], '전국 단지 목록 ' + r[1], r, (got.get(key(r)) || []).map((v) => (v === undefined ? null : v))));
}
(async () => {
  let shown = 0;
  if (!process.argv.includes('--no-screen')) {
    const { chromium } = require('playwright');
    const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { try { sessionStorage.setItem('gbs.siteNotice', '1'); } catch (e) { /* 무시 */ } });
    let pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
    await pg.goto(BASE + 'index.html#realty/invest'); await pg.waitForTimeout(4000);
    let n = 0;
    for (const code of Object.keys(INV.s)) {
      if (++n % 40 === 0) { await pg.close(); pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(String(e))); await pg.goto(BASE + 'index.html#realty/invest/s=' + code); }
      else await pg.evaluate((h) => { location.hash = h; }, 'realty/invest/s=' + code);
      const got = await pg.waitForFunction((c) => { const r = document.querySelector('#realty-root .ec-body[data-sgg="' + c + '"]'); if (!r || r.querySelectorAll('.iv-grid .iv-card').length !== 7) return null; return Array.from(r.querySelectorAll('.iv-grid .iv-card')).map((x) => [x.dataset.k, x.dataset.sig, x.querySelector('.why').textContent, x.innerText]); }, code, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);
      if (!got) { eq(code, '화면 표시', 'card 7', null); continue; }
      shown++;
      const o = INV.s[code];
      got.forEach(([k, sgn, why]) => { eq(code, '화면 신호 ' + k, o.sig[k][0], sgn); eq(code, '화면 이유 ' + k, o.sig[k][1], why); });
      const T = Object.fromEntries(got.map((x) => [x[0], x[3]]));
      const fmt = (v, d) => Number(v).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
      if (o.sup && o.sup.u != null) eq(code, '화면 미분양', true, T.sup.includes(fmt(o.sup.u) + '호'));
      const b = o.bands[o.mb]; if (b && b.yld != null) eq(code, '화면 임대수익률', true, T.cash.includes(fmt(b.yld, 2) + '%'));
      if (o.pop) eq(code, '화면 10년 인구', true, T.hold.includes(fmt(Math.abs(o.pop.g10), 1) + '%'));
      if (o.job) eq(code, '화면 국민연금 순증', true, T.job.includes(fmt(Math.abs(o.job.net)) + '명'));
    }
    await br.close();
    if (errs.length) bad.push({ code: '화면', what: '오류', got: errs.slice(0, 5) });
  }
  const out = { built: new Date().toISOString(), sgg: Object.keys(INV.s).length, cells, screen: shown, bad: bad.length, list: bad.slice(0, 300) };
  fs.mkdirSync(path.join(__dirname, 'sim_out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'sim_out', 'invest_check.json'), JSON.stringify(out, null, 1));
  console.log('재테크 점검 대조: 시군구 ' + out.sgg + '곳 · 단지 ' + ncx + '곳 · 대조 ' + cells + '개 · 화면 ' + shown + '곳 · 틀림 ' + bad.length);
  bad.slice(0, 25).forEach((x) => console.log('  ✗', x.code, x.what, '기대', JSON.stringify(x.want), '실제', JSON.stringify(x.got)));
  process.exit(bad.length ? 1 : 0);
})();
