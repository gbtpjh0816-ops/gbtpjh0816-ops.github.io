// 스마트 분석 검색어 해석 전수 시험: 모든 지역 이름(정식·짧은·접미사 뺀 이름) × 업종 표현 × 기간 표현을 사이트의 해석 함수 그대로 넣어 본다
const { chromium } = require('playwright'); const fs = require('fs');
const D = __dirname + '/sim_out/'; fs.mkdirSync(D, { recursive: true });
const SRC = require('path').resolve(__dirname, '../../assets/explore.js');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/assets/explore.js*', async route => {
    let s = fs.readFileSync(SRC, 'utf8');
    const k = s.lastIndexOf('})();');
    s = s.slice(0, k) + '  window.__Q = { findRegions: findRegions, ipInds: ipInds, ipYears: ipYears, fullName: fullName, IDX: function () { return IDX; }, KSIC: function () { return KSIC; }, norm: norm };\n' + s.slice(k);
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: s });
  });
  await p.goto('http://localhost:8765/#analysis/37'); await p.waitForTimeout(3500);
  const res = await p.evaluate(() => {
    const Q = window.__Q, IDX = Q.IDX(), KS = Q.KSIC();
    const INDS = [['반도체', 'C261'], ['자동차부품', 'C303'], ['자동차 부품', 'C303'], ['제조업', 'C'], ['전체 산업', '0'], ['식품', 'C10'], ['1차금속', 'C24'], ['철강', 'C24'], ['의료기기', 'C271'],
      ['소프트웨어', 'J582'], ['이차전지', 'C282'], ['배터리', 'C282'], ['조선', 'C311'], ['로봇', 'C2928'], ['화학', 'C20'], ['건설', 'F'], ['도소매', 'G'], ['숙박 음식점', 'I'], ['보건 사회복지', 'Q']];
    const YRS = [['', {}], [' 2020~2024', { y0: 2020, y1: 2024 }], [' 2021-2023년', { y0: 2021, y1: 2023 }], [' 최근 3년', { span: 3 }], [' 2022년', { y1: 2022 }], [' 2019년부터 2024년', { y0: 2019, y1: 2024 }]];
    const all = IDX.regions, dupNames = {};
    all.forEach(r => { if (r.level === 2) dupNames[r.name] = (dupNames[r.name] || 0) + 1; });
    const out = { n: 0, fail: {}, ex: {} };
    function bad(k, q, got, want) { out.fail[k] = (out.fail[k] || 0) + 1; (out.ex[k] = out.ex[k] || []); if (out.ex[k].length < 25) out.ex[k].push([q, got, want]); }
    function nameForms(r) {
      const f = [['name', r.name]];
      if (r.short && r.short !== r.name) f.push(['short', r.short]);
      if (r.level === 2) f.push(['full', Q.fullName(r)]);
      const base = r.name.replace(/(특별자치시|특별자치도|특별시|광역시|도|시|군|구)$/, '');
      if (base.length >= 2 && base !== r.name && base !== r.short) f.push(['base', base]);
      return f;
    }
    all.forEach(r => {
      nameForms(r).forEach(([kind, nm]) => {
        INDS.forEach(([iw, ic], ii) => {
          YRS.forEach(([yw, yq], yi) => {
            if (ii % 3 !== yi % 3 && !(ii < 4)) return; // 조합 수를 줄이되 업종·기간은 모두 한 번 이상
            const q = nm + ' ' + iw + yw; out.n++;
            const regs = Q.findRegions(q), inds = Q.ipInds(q, regs), y = Q.ipYears(q);
            // 지역: 이름이 겹치는 시군구(중구 등)를 시도 없이 적으면 고르지 않는 것이 맞다
            const amb = r.level === 2 && dupNames[r.name] > 1 && kind !== 'full';
            const sidoWord = r.level === 2 && kind === 'base' && all.some(x => x.level !== 2 && (x.short === nm || x.name === nm));
            if (sidoWord) { const sd = all.filter(x => x.level !== 2 && (x.short === nm || x.name === nm)).map(x => x.id); if (regs.map(x => x.id).join() !== sd.join()) bad('sido_word', q, regs.map(x => x.id), sd); return; }
            const ids = regs.map(x => x.id);
            if (amb) { if (ids.indexOf(r.id) >= 0 && ids.length === 1) {} else if (ids.indexOf(r.id) >= 0) bad('ambiguous_kept', q, ids, r.id); }
            else if (ids[0] !== r.id && !(ids.length === 1 && ids[0] === r.id)) {
              if (ids.indexOf(r.id) < 0) bad('region_missing_' + kind, q, ids, r.id); else bad('region_extra_' + kind, q, ids, r.id);
            } else if (ids.length > 1) bad('region_extra_' + kind, q, ids, r.id);
            if (inds[0] !== ic) bad('industry', q, inds.slice(0, 3), ic);
            if (JSON.stringify(y) !== JSON.stringify(yq)) bad('years', q, y, yq);
          });
        });
      });
    });
    // 손으로 적은 사례(여러 지역, 띄어쓰기 없음, 시도를 앞에 붙인 시군구, 겹치는 이름)
    const id = (sd, nm) => (all.find(x => x.parent === sd && x.name === nm) || {}).id;
    const CASES = [['구미 창원 평택 제조업', [id('37', '구미시'), id('38', '창원시'), id('31', '평택시')], 'C'], ['경북 구미 반도체', [id('37', '구미시')], 'C261'], ['경상북도 구미시 반도체', [id('37', '구미시')], 'C261'],
      ['구미반도체', [id('37', '구미시')], 'C261'], ['포항1차금속 2020~2024', [id('37', '포항시')], 'C24'], ['대구 중구 제조업', [id('22', '중구')], 'C'], ['중구 제조업', [], 'C'],
      ['구미 경북 제조업', [id('37', '구미시'), '37'], 'C'], ['대경권 전체 산업', ['daegyeong'], '0'], ['광주시 제조업', [id('31', '광주시')], 'C'], ['광주 제조업', ['24'], 'C'],
      ['제주시 숙박 음식점', [id('39', '제주시')], 'I'], ['세종 제조업', ['29'], 'C'], ['경남 고성 조선', [id('38', '고성군')], 'C311'], ['고성 조선', [], 'C311'], ['강원 고성 숙박 음식점', [id('32', '고성군')], 'I'],
      ['부산진구 도소매', [id('21', '부산진구')], 'G'], ['부산 진구 도소매', [id('21', '부산진구')], 'G'], ['종로구 로봇', [id('11', '종로구')], 'C2928'], ['광진 도소매', [id('11', '광진구')], 'G'], ['도봉 화학', [id('11', '도봉구')], 'C20'],
      ['대구 로봇', ['22'], 'C2928'], ['경북 대구 자동차부품', ['37', '22'], 'C303'], ['서울 부산 반도체 2022년', ['11', '21'], 'C261'], ['군위 식품', [id('22', '군위군')], 'C10'], ['인천 동구 제조업', [id('23', '동구')], 'C']];
    out.cases = CASES.length;
    CASES.forEach(([q, want, ic]) => {
      const regs = Q.findRegions(q), ids = regs.map(x => x.id), inds = Q.ipInds(q, regs);
      if (JSON.stringify(ids) !== JSON.stringify(want)) bad('case_region', q, ids, want);
      if (inds[0] !== ic) bad('case_industry', q, inds.slice(0, 3), ic);
    });
    return out;
  });
  fs.writeFileSync(D + 'qsim.json', JSON.stringify(res, null, 1));
  console.log('queries', res.n, 'cases', res.cases, 'fail', JSON.stringify(res.fail));
  Object.keys(res.ex).forEach(k => console.log(k, JSON.stringify(res.ex[k].slice(0, 6))));
  console.log('errors', errs);
  await b.close();
})();
