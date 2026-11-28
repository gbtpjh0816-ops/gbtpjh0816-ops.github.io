// 스마트 분석 해석 문장 대량 생성: explore.js 안의 ipCalc·ipWrite를 그대로 불러 쓴다(시험용으로만 밖에 꺼냄)
const { chromium } = require('playwright'); const fs = require('fs');
const D = __dirname + '/sim_out/'; require('fs').mkdirSync(D, { recursive: true });
const SRC = require('path').resolve(__dirname, '../../assets/explore.js');
const CODES = JSON.parse(fs.readFileSync(D + 'codes.json'));
const PERIODS = [{}, { y0: 2020 }, { y1: 2022 }, { y0: 2021, y1: 2023 }, { y0: 2017 }, { span: 3 }, { y0: 2024, y1: 2020 }, { y0: 2010, y1: 2015 }, { y0: 2026, y1: 2026 }, { y0: 2020, y1: 2021 }, { y0: 2023, y1: 2023 }];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/assets/explore.js*', async route => {
    let s = fs.readFileSync(SRC, 'utf8');
    const k = s.lastIndexOf('})();');
    s = s.slice(0, k) + '  window.__IP = { ipCalc: ipCalc, ipWrite: ipWrite, region: region, BY: function () { return BY; }, IDX: function () { return IDX; } };\n' + s.slice(k);
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: s });
  });
  await p.goto('http://localhost:8765/#analysis/37'); await p.waitForTimeout(3500);
  const ids = await p.evaluate(() => window.__IP.IDX().regions.map(r => r.id));
  console.log('regions', ids.length, 'codes', CODES.length, 'periods', PERIODS.length);
  const out = fs.createWriteStream(D + 'runs.jsonl'); let n = 0, t0 = Date.now();
  for (const id of ids) {
    const rows = await p.evaluate(async ({ id, CODES, PERIODS }) => {
      const IP = window.__IP, r = IP.BY()[id]; await IP.region(id);
      const res = [];
      for (const code of CODES) for (const yq of PERIODS) {
        let o = null, w = null, err = null;
        try { o = await IP.ipCalc(r, code, Object.assign({}, yq)); if (o && !o.fail) w = IP.ipWrite(o, null); } catch (e) { err = String(e && e.stack || e); }
        const oo = o ? Object.assign({}, o) : null;
        if (oo) { delete oo.r; delete oo.ys; oo.rid = id; oo.peers = o.peers ? o.peers.length : null; if (oo.dist) oo.dist = { ds: oo.dist.ds, node: oo.dist.node, Y: oo.dist.Y, n: oo.dist.rows.length, sum: oo.dist.sum, top: oo.dist.rows.slice(0, 3).map(function (x) { return [x[0], x[1]]; }) }; }
        res.push({ id, code, yq, o: oo, title: w && w.title, secs: w && w.secs.map(s => ({ h: s.h, key: s.key, list: s.list })), ev: w && w.ev.slice(), warn: w && w.warn, src: w && w.src, err });
      }
      return res;
    }, { id, CODES, PERIODS });
    rows.forEach(x => out.write(JSON.stringify(x) + '\n')); n += rows.length;
    if (ids.indexOf(id) % 25 === 0) console.log(id, n, Math.round((Date.now() - t0) / 1000) + 's');
  }
  out.end(); console.log('done', n, 'errors', errs.slice(0, 5));
  await b.close();
})();
