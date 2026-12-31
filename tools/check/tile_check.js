/* 지역산업 분석 핵심 지표 칸 독립 재계산 대조(전국·5극3특 권역·17개 시도·시군구 전체)
   사이트 화면 코드(assets/explore.js)를 쓰지 않고 data/region/r/<지역>.json을 직접 읽어 칸 값을 다시 계산한 뒤,
   실제 화면(#analysis/<지역>)에 그려진 칸 글자와 하나하나 맞춰 본다.
   대조 칸: 종사자수·사업체수(값·연평균 증가율)·제조업 비중(입지계수)·제조업 출하액(전국 비중)·수출액(전국 비중)·국민연금 가입자·등록공장(산업단지 안 비율),
           분석지표 요약(특화 업종·특화지수·다양성·집중도 HHI, 대분류 기준)
   실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 node tools/check/tile_check.js [지역 수 제한]
   결과: tools/check/sim_out/tile_check.json (칸마다 기대값·화면값·일치 여부) */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const IDX = J('data/region/index.json');
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const LIMIT = +(process.argv[2] || 0);
const F = {};
function file(id) { if (!(id in F)) { const p = path.join(ROOT, 'data/region/r', id + '.json'); F[id] = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; } return F[id]; }

// 숫자 표기(화면과 같은 규칙: 한국어 자리 구분, 음수는 −)
function fmt(n, d) { d = d || 0; return Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function signed(n, d) { return (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n), d); }
function money(m) { const a = Math.abs(m); if (a >= 1e6) return fmt(m / 1e6, 1) + '조 원'; if (a >= 100) return fmt(m / 100, 0) + '억 원'; return fmt(m) + '백만 원'; }
function val(b, c, si, yi) { const r = b && b[c]; return r && r[si] ? r[si][yi] : null; }
function lastIdx(b, n, si) { for (let i = n - 1; i >= 0; i--) if (val(b, '0', si, i) != null) return i; return n - 1; }
function cagr(arr, ys) { // 빈칸(비공개)은 건너뛰고 첫 값·끝 값으로
  let i0 = -1, i1 = -1; arr.forEach((x, i) => { if (x != null) { if (i0 < 0) i0 = i; i1 = i; } });
  if (i0 < 0 || i1 <= i0) return null;
  const a = arr[i0], b = arr[i1], n = ys[i1] - ys[i0];
  if (!(a > 0) || b < 0 || !(n > 0)) return null;
  return b === 0 ? -100 : (Math.pow(b / a, 1 / n) - 1) * 100;
}
function total(R, ds) { // 경상북도 사업체조사는 총계가 'T' 또는 대분류 합
  const b = R[ds]; if (!b) return null;
  if (b['0']) return b;
  if (b.T) { const c = Object.assign({}, b); c['0'] = b.T; delete c.T; return c; }
  return b;
}
function expect(id, dsOn) { // dsOn: 화면에서 고른 자료(앞 지역에서 고른 자료가 이어짐)
  const R = file(id), N = file('00'), out = {};
  if (!R) return out;
  const main = R.est ? 'est' : R.moel ? 'moel' : null;
  if (main) {
    const b = R[main], ys = R.years[main], e = ys.length - 1, yi = lastIdx(b, ys.length, 1);
    const emp = val(b, '0', 1, yi), est = val(b, '0', 0, yi), i0 = Math.max(0, e - 5);
    const g = cagr(b['0'][1].slice(i0, yi + 1), ys.slice(i0, yi + 1));
    out['종사자수'] = [fmt(emp) + '명', ys[yi] + '년', g != null ? '연평균 ' + signed(g, 1) + '%' : null];
    out['사업체수'] = [fmt(est) + '개', ys[yi] + '년'];
    const c = val(b, 'C', 1, yi);
    if (c != null && emp) {
      const nb = N[main], a = c / emp, nt = val(nb, '0', 1, yi), nc = val(nb, 'C', 1, yi);
      const l = id === '00' || !nt || !nc ? null : a / (nc / nt);
      out['제조업 비중'] = [fmt(a * 100, 1) + '%', l != null ? '입지계수 ' + fmt(l, 2) : null];
    }
  }
  if (R.mmc) {
    const m = R.mmc, my = R.years.mmc, mi = lastIdx(m, my.length, 2), ship = val(m, 'C', 2, mi), ns = val(N.mmc, 'C', 2, mi);
    if (ship != null) out['제조업 출하액'] = [money(ship).replace(/ 원$/, '') + '원', my[mi] + '년', id !== '00' && ns ? '전국의 ' + fmt(ship / ns * 100, 1) + '%' : null];
  }
  if (R.trade) {
    const ty = IDX.years.trade, ti = ty.length - 1; let ex = 0, nex = 0;
    Object.keys(R.trade.hs).forEach((h) => { ex += R.trade.hs[h][0][ti]; });
    Object.keys(N.trade.hs).forEach((h) => { nex += N.trade.hs[h][0][ti]; });
    out['수출액'] = [fmt(ex / 1e5, 0) + '억 달러', ty[ti] + '년', id !== '00' ? '전국의 ' + fmt(ex / nex * 100, 1) + '%' : null];
  }
  if (R.nps && R.nps.length) out['국민연금 가입자'] = [fmt(R.nps.reduce((t, x) => t + x.emp, 0)) + '명'];
  if (R.factory) out['등록공장'] = [fmt(R.factory.n) + '곳', '산업단지 안 ' + fmt(R.factory.in_complex / R.factory.n * 100, 0) + '%'];
  // 분석지표 요약: 화면 처음 자료(지역 단계의 첫 자료)·종사자·대분류, 기준 지역(전국, 경북 사업체조사는 경북)
  const lv = (IDX.regions.find((r) => r.id === id) || {}).level;
  const ORDER = [['est', 'mmc', 'moel'], ['est', 'mmc', 'moel', 'gbs'], ['moel', 'mmc', 'gbs']];
  const ds = dsOn && R[dsOn] && (ORDER[lv] || []).indexOf(dsOn) >= 0 ? dsOn : (ORDER[lv] || []).find((k) => R[k]);
  if (ds && id !== (ds === 'gbs' ? '37' : '00')) {
    const b = total(R, ds), rb = total(file(ds === 'gbs' ? '37' : '00'), ds), ys = R.years[ds], e = ys.length - 1, yi = lastIdx(b, ys.length, 1);
    const kids = Object.keys(b).filter((k) => k.length === 1 && k !== '0' && k !== 'T' && b[k] && b[k][1]);
    const have = kids.filter((k) => { const x = val(b, k, 1, yi); return x != null && x > 0; });
    const sum = have.reduce((t, k) => t + val(b, k, 1, yi), 0), nsum = have.reduce((t, k) => t + (val(rb, k, 1, yi) || 0), 0);
    let hhi = 0, ent = 0, kru = 0, spec = 0, refH = 0;
    const at = val(b, '0', 1, yi), nt = val(rb, '0', 1, yi);
    have.forEach((k) => {
      const p = val(b, k, 1, yi) / sum, q = (val(rb, k, 1, yi) || 0) / (nsum || 1);
      hhi += p * p; if (p > 0) ent -= p * Math.log(p); kru += Math.abs(p - q); refH += q * q;
      const a = val(b, k, 1, yi), n = val(rb, k, 1, yi), l = a == null || !at || !n || !nt ? null : (a / at) / (n / nt);
      if (l != null && l >= 1.25 && p >= 0.01) spec++;
    });
    out['특화 업종'] = [fmt(spec) + '개'];
    out['특화지수'] = [fmt(kru, 2)];
    out['다양성'] = [have.length > 1 ? fmt(ent / Math.log(have.length), 2) : '–'];
    out['집중도(HHI)'] = [fmt(hhi * 10000), fmt(refH * 10000) + ' · 대분류 ' + have.length + '개'];
  }
  return out;
}
(async () => {
  let regs = IDX.regions.filter((r) => file(r.id));
  if (LIMIT) regs = regs.slice(0, LIMIT);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '#analysis/00', { waitUntil: 'load' }); await p.waitForTimeout(2500);
  const rows = []; let ok = 0, bad = 0;
  for (const r of regs) {
    await p.evaluate((h) => { location.hash = h; }, 'analysis/' + r.id);
    try { await p.waitForFunction((nm) => { const t = document.querySelector('#analysis:not([hidden]) .rx-title h3'); return t && t.textContent.indexOf(nm) >= 0 && document.querySelector('#analysis .rx-stats .stat'); }, r.name, { timeout: 15000 }); } catch (e) { rows.push({ id: r.id, name: r.name, err: 'timeout' }); bad++; continue; }
    await p.waitForTimeout(250);
    const dom = await p.evaluate(() => { const o = {}; document.querySelectorAll('#analysis .stats > .stat').forEach((s) => { const l = (s.querySelector('.l') || {}).textContent; if (l && !(l in o)) o[l.trim()] = [((s.querySelector('.v') || {}).textContent || '').replace(/\s+/g, ''), ((s.querySelector('.d') || {}).textContent || '').replace(/\s+/g, ' ').trim()]; }); return o; });
    const dsName = await p.evaluate(() => { const b = document.querySelector('#analysis .rx-seg[aria-label="자료 고르기"] button[aria-pressed="true"]'); return b ? b.textContent.trim() : ''; });
    const DSN = { '전국사업체조사': 'est', '광업·제조업조사': 'mmc', '사업체노동실태현황': 'moel', '경상북도 사업체조사': 'gbs' };
    const ex = expect(r.id, DSN[dsName] || '');
    Object.keys(ex).forEach((k) => {
      const e = ex[k], d = dom[k];
      if (!d) { rows.push({ id: r.id, name: r.name, k, want: e, got: null, ok: false }); bad++; return; }
      const vOk = d[0] === e[0].replace(/\s+/g, ''), dOk = (k === '등록공장' && d[1] === '') || e.slice(1).filter(Boolean).every((part) => d[1].indexOf(part) >= 0); // 등록공장: 위쪽 칸이 여섯 개를 넘으면 등록공장 카드의 칸(설명 없음)만 대조
      const okk = vOk && dOk; if (okk) ok++; else bad++;
      rows.push({ id: r.id, name: r.name, k, want: e, got: d, ok: okk });
    });
  }
  await b.close();
  const out = { checked_at: new Date().toISOString(), regions: regs.length, cells: ok + bad, ok, bad, errors: errs.slice(0, 20), fails: rows.filter((x) => !x.ok), rows };
  fs.mkdirSync(path.join(__dirname, 'sim_out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'sim_out', 'tile_check.json'), JSON.stringify(out, null, 1));
  console.log('regions', regs.length, 'cells', ok + bad, 'ok', ok, 'bad', bad, 'errors', errs.length);
  out.fails.slice(0, 15).forEach((x) => console.log(' FAIL', x.id, x.name, x.k, JSON.stringify(x.want), JSON.stringify(x.got), x.err || ''));
})();
