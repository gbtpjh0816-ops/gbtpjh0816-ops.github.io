// 급지·입지 판정 대조: scripts/build_grade.py 결과(data/rtms/grade.json, grade_cx/*.json)를 원천 파일에서 다른 코드로 다시 계산해 비교
// 실행: node tools/check/grade_check.js  → 틀림이 있으면 종료 코드 1
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const D = path.join(__dirname, '..', '..', 'data');
const J = (p) => { const f = path.join(D, p); if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')); if (fs.existsSync(f + '.gz')) return JSON.parse(zlib.gunzipSync(fs.readFileSync(f + '.gz')).toString('utf8')); if (f.endsWith('.gz') && fs.existsSync(f)) return null; return null; };
const JZ = (p) => { const f = path.join(D, p); return fs.existsSync(f) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')) : null; };
const rd = (x, d = 1) => (x == null ? null : (x >= 0 ? Math.floor(x * 10 ** d + 0.5) : -Math.floor(-x * 10 ** d + 0.5)) / 10 ** d);
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
let cells = 0; const bad = [];
const eq = (where, what, want, got, tol = 0) => { cells++; const ok = want == null || got == null ? want == got : typeof want === 'number' ? Math.abs(want - got) <= tol + 1e-9 : JSON.stringify(want) === JSON.stringify(got); if (!ok) bad.push([where, what, want, got]); };
const PY = 3.3058, MINN = 3, THIN = 10, CUT = [['S', 10], ['A', 30], ['B', 70], ['C', 90], ['D', 100]];
const tier = (p) => { for (const [t, c] of CUT) if (p <= c) return t; return 'D'; };
function topPct(m) { // Map 키→값, 큰 값 1위, 같은 값 같은 순위
  const xs = [...m].filter(([, v]) => v != null).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const out = new Map(); let rk = 0, prev = null;
  const cnt = new Map(); for (const [, v] of xs) cnt.set(v, (cnt.get(v) || 0) + 1);
  xs.forEach(([k, v], i) => { if (v !== prev) { rk = i + 1; prev = v; } const num = (2 * rk - 2 + cnt.get(v)) * 1000, den = 2 * xs.length; out.set(k, [rk, xs.length, Math.floor((2 * num + den) / (2 * den)) / 10]); }); // 가운데 순위 백분위(정수 계산)
  return out;
}
function pctScore(m) {
  const xs = [...m].filter(([, v]) => v != null).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)); const n = xs.length, out = new Map();
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && xs[j + 1][1] === xs[i][1]) j++; const sc = n > 1 ? 100 * ((i + j) / 2) / (n - 1) : 50; for (let k = i; k <= j; k++) out.set(xs[k][0], sc); i = j + 1; }
  return out;
}
const byband = (by) => { const y = parseInt(by, 10); if (!(y >= 1900)) return null; if (y <= 1990) return '~1990'; if (y >= 2021) return '2021~'; const a = 1991 + Math.floor((y - 1991) / 5) * 5; return a + '~' + (a + 4); };
const G = J('rtms/grade.json'), INV = J('rtms/invest.json');
if (!G || !INV) { console.log('급지 판정 자료 없음'); process.exit(0); }
const refy = parseInt(String(INV.meta.win[1]).slice(0, 4), 10);
// ── 단지 ──
const CX = { apt: new Map(), rh: new Map() };
for (const code of Object.keys(INV.s)) for (const t of ['apt', 'rh']) {
  const cx = JZ('rtms/sgg/' + code + '/cx_' + t + '.json.gz') || {};
  for (const sid of Object.keys(cx)) {
    const x = cx[sid], b = (x.b || {})['전체']; if (!b) continue;
    const l = b[0], q = b[1], by = x.by;
    CX[t].set(code + '#' + sid, { code, sid, nm: x.nm, by, fl: x.fl || null, age: by ? refy - by : null, band: byband(by), n: l ? l[0] : 0, py: l && l[0] >= MINN && l[2] ? l[2] * PY : null,
      chg: l && q && l[0] >= MINN && q[0] >= MINN && l[2] && q[2] ? (l[2] / q[2] - 1) * 100 : null, y: (x.y || []).filter((y) => y[1] >= MINN && y[3]).map((y) => [y[0], y[1], y[3]]) });
  }
}
const CXO = {};
for (const t of ['apt', 'rh']) {
  const M = CX[t], ok = new Map([...M].filter(([, v]) => v.py).map(([k, v]) => [k, v.py]));
  const scope = (fn) => { const g = new Map(); for (const [k, v] of ok) { const kk = fn(k); if (kk == null) continue; if (!g.has(kk)) g.set(kk, new Map()); g.get(kk).set(k, v); } const out = new Map(); for (const m of g.values()) for (const [k, v] of topPct(m)) out.set(k, v); return out; };
  const pn = topPct(ok), ps = scope((k) => M.get(k).code.slice(0, 2)), pg = scope((k) => M.get(k).code), pd = scope((k) => M.get(k).code + '|' + M.get(k).sid.split('|')[0]);
  const pas = scope((k) => (M.get(k).band ? M.get(k).code.slice(0, 2) + '|' + M.get(k).band : null)), pag = scope((k) => (M.get(k).band ? M.get(k).code + '|' + M.get(k).band : null)), pan = scope((k) => M.get(k).band);
  const loc = new Map(); const grp = new Map();
  for (const [k] of ok) { const v = M.get(k); if (!v.band) continue; const g = v.code.slice(0, 2) + '|' + v.band; if (!grp.has(g)) grp.set(g, new Map()); grp.get(g).set(k, v.py); }
  for (const m of grp.values()) for (const [k, s] of pctScore(m)) loc.set(k, s);
  for (const [k, v] of M) {
    if (v.py) Object.assign(v, { pn: pn.get(k), ps: ps.get(k), pg: pg.get(k), pd: pd.get(k), pas: pas.get(k), pag: pag.get(k), pan: pan.get(k), loc: loc.get(k), t: tier(ps.get(k)[2]), ta: pas.has(k) ? tier(pas.get(k)[2]) : null });
    const F = (CXO[v.code.slice(0, 2)] = CXO[v.code.slice(0, 2)] || J('rtms/grade_cx/' + v.code.slice(0, 2) + '.json'));
    const got = F && F.s[v.code] && (F.s[v.code][t] || {})[v.sid];
    if (!got) { eq(v.code, t + ' 단지 있음 ' + v.sid, true, false); continue; }
    const want = [v.nm, v.by, v.age, v.band, rd(v.py, 0), v.n, rd(v.chg, 1), v.pn || null, v.ps || null, v.pg || null, v.pd || null, v.pas || null, v.pag || null, v.pan || null, v.t || null, v.ta || null, rd(v.loc, 1), v.y.map((y) => [y[0], y[1], rd(y[2] * PY, 0)]), v.fl];
    want.forEach((w, i) => eq(v.code, t + ' ' + v.sid + ' ' + i, w, got[i] === undefined ? null : got[i], typeof w === 'number' && i !== 1 && i !== 2 && i !== 5 ? 0.051 : 0));
  }
}
// ── 법정동 ──
const DONG = new Map();
for (const code of Object.keys(INV.s)) {
  const da = JZ('rtms/sgg/' + code + '/dong_apt.json.gz') || {}, ds = JZ('rtms/sgg/' + code + '/dong_sh.json.gz') || {}, dr = JZ('rtms/sgg/' + code + '/dong_rh.json.gz') || {};
  for (const dg of new Set([...Object.keys(da), ...Object.keys(ds), ...Object.keys(dr)])) {
    const e = {}, a = ((da[dg] || {}).a || {})['전체'];
    if (a) { const l = a.l; e.n = l[0]; e.py = l[0] >= MINN && l[2] ? l[2] * PY : null; }
    const mine = [...CX.apt.values()].filter((v) => v.code === code && v.sid.split('|')[0] === dg);
    const cs = mine.map((v) => v.chg).filter((x) => x != null); e.chg = cs.length ? median(cs) : null; e.nchg = cs.length;
    const L = refy - 1;
    for (const k of [1, 2, 3, 5, 10]) { const xs = []; for (const v of mine) { const yy = new Map(v.y.map((y) => [y[0], y[2]])); if (yy.has(L) && yy.has(L - k) && yy.get(L - k)) xs.push((yy.get(L) / yy.get(L - k) - 1) * 100); } if (xs.length) { e['y' + k] = median(xs); e['n' + k] = xs.length; } }
    const locs = mine.map((v) => v.loc).filter((x) => x != null); e.ncx = locs.length; e.loc = locs.length >= 2 ? mean(locs) : null;
    const old = mine.filter((v) => v.age != null && v.age >= 20 && v.pas); e.old = [old.length, old.filter((v) => v.pas[2] <= 20).length];
    e.sh = {}; for (const [bk, g] of Object.entries(((ds[dg] || {}).a) || {})) { const l = g.l; if (l[0] >= MINN && l[3]) e.sh[bk] = [l[0], l[3] * PY]; }
    const rh = (((dr[dg] || {}).a) || {})['전체']; if (rh && rh.l[0] >= MINN && rh.l[2]) e.rh = [rh.l[0], rh.l[2] * PY];
    DONG.set(code + '|' + dg, e);
  }
}
for (const [kk, fld] of [['t', 'py'], ['tl', 'loc']]) { const g = new Map(); for (const [k, e] of DONG) if (e[fld] != null) { const s = k.slice(0, 2); if (!g.has(s)) g.set(s, new Map()); g.get(s).set(k, e[fld]); } for (const m of g.values()) for (const [k, v] of topPct(m)) { DONG.get(k)[kk] = tier(v[2]); DONG.get(k)[kk + 'p'] = v[2]; } }
const shg = new Map(); for (const [k, e] of DONG) for (const [bk, v] of Object.entries(e.sh)) { const g = k.slice(0, 2) + '|' + bk; if (!shg.has(g)) shg.set(g, new Map()); shg.get(g).set(k + '#' + bk, v[1]); }
const shp = new Map(); for (const m of shg.values()) for (const [k, v] of topPct(m)) shp.set(k, v);
for (const [k, e] of DONG) {
  const code = k.slice(0, 5), dg = k.slice(6), got = (G.dong[code] || {})[dg];
  if (!got) { eq(code, '법정동 있음 ' + dg, true, false); continue; }
  const w = { n: e.n == null ? null : e.n, py: rd(e.py, 0), chg: rd(e.chg, 1), nchg: e.nchg, ncx: e.ncx, loc: rd(e.loc, 1), t: e.t || null, tp: e.tp == null ? null : e.tp, tl: e.tl || null, tlp: e.tlp == null ? null : e.tlp, old: e.old, rh: e.rh ? [e.rh[0], rd(e.rh[1], 0)] : null };
  for (const kk of [1, 2, 3, 5, 10]) { w['y' + kk] = rd(e['y' + kk], 1); w['n' + kk] = e['n' + kk] || null; }
  for (const [f, v] of Object.entries(w)) eq(code, dg + ' ' + f, v, got[f] === undefined ? null : got[f], typeof v === 'number' ? 0.051 : 0);
  for (const [bk, v] of Object.entries(e.sh)) eq(code, dg + ' 단독 ' + bk, [v[0], rd(v[1], 0)].concat(shp.get(k + '#' + bk)), (got.sh || {})[bk]);
  eq(code, dg + ' 단독 묶음 수', Object.keys(e.sh).length, Object.keys(got.sh || {}).length);
}
// ── 시군구 ──
const base = new Map();
for (const [code, o] of Object.entries(INV.s)) {
  const b = (o.bands || {})['전체'] || {}, s = b.s, sq = b.sq, r = b.r, pop = (o.pop || {}).pop;
  const x = { su: s && s[0] >= THIN ? s[2] : null, ju: r && r[0] >= THIN ? r[2] : null, dd: (o.cyc || {}).dd ?? null, vol: (o.cyc || {}).vol ?? null, dpk: s && pop ? s[0] / pop * 1000 : null,
    dch: s && sq && sq[0] >= THIN ? (s[0] / sq[0] - 1) * 100 : null, g10: (o.pop || {}).g10 ?? null, c5: (o.job || {}).c5 ?? null, netp: (o.job || {}).netp ?? null };
  const mine = [...CX.apt.values()].filter((v) => v.code === code);
  const locs = mine.map((v) => v.loc).filter((z) => z != null); x.loc = locs.length >= 3 ? mean(locs) : null;
  base.set(code, x);
}
const P = {}; for (const k of ['su', 'ju', 'dd', 'dpk', 'dch', 'g10', 'c5', 'netp', 'loc']) P[k] = pctScore(new Map([...base].map(([c, x]) => [c, x[k]])));
P.vol = pctScore(new Map([...base].map(([c, x]) => [c, x.vol == null ? null : -x.vol])));
const grp = (c, ks, w = {}) => { const xs = ks.filter((k) => P[k].has(c)).map((k) => [P[k].get(c), w[k] || 1]); return xs.length ? xs.reduce((a, [v, ww]) => a + v * ww, 0) / xs.reduce((a, [, ww]) => a + ww, 0) : null; };
const score = new Map(), R = { 수도권: ['11', '28', '41'], 광역시: ['26', '27', '29', '30', '31', '36'] }, rg = (c) => Object.keys(R).find((k) => R[k].includes(c.slice(0, 2))) || '지방';
for (const c of base.keys()) {
  const pt = { price: grp(c, ['su', 'ju'], { su: 2, ju: 1 }), loc: grp(c, ['loc']), def: grp(c, ['dd', 'vol']), deal: grp(c, ['dpk', 'dch']), pop: grp(c, ['g10']), job: grp(c, ['c5', 'netp']) };
  const got = G.sgg[c]; if (!got) { eq(c, '시군구 있음', true, false); continue; }
  for (const [k, v] of Object.entries(pt)) eq(c, '점수 묶음 ' + k, rd(v, 1), got.pt[k], 0.051);
  const pw = ['deal', 'pop', 'job'].map((k) => pt[k]).filter((v) => v != null); eq(c, '수요 체력', pw.length ? rd(mean(pw), 1) : null, got.pw, 0.051);
  if (pt.price != null) { const W = { price: 75, loc: 25 }; const ks = Object.keys(W).filter((k) => pt[k] != null); score.set(c, ks.reduce((a, k) => a + W[k] * pt[k], 0) / ks.reduce((a, k) => a + W[k], 0)); }
  eq(c, '급지 점수', score.has(c) ? rd(score.get(c), 1) : null, got.sc, 0.051);
}
const tn = topPct(score); for (const [c, v] of tn) eq(c, '전국 급지', [tier(v[2]), v[2]], G.sgg[c].tn);
for (const g of ['수도권', '광역시', '지방']) for (const [c, v] of topPct(new Map([...score].filter(([k]) => rg(k) === g)))) eq(c, '권역 급지', [tier(v[2]), v[2]], G.sgg[c].tr);
const locT = new Map(); for (const sd of new Set([...base.keys()].map((c) => c.slice(0, 2)))) for (const [c, v] of topPct(new Map([...base].filter(([k, x]) => k.slice(0, 2) === sd && x.loc != null).map(([k, x]) => [k, x.loc])))) locT.set(c, [tier(v[2]), v[2]]);
for (const c of base.keys()) eq(c, '연식 보정 입지 급지', locT.get(c) || null, G.sgg[c] ? G.sgg[c].tl : null);
// 실거래 확장 집계는 원천(ext_*)을 그대로 옮겼는지
for (const code of Object.keys(INV.s)) {
  const g = G.sgg[code]; if (!g) continue;
  const ea = JZ('rtms/sgg/' + code + '/ext_apt.json.gz'), er = JZ('rtms/sgg/' + code + '/ext_apt_rent.json.gz');
  let want = null;
  if (ea) want = { fl: ea.fl, mo: ea.mo, nh: ea.nh.slice(0, 2).concat([ea.nh[2].slice(0, 15)]), dt: ea.dt, cx: ea.cx, by: ea.by, rg: ea.rg };
  if (er) { want = want || {}; want.ex = er.ex; want.cv = er.cv; }
  eq(code, '실거래 확장 집계', want, g.ext || null);
}
// 기간별 변화(가격지수·지가)
const L = J('rmarket/land_sgg.json') || { sets: {} }, lr = ((L.sets.chg || {}).r) || {};
for (const [code, o] of Object.entries(INV.s)) {
  const g = G.sgg[code]; if (!g) continue; const F = J('rtms/invest/' + code + '.json');
  for (const y of [1, 2, 3, 5]) {
    let s = null, j = null;
    if (F && F.kind === 'idx') { const a = F.sale, b = F.jeon, i = a.length - 1 - 12 * y; if (i >= 0 && a[a.length - 1] != null && a[i]) s = (a[a.length - 1] / a[i] - 1) * 100; if (i >= 0 && b[b.length - 1] != null && b[i]) j = (b[b.length - 1] / b[i] - 1) * 100; }
    eq(code, y + '년 매매 지수', rd(s, 2), g.x['s' + y] ?? null, 0.0051); eq(code, y + '년 전세 지수', rd(j, 2), g.x['j' + y] ?? null, 0.0051);
  }
  const key = (o.idx || {}).key || (o.sup || {}).key, rows = key && lr[key];
  for (const y of [1, 2, 3, 5, 10]) { let v = null; if (rows && rows.length >= 12 * y && rows.slice(-12 * y).every((z) => z != null)) v = (rows.slice(-12 * y).reduce((a, z) => a * (1 + z / 100), 1) - 1) * 100; eq(code, y + '년 지가', rd(v, 2), g.x['l' + y] ?? null, 0.0051); }
}
console.log('급지·입지 판정 대조: 시군구 ' + Object.keys(G.sgg).length + ' · 법정동 ' + DONG.size + ' · 아파트 단지 ' + CX.apt.size + ' · 연립다세대 ' + CX.rh.size + ' · 대조 ' + cells + '개 · 틀림 ' + bad.length);
bad.slice(0, 20).forEach((b) => console.log('  ✗ ' + b[0] + ' ' + b[1] + ' 기대 ' + JSON.stringify(b[2]).slice(0, 160) + ' 실제 ' + JSON.stringify(b[3]).slice(0, 160)));
process.exit(bad.length ? 1 : 0);
