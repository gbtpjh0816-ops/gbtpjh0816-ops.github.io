// 보고서 내용 검토용 표본 시뮬레이션(sim.js의 표본판): 17개 시도·5극3특 권역·주요 시군구 × 33개 업종 × 4개 기간
const { chromium } = require('playwright'); const fs = require('fs');
const D = __dirname + '/sim_out/'; require('fs').mkdirSync(D, { recursive: true });
const SRC = require('path').resolve(__dirname, '../../assets/explore.js');
const CODES = JSON.parse(fs.readFileSync(D + 'codes.json'));
const PERIODS = [{}, { span: 3 }, { y0: 2017 }, { y0: 2023, y1: 2024 }];
const SGG = ['37050', '37010', '37060', '37020', '37100', '37030', '37080', '37310', '22070', '22020', '22520', '26010', '38110', '38030', '44200', '43110', '31110', '31190', '11240', '47190', '46130', '45110', '33020', '34010'];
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
  const ids = await p.evaluate((SGG) => window.__IP.IDX().regions.filter(r => r.level <= 1 || r.group || SGG.some(k => r.id === k || r.id.indexOf(k) === 0)).map(r => r.id), SGG);
  console.log('regions', ids.length, 'codes', CODES.length, 'periods', PERIODS.length);
  const out = fs.createWriteStream(D + 'runs2.jsonl'); let n = 0, t0 = Date.now();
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
