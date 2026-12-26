// 묶음 업종('@') 값 전수 생성: 사이트의 grpSet·block(grpInject)을 그대로 불러 모든 지역·통계·보완 추정 켬/끔으로 묶음 값을 만든다 → gverify.py가 따로 계산해 대조
const { chromium } = require('playwright'); const fs = require('fs');
const D = __dirname + '/sim_out/';
const SRC = require('path').resolve(__dirname, '../../assets/explore.js');
const GROUPS = [
  ['첨단모빌리티', ['C30310', 'C30320', 'C30332', 'C28202', 'C26121']],
  ['전통 식품', ['C10301', 'C10833', 'C11111', 'C10895']],
  ['반도체·디스플레이', ['C261', 'C2621', 'C26291']],
  ['디지털 서비스', ['J582', 'J62010', 'M70113', 'M7012']],
  ['돌봄·의료', ['Q861', 'Q87', 'Q86201']]
];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/assets/explore.js*', async route => {
    let s = fs.readFileSync(SRC, 'utf8'); const k = s.lastIndexOf('})();');
    s = s.slice(0, k) + '  window.__G = { grpSet: grpSet, block: block, region: region, IDX: function () { return IDX; }, BY: function () { return BY; }, GRP: function () { return GRP; } };\n' + s.slice(k);
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: s });
  });
  await p.goto('http://localhost:8765/#analysis/37'); await p.waitForTimeout(3500);
  const out = await p.evaluate(async (GROUPS) => {
    const G = window.__G, IDX = G.IDX(), BY = G.BY(), res = [];
    const ids = IDX.regions.map(r => r.id);
    for (const id of ids) { try { await G.region(id); } catch (e) { } }
    for (const [name, codes] of GROUPS) for (const est of [true, false]) {
      G.grpSet(codes, name, est);
      const gc = G.GRP().codes.slice();
      for (const id of ids) for (const ds of ['est', 'mmc', 'moel', 'gbs']) {
        const bl = G.block(id, ds); if (!bl) continue;
        res.push({ g: name, codes: gc, est, id, ds, v: bl['@'] || null, nest: (bl.__gest || []).map(x => (x || []).length) });
      }
    }
    return res;
  }, GROUPS);
  fs.writeFileSync(D + 'gsim.json', JSON.stringify(out));
  console.log('blocks', out.length, 'with value', out.filter(x => x.v).length, 'errors', errs.slice(0, 3));
  await b.close();
})();
