// 부동산 정밀분석 대조: scripts/build_dossier.py 결과(data/rtms/dossier/*.json.gz)를 원천 파일에서 다른 코드로 다시 계산해 비교
// 원천: data/rtms/sgg/<코드>/cx_apt.json.gz(해마다 ㎡당 중위), data/rtms/cx/<코드>.json(최근·앞 12개월 매매·전월세), data/rtms/grade_cx(평당가·순위 — grade_check.js가 따로 대조),
//       data/rtms/grade.json(시군구·법정동 지표)
// 실행: node tools/check/dossier_check.js [--mutate]  → 틀림이 있으면 종료 코드 1. --mutate 는 결과에 일부러 틀린 값 6개를 심어 모두 잡는지 본다
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const D = path.join(__dirname, '..', '..', 'data');
const RJ = (f) => (fs.existsSync(f) ? JSON.parse(f.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(f)).toString('utf8') : fs.readFileSync(f, 'utf8')) : null);
const J = (p) => RJ(path.join(D, p));
const MUT = process.argv.includes('--mutate');
const PY = 3.3058, MINN = 3;
const rd = (x, d = 1) => (x == null ? null : (x >= 0 ? Math.floor(x * 10 ** d + 0.5) : -Math.floor(-x * 10 ** d + 0.5)) / 10 ** d);
function topPct(m) { // Map 키→값, 큰 값 1위, 같은 값은 가운데 순위 백분위
  const xs = [...m].filter(([, v]) => v != null).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const cnt = new Map(); for (const [, v] of xs) cnt.set(v, (cnt.get(v) || 0) + 1);
  const out = new Map(); let rk = 0, prev = null;
  xs.forEach(([k, v], i) => { if (v !== prev) { rk = i + 1; prev = v; } const num = (2 * rk - 2 + cnt.get(v)) * 1000, den = 2 * xs.length; out.set(k, Math.floor((2 * num + den) / (2 * den)) / 10); });
  return out;
}
function pctScore(m) { // 작은 값 0 ~ 큰 값 100, 같은 값은 평균 자리
  const xs = [...m].filter(([, v]) => v != null).sort((a, b) => a[1] - b[1]); const n = xs.length, out = new Map();
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && xs[j + 1][1] === xs[i][1]) j++; const sc = n > 1 ? 100 * ((i + j) / 2) / (n - 1) : 50; for (let k = i; k <= j; k++) out.set(xs[k][0], sc); i = j + 1; }
  return out;
}
function sd(a) { // 표본 표준편차(두 번 훑기)
  const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
}
let cells = 0, edge = 0; const bad = [];
// 반올림 경계(…5)에 걸린 값은 계산 방식에 따라 마지막 자리가 갈릴 수 있어 따로 센다(원값이 경계에서 1e-9 안)
function eq(where, what, want, got, raw, d) {
  cells++;
  if (want === got || (typeof want === 'number' && typeof got === 'number' && Math.abs(want - got) < 1e-9)) return;
  if (raw != null && d != null) { const f = raw * 10 ** d; if (Math.abs(Math.abs(f - Math.trunc(f)) - 0.5) < 1e-6) { edge++; return; } }
  bad.push([where, what, want, got]);
}
const G = J('rtms/grade.json');
if (!G || !fs.existsSync(path.join(D, 'rtms/dossier/meta.json'))) { console.log('정밀분석 자료 없음'); process.exit(0); }
const L = G.meta.refy - 1;
const VC = ['y1', 'y3', 'y5', 'y10', 'cagr', 'cagr0', 'vol', 'pkpy', 'pky', 'dd', 'nq', 'dn', 'jpy', 'jn', 'jchg', 'jr', 'wn', 'wdep', 'wrent', 'yld'];
const RK = ['py', 'chg', 'y1', 'y3', 'y5', 'y10', 'cagr', 'vol', 'dd', 'n', 'dn', 'jpy', 'jchg', 'jr', 'yld', 'by'];
const SC = ['val', 'gro', 'inc', 'def', 'inv', 'liv'];
const E = new Map(), RAW = new Map(), OUT = new Map();
const files = fs.readdirSync(path.join(D, 'rtms/grade_cx')).filter((f) => f.endsWith('.json')).sort();
for (const f of files) {
  const sdc = f.slice(0, 2), gc = J('rtms/grade_cx/' + f), dz = J('rtms/dossier/' + sdc + '.json.gz');
  eq(sdc, '열 이름', JSON.stringify([VC, RK, SC]), dz ? JSON.stringify([dz.vcols, dz.rk, dz.sc]) : null);
  for (const code of Object.keys(gc.s)) {
    const cx = J('rtms/cx/' + code + '.json') || { c: {} }, raw = J('rtms/sgg/' + code + '/cx_apt.json.gz') || {};
    const sg = G.sgg[code] || {}, sx = sg.x || {};
    for (const [sid, a] of Object.entries(gc.s[code].apt || {})) {
      const k = code + '#' + sid, e = { code, sid, sd: sdc, g: JSON.stringify(a.slice(0, 17)), by: a[1], py: a[4], n: a[5], chg: a[6], pag: a[12] ? a[12][2] : null, loc: a[16] };
      const yy = new Map(); for (const y of ((raw[sid] || {}).y || [])) if (y[1] >= MINN && y[3]) yy.set(y[0], y[3]);
      const R = {};
      for (const kk of [1, 3, 5, 10]) { const p1 = yy.get(L), p0 = yy.get(L - kk); R['y' + kk] = p1 && p0 ? (p1 / p0 - 1) * 100 : null; }
      const ys = [...yy.keys()].filter((y) => y <= L).sort((x, y) => x - y);
      R.cagr = null; e.cagr0 = null;
      if (ys.length && yy.has(L) && L - ys[0] >= 5) { R.cagr = (Math.pow(yy.get(L) / yy.get(ys[0]), 1 / (L - ys[0])) - 1) * 100; e.cagr0 = ys[0]; }
      const ch = ys.filter((y) => yy.has(y - 1)).map((y) => (yy.get(y) / yy.get(y - 1) - 1) * 100);
      R.vol = ch.length >= 4 ? sd(ch) : null;
      const c = cx.c[sid] || {}, b = (c.b || {})['전체'] || {}, s = b.s, sq = b.sq, rr = b.r, rq = b.rq;
      R.pkpy = c.pk ? c.pk[1] * PY : null; e.pky = c.pk ? c.pk[0] : null; e.dd = c.dd == null ? null : c.dd;
      e.nq = sq ? sq[0] : null;
      R.dn = s && sq && sq[0] >= MINN ? (s[0] / sq[0] - 1) * 100 : null;
      e.jn = rr ? rr[0] : null; R.jpy = rr && rr[0] >= MINN && rr[2] ? rr[2] * PY : null;
      R.jchg = rr && rq && rr[0] >= MINN && rq[0] >= MINN && rr[2] && rq[2] ? (rr[2] / rq[2] - 1) * 100 : null;
      e.wn = rr ? rr[3] : null; e.wdep = rr && rr[3] >= MINN ? rr[4] : null; e.wrent = rr && rr[3] >= MINN ? rr[5] : null;
      e.jr = b.jr == null ? null : b.jr; e.yld = b.yld == null ? null : b.yld; e.rn = rr ? rr[0] + rr[3] : null;
      const dg = (G.dong[code] || {})[sid.split('|')[0]] || {};
      e.dloc = dg.loc == null ? null : dg.loc; e.dy3 = dg.y3 == null ? null : dg.y3;
      e.g10 = sx.g10 == null ? null : sx.g10; e.c5 = sx.c5 == null ? null : sx.c5; e.capd = sx.capd == null ? null : sx.capd;
      for (const f2 of ['y1', 'y3', 'y5', 'y10', 'cagr', 'vol', 'dn', 'jchg']) e[f2] = rd(R[f2], 1);
      e.pkpy = rd(R.pkpy, 0); e.jpy = rd(R.jpy, 0);
      E.set(k, e); RAW.set(k, R);
      OUT.set(k, dz && dz.s[code] ? dz.s[code][sid] : undefined);
    }
  }
}
const K = [...E.keys()];
// 순위
const rn = {}, rs = {};
for (const f of RK) {
  rn[f] = topPct(new Map(K.map((k) => [k, E.get(k)[f]])));
  rs[f] = new Map();
  const bySd = new Map(); for (const k of K) { const s = E.get(k).sd; if (!bySd.has(s)) bySd.set(s, new Map()); bySd.get(s).set(k, E.get(k)[f]); }
  for (const m of bySd.values()) for (const [k, v] of topPct(m)) rs[f].set(k, v);
}
const P = (f, sg = 1) => pctScore(new Map(K.map((k) => [k, E.get(k)[f] == null ? null : E.get(k)[f] * sg])));
const p = { pag: P('pag'), dloc: P('dloc'), ddeep: P('dd', -1), jr: P('jr'), y1: P('y1'), y3: P('y3'), dy3: P('dy3'), g10: P('g10'), c5: P('c5'), yld: P('yld'), rn: P('rn'), dshal: P('dd'), vlow: P('vol', -1), capd: P('capd', -1), loc: P('loc'), by: P('by'), n: P('n') };
const comp = (xs) => { const v = xs.filter((x) => x != null); return v.length >= 2 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
for (const k of K) {
  const e = E.get(k), g = (f) => (p[f].has(k) ? p[f].get(k) : null);
  e.val = comp([g('pag'), g('dloc'), g('ddeep'), g('jr')]);
  e.gro = comp([g('y1'), g('y3'), g('dy3'), g('g10'), g('c5')]);
  e.inc = comp([g('yld'), g('jr'), g('rn')]);
  e.def = comp([g('dshal'), g('vlow'), g('capd'), g('loc')]);
  e.inv = comp([e.val, e.gro, e.inc]);
  e.liv = comp([g('loc'), e.def, g('by'), g('n')]);
  let best = null; ['val', 'gro', 'inc', 'def'].forEach((f, i) => { const v = rd(e[f], 1); if (v != null && (best == null || v > best[0])) best = [v, i]; });
  e.type = best ? best[1] : null;
}
const sn = {}; for (const f of SC) sn[f] = topPct(new Map(K.map((k) => [k, rd(E.get(k)[f], 1)])));
const tin = new Map(); ['val', 'gro', 'inc', 'def'].forEach((f, i) => { for (const [k, v] of topPct(new Map(K.filter((k) => E.get(k).type === i).map((k) => [k, rd(E.get(k)[f], 1)])))) tin.set(k, v); });
// 일부러 틀린 값 심기(검산 도구가 잡는지 확인)
if (MUT) {
  const pick = [K[11], K[2027], K[9001], K[17777], K[25000], K[K.length - 3]].filter(Boolean);
  const o = (k) => OUT.get(k);
  o(pick[0])[0][0] = (o(pick[0])[0][0] || 0) + 0.1; // 1년 변화
  o(pick[1])[0][15] = (o(pick[1])[0][15] || 0) + 1; // 전세가율
  o(pick[2])[1][0] = (o(pick[2])[1][0] || 0) + 0.1; // 평당가 전국 상위 %
  o(pick[3])[3][1] = (o(pick[3])[3][1] || 0) + 0.1; // 성장형 점수
  o(pick[4])[5] = ((o(pick[4])[5] || 0) + 1) % 4; // 주 유형
  o(pick[5])[2][13] = (o(pick[5])[2][13] || 0) + 0.1; // 전세가율 시도 상위 %
}
for (const k of K) {
  const e = E.get(k), R = RAW.get(k), row = OUT.get(k), w = k;
  if (!row) { bad.push([w, '정밀분석 행 없음']); continue; }
  VC.forEach((c, i) => eq(w, c, e[c], row[0][i], R[c] !== undefined ? R[c] : null, c === 'pkpy' || c === 'jpy' ? 0 : 1));
  RK.forEach((f, i) => { eq(w, '전국 상위 % ' + f, rn[f].has(k) ? rn[f].get(k) : null, row[1][i]); eq(w, '시도 상위 % ' + f, rs[f].has(k) ? rs[f].get(k) : null, row[2][i]); });
  SC.forEach((f, i) => { eq(w, '점수 ' + f, rd(e[f], 1), row[3][i], e[f], 1); eq(w, '점수 전국 상위 % ' + f, sn[f].has(k) ? sn[f].get(k) : null, row[4][i]); });
  eq(w, '급지 자료 사본', e.g, JSON.stringify(row[7])); eq(w, '주 유형', e.type, row[5]); eq(w, '같은 유형 안 상위 %', tin.has(k) ? tin.get(k) : null, row[6]);
}
// 검색 색인·요약
const ix = J('rtms/dossier/ix.json.gz'), meta = J('rtms/dossier/meta.json');
eq('색인', '행 수', K.length, ix.r.length);
const ixm = new Map(ix.r.map((x) => [x[0] + '#' + x[1], x]));
for (const k of K) { const x = ixm.get(k), e = E.get(k); if (!x) { bad.push([k, '색인에 없음']); continue; } eq(k, '색인 준공연도', e.by, x[2]); eq(k, '색인 평당가', e.py, x[3]); eq(k, '색인 유형', e.type, x[4]); }
const cnt = [0, 0, 0, 0]; for (const k of K) if (E.get(k).type != null) cnt[E.get(k).type]++;
const tot = cnt.reduce((a, b) => a + b, 0);
cnt.forEach((c, i) => { eq('요약', '유형 수 ' + i, c, meta.share[i][1]); eq('요약', '유형 비중 ' + i, rd(c / tot * 100, 1), meta.share[i][2]); });
eq('요약', '단지 수', K.length, meta.n);
console.log('정밀분석 대조: 단지 ' + K.length.toLocaleString() + '곳 · 값 ' + cells.toLocaleString() + '개 · 틀림 ' + bad.length + '건' + (edge ? ' · 반올림 경계 ' + edge + '건(별도)' : ''));
for (const b of bad.slice(0, 20)) console.log('  ✗', b.join(' | '));
process.exit(bad.length ? 1 : 0);
