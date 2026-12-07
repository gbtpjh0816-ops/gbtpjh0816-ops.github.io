/* 지역 한 장 전수 대조(전국·5극3특 권역·17개 시도·228개 시군구 × 5칸)
   ① 화면 코드(assets/explore.js)를 쓰지 않고 원자료 파일을 직접 읽어 칸 값을 다시 계산한 값 = 한 장에 그려진 값
   ② 한 장의 칸을 누르면 열리는 상세 화면(부동산 실거래·인구·지역소멸·산학연 벤처기업)에 나온 값 = 한 장 값(시군구 전부)
   ③ 생활 인프라는 상세 화면이 지도라 분류별 점 파일(data/poi/<분류>/…)의 줄 수를 직접 세어 대조
   ④ 칸의 연결 주소가 같은 지역(실거래는 법정동 코드, 산학연은 시도)을 가리키는지
   실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 node tools/check/onepage_check.js [지역 수 제한]
   결과: tools/check/sim_out/onepage_check.json (칸마다 기대값·화면값·일치 여부), 틀린 칸이 있으면 종료 코드 1 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const J = (p) => { const f = path.join(ROOT, p); if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')); if (fs.existsSync(f + '.gz')) return JSON.parse(zlib.gunzipSync(fs.readFileSync(f + '.gz')).toString('utf8')); return null; };
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const LIMIT = +(process.argv[2] || 0);
const IDX = J('data/region/index.json'), MAP = J('data/region/sggmap.json'), FAC = J('data/market/fac.json'), RT = J('data/rtms/summary.json'), POP = J('data/pop/pop.json'), SH = J('data/sanhak/sanhak.json'), POI = J('data/poi/index.json');
const BY = {}; IDX.regions.forEach((r) => { BY[r.id] = r; });
const file = (id) => J('data/region/r/' + id + '.json');
const nz = (s) => String(s || '').replace(/\s+/g, '');
const fmt = (n, d) => Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
const num = (t) => { const m = String(t).replace(/,/g, '').match(/[−-]?\d+(\.\d+)?/); return m ? +m[0].replace('−', '-') : null; };

// 지역 코드 대응을 이름으로 따로 다시 만들어(대응표 파일과 독립) 대응표 자체도 점검
function mapCheck() {
  const L = J('data/rtms/sgg_codes.json'), out = [];
  const SD = { 11: ['11'], 21: ['26'], 22: ['27'], 23: ['28'], 24: ['12'], 25: ['30'], 26: ['31'], 31: ['41'], 32: ['51'], 33: ['43'], 34: ['44'], 35: ['52'], 36: ['12'], 37: ['47'], 38: ['48'], 39: ['50'] };
  IDX.regions.filter((r) => r.level === 2).forEach((r) => {
    const m = MAP.k[r.id]; if (!m) { out.push([r.id, '대응표에 없음']); return; }
    const want = Object.keys(L.sgg).filter((c) => L.sgg[c].leaf && SD[r.parent].includes(L.sgg[c].sido) && (nz(L.sgg[c].name) === nz(r.name) || (r.name.endsWith('시') && nz(L.sgg[c].name).startsWith(nz(r.name)) && nz(L.sgg[c].name).endsWith('구')))).sort();
    if (m.rel === 'part' || r.id === '23080' || r.id === '22520') { // 개편 규칙: 옛 코드 표(old)로 확인
      const olds = Object.keys(L.old || {}).filter((c) => (L.old[c].name || '').replace(/\(.*\)/, '').trim() === BY[r.parent].name + ' ' + r.name);
      const to = [...new Set(olds.flatMap((c) => L.old[c].to || []))].sort();
      if (r.id === '22520') { if (m.l.join() !== '27720') out.push([r.id, '군위군 코드 ' + m.l.join()]); return; }
      if (to.join() !== m.l.slice().sort().join()) out.push([r.id, '개편 대응 ' + m.l.join() + ' / 옛 코드 표 ' + to.join()]);
      return;
    }
    if (want.join() !== m.l.slice().sort().join()) out.push([r.id, '이름 대응 ' + m.l.join() + ' / 다시 만든 값 ' + want.join()]);
  });
  const used = {}; Object.values(MAP.k).forEach((v) => v.l.forEach((c) => { used[c] = (used[c] || 0) + 1; })); (MAP.sd['29'].l || []).forEach((c) => { used[c] = (used[c] || 0) + 1; });
  Object.keys(L.sgg).filter((c) => L.sgg[c].leaf).forEach((c) => { if (!used[c]) out.push([c, '법정동 미연결']); else if (used[c] > 1 && c !== '28125') out.push([c, '법정동 ' + used[c] + '곳에 연결']); });
  return out;
}

function lawd(r) { if (r.level === 2) return MAP.k[r.id]; if (r.id === '29') return { l: MAP.sd['29'].l, rel: '1' }; return null; }
function inReg(r, kc) {
  if (!kc) return false; if (r.level === 0) return true;
  const sd = kc.length === 2 ? kc : (MAP.k[kc] || {}).sd;
  if (r.level === 2) return kc === r.id; if (r.members) return r.members.includes(sd); return sd === r.id;
}
const poiN = {};
function poiCount(cat, code) { // 분류별 점 파일을 직접 세기
  const c = POI.cats[cat];
  if (c.files === 'all') { if (!poiN[cat]) { const d = J('data/poi/' + cat + '/all.json'); const i = d.cols.indexOf('sgg'); poiN[cat] = {}; d.rows.forEach((x) => { poiN[cat][x[i]] = (poiN[cat][x[i]] || 0) + 1; }); } return poiN[cat][code] || 0; }
  const d = J('data/poi/' + cat + '/' + code + '.json'); return d ? d.rows.length : 0;
}
const LIFE = ['hosp', 'pharm', 'school', 'park', 'rail', 'subway'];

function expect(r) {
  const R = file(r.id) || {}, e = {};
  // 상장사 본사·공장
  const hq = r.level === 0 ? Object.values(R.listed_by_sido || {}).reduce((a, b) => a + b, 0) : (R.listed || []).length;
  let n = 0; const co = {}; FAC.f.forEach((x) => { if (inReg(r, MAP.nm[nz(x[3]) + '|' + nz(x[4])])) { n++; co[x[0]] = 1; } });
  e.firm = { hq, fac: n, firms: Object.keys(co).length };
  // 실거래
  const m = lawd(r), T = RT.cmp.apt;
  e.apt = m ? { rows: m.l.map((c) => [c, T.rows[c] ? T.rows[c].l : null, T.rows[c] ? T.rows[c].q : null]), rel: m.rel } : null;
  // 인구
  const p = POP.r[r.id]; e.pop = p ? { pop: p.pop[p.pop.length - 1], g5: p.g5, idx: p.idx, grade: p.grade } : null;
  // 산학연
  const V = SH.venture, I = SH.innobiz;
  if (r.level === 2) { const x = V.sgg.find((y) => y[0] === r.id); e.inno = { venture: x ? x[3] : 0 }; }
  else { const ks = r.level === 0 ? Object.keys(V.by) : (r.members || [r.id]).map((c) => BY[c].short); e.inno = { venture: ks.reduce((a, k) => a + ((V.by[k] || {}).n || 0), 0), innobiz: ks.reduce((a, k) => a + ((I.by[k] || {}).n || 0), 0) }; }
  // 생활 인프라(분류별 점 파일 직접 세기)
  e.life = m ? { sum: Object.fromEntries(LIFE.map((k) => [k, m.l.reduce((a, c) => a + poiCount(k, c), 0)])) } : null;
  return e;
}

(async () => {
  const mapErr = mapCheck();
  const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('gbs.siteNotice', '1'); } catch (e) { /* 무시 */ } });
  const errs = []; let pg = null, used = 0;
  async function fresh() { // 한 화면에서 오래 돌면 메모리가 쌓여 12곳마다 새로 연다
    if (pg) await pg.close().catch(() => null);
    pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(String(e)));
    await pg.goto(BASE + 'index.html#analysis/00'); await pg.waitForTimeout(2500); used = 0;
  }
  await fresh();
  let ids = IDX.regions.map((r) => r.id); if (LIMIT) ids = ids.slice(0, LIMIT); if (process.env.IDS) ids = process.env.IDS.split(',');
  const res = [], bad = []; let cells = 0, dest = 0, slow = 0;
  const ok = (id, k, what, want, got) => { cells++; const same = want === got || (typeof want === 'number' && typeof got === 'number' && Math.abs(want - got) < 1e-9); const o = { id, k, what, want, got, ok: same }; res.push(o); if (!same) bad.push(o); };
  for (const id of ids) {
    const r = BY[id];
    if (++used > 12 || pg.isClosed()) await fresh();
    try {
    const ready = (h) => location.hash === '#analysis/' + h && document.querySelector('#rx-one[data-rid="' + h + '"]') && document.querySelectorAll('#rx-one .ro-c').length === 5 && !document.querySelector('#rx-one .ro-wait') && document.querySelector('.rx-title h3');
    await pg.evaluate((h) => { location.hash = h; }, 'analysis/' + id);
    let got = await pg.waitForFunction(ready, id, { timeout: 15000 }).catch(() => null);
    if (!got) { // 느려서 못 그린 것과 실제 오류를 가르려고 새 페이지에서 한 번 더(앞 지역 화면을 읽지 않게)
      slow++; await fresh();
      await pg.evaluate((h) => { location.hash = h; }, 'analysis/' + id);
      got = await pg.waitForFunction(ready, id, { timeout: 40000 }).catch(() => null);
      if (!got) { ok(id, 'all', '화면이 40초 안에 그려지지 않음', true, false); continue; }
    }
    const C = await pg.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('#rx-one .ro-c')).map((c) => [c.dataset.k, { t: c.innerText, h: c.getAttribute('href'), v: c.dataset.v ? JSON.parse(c.dataset.v) : null }])));
    const E = expect(r);
    if (!C.firm) { ok(id, 'all', '한 장 칸', 5, 0); continue; }
    ok(id, 'firm', '본사 수', E.firm.hq, C.firm.v && C.firm.v.hq); ok(id, 'firm', '공장 수', E.firm.fac, C.firm.v && C.firm.v.fac); ok(id, 'firm', '공장 회사 수', E.firm.firms, C.firm.v && C.firm.v.firms);
    ok(id, 'firm', '화면 글자', true, C.firm.t.includes(fmt(E.firm.hq) + '곳') && C.firm.t.includes('공장 ' + fmt(E.firm.fac) + '곳'));
    if (E.apt) {
      ok(id, 'apt', '법정동 행', JSON.stringify(E.apt.rows), JSON.stringify(C.apt.v && C.apt.v.rows));
      const rows = E.apt.rows.filter((x) => x[1]);
      if (E.apt.rel === '1' && rows[0]) { ok(id, 'apt', '거래 건수 글자', true, C.apt.t.includes(fmt(rows[0][1][0]) + '건')); ok(id, 'apt', '㎡당 중위 글자', true, C.apt.t.includes('㎡당 중위 ' + fmt(rows[0][1][2], 0) + '만 원')); }
      if (E.apt.rel === 'sum') ok(id, 'apt', '구 합계 글자', true, C.apt.t.includes(fmt(rows.reduce((a, x) => a + x[1][0], 0)) + '건'));
      ok(id, 'apt', '연결 주소', '#realty/apt/s=' + E.apt.rows[0][0], C.apt.h);
      // 상세 화면(부동산 실거래)에서 법정동마다 같은 값인지
      for (const x of rows) {
        await pg.evaluate((h) => { location.hash = h; }, 'realty/apt/s=' + x[0]);
        const t = await pg.waitForFunction((c) => { const h = document.querySelector('.rt-hero'); return h && h.innerText.includes('최근 12개월') && document.querySelector('#realty select') && Array.from(document.querySelectorAll('#realty select')).some((s) => s.value === c) && h.innerText; }, x[0], { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => '');
        dest++;
        ok(id, 'apt→실거래', x[0] + ' 거래 건수', fmt(x[1][0]) + '건', (t.replace(/\u00a0/g, ' ').match(/최근 12개월\([^)]*\) 거래는 ([\d,]+건)/) || [])[1] || null);
        ok(id, 'apt→실거래', x[0] + ' ㎡당 중위', fmt(x[1][2], 0) + '만 원', (t.replace(/\u00a0/g, ' ').match(/같은 기간 ㎡당 중위 가격은 ([\d,]+만 원)/) || [])[1] || null);
      }
    } else ok(id, 'apt', '시군구 아닌 곳 ※', true, C.apt.t.includes('※'));
    if (E.pop) {
      ok(id, 'pop', '인구', E.pop.pop, C.pop.v && C.pop.v.pop); ok(id, 'pop', '연결 주소', '#analysis/pop/' + id, C.pop.h);
      if (r.level === 2) { // 인구 화면의 상세는 시군구만(시도·전국 값은 같은 파일 값으로 위에서 대조)
      const full = BY[r.parent].name + ' ' + r.name;
      await pg.evaluate((h) => { location.hash = h; }, 'analysis/pop/' + id);
      const t = await pg.waitForFunction((f) => { const d = document.querySelector('#pp-detail'); return d && d.querySelector('h4') && d.querySelector('h4').innerText.indexOf(f + ' ') === 0 && d.querySelector('.pp-kpis').innerText; }, full, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => '');
      dest++;
      ok(id, 'pop→인구', '인구', fmt(E.pop.pop) + '명', (t.match(/([\d,]+명)/) || [])[1] || null);
      ok(id, 'pop→인구', '5년 증감', true, t.includes('5년 ' + (E.pop.g5 == null ? '–' : (Math.abs(E.pop.g5) < 0.05 ? '0.0' : (E.pop.g5 > 0 ? '+' : '−') + fmt(Math.abs(E.pop.g5), 1))) + '%') && C.pop.t.includes('5년 ' + (Math.abs(E.pop.g5) < 0.05 ? '0.0' : (E.pop.g5 > 0 ? '+' : '−') + fmt(Math.abs(E.pop.g5), 1)) + '%'));
      }
    } else ok(id, 'pop', '인구 없는 곳 ※', true, C.pop.t.includes('※'));
    ok(id, 'inno', '벤처기업', E.inno.venture, C.inno.v && C.inno.v.venture);
    if (E.inno.innobiz != null) ok(id, 'inno', '혁신형 중소기업', E.inno.innobiz, C.inno.v && C.inno.v.innobiz);
    if (r.level === 2) { // 상세 화면(산학연 벤처기업, 시도 r=)의 시군구 표·순위 그래프에 같은 값이 있는지
      ok(id, 'inno', '연결 주소', '#sanhak/venture/r=' + r.parent + '/g=reg', C.inno.h);
      await pg.evaluate((h) => { location.hash = h; }, 'sanhak/venture/r=' + r.parent + '/g=reg');
      const csv = await pg.waitForFunction(() => location.hash.indexOf('#sanhak/venture') === 0 && document.querySelector('#sanhak-root') && document.querySelector('#sanhak-root').innerText.includes('시군구 벤처기업 순위') && document.querySelector('#sanhak-root').innerText, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => '');
      dest++;
      if (E.inno.venture) { const nm = BY[r.parent].short === '세종' ? '세종' : BY[r.parent].short + ' ' + r.name; const re = new RegExp(nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+' + fmt(E.inno.venture) + '곳'); ok(id, 'inno→산학연', nm + ' 표 값', true, re.test(csv)); }
    }
    if (E.life) {
      ok(id, 'life', '분류별 점 수(병·의원·약국·학교·공원·철도·도시철도)', JSON.stringify(E.life.sum), JSON.stringify(C.life.v && C.life.v.sum));
      ok(id, 'life', '연결 주소', 'land/#apt/' + lawd(r).l[0], C.life.h);
    } else ok(id, 'life', '시군구 아닌 곳 ※', true, C.life.t.includes('※'));
    } catch (e) { ok(id, 'all', '대조 중 오류', '없음', String(e).slice(0, 120)); await fresh(); }
    process.stdout.write(id + '(' + bad.length + ') ');
  }
  await br.close();
  const out = { built: new Date().toISOString(), regions: ids.length, cells, dest, bad: bad.length, mapErr, pageErr: errs.slice(0, 20), res };
  fs.mkdirSync(path.join(__dirname, 'sim_out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'sim_out', process.env.IDS ? 'onepage_check_part.json' : 'onepage_check.json'), JSON.stringify(out, null, 1));
  console.log('\n지역 한 장 대조: 지역 ' + ids.length + '곳 · 칸 ' + cells + '개(상세 화면 ' + dest + '번 열어 대조) · 틀림 ' + bad.length + ' · 대응표 점검 문제 ' + mapErr.length + ' · 화면 오류 ' + errs.length + ' · 느려서 다시 연 지역 ' + slow);
  bad.slice(0, 30).forEach((b) => console.log('  ✗', b.id, b.k, b.what, '기대', JSON.stringify(b.want), '화면', JSON.stringify(b.got)));
  mapErr.slice(0, 20).forEach((x) => console.log('  대응표', x.join(' ')));
  process.exit(bad.length || mapErr.length || errs.length ? 1 : 0);
})();
