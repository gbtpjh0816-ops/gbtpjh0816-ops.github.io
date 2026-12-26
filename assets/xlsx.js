/* 정리된 엑셀 만들기 — 원자료 CSV(.gz)를 브라우저에서 줄마다 읽어 「설명·표·한눈에(그래프)」가 든 .xlsx로 만든다.
   값은 원자료 그대로 옮기고(반올림·환산 없음) 모양만 바꾼다. 외부 라이브러리 없이 OOXML을 직접 쓰고, 압축은 브라우저의 CompressionStream을 쓴다.
   쓰는 곳: assets/site.js 자료 출처 카드의 「정리된 엑셀」 단추. Node(시험)에서도 같은 코드가 돈다(module.exports). */
(function (root) {
  'use strict';
  var PIVOT_CAP = 1500000;   // 표(시점이 옆으로)에 넣는 값 칸 수 상한: 넘으면 최근 시점부터 이만큼
  var LIST_CAP = 4000000;    // 목록 시트 칸 수 상한: 넘으면 목록은 빼고 요약만
  var FONT = '맑은 고딕', ACC = '1D5674', INK = '16202A', MUTED = '5B6770', LINE = 'C9D3DB', SOFT = 'E2EDF3';
  var TOT = /^(전국|계|합계|총계|총\s*계|전체|총합|총지수|0 총지수|평균|순계|전규모|전체 산업|전산업|광업 및 제조업|국내계|소계)$/;
  var TE = new TextEncoder();
  var NUMRE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;

  /* ───────── 작은 도구 ───────── */
  function esc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var COLS = [];
  function colL(i) { if (COLS[i]) return COLS[i]; var s = '', n = i + 1; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } COLS[i] = s; return s; }
  function tw(s) { s = String(s == null ? '' : s); var w = 0; for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 0x2E7F ? 1.85 : 1.05; return w; }
  function clean(s) { return String(s == null ? '' : s).replace(/＜br＞|<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim(); }
  function fmtN(n) { return Number(n).toLocaleString('ko-KR'); }
  function decOf(raw) { var i = raw.indexOf('.'); if (i < 0) return 0; var e = raw.search(/[eE]/); return (e < 0 ? raw.length : e) - i - 1; }
  function Grow(T) { this.T = T; this.a = new T(1 << 16); this.n = 0; }
  Grow.prototype.push = function (v) { if (this.n === this.a.length) { var b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; };

  /* ───────── 압축(zip): 항목마다 deflate-raw 스트림, 끝에 데이터 설명자(크기·CRC) ───────── */
  var CRC = (function () { var t = new Int32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
  function crc32(crc, u) { crc = ~crc; for (var i = 0, L = u.length; i < L; i++) crc = CRC[(crc ^ u[i]) & 255] ^ (crc >>> 8); return ~crc; }
  var DEFLATE = (function () { try { new CompressionStream('deflate-raw'); return true; } catch (e) { return false; } })();
  function Zip() {
    this.out = []; this.cd = []; this.off = 0;
    var d = new Date(); this.time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1); this.date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  }
  Zip.prototype.push = function (u) { this.out.push(u); this.off += u.length; };
  Zip.prototype.local = function (nm, flags, method, crc, cs, us) {
    var b = new Uint8Array(30 + nm.length), v = new DataView(b.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, flags, true); v.setUint16(8, method, true);
    v.setUint16(10, this.time, true); v.setUint16(12, this.date, true); v.setUint32(14, crc >>> 0, true); v.setUint32(18, cs, true); v.setUint32(22, us, true);
    v.setUint16(26, nm.length, true); b.set(nm, 30); return b;
  };
  async function* chunksOf(src) { if (typeof src === 'string') { yield src; return; } for await (var s of src) yield s; }
  Zip.prototype.add = async function (name, src) {
    var nm = TE.encode(name), start = this.off, crc = 0, us = 0, cs = 0, self = this, s, u;
    if (DEFLATE) {
      this.push(this.local(nm, 0x0808, 8, 0, 0, 0));
      var st = new CompressionStream('deflate-raw'), w = st.writable.getWriter(), rd = st.readable.getReader();
      var pump = (async function () { for (;;) { var r = await rd.read(); if (r.done) return; cs += r.value.length; self.push(r.value); } })();
      for await (s of chunksOf(src)) { u = typeof s === 'string' ? TE.encode(s) : s; if (!u.length) continue; crc = crc32(crc, u); us += u.length; await w.write(u); }
      await w.close(); await pump;
      var dd = new Uint8Array(16), dv = new DataView(dd.buffer);
      dv.setUint32(0, 0x08074b50, true); dv.setUint32(4, crc >>> 0, true); dv.setUint32(8, cs, true); dv.setUint32(12, us, true); this.push(dd);
      this.cd.push({ nm: nm, flags: 0x0808, method: 8, crc: crc, cs: cs, us: us, off: start });
    } else { // 압축 스트림이 없는 브라우저: 압축 없이(저장) 담는다
      var bufs = [];
      for await (s of chunksOf(src)) { u = typeof s === 'string' ? TE.encode(s) : s; crc = crc32(crc, u); us += u.length; bufs.push(u); }
      this.push(this.local(nm, 0x0800, 0, crc, us, us)); bufs.forEach(function (b) { self.push(b); });
      this.cd.push({ nm: nm, flags: 0x0800, method: 0, crc: crc, cs: us, us: us, off: start });
    }
  };
  Zip.prototype.blob = function () {
    var cd0 = this.off, self = this;
    this.cd.forEach(function (e) {
      var b = new Uint8Array(46 + e.nm.length), v = new DataView(b.buffer);
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, e.flags, true); v.setUint16(10, e.method, true);
      v.setUint16(12, self.time, true); v.setUint16(14, self.date, true); v.setUint32(16, e.crc >>> 0, true); v.setUint32(20, e.cs, true); v.setUint32(24, e.us, true);
      v.setUint16(28, e.nm.length, true); v.setUint32(42, e.off, true); b.set(e.nm, 46); self.push(b);
    });
    var end = new Uint8Array(22), v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, this.cd.length, true); v.setUint16(10, this.cd.length, true); v.setUint32(12, this.off - cd0, true); v.setUint32(16, cd0, true);
    this.push(end);
    return new Blob(this.out, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };

  /* ───────── CSV 읽기: 받은 조각마다 줄 묶음으로(따옴표 안 줄바꿈도 이어 붙임) ───────── */
  function csvSplit(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (q) { if (ch === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out;
  }
  async function* csvBatches(paths, fetchFn) {
    for (var pi = 0; pi < paths.length; pi++) {
      var path = paths[pi], res = await fetchFn(path);
      if (!res.ok) throw new Error('원자료를 받지 못했습니다(' + res.status + ')');
      var st = res.body;
      if (/\.gz$/.test(path)) st = st.pipeThrough(new DecompressionStream('gzip'));
      var rd = st.pipeThrough(new TextDecoderStream()).getReader(), carry = '', pend = null, first = true;
      for (;;) {
        var r = await rd.read(), chunk = r.done ? '' : r.value, batch = [];
        if (first && chunk) { if (chunk.charCodeAt(0) === 0xFEFF) chunk = chunk.slice(1); first = false; }
        var lines = (carry + chunk).split('\n');
        carry = r.done ? '' : lines.pop();
        for (var i = 0; i < lines.length; i++) {
          var ln = lines[i];
          if (pend !== null) { ln = pend + '\n' + ln; pend = null; }
          if (ln.indexOf('"') >= 0 && (ln.split('"').length - 1) % 2) { pend = ln; continue; }
          if (ln.charCodeAt(ln.length - 1) === 13) ln = ln.slice(0, -1);
          if (!ln) continue;
          batch.push(ln.indexOf('"') < 0 ? ln.split(',') : csvSplit(ln));
        }
        if (r.done && pend !== null) { batch.push(csvSplit(pend)); pend = null; }
        if (batch.length) yield { part: pi, rows: batch };
        if (r.done) break;
      }
    }
  }

  /* ───────── 서식(styles.xml) ───────── */
  // 숫자 서식: 천 단위 쉼표(소수 0~6자리) 7가지 + 쉼표 없는(연도·좌표) 7가지
  var NF = [], S = {};
  (function () {
    var xf = [
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',                                                                     // 0 기본
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>',                                                       // 1 제목
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>', // 2 흐린 글(줄바꿈)
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>', // 3 머리 가운데
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',   // 4 머리 왼쪽
      '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf>',     // 5 글(문자)
      '<xf numFmtId="49" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>', // 6 코드(흐림)
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>',            // 7 '-' 같은 글자 값
      '<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>',                                       // 8 단락 제목
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',      // 9 본문(줄바꿈)
      '<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',   // 10 항목 이름(굵게 흐림)
      '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',   // 11 링크
      '<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>', // 12 강조 줄(합계 등)
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'                                                         // 13 흐린 글(한 줄, 오른쪽으로 넘침)
    ];
    S = { base: 0, title: 1, muted: 2, hc: 3, hl: 4, text: 5, code: 6, sym: 7, sec: 8, body: 9, key: 10, link: 11, bold: 12, note: 13 };
    var fmts = [], id = 164;
    [true, false].forEach(function (comma) {
      for (var d = 0; d <= 6; d++) {
        var code = (comma ? '#,##0' : '0') + (d ? '.' + '000000'.slice(0, d) : '');
        fmts.push('<numFmt numFmtId="' + id + '" formatCode="' + code + '"/>');
        NF.push(xf.length); xf.push('<xf numFmtId="' + id + '" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'); id++;
      }
    });
    S.numFmts = fmts; S.xf = xf;
  })();
  function numStyle(dec, plain) { return NF[(plain ? 7 : 0) + Math.max(0, Math.min(6, dec))]; }
  function stylesXml() {
    var font = function (o) { return '<font>' + (o.b ? '<b/>' : '') + (o.u ? '<u/>' : '') + '<sz val="' + (o.sz || 10) + '"/><color rgb="FF' + (o.c || INK) + '"/><name val="' + FONT + '"/><family val="3"/><charset val="129"/></font>'; };
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="' + S.numFmts.length + '">' + S.numFmts.join('') + '</numFmts>' +
      '<fonts count="7">' + [font({}), font({ b: 1 }), font({ b: 1, sz: 15, c: ACC }), font({ sz: 9, c: MUTED }), font({ b: 1, sz: 11, c: ACC }), font({ u: 1, c: ACC }), font({ b: 1, c: MUTED })].join('') + '</fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF' + SOFT + '"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF4F7F9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border><left/><right/><top/><bottom style="thin"><color rgb="FF' + LINE + '"/></bottom><diagonal/></border>' +
      '<border><left/><right/><top/><bottom style="medium"><color rgb="FF' + ACC + '"/></bottom><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + S.xf.length + '">' + S.xf.join('') + '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0"/></styleSheet>';
  }

  /* ───────── 공유 문자열 ───────── */
  function SST() { this.map = new Map(); this.list = []; this.refs = 0; }
  SST.prototype.id = function (s) { s = String(s); this.refs++; var i = this.map.get(s); if (i === undefined) { i = this.list.length; this.map.set(s, i); this.list.push(s); } return i; };
  SST.prototype.xml = async function* () {
    yield '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + this.refs + '" uniqueCount="' + this.list.length + '">';
    var buf = '';
    for (var i = 0; i < this.list.length; i++) {
      var s = this.list[i]; buf += '<si><t' + (/^\s|\s$|\n/.test(s) ? ' xml:space="preserve"' : '') + '>' + esc(s) + '</t></si>';
      if (buf.length > 1 << 20) { yield buf; buf = ''; }
    }
    yield buf + '</sst>';
  };

  /* ───────── 시트 쓰기 도구 ───────── */
  function cS(r, c, s, st) { return '<c r="' + colL(c) + r + '" s="' + st + '" t="s"><v>' + s + '</v></c>'; } // 공유 문자열 칸
  function cN(r, c, v, st) { return '<c r="' + colL(c) + r + '" s="' + st + '"><v>' + v + '</v></c>'; }
  function sheetHead(o) { // o: {freeze:{x,y}, cols:[w...], tab}
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
    x += '<sheetViews><sheetView workbookViewId="0" zoomScale="100"' + (o.tab ? ' tabSelected="1"' : '') + (o.grid === false ? ' showGridLines="0"' : '') + '>';
    if (o.freeze && (o.freeze.x || o.freeze.y)) {
      var fx = o.freeze.x || 0, fy = o.freeze.y || 0, tl = colL(fx) + (fy + 1), pane = fx && fy ? 'bottomRight' : fy ? 'bottomLeft' : 'topRight';
      x += '<pane' + (fx ? ' xSplit="' + fx + '"' : '') + (fy ? ' ySplit="' + fy + '"' : '') + ' topLeftCell="' + tl + '" activePane="' + pane + '" state="frozen"/><selection pane="' + pane + '" activeCell="' + tl + '" sqref="' + tl + '"/>';
    }
    x += '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/>';
    if (o.cols && o.cols.length) {
      x += '<cols>'; var i = 0;
      while (i < o.cols.length) { var j = i; while (j + 1 < o.cols.length && o.cols[j + 1] === o.cols[i]) j++; x += '<col min="' + (i + 1) + '" max="' + (j + 1) + '" width="' + o.cols[i].toFixed(1) + '" customWidth="1"/>'; i = j + 1; }
      x += '</cols>';
    }
    return x + '<sheetData>';
  }
  function sheetTail(o) {
    var x = '</sheetData>';
    if (o.filter) x += '<autoFilter ref="' + o.filter + '"/>';
    if (o.links && o.links.length) x += '<hyperlinks>' + o.links.map(function (l, i) { return '<hyperlink ref="' + l.ref + '" r:id="rIdL' + (i + 1) + '"/>'; }).join('') + '</hyperlinks>';
    x += '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>';
    x += '<ignoredErrors><ignoredError sqref="A1:XFD1048576" numberStoredAsText="1"/></ignoredErrors>';
    if (o.drawing) x += '<drawing r:id="rIdD1"/>';
    return x + '</worksheet>';
  }
  function rowXml(r, cells, ht) { return '<row r="' + r + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + cells + '</row>'; }

  /* ───────── 시점 ───────── */
  function perType(list, hint) {
    if (!list.length) return 'x';
    var all = function (re) { return list.every(function (p) { return re.test(p); }); };
    if (all(/^\d{4}$/)) return 'y';
    if (all(/^\d{6}$/)) {
      var mx = 0; list.forEach(function (p) { mx = Math.max(mx, +p.slice(4)); });
      if (/^Q/i.test(hint || '') && mx <= 4) return 'q';
      if (/^H/i.test(hint || '') && mx <= 2) return 'h';
      return mx <= 12 ? 'm' : 'x';
    }
    if (all(/^\d{8}$/)) return 'd';
    if (all(/^\d{4}-\d{2}$/)) return 'm-';
    return 'x';
  }
  function perLabel(p, t) {
    if (t === 'm') return p.slice(0, 4) + '.' + p.slice(4);
    if (t === 'm-') return p.replace('-', '.');
    if (t === 'q') return p.slice(0, 4) + ' ' + (+p.slice(4)) + '분기';
    if (t === 'h') return p.slice(0, 4) + ' ' + (p.slice(4) === '01' ? '상반기' : '하반기');
    if (t === 'd') return p.slice(0, 4) + '.' + p.slice(4, 6) + '.' + p.slice(6);
    if (t === 'r') return p.slice(0, 7).replace('-', '.');
    return p;
  }
  var PER_WORD = { y: '해', m: '달', 'm-': '달', q: '분기', h: '반기', d: '날', x: '시점' };

  /* ───────── 피벗(한 줄에 값 하나인 긴 자료 → 시점이 옆으로 가는 표) ───────── */
  function Piv(dims) {
    this.dims = dims; this.dv = dims.map(function () { return { map: new Map(), list: [] }; });
    this.smap = new Map(); this.sd = []; this.dec = []; this.pmap = new Map(); this.plist = [];
    this.ts = new Grow(Int32Array); this.tp = new Grow(Int32Array); this.tv = new Grow(Float64Array); this.tk = new Grow(Uint8Array);
    this.sym = ['']; this.symMap = new Map(); this.rows = 0; this.blank = 0;
  }
  Piv.prototype.add = function (row, pI, vI) {
    this.rows++;
    var key = '', ords = new Array(this.dims.length);
    for (var d = 0; d < this.dims.length; d++) {
      var D = this.dims[d], nm = D.nameI >= 0 ? (row[D.nameI] || '') : '', cd = D.codeI >= 0 ? (row[D.codeI] || '') : '';
      if (D.labelFromI >= 0 && !D.label && row[D.labelFromI]) D.label = row[D.labelFromI];
      var k = cd + '\u0002' + nm, dv = this.dv[d], o = dv.map.get(k);
      if (o === undefined) { o = dv.list.length; dv.map.set(k, o); dv.list.push([cd, nm]); }
      ords[d] = o; key += o + ',';
    }
    var s = this.smap.get(key);
    if (s === undefined) { s = this.sd.length; this.smap.set(key, s); this.sd.push(ords); this.dec.push(0); }
    var p = (row[pI] || '').trim(), pi = this.pmap.get(p);
    if (pi === undefined) { pi = this.plist.length; this.pmap.set(p, pi); this.plist.push(p); }
    var raw = (row[vI] || '').trim();
    if (raw === '') { this.blank++; return; }
    var kd = 0, v = NaN;
    if (NUMRE.test(raw)) { v = +raw; var dc = decOf(raw); if (dc > this.dec[s]) this.dec[s] = dc; }
    else { kd = this.symMap.get(raw); if (kd === undefined) { kd = this.sym.length < 250 ? this.sym.length : 249; if (kd === this.sym.length) { this.sym.push(raw); } this.symMap.set(raw, kd); } }
    this.ts.push(s); this.tp.push(pi); this.tv.push(v); this.tk.push(kd);
  };
  // 표 모양 정하기: 한 값뿐인 분류는 위 안내로, 이름이 겹치는 분류는 코드 열을 함께, 줄 순서는 원자료에 처음 나온 순서
  Piv.prototype.layout = function (hint, cap) {
    var self = this, dims = this.dims;
    var vis = [], common = [];
    dims.forEach(function (D, d) {
      var L = self.dv[d].list;
      if (L.length === 1) { if (clean(L[0][1]) || L[0][0]) common.push([D.label || D.def || '분류', clean(L[0][1]) || L[0][0]]); return; }
      var names = new Map(), dup = false;
      L.forEach(function (x) { var n = clean(x[1]); if (names.has(n) && names.get(n) !== x[0]) dup = true; names.set(n, x[0]); });
      vis.push({ d: d, code: dup || L.every(function (x) { return !clean(x[1]); }), label: D.label || D.def || ('분류' + (vis.length + 1)) });
    });
    if (!vis.length) { vis.push({ d: 0, code: false, label: dims[0].label || dims[0].def || '분류' }); common = common.filter(function (c, i) { return i > 0; }); }
    var order = this.sd.map(function (_, i) { return i; });
    order.sort(function (a, b) { var A = self.sd[a], B = self.sd[b]; for (var d = 0; d < A.length; d++) if (A[d] !== B[d]) return A[d] - B[d]; return a - b; });
    var pt = perType(this.plist, hint);
    var pso = this.plist.map(function (p, i) { return i; });
    pso.sort(function (a, b) { var A = self.plist[a], B = self.plist[b]; return A.length - B.length || (A < B ? -1 : A > B ? 1 : 0); });
    var nS = order.length, K = Math.min(pso.length, Math.max(1, Math.floor(cap / Math.max(1, nS))));
    var kept = pso.slice(pso.length - K), col = new Int32Array(this.plist.length).fill(-1);
    kept.forEach(function (pi, c) { col[pi] = c; });
    // 소수 자리: 같은 항목·단위 줄끼리는 같은 자리 수(가장 긴 것)로 보이게
    var gd = new Map(), itemD = []; dims.forEach(function (D, d) { if (D.item || D.unit) itemD.push(d); });
    this.sd.forEach(function (o, s) { var k = itemD.map(function (d) { return o[d]; }).join(','); gd.set(k, Math.max(gd.get(k) || 0, self.dec[s])); });
    this.sd.forEach(function (o, s) { self.dec[s] = Math.min(6, gd.get(itemD.map(function (d) { return o[d]; }).join(','))); });
    var grid = new Float64Array(nS * K), kind = new Uint8Array(nS * K).fill(255), rank = new Int32Array(nS), dup = 0;
    order.forEach(function (s, r) { rank[s] = r; });
    for (var t = 0; t < this.ts.n; t++) {
      var c = col[this.tp.a[t]]; if (c < 0) continue;
      var j = rank[this.ts.a[t]] * K + c;
      if (kind[j] !== 255) dup++;
      grid[j] = this.tv.a[t]; kind[j] = this.tk.a[t];
    }
    return { vis: vis, common: common, order: order, pt: pt, all: pso, kept: kept, K: K, grid: grid, kind: kind, dup: dup, cut: pso.length - K };
  };

  /* ───────── 그래프(chart XML) ───────── */
  function txPr(sz, color, bold) {
    return '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="' + sz + '"' + (bold ? ' b="1"' : ' b="0"') + '><a:solidFill><a:srgbClr val="' + color + '"/></a:solidFill><a:latin typeface="' + FONT + '"/><a:ea typeface="' + FONT + '"/></a:defRPr></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr>';
  }
  function chartXml(ch) { // ch: {type:'line'|'bar', title, sheet, catRef, valRef, nameRef, cats[], vals[], fmt}
    var q = "'" + ch.sheet.replace(/'/g, "''") + "'!";
    var cache = function (arr, num) {
      var x = num ? '<c:numCache><c:formatCode>General</c:formatCode>' : '<c:strCache>';
      x += '<c:ptCount val="' + arr.length + '"/>';
      arr.forEach(function (v, i) { if (num && !(typeof v === 'number' && isFinite(v))) return; x += '<c:pt idx="' + i + '"><c:v>' + esc(v) + '</c:v></c:pt>'; });
      return x + (num ? '</c:numCache>' : '</c:strCache>');
    };
    var line = ch.type === 'line', ser = '<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>' + q + ch.nameRef + '</c:f>' + cache([ch.name]) + '</c:strRef></c:tx>';
    if (line) ser += '<c:spPr><a:ln w="22225" cap="rnd"><a:solidFill><a:srgbClr val="' + ACC + '"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="' + (ch.vals.length <= 12 ? 'circle' : 'none') + '"/>' + (ch.vals.length <= 12 ? '<c:size val="6"/><c:spPr><a:solidFill><a:srgbClr val="' + ACC + '"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr>' : '') + '</c:marker>';
    else ser += '<c:spPr><a:solidFill><a:srgbClr val="' + ACC + '"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr><c:invertIfNegative val="0"/>' +
      '<c:dLbls><c:numFmt formatCode="' + esc(ch.fmt || 'General') + '" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' + txPr(800, MUTED) +
      '<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>';
    ser += '<c:cat><c:strRef><c:f>' + q + ch.catRef + '</c:f>' + cache(ch.cats) + '</c:strRef></c:cat><c:val><c:numRef><c:f>' + q + ch.valRef + '</c:f>' + cache(ch.vals, true) + '</c:numRef></c:val>';
    ser += (line ? '<c:smooth val="0"/>' : '') + '</c:ser>';
    var axLine = '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="' + LINE + '"/></a:solidFill></a:ln></c:spPr>';
    var cat = '<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="' + (line ? 'minMax' : 'maxMin') + '"/></c:scaling><c:delete val="0"/><c:axPos val="' + (line ? 'b' : 'l') + '"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' + axLine + txPr(800, MUTED) + '<c:crossAx val="5002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>';
    var val = '<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="' + (line ? 'l' : 'b') + '"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E6EBEF"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="' + esc(ch.fmt || 'General') + '" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>' + txPr(800, MUTED) + '<c:crossAx val="5001"/><c:crosses val="' + (line ? 'autoZero' : 'max') + '"/><c:crossBetween val="between"/></c:valAx>';
    var body = line ? '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + ser + '<c:marker val="1"/><c:axId val="5001"/><c:axId val="5002"/></c:lineChart>'
      : '<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>' + ser + '<c:gapWidth val="55"/><c:axId val="5001"/><c:axId val="5002"/></c:barChart>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1100" b="1"/></a:pPr><a:r><a:rPr lang="ko-KR" sz="1100" b="1"><a:solidFill><a:srgbClr val="' + INK + '"/></a:solidFill><a:latin typeface="' + FONT + '"/><a:ea typeface="' + FONT + '"/></a:rPr><a:t>' + esc(ch.title) + '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>' +
      '<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' + body + cat + val + '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="E6EBEF"/></a:solidFill></a:ln></c:spPr>' + txPr(900, INK) + '</c:chartSpace>';
  }
  function drawingXml(anchors) { // anchors: [{c0,r0,c1,r1}] → chart rId1..n
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      anchors.map(function (a, i) {
        return '<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>' + a.c0 + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + a.r0 + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>' + a.c1 + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + a.r1 + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>' +
          '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (i + 2) + '" name="그래프 ' + (i + 1) + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
          '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId' + (i + 1) + '"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
      }).join('') + '</xdr:wsDr>';
  }
  function rels(list) { // list: [{id, type, target, ext}]
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      list.map(function (r) { return '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + esc(r.target) + '"' + (r.ext ? ' TargetMode="External"' : '') + '/>'; }).join('') + '</Relationships>';
  }
  var RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

  /* ───────── 설정 풀기 ───────── */
  function idx(h, name) { return name == null ? -1 : h.indexOf(name); }
  function kosisDims(h, x) { // 국가통계포털 원자료: C1~C4(분류) + 항목 + 단위
    var dims = [], lab = (x && x.dims) || {};
    ['C1', 'C2', 'C3', 'C4'].forEach(function (k) { if (h.indexOf(k + '_NM') >= 0) dims.push({ nameI: h.indexOf(k + '_NM'), codeI: h.indexOf(k), labelFromI: -1, label: lab[k] || '', def: '분류' + k.slice(1), key: k }); });
    dims.push({ nameI: h.indexOf('ITM_NM'), codeI: h.indexOf('ITM_ID'), labelFromI: -1, label: lab.ITM || '항목', key: 'ITM', item: 1 });
    dims.push({ nameI: h.indexOf('UNIT_NM'), codeI: -1, labelFromI: -1, label: '단위(원자료)', key: 'UNIT', unit: 1 });
    return dims;
  }
  function longDims(h, x) {
    return (x.dims || []).map(function (d) {
      return { nameI: idx(h, d[0]), codeI: idx(h, d[1]), labelFromI: idx(h, d[3]), label: d[2] || '', def: d[0], key: d[0], unit: d[4] === 'unit' || d[0] === '단위' ? 1 : 0, item: d[4] === 'item' || /^(항목|지표|품목)$/.test(d[2] || d[0]) ? 1 : 0 };
    }).filter(function (d) { return d.nameI >= 0 || d.codeI >= 0; });
  }
  function autoLong(h) { // 설정이 없는 긴 자료: 「X코드」와 「X」를 짝지어 분류로, 값·시점 열을 찾는다
    var per = ['연도', '시점', '기준년도', '조사월', '받은달', '연월', '기준월'].filter(function (c) { return h.indexOf(c) >= 0; })[0];
    if (!per || h.indexOf('값') < 0) return null;
    var dims = [], used = {}; used[per] = 1; used['값'] = 1;
    h.forEach(function (c) {
      if (used[c]) return;
      var base = c.replace(/\s*코드$/, '');
      if (base !== c && h.indexOf(base) >= 0) { dims.push([base, c, base]); used[c] = used[base] = 1; return; }
      if (h.indexOf(c + '코드') >= 0 || h.indexOf(c + ' 코드') >= 0) return;
      dims.push([c, null, c === '단위' ? '단위' : c]); used[c] = 1;
    });
    return { kind: 'long', period: per, value: '값', dims: dims };
  }

  /* ───────── 메인: 파일 하나 → xlsx Blob ───────── */
  async function build(f, g, opt) {
    opt = opt || {};
    var fetchFn = opt.fetch || function (p) { return fetch(p, { cache: 'no-cache' }); };
    var prog = opt.progress || function () {};
    g = g || {}; var x = g.x || {};
    var paths = f.parts && f.parts.length ? f.parts : [f.path];
    var it = csvBatches(paths, fetchFn), first = await it.next();
    if (first.done) throw new Error('원자료가 비어 있습니다');
    var h0 = first.value.rows[0].map(function (c) { return c.trim(); });
    var kind = x.kind || (h0.indexOf('PRD_DE') >= 0 && h0.indexOf('DT') >= 0 ? 'kosis' : autoLong(h0) ? 'long' : 'list');
    if (kind === 'long' && !x.dims) { var al = autoLong(h0); x = Object.assign({}, al, x, { dims: al.dims }); }
    var ctx = { f: f, g: g, x: x, sst: new SST(), sheets: [], charts: [], facts: [], notes: [], sheetGuide: [], prog: prog, now: opt.now || new Date() };
    var batches = async function* () { yield first.value; for (;;) { var n = await it.next(); if (n.done) return; yield n.value; } };
    if (kind === 'kosis' || kind === 'long') await doPivot(ctx, h0, batches(), kind);
    else await doList(ctx, h0, batches());
    return assemble(ctx);
  }

  async function doPivot(ctx, h, batches, kind) {
    var x = ctx.x, f = ctx.f;
    var dims = kind === 'kosis' ? kosisDims(h, x) : longDims(h, x);
    var pI = kind === 'kosis' ? h.indexOf('PRD_DE') : h.indexOf(x.period), vI = kind === 'kosis' ? h.indexOf('DT') : h.indexOf(x.value || '값');
    var seI = kind === 'kosis' ? h.indexOf('PRD_SE') : -1, spI = idx(h, x.split), hint = '', spl = new Map(), done = 0, last = 0;
    var m = /_([YMQH])(?:_[a-z0-9]+)?\.csv(\.gz)?$/i.exec(f.path); if (m) hint = m[1].toUpperCase();
    if (x.pf) hint = x.pf;
    var dimsFor = function () { return dims.map(function (d) { return Object.assign({}, d); }); };
    var first = true, curPart = 0;
    for await (var b of batches) {
      var rows = b.rows, skip0 = first || b.part !== curPart;
      curPart = b.part;
      for (var i = skip0 ? 1 : 0; i < rows.length; i++) {
        var r = rows[i];
        if (r.length < 2) continue;
        if (seI >= 0 && !hint && r[seI]) hint = r[seI];
        var sk = spI >= 0 ? r[spI] || '' : '', pv = spl.get(sk);
        if (!pv) { pv = new Piv(dimsFor()); spl.set(sk, pv); }
        pv.add(r, pI, vI);
      }
      first = false; done += rows.length;
      if (done - last > 50000) { last = done; ctx.prog('자료 읽는 중 ' + Math.min(99, Math.round(done / Math.max(1, f.rows) * 100)) + '%'); await new Promise(function (res) { setTimeout(res, 0); }); }
    }
    ctx.prog('표 만드는 중…');
    var keys = Array.from(spl.keys()), multi = keys.length > 1;
    if (x.splitName) { var ord = Object.keys(x.splitName); keys.sort(function (a, b) { var ia = ord.indexOf(a), ib = ord.indexOf(b); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); }); }
    var cap = Math.floor(PIVOT_CAP / keys.length);
    keys.forEach(function (sk, si) {
      var pv = spl.get(sk), L = pv.layout(hint, cap);
      var nm = multi ? sheetName((x.splitName && x.splitName[sk]) || sk, si) : '표';
      pivotSheet(ctx, pv, L, nm, multi ? (x.splitLabel || x.split) + ': ' + ((x.splitName && x.splitName[sk]) || sk) : '', si === 0);
    });
  }
  function sheetName(s, i) { s = clean(s).replace(/[\[\]:*?\/\\']/g, ' ').slice(0, 28).trim() || ('표 ' + (i + 1)); return s; }

  function pivotSheet(ctx, pv, L, name, sub, primary) {
    var sst = ctx.sst, f = ctx.f, x = ctx.x;
    var labCols = []; // [{d, code:bool, label}]
    L.vis.forEach(function (v) { if (v.code) labCols.push({ d: v.d, code: true, label: v.label + ' 코드' }); if (!v.code || pv.dv[v.d].list.some(function (q) { return clean(q[1]); })) labCols.push({ d: v.d, code: false, label: v.label }); });
    var nL = labCols.length, K = L.K, per = L.kept.map(function (pi) { return perLabel(pv.plist[pi], L.pt); });
    var nS = L.order.length, R0 = 5; // 머리 줄 = 4
    // 열 너비
    var widths = labCols.map(function (c) {
      var w = tw(c.label), lst = pv.dv[c.d].list; for (var i = 0; i < Math.min(lst.length, 3000); i++) w = Math.max(w, tw(c.code ? lst[i][0] : clean(lst[i][1])));
      return Math.min(c.code ? 16 : 46, Math.max(c.code ? 8 : 10, w + 2));
    });
    var vw = 9; per.forEach(function (p) { vw = Math.max(vw, tw(p) + 2); });
    for (var c = 0; c < K; c++) widths.push(Math.min(16, Math.max(vw, 11)));
    var lastCol = colL(nL + K - 1), lastRow = R0 + nS - 1;
    var title = clean(f.stat) + (sub ? ' — ' + sub : '');
    var commonTxt = L.common.map(function (c) { return c[0] + ' = ' + c[1]; }).join(' · ');
    var note1 = '시점(' + PER_WORD[L.pt] + ')이 옆으로, 분류·항목이 아래로 가게 펼친 표입니다. 값은 원자료 그대로입니다.' + (commonTxt ? ' 모든 줄 공통: ' + commonTxt + '.' : '');
    var note2 = L.cut ? '칸이 많아 최근 ' + fmtN(K) + '개 ' + PER_WORD[L.pt] + '(' + per[0] + '~' + per[K - 1] + ')만 담았습니다. 앞선 ' + fmtN(L.cut) + '개 시점(' + perLabel(pv.plist[L.all[0]], L.pt) + '부터)은 원본 CSV에 있습니다.' : '';
    if (L.dup) note2 += (note2 ? ' ' : '') + '같은 칸에 값이 두 번 나온 곳 ' + fmtN(L.dup) + '개는 뒤에 나온 값을 적었습니다.';
    var syms = pv.sym.slice(1);
    if (syms.length) note2 += (note2 ? ' ' : '') + '숫자가 아닌 칸(' + syms.slice(0, 5).map(function (s) { return '「' + s + '」'; }).join(', ') + ')은 원자료 표기 그대로 두었습니다.';
    var sh = { name: name, primary: primary, rowsOut: nS };
    sh.gen = async function* () {
      yield sheetHead({ freeze: { x: nL, y: 4 }, cols: widths, tab: false });
      yield rowXml(1, cS(1, 0, sst.id(title), S.title), 22) + rowXml(2, cS(2, 0, sst.id(note1), S.note)) + (note2 ? rowXml(3, cS(3, 0, sst.id(note2), S.note)) : '');
      var hx = ''; labCols.forEach(function (cc, i) { hx += cS(4, i, sst.id(cc.label), S.hl); }); per.forEach(function (p, i) { hx += cS(4, nL + i, sst.id(p), S.hc); });
      var buf = rowXml(4, hx, 30);
      for (var r = 0; r < nS; r++) {
        var s = L.order[r], ords = pv.sd[s], rr = R0 + r, cx = '';
        for (var i = 0; i < nL; i++) { var cc = labCols[i], v = pv.dv[cc.d].list[ords[cc.d]], t = cc.code ? v[0] : clean(v[1]); if (t !== '') cx += cS(rr, i, sst.id(t), cc.code ? S.code : S.text); }
        var st = numStyle(pv.dec[s]), base = r * K;
        for (var c = 0; c < K; c++) {
          var k = L.kind[base + c];
          if (k === 255) continue;
          if (k === 0) cx += cN(rr, nL + c, L.grid[base + c], st); else cx += cS(rr, nL + c, sst.id(pv.sym[k]), S.sym);
        }
        buf += rowXml(rr, cx);
        if (buf.length > 1 << 20) { yield buf; buf = ''; }
      }
      yield buf + sheetTail({ filter: 'A4:' + lastCol + Math.max(5, lastRow) });
    };
    ctx.sheets.push(sh);
    // 사실(설명 시트) — 첫 시트 기준
    if (primary) {
      var allP = L.all.map(function (pi) { return perLabel(pv.plist[pi], L.pt); });
      ctx.facts.push(['기간', allP[0] + ' ~ ' + allP[allP.length - 1] + ' (' + fmtN(allP.length) + '개 ' + PER_WORD[L.pt] + ')' + (L.cut ? ' · 엑셀 표에는 최근 ' + fmtN(K) + '개' : '')]);
      L.vis.forEach(function (v) {
        var lst = pv.dv[v.d].list, ex = lst.slice(0, 6).map(function (q) { return clean(q[1]) || q[0]; });
        ctx.facts.push([v.label, fmtN(lst.length) + '개 (' + ex.join(', ') + (lst.length > 6 ? ' …' : '') + ')']);
      });
      if (L.common.length) ctx.facts.push(['모든 줄 공통', commonTxt]);
      ctx.facts.push(['표 크기', '원자료 ' + fmtN(pv.rows) + '줄 → 표 ' + fmtN(nS) + '줄 × ' + fmtN(K) + '개 시점']);
      if (syms.length) ctx.facts.push(['숫자가 아닌 칸', syms.slice(0, 8).map(function (s) { return '「' + s + '」'; }).join(', ') + ' — 원자료 표기 그대로(값이 없거나 공표하지 않은 칸)']);
      ctx.sheetGuide.push([name, '시점이 옆으로(열), ' + L.vis.map(function (v) { return v.label; }).join('·') + '이(가) 아래로(줄) 놓인 표입니다. 4번째 줄의 거르기(▼) 단추로 원하는 줄만 골라 보세요.']);
      pivotCharts(ctx, pv, L, per);
    } else ctx.sheetGuide.push([name, sub + '만 따로 펼친 표입니다(모양은 첫 표와 같음).']);
  }

  function pickHead(pv, L) { // 대표 줄: 항목은 첫 항목, 「전국·계·합계」 같은 값이 있는 분류는 그 값, 나머지는 최근 값이 가장 큰 줄
    var dims = pv.dims, hasTot = dims.map(function (D, d) { return !D.unit && !D.item && pv.dv[d].list.some(function (q) { return TOT.test(clean(q[1])); }); });
    var best = -1, bs = -1, bv = -Infinity;
    for (var r = 0; r < L.order.length; r++) {
      var s = L.order[r], o = pv.sd[s], ok = true, sc = 0, d;
      for (d = 0; d < o.length; d++) if (dims[d].item && o[d] !== 0) { ok = false; break; }
      if (!ok) continue;
      var lv = null, nv = 0;
      for (var c = L.K - 1; c >= 0; c--) if (L.kind[r * L.K + c] === 0) { if (lv === null) lv = L.grid[r * L.K + c]; nv++; if (nv > 1) break; }
      if (nv < 2) continue;
      for (d = 0; d < o.length; d++) if (hasTot[d] && TOT.test(clean(pv.dv[d].list[o[d]][1]))) sc++;
      if (sc > bs || (sc === bs && Math.abs(lv) > bv)) { bs = sc; bv = Math.abs(lv); best = s; }
    }
    return best < 0 ? L.order[0] : best;
  }
  function seriesName(pv, s, skipD) { var o = pv.sd[s], out = []; for (var d = 0; d < o.length; d++) { if (d === skipD || pv.dims[d].unit || (pv.dv[d].list.length < 2 && !pv.dims[d].item)) continue; var n = clean(pv.dv[d].list[o[d]][1]) || pv.dv[d].list[o[d]][0]; if (n && out.indexOf(n) < 0) out.push(n); } return out.join(' · '); }
  function unitOf(pv, s) { var o = pv.sd[s]; for (var d = 0; d < o.length; d++) if (pv.dims[d].unit) return clean(pv.dv[d].list[o[d]][1]); return ''; }
  function pivotCharts(ctx, pv, L, per) {
    var head = pickHead(pv, L), rank = L.order.indexOf(head), K = L.K;
    // ① 대표 줄의 시간 흐름(최근 120개 시점까지)
    var c0 = Math.max(0, K - 120), cats = [], vals = [];
    for (var c = c0; c < K; c++) { var j = rank * K + c; if (L.kind[j] === 0) { cats.push(per[c]); vals.push(L.grid[j]); } }
    var hn = seriesName(pv, head, -1) || clean(ctx.f.stat), u = unitOf(pv, head), dec = pv.dec[head];
    var fmt = dec ? '#,##0.' + '000000'.slice(0, Math.min(dec, 2)) : '#,##0';
    if (vals.length >= 2) ctx.charts.push({ type: 'line', title: hn + ' 흐름' + (u ? ' (' + u + ')' : ''), name: hn, cats: cats, vals: vals, fmt: fmt, dec: dec, head: ['시점', hn + (u ? ' (' + u + ')' : '')] });
    // ② 가장 최근 시점, 첫 분류(지역 등)끼리 비교(대표 줄과 나머지 분류가 같은 줄만, 합계류 빼고 큰 순 15개)
    var hd = pv.sd[head], cd = -1;
    for (var vi = 0; vi < L.vis.length; vi++) { var d0 = L.vis[vi].d; if (!pv.dims[d0].unit && pv.dv[d0].list.length >= 3) { cd = d0; break; } }
    if (cd < 0) return;
    var cand = [], lastC = -1;
    for (c = K - 1; c >= 0 && lastC < 0; c--) if (L.kind[rank * K + c] === 0) lastC = c;
    if (lastC < 0) return;
    for (var r = 0; r < L.order.length; r++) {
      var s = L.order[r], o = pv.sd[s], same = true;
      for (var d = 0; d < o.length; d++) if (d !== cd && o[d] !== hd[d]) { same = false; break; }
      if (!same) continue;
      var nm = clean(pv.dv[cd].list[o[cd]][1]) || pv.dv[cd].list[o[cd]][0];
      if (TOT.test(nm) || /^소계|^\(구\)|^수도권$|^지방$|^비수도권$|^[0-9]대광역시|^5대광역시|^8개도|^9개도|^기타지방/.test(nm)) continue;
      var jj = r * K + lastC; if (L.kind[jj] !== 0) continue;
      cand.push({ n: nm, v: L.grid[jj], code: pv.dv[cd].list[o[cd]][0], ord: o[cd] });
    }
    if (cand.length < 3) return;
    var mx = cand.reduce(function (a, q) { return q.v > a.v ? q : a; }, cand[0]), rest0 = 0;
    cand.forEach(function (q) { if (q !== mx) rest0 += q.v; });
    if (mx.ord === 0 && mx.v > 0 && Math.abs(mx.v - rest0) <= 0.02 * mx.v) cand = cand.filter(function (q) { return q !== mx; });
    if (cand.length < 3) return;
    // 코드 길이가 섞여 있으면(시도와 시군구 등) 가장 짧은 단계만
    var lens = {}; cand.forEach(function (q) { lens[q.code.length] = (lens[q.code.length] || 0) + 1; });
    var ls = Object.keys(lens).map(Number).sort(function (a, b) { return a - b; });
    if (ls.length > 1) { var pick = ls.filter(function (l) { return lens[l] >= 3; })[0]; if (pick != null) cand = cand.filter(function (q) { return q.code.length === pick; }); }
    cand.sort(function (a, b) { return b.v - a.v; });
    var top = cand.slice(0, 15), lab = L.vis.filter(function (v) { return v.d === cd; })[0].label;
    var rest = seriesName(pv, head, cd);
    var paren = [cand.length > 15 ? '큰 순 15곳' : '', u].filter(Boolean).join(', ');
    ctx.charts.push({ type: 'bar', title: per[lastC] + ' ' + lab + '별' + (rest ? ' ' + rest : '') + (paren ? ' (' + paren + ')' : ''), name: rest || lab, cats: top.map(function (q) { return q.n; }), vals: top.map(function (q) { return q.v; }), fmt: fmt, dec: dec, head: [lab, (rest || '값') + (u ? ' (' + u + ')' : '')] });
  }

  /* ───────── 목록(이름·주소 같은 줄 자료): 열 이름을 읽기 쉽게, 숫자는 숫자로, 지역별 요약과 그래프 ───────── */
  async function doList(ctx, h0, batches) {
    var x = ctx.x, f = ctx.f, sst = ctx.sst;
    var ren = x.cols || {}, drop = {};
    Object.keys(ren).forEach(function (k) { if (ren[k] === null) drop[k] = 1; });
    var NUMC = {}; (x.num || []).forEach(function (k) { NUMC[k] = 1; });
    var PLAIN = {}; (x.plain || []).forEach(function (k) { PLAIN[k] = 1; });
    var TXT = {}; (x.text || []).forEach(function (k) { TXT[k] = 1; });
    var head = h0.slice(), keep = [], map = null;
    var isCodeName = function (k) { return /코드|번호|아이디|ID$|Id$|Cd$|No$|cd$|no$|우편|종목|^연번$|^no$|Nsq$|sn$|일$|일자|Dt$|Ymd$|ymd$|^HS/.test(k); };
    var isPlain = function (k) { return /연도|년도|^연월$|^년월$|기준월|위도|경도|^분기$|Yr$|svyYr|indctYr/.test(k); };
    // 숫자 열 자동 판단: 설정이 없으면 첫 묶음 2,000줄을 보고(모두 숫자이고 앞자리 0이 없는 열)
    var sample = [];
    var tooBig = (f.rows || 0) * h0.length > LIST_CAP;
    var sums = x.sum === false ? null : x.sum || null; // {by:[cols], cat:col, measures:[cols]}
    if (!sums && x.sum !== false && h0.indexOf('시도') >= 0) sums = { by: h0.indexOf('시군구') >= 0 ? ['시도', '시군구'] : ['시도'], cat: h0.indexOf('구분') >= 0 ? '구분' : null, measures: [] };
    var chartSpec = x.chart === false ? null : x.chart || (sums ? { type: 'bar', x: sums.by[0], agg: 'count', title: sums.by[0] + '별 개수' } : null);
    var sumIdx = null, sumMap = new Map(), catCnt = new Map(), chartAcc = new Map(), latestMax = '';
    var cols = [], wN = 0;
    function setup(h) {
      head = h; keep = [];
      h.forEach(function (k, i) { if (!drop[k]) keep.push(i); });
      cols = keep.map(function (i) { var k = h[i]; return { raw: k, label: ren[k] || k, num: NUMC[k] ? 1 : TXT[k] || isCodeName(k) ? 0 : -1, plain: PLAIN[k] || isPlain(k) }; });
      if (sums) sumIdx = { by: sums.by.map(function (k) { return h.indexOf(k); }), cat: h.indexOf(sums.cat), ms: (sums.measures || []).map(function (k) { return h.indexOf(k); }) };
      if (chartSpec) chartSpec.I = { x: h.indexOf(chartSpec.x), y: h.indexOf(chartSpec.y), latest: h.indexOf(chartSpec.latest), where: Object.keys(chartSpec.where || {}).map(function (k) { return [h.indexOf(k), chartSpec.where[k]]; }) };
    }
    setup(h0);
    var nRows = 0, partHead = [h0], firstBatch = true, widths = cols.map(function (c) { return Math.max(8, tw(c.label) + 2); });
    function account(r) { // 요약·그래프 집계
      if (sumIdx && sumIdx.by.every(function (i) { return i >= 0; })) {
        var key = sumIdx.by.map(function (i) { return r[i] || ''; }).join('\u0001'), o = sumMap.get(key);
        if (!o) { o = { k: sumIdx.by.map(function (i) { return r[i] || ''; }), n: 0, cat: new Map(), m: sumIdx.ms.map(function () { return 0; }) }; sumMap.set(key, o); }
        o.n++;
        if (sumIdx.cat >= 0) { var cv = r[sumIdx.cat] || '(빈칸)'; o.cat.set(cv, (o.cat.get(cv) || 0) + 1); catCnt.set(cv, (catCnt.get(cv) || 0) + 1); }
        sumIdx.ms.forEach(function (mi, j) { var v = parseFloat(r[mi]); if (isFinite(v)) o.m[j] += v; });
      }
      var C = chartSpec && chartSpec.I;
      if (C && C.x >= 0) {
        for (var w = 0; w < C.where.length; w++) if ((r[C.where[w][0]] || '') !== C.where[w][1]) return;
        var lv = C.latest >= 0 ? r[C.latest] || '' : '';
        if (lv > latestMax) latestMax = lv;
        var mp = chartAcc.get(lv); if (!mp) { mp = new Map(); chartAcc.set(lv, mp); }
        var xv = r[C.x] || '(빈칸)', a = mp.get(xv); if (!a) { a = { n: 0, s: 0, first: null, last: null }; mp.set(xv, a); }
        a.n++; if (C.y >= 0) { var yv = parseFloat(r[C.y]); if (isFinite(yv)) { a.s += yv; if (a.first === null) a.first = yv; a.last = yv; } }
      }
    }
    function cellsOf(r, rr) {
      var cx = '';
      for (var i = 0; i < cols.length; i++) {
        var v = r[keep[i]]; if (v == null) continue; v = String(v).trim(); if (v === '') continue;
        var c = cols[i];
        if (c.num !== 0 && NUMRE.test(v) && !(c.num === -1 && /^0\d/.test(v)) && v.length < 16) { cx += cN(rr, i, +v, numStyle(decOf(v), c.plain)); if (wN < 3000) widths[i] = Math.max(widths[i], Math.min(20, v.length * 1.15 + 3)); }
        else { cx += cS(rr, i, sst.id(v), S.text); if (wN < 3000) widths[i] = Math.max(widths[i], Math.min(48, tw(v) + 2)); }
      }
      wN++;
      return cx;
    }
    var listSheet = { name: x.listName || '목록', primary: true };
    var drained = false;
    var feed = async function* () { // 목록 시트를 쓰면서(또는 쓰지 않고) 모든 줄을 읽는다
      for await (var b of batches) {
        var rows = b.rows, i0 = 0;
        if (firstBatch) { i0 = 1; firstBatch = false; }
        else if (b.part >= partHead.length) { // 다음 조각 파일: 머리글이 다르면 첫 조각 열 순서에 맞춘다
          var hh = rows[0].map(function (c) { return c.trim(); }); partHead.push(hh); i0 = 1;
          b.mapper = hh.map(function (c) { return head.indexOf(c); });
        }
        var mp = b.mapper || (b.part > 0 ? partHead[b.part].map(function (c) { return head.indexOf(c); }) : null);
        var out = [];
        for (var i = i0; i < rows.length; i++) {
          var r = rows[i]; if (r.length < 2 && !r[0]) continue;
          if (mp) { var rr = new Array(head.length); mp.forEach(function (j, k) { if (j >= 0) rr[j] = r[k]; }); r = rr; }
          account(r); nRows++; out.push(r);
        }
        if (nRows % 20000 < out.length) { ctx.prog('자료 읽는 중 ' + Math.min(99, Math.round(nRows / Math.max(1, f.rows) * 100)) + '%'); await new Promise(function (res) { setTimeout(res, 0); }); }
        yield out;
      }
      drained = true;
    };
    if (!tooBig) {
      listSheet.gen = async function* () {
        // 머리 너비는 미리 알 수 없으므로 목록은 넉넉한 기본 너비 뒤에 실제 너비로 고쳐 쓰지 않고, 처음 3,000줄로 잡은 너비를 쓴다 → 먼저 3,000줄을 모은다
        var pre = [], src = feed(), n0 = 0;
        for (;;) { var nx = await src.next(); if (nx.done) break; pre.push(nx.value); n0 += nx.value.length; if (n0 >= 3000) break; }
        var rr = 2, body = '';
        pre.forEach(function (rows) { rows.forEach(function (r) { body += rowXml(rr, cellsOf(r, rr)); rr++; }); });
        var hx = ''; cols.forEach(function (c, i) { hx += cS(1, i, sst.id(c.label), S.hl); });
        yield sheetHead({ freeze: { x: x.freezeX || 0, y: 1 }, cols: widths, tab: false }) + rowXml(1, hx, 30) + body;
        body = '';
        for (;;) {
          var nx2 = await src.next(); if (nx2.done) break;
          for (var k = 0; k < nx2.value.length; k++) { body += rowXml(rr, cellsOf(nx2.value[k], rr)); rr++; }
          if (body.length > 1 << 20) { yield body; body = ''; }
        }
        listSheet.lastRow = rr - 1;
        yield body + sheetTail({ filter: 'A1:' + colL(cols.length - 1) + Math.max(2, rr - 1) });
      };
      ctx.sheets.push(listSheet);
      ctx.sheetGuide.push([listSheet.name, '원자료 한 줄을 그대로 한 줄로 옮긴 목록입니다. 열 이름을 읽기 쉽게 바꾸고 숫자는 숫자 칸으로 넣었습니다. 1번째 줄의 거르기(▼) 단추로 지역·구분을 골라 보세요.']);
    }
    ctx.drain = async function () { if (tooBig || !drained) { if (tooBig) ctx.prog('자료 읽는 중…'); for await (var _ of feed()) { /* 집계만 */ } } }; // eslint-disable-line no-unused-vars
    ctx.after = function () { // 목록을 다 읽은 뒤: 사실·요약·그래프
      ctx.facts.push(['줄 수', fmtN(nRows) + '줄' + (tooBig ? ' — 칸이 많아(' + fmtN(nRows * cols.length) + '칸) 엑셀에는 요약만 담고 목록 전체는 원본 CSV로 받으세요' : '')]);
      ctx.facts.push(['열(항목)', cols.length + '개: ' + cols.map(function (c) { return c.label; }).join(', ')]);
      var rn = cols.filter(function (c) { return c.label !== c.raw; });
      if (rn.length) ctx.facts.push(['열 이름 바꿈', '원자료 이름 → 이 파일의 이름: ' + rn.map(function (c) { return c.raw + ' → ' + c.label; }).join(', ') + '. 나머지 열은 원자료 이름 그대로입니다.']);
      if (tooBig) ctx.notes.push('목록 전체(' + fmtN(nRows) + '줄)는 엑셀 한 시트에 넣기에 커서 이 파일에는 「' + (sums ? sums.by.join('·') + '별 요약' : '요약') + '」만 담았습니다. 목록은 같은 카드의 「CSV 원본」으로 받으면 엑셀에서 바로 열립니다.');
      // 요약 시트
      if (sumIdx && sumMap.size) {
        var catTop = Array.from(catCnt.entries()).sort(function (a, b) { return b[1] - a[1]; }), useCat = catTop.length > 1 && catTop.length <= 14;
        var catCols = useCat ? catTop.map(function (c) { return c[0]; }) : [];
        var lab = sums.by.map(function (k) { return ren[k] || k; }), ms = (sums.measures || []).map(function (k) { return ren[k] || k; });
        var heads = lab.concat([sums.countLabel || '개수']).concat(ms.map(function (m) { return m + ' 합계'; })).concat(catCols.map(function (c) { return c; }));
        var list = Array.from(sumMap.values());
        var sumSheet = { name: x.sumName || (lab.join('·') + '별'), rowsOut: list.length };
        var tot = { n: 0, m: ms.map(function () { return 0; }), cat: new Map() };
        list.forEach(function (o) { tot.n += o.n; o.m.forEach(function (v, j) { tot.m[j] += v; }); o.cat.forEach(function (v, k) { tot.cat.set(k, (tot.cat.get(k) || 0) + v); }); });
        sumSheet.gen = async function* () {
          var w = heads.map(function (hh, i) { if (i >= lab.length) return Math.max(10, Math.min(22, tw(hh) + 2)); var m = Math.max(8, tw(hh) + 2); list.forEach(function (o) { m = Math.max(m, tw(o.k[i]) + 2); }); return Math.min(40, m); });
          var x0 = sheetHead({ freeze: { x: lab.length, y: 4 }, cols: w }) + rowXml(1, cS(1, 0, sst.id(clean(f.stat) + ' — ' + sumSheet.name + ' 요약'), S.title), 22) +
            rowXml(2, cS(2, 0, sst.id('목록의 줄을 ' + lab.join('·') + '마다 세고 더한 표입니다' + (useCat ? '(오른쪽은 ' + (ren[sums.cat] || sums.cat) + '별 개수)' : '') + '. 맨 위 줄은 전체 합계입니다.'), S.note));
          var hx = ''; heads.forEach(function (hh, i) { hx += cS(4, i, sst.id(hh), i < lab.length ? S.hl : S.hc); });
          x0 += rowXml(4, hx, 30);
          var tx = cS(5, 0, sst.id('전체'), S.bold); tx += cN(5, lab.length, tot.n, numStyle(0));
          tot.m.forEach(function (v, j) { tx += cN(5, lab.length + 1 + j, +v.toFixed(6), numStyle(0)); });
          catCols.forEach(function (c, j) { tx += cN(5, lab.length + 1 + ms.length + j, tot.cat.get(c) || 0, numStyle(0)); });
          var buf = x0 + rowXml(5, tx), rr = 6;
          list.forEach(function (o) {
            var cx = ''; o.k.forEach(function (v, i) { if (v) cx += cS(rr, i, sst.id(v), S.text); });
            cx += cN(rr, lab.length, o.n, numStyle(0));
            o.m.forEach(function (v, j) { cx += cN(rr, lab.length + 1 + j, +v.toFixed(6), numStyle(0)); });
            catCols.forEach(function (c, j) { var v = o.cat.get(c); if (v) cx += cN(rr, lab.length + 1 + ms.length + j, v, numStyle(0)); });
            buf += rowXml(rr, cx); rr++;
          });
          yield buf + sheetTail({ filter: 'A4:' + colL(heads.length - 1) + (rr - 1) });
        };
        ctx.sheets.push(sumSheet);
        ctx.sheetGuide.push([sumSheet.name, lab.join('·') + '마다 개수' + (ms.length ? '와 ' + ms.join('·') + ' 합계' : '') + '를 센 요약표입니다' + (useCat ? '(오른쪽 열은 ' + (ren[sums.cat] || sums.cat) + '별 개수)' : '') + '.']);
        if (catTop.length > 1) ctx.facts.push([(ren[sums.cat] || sums.cat) + '별', catTop.slice(0, 10).map(function (c) { return c[0] + ' ' + fmtN(c[1]); }).join(', ') + (catTop.length > 10 ? ' …(모두 ' + catTop.length + '가지)' : '')]);
      }
      // 그래프
      var C = chartSpec;
      if (C && C.I && C.I.x >= 0 && chartAcc.size) {
        var mp = chartAcc.get(C.I.latest >= 0 ? latestMax : '') || new Map(), arr = [];
        mp.forEach(function (a, k) { var v = C.agg === 'count' ? a.n : C.agg === 'sum' ? a.s : C.agg === 'avg' ? (a.n ? a.s / a.n : null) : C.agg === 'last' ? a.last : a.first; if (v != null && isFinite(v)) arr.push({ n: k, v: v }); });
        if (C.type === 'line') arr.sort(function (a, b) { return a.n < b.n ? -1 : a.n > b.n ? 1 : 0; });
        else { if (C.skipTot !== false) arr = arr.filter(function (q) { return !TOT.test(q.n); }); arr.sort(function (a, b) { return b.v - a.v; }); arr = arr.slice(0, C.top || 20); }
        if (C.type === 'line' && C.pf) arr.forEach(function (q) { q.n = perLabel(q.n, C.pf); });
        var yl = C.y ? (ren[C.y] || C.y) : '개수', xl = ren[C.x] || C.x;
        var t = (C.title || (xl + '별 ' + yl)) + (C.I.latest >= 0 && latestMax ? ' (' + (C.latestLabel ? perLabel(latestMax, C.latestLabel) : latestMax) + ')' : '');
        var dmax = 0; arr.forEach(function (q) { var s = String(q.v); var i = s.indexOf('.'); if (i >= 0) dmax = Math.max(dmax, Math.min(2, s.length - i - 1)); });
        if (arr.length >= 2) ctx.charts.push({ type: C.type || 'bar', title: t, name: yl, cats: arr.map(function (q) { return q.n; }), vals: arr.map(function (q) { return C.agg === 'avg' ? +q.v.toFixed(2) : q.v; }), fmt: dmax ? '#,##0.' + '00'.slice(0, dmax) : '#,##0', head: [xl, yl] });
      }
    };
    if (tooBig) { await ctx.drain(); ctx.after(); }
    else { ctx.afterWrite = true; }
  }

  /* ───────── 설명 시트 ───────── */
  function explainSheet(ctx) {
    var f = ctx.f, g = ctx.g, sst = ctx.sst, rows = [], links = [];
    var now = ctx.now, today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    var W = 96;
    var ht = function (t, w) { var lines = String(t).split('\n').reduce(function (a, ln) { return a + Math.max(1, Math.ceil(tw(ln) / (w * 0.92))); }, 0); return Math.min(409, Math.max(18, lines * 15 + 4)); };
    rows.push({ t: 'title', a: clean(f.stat) });
    rows.push({ t: 'muted', a: (f.org || '') + ' · ' + (f.period || '') + ' · 원자료 ' + fmtN(f.rows || 0) + '줄 · 받은 날 ' + today });
    rows.push({ t: 'gap' });
    rows.push({ t: 'sec', a: '이 자료는' });
    if (g.what) rows.push({ t: 'kv', a: '무엇인가요', b: g.what });
    if (g.use) rows.push({ t: 'kv', a: '무엇을 알 수 있나요', b: g.use });
    if (g.note) rows.push({ t: 'kv', a: '알아둘 점', b: g.note });
    if (f.scope) rows.push({ t: 'kv', a: '담긴 범위', b: f.scope });
    rows.push({ t: 'gap' });
    rows.push({ t: 'sec', a: '담긴 내용(이 파일을 만들 때 원자료에서 센 값)' });
    ctx.facts.forEach(function (q) { rows.push({ t: 'kv', a: q[0], b: q[1] }); });
    rows.push({ t: 'gap' });
    rows.push({ t: 'sec', a: '시트 안내' });
    ctx.sheetGuide.forEach(function (q) { rows.push({ t: 'kv', a: q[0], b: q[1] }); });
    if (ctx.charts.length) rows.push({ t: 'kv', a: '한눈에', b: '원자료 값으로 그린 그래프 ' + ctx.charts.length + '개와 그 그래프 자료입니다: ' + ctx.charts.map(function (c) { return '「' + c.title + '」'; }).join(', ') + '.' });
    ctx.notes.forEach(function (n) { rows.push({ t: 'kv', a: '참고', b: n }); });
    rows.push({ t: 'gap' });
    rows.push({ t: 'sec', a: '원본과 원본 출처' });
    rows.push({ t: 'kv', a: '작성 기관', b: f.org || '' });
    rows.push({ t: 'kv', a: '통계·자료 이름', b: clean(f.stat) });
    if (f.url) rows.push({ t: 'link', a: '원 사이트', b: f.url });
    if (f.lic) rows.push({ t: 'kv', a: '이용 조건', b: f.lic });
    rows.push({ t: 'kv', a: '원본 파일', b: (f.name || '') + '.csv — 같은 카드의 「CSV 원본」 단추로 받을 수 있습니다(기관이 공개한 값 그대로, 한 줄에 값 하나인 꼴 포함).' });
    rows.push({ t: 'kv', a: '정리한 곳', b: '박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr). 이 엑셀은 원본 CSV의 값을 바꾸지 않고 보기 쉽게 배치·서식만 바꾼 것입니다. 인용할 때는 원 작성 기관을 출처로 적어 주세요.' });
    var sh = { name: '설명', primary: false, links: links };
    sh.gen = async function* () {
      var x = sheetHead({ cols: [22, W], tab: true, grid: false }), r = 1;
      rows.forEach(function (q) {
        if (q.t === 'title') x += rowXml(r, cS(r, 0, sst.id(q.a), S.title), 26);
        else if (q.t === 'muted') x += rowXml(r, cS(r, 0, sst.id(q.a), S.note));
        else if (q.t === 'sec') x += rowXml(r, cS(r, 0, sst.id(q.a), S.sec) + '<c r="B' + r + '" s="' + S.sec + '"/>', 22);
        else if (q.t === 'kv') x += rowXml(r, cS(r, 0, sst.id(q.a), S.key) + cS(r, 1, sst.id(q.b), S.body), ht(q.b, W));
        else if (q.t === 'link') { x += rowXml(r, cS(r, 0, sst.id(q.a), S.key) + cS(r, 1, sst.id(q.b), S.link), ht(q.b, W)); links.push({ ref: 'B' + r, url: q.b }); }
        r++;
      });
      yield x + sheetTail({ links: links });
    };
    return sh;
  }

  /* ───────── 한눈에(그래프) 시트 ───────── */
  function chartSheet(ctx) {
    var sst = ctx.sst, name = '한눈에', anchors = [], r = 4, x = '', cols = [16, 14, 3, 3];
    ctx.charts.forEach(function (ch) { cols[1] = Math.max(cols[1], Math.min(26, tw(ch.head[1]) + 2)); });
    var blocks = ctx.charts.map(function (ch) {
      var r0 = r, hdr = rowXml(r, cS(r, 0, sst.id(ch.head[0]), S.hl) + cS(r, 1, sst.id(ch.head[1]), S.hc), Math.max(30, 15 * Math.ceil(tw(ch.head[1]) / (cols[1] * 0.9)) + 6));
      var body = '';
      var dcs = ch.dec != null ? ch.dec : ch.vals.reduce(function (a, v) { return Math.max(a, Math.min(4, (String(v).split('.')[1] || '').length)); }, 0);
      ch.cats.forEach(function (c, i) { var rr = r + 1 + i; body += rowXml(rr, cS(rr, 0, sst.id(c), S.text) + cN(rr, 1, ch.vals[i], numStyle(dcs))); });
      ch.sheet = name; ch.nameRef = '$B$' + r; ch.catRef = '$A$' + (r + 1) + ':$A$' + (r + ch.cats.length); ch.valRef = '$B$' + (r + 1) + ':$B$' + (r + ch.cats.length);
      cols[0] = Math.max(cols[0], Math.min(30, ch.cats.reduce(function (a, c) { return Math.max(a, tw(c) + 2); }, 0)));
      var hgt = ch.type === 'bar' ? Math.max(18, Math.round(ch.cats.length * 1.25) + 6) : 20;
      anchors.push({ c0: 3, r0: r0 - 1, c1: 13, r1: r0 - 1 + hgt });
      r = Math.max(r + ch.cats.length + 2, r0 + hgt + 2);
      return hdr + body;
    });
    var sh = { name: name, drawing: anchors.length > 0, anchors: anchors };
    sh.gen = async function* () {
      x = sheetHead({ cols: cols.concat([10, 10, 10, 10, 10, 10, 10, 10, 10, 10]), grid: false }) +
        rowXml(1, cS(1, 0, sst.id('한눈에 보기'), S.title), 24) +
        rowXml(2, cS(2, 0, sst.id('그래프는 원자료 값으로 그렸고, 그래프에 쓴 값은 왼쪽 표에 있습니다. 그래프를 누르면 엑셀에서 모양을 바꿀 수 있습니다.'), S.note));
      yield x + blocks.join('') + sheetTail({ drawing: anchors.length > 0 });
    };
    return sh;
  }

  /* ───────── 묶기 ───────── */
  async function assemble(ctx) {
    var zip = new Zip(), sst = ctx.sst, f = ctx.f;
    // 시트 순서: 설명, (표들/목록), (요약), 한눈에 — 데이터 시트를 먼저 써야 사실·그래프가 정해진다
    var data = ctx.sheets.slice();
    var wrote = {};
    for (var i = 0; i < data.length; i++) {
      ctx.prog(data.length > 1 ? '엑셀 쓰는 중(' + (i + 1) + '/' + data.length + ')…' : '엑셀 쓰는 중…');
      await zip.add('xl/worksheets/sheet' + (i + 2) + '.xml', data[i].gen());
      wrote[i] = 1;
      if (ctx.afterWrite && i === 0) { ctx.afterWrite = false; await ctx.drain(); ctx.after(); data = ctx.sheets.slice(); }
    }
    if (ctx.afterWrite) { ctx.afterWrite = false; await ctx.drain(); ctx.after(); data = ctx.sheets.slice(); for (; i < data.length; i++) await zip.add('xl/worksheets/sheet' + (i + 2) + '.xml', data[i].gen()); }
    var cs = ctx.charts.length ? chartSheet(ctx) : null, ex = explainSheet(ctx);
    var all = [ex].concat(data); if (cs) all.push(cs);
    var csN = cs ? all.length : 0;
    if (cs) {
      await zip.add('xl/worksheets/sheet' + csN + '.xml', cs.gen());
      await zip.add('xl/worksheets/_rels/sheet' + csN + '.xml.rels', rels([{ id: 'rIdD1', type: RT + 'drawing', target: '../drawings/drawing1.xml' }]));
      await zip.add('xl/drawings/drawing1.xml', drawingXml(cs.anchors));
      await zip.add('xl/drawings/_rels/drawing1.xml.rels', rels(ctx.charts.map(function (c, k) { return { id: 'rId' + (k + 1), type: RT + 'chart', target: '../charts/chart' + (k + 1) + '.xml' }; })));
      for (var k = 0; k < ctx.charts.length; k++) await zip.add('xl/charts/chart' + (k + 1) + '.xml', chartXml(ctx.charts[k]));
    }
    await zip.add('xl/worksheets/sheet1.xml', ex.gen());
    if (ex.links.length) await zip.add('xl/worksheets/_rels/sheet1.xml.rels', rels(ex.links.map(function (l, k) { return { id: 'rIdL' + (k + 1), type: RT + 'hyperlink', target: l.url, ext: 1 }; })));
    // 이름 겹침 정리
    var seen = {}; all.forEach(function (s, j) { s.name = sheetName(s.name, j); var n = s.name, k = 2; while (seen[n]) n = s.name.slice(0, 27) + ' ' + k++; seen[n] = 1; s.name = n; });
    await zip.add('xl/sharedStrings.xml', sst.xml());
    await zip.add('xl/styles.xml', stylesXml());
    await zip.add('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<workbookPr/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000" activeTab="0"/></bookViews><sheets>' +
      all.map(function (s, j) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (j + 1) + '" r:id="rId' + (j + 1) + '"/>'; }).join('') + '</sheets><calcPr calcId="191029"/></workbook>');
    await zip.add('xl/_rels/workbook.xml.rels', rels(all.map(function (s, j) { return { id: 'rId' + (j + 1), type: RT + 'worksheet', target: 'worksheets/sheet' + (j + 1) + '.xml' }; })
      .concat([{ id: 'rIdS', type: RT + 'styles', target: 'styles.xml' }, { id: 'rIdT', type: RT + 'sharedStrings', target: 'sharedStrings.xml' }])));
    var iso = ctx.now.toISOString().replace(/\.\d+Z$/, 'Z');
    await zip.add('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + esc(clean(f.stat)) + '</dc:title><dc:subject>' + esc(f.org || '') + '</dc:subject><dc:creator>gbstatistics.kr</dc:creator><dc:description>' + esc('원자료: ' + (f.org || '') + ' ' + (f.url || '')) + '</dc:description>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + iso + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + iso + '</dcterms:modified></cp:coreProperties>');
    await zip.add('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>gbstatistics.kr</Application></Properties>');
    await zip.add('_rels/.rels', rels([{ id: 'rId1', type: RT + 'officeDocument', target: 'xl/workbook.xml' },
      { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' },
      { id: 'rId3', type: RT + 'extended-properties', target: 'docProps/app.xml' }]));
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      all.map(function (s, j) { return '<Override PartName="/xl/worksheets/sheet' + (j + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
      (cs ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
        ctx.charts.map(function (c, k) { return '<Override PartName="/xl/charts/chart' + (k + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>'; }).join('') : '') +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
    await zip.add('[Content_Types].xml', ct);
    ctx.prog('');
    return zip.blob();
  }

  var GX = { build: function (f, g, opt) { return build(f, g, opt); }, _csvBatches: csvBatches, _perType: perType, _perLabel: perLabel, CAP: { pivot: PIVOT_CAP, list: LIST_CAP } };
  if (typeof module !== 'undefined' && module.exports) module.exports = GX; else root.GBXLSX = GX;
})(typeof self !== 'undefined' ? self : this);
