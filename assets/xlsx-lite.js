/* 작은 엑셀(.xlsx) 작성기: 외부 라이브러리 없이 브라우저에서 만든다(무압축 ZIP).
 * XLSX.download(파일명, [{name:"시트", rows:[[...],...], head:행번호(굵게, 0부터), widths:[열 너비]}])
 * 시각화(값은 바꾸지 않고 보이는 모양만): 머리글로 열 성격을 알아내
 *   - 수익률·등락률·증가율 열: 파랑(하락)–흰색–빨강(상승) 색 척도(0 기준)
 *   - 시가총액·거래대금·매출액·비중·기업 수 열: 막대(데이터 막대)
 *   - 천 단위 구분 기호·소수 둘째 자리 표시, 머리글 줄 거르기 단추, 제목 줄 강조
 *   - 행이 60개 이하인 요약 시트에는 엑셀 차트(가로 막대)를 표 오른쪽에 붙임
 *   시트 옵션: viz:false(끔) · chart:false(차트 끔) · charts:[{title,cat,val,type:"bar"|"col"|"line",from,to}] · heat:{c0,c1,mid}(행렬 색) */
(function (root) {
  "use strict";
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  var enc = new TextEncoder();
  // XML 5종(& < > " ') 이스케이프·제어 문자 제거(assets/gb-core.js GB.escapeXml 과 같은 규칙)
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ""); }
  function colName(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; }
  var DIV = /수익률|등락률|증가율|대비|변화율|\(%p\)|%p|초과/, BAR = /시가총액|거래대금|매출액|영업이익\(|순이익\(|기업 수|종목 수|상장기업|비중|자산총계|자본총계/, PCT = /%|배\)|비율|PER|PBR|PEG|ROE|LQ|입지계수/, INT = /원\)|원,|\(주\)|억 원|백만 원|거래량|수\)|기업 수|종목 수|상장기업|유가증권시장|코스닥시장|상승 종목/;
  function plan(sh) {
    if (sh.viz === false || /출처|이용조건|방법/.test(sh.name)) return null;
    var hr = typeof sh.head === "number" ? sh.head : null; if (hr === null || hr < 0 || !sh.rows[hr]) return null;
    var H = sh.rows[hr], r0 = hr + 1, r1 = sh.rows.length - 1; if (r1 < r0) return null;
    var raw = /원자료/.test(sh.name), cols = [];
    H.forEach(function (h, ci) {
      h = String(h || ""); var num = 0, txt = 0;
      for (var r = r0; r <= Math.min(r1, r0 + 200); r++) { var v = sh.rows[r][ci]; if (typeof v === "number" && isFinite(v)) num++; else if (v !== null && v !== undefined && v !== "") txt++; }
      var c = { ci: ci, h: h, num: num > txt && num > 0 };
      if (c.num) { c.fmt = INT.test(h) && !PCT.test(h) ? 3 : 4; if (/연도|년$|^연도|사업연도|코드/.test(h)) c.fmt = 0; if (!raw) { if (DIV.test(h)) c.div = 1; else if (BAR.test(h)) c.bar = 1; } }
      cols.push(c);
    });
    return { hr: hr, r0: r0, r1: r1, cols: cols, raw: raw };
  }
  function absRef(sh, c, r) { return "'" + String(sh.name).slice(0, 31).replace(/'/g, "''") + "'!$" + colName(c) + "$" + (r + 1); }
  function autoCharts(sh, P) {
    if (sh.chart === false || !P || P.raw) return [];
    if (sh.charts) return sh.charts;
    var n = P.r1 - P.r0 + 1; if (n < 2 || n > 60) return [];
    var tx = P.cols.filter(function (c) { return !c.num; }), cat = tx.filter(function (c) { return /^(업종|권역|시도|시군구|종목명|기업명|기업|지역|묶음)$|업종명|이름/.test(c.h); })[0] || tx.filter(function (c) { return !/코드/.test(c.h); })[0] || tx[0]; if (!cat) return [];
    var dv = P.cols.filter(function (c) { return c.div; }), pick = function (re) { return dv.filter(function (c) { return re.test(c.h); })[0]; };
    var v = pick(/지정 기간/) || pick(/(^|[^0-9])1년/) || pick(/누적/) || dv[dv.length - 1] || P.cols.filter(function (c) { return c.bar; })[0]; if (!v) return [];
    var to = Math.min(P.r1, P.r0 + 29), t = String(sh.rows[0] && sh.rows[0][0] || sh.name);
    return [{ title: v.h + (n > 30 ? " (위 30개)" : ""), sub: t, cat: cat.ci, val: [v.ci], from: P.r0, to: to, type: "bar" }];
  }
  function sheetXml(sh, P, hasDrawing) {
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
    var heads = [].concat(sh.head === undefined ? [] : sh.head), fm = {};
    x += '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>';
    if (P) P.cols.forEach(function (c) { if (c.fmt) fm[c.ci] = c.fmt; });
    if (sh.freeze !== undefined) x += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + sh.freeze + '" topLeftCell="A' + (sh.freeze + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    if (sh.widths) x += "<cols>" + sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join("") + "</cols>";
    x += "<sheetData>";
    sh.rows.forEach(function (r, ri) {
      var hd = heads.indexOf(ri) >= 0, st = hd ? ' s="1"' : P && ri === 0 && P.hr > 0 ? ' s="5"' : "";
      x += '<row r="' + (ri + 1) + '">';
      r.forEach(function (v, ci) {
        if (v === null || v === undefined || v === "") return;
        var ref = colName(ci) + (ri + 1);
        if (typeof v === "number" && isFinite(v)) x += '<c r="' + ref + '"' + (st || (P && ri > P.hr && fm[ci] ? ' s="' + fm[ci] + '"' : "")) + "><v>" + v + "</v></c>";
        else x += '<c r="' + ref + '" t="inlineStr"' + st + '><is><t xml:space="preserve">' + esc(v) + "</t></is></c>";
      });
      x += "</row>";
    });
    if (FOOT) x += '<row r="' + (sh.rows.length + 2) + '"><c r="A' + (sh.rows.length + 2) + '" t="inlineStr"><is><t xml:space="preserve">' + esc(FOOT) + "</t></is></c></row>"; // 시트 맨 아래: [출처 | 생성 일시 | 면책]
    x += "</sheetData>";
    if (P) {
      x += '<autoFilter ref="A' + (P.hr + 1) + ":" + colName(P.cols.length - 1) + (P.r1 + 1) + '"/>';
      var pr = 1;
      P.cols.forEach(function (c) {
        var rg = colName(c.ci) + (P.r0 + 1) + ":" + colName(c.ci) + (P.r1 + 1), ab = "$" + colName(c.ci) + "$" + (P.r0 + 1) + ":$" + colName(c.ci) + "$" + (P.r1 + 1);
        if (c.div) x += '<conditionalFormatting sqref="' + rg + '"><cfRule type="colorScale" priority="' + (pr++) + '"><colorScale><cfvo type="formula" val="MIN(0,PERCENTILE(' + ab + ',0.03))"/><cfvo type="num" val="0"/><cfvo type="formula" val="MAX(0,PERCENTILE(' + ab + ',0.97))"/><color rgb="FF5B8BD0"/><color rgb="FFFFFFFF"/><color rgb="FFE0605A"/></colorScale></cfRule></conditionalFormatting>';
        else if (c.bar) x += '<conditionalFormatting sqref="' + rg + '"><cfRule type="dataBar" priority="' + (pr++) + '"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF7F9CC9"/></dataBar></cfRule></conditionalFormatting>';
      });
      if (sh.heat) { var hm = sh.heat, rg2 = colName(hm.c0) + (P.r0 + 1) + ":" + colName(hm.c1) + (P.r1 + 1);
        x += '<conditionalFormatting sqref="' + rg2 + '"><cfRule type="colorScale" priority="' + (pr++) + '"><colorScale>' + (hm.mid !== undefined ? '<cfvo type="min"/><cfvo type="num" val="' + hm.mid + '"/><cfvo type="percentile" val="95"/><color rgb="FF5B8BD0"/><color rgb="FFFFFFFF"/><color rgb="FFE0605A"/>' : '<cfvo type="min"/><cfvo type="percentile" val="95"/><color rgb="FFFFFFFF"/><color rgb="FF35557F"/>') + "</colorScale></cfRule></conditionalFormatting>"; }
    }
    x += '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>';
    if (hasDrawing) x += '<drawing r:id="rId1"/>';
    return x + "</worksheet>";
  }
  function rich(t, sz) { return '<c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="' + sz + '" b="1"/></a:pPr><a:r><a:rPr lang="ko-KR" sz="' + sz + '" b="1"><a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/></a:rPr><a:t>' + esc(t) + "</a:t></a:r></a:p></c:rich></c:tx>"; }
  var PAL = ["1F3A66", "C0392B", "2A9D8F", "E07B00", "7B4FA3", "5D6778"];
  function chartXml(sh, ch) {
    var n = ch.to - ch.from + 1, type = ch.type || "bar", line = type === "line";
    var cat = '<c:cat><c:strRef><c:f>' + esc(absRef(sh, ch.cat, ch.from) + ":$" + colName(ch.cat) + "$" + (ch.to + 1)) + "</c:f><c:strCache><c:ptCount val=\"" + n + '"/>';
    for (var i = 0; i < n; i++) cat += '<c:pt idx="' + i + '"><c:v>' + esc(sh.rows[ch.from + i][ch.cat] === undefined ? "" : sh.rows[ch.from + i][ch.cat]) + "</c:v></c:pt>";
    cat += "</c:strCache></c:strRef></c:cat>";
    var sers = ch.val.map(function (vc, k) {
      var col = PAL[k % PAL.length], hd = sh.rows[typeof sh.head === "number" ? sh.head : 0][vc];
      var v = '<c:val><c:numRef><c:f>' + esc(absRef(sh, vc, ch.from) + ":$" + colName(vc) + "$" + (ch.to + 1)) + '</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' + n + '"/>';
      for (var i = 0; i < n; i++) { var y = sh.rows[ch.from + i][vc]; if (typeof y === "number" && isFinite(y)) v += '<c:pt idx="' + i + '"><c:v>' + y + "</c:v></c:pt>"; }
      v += "</c:numCache></c:numRef></c:val>";
      var neg = "";
      if (!line && ch.val.length === 1) for (var j = 0; j < n; j++) { var yy = sh.rows[ch.from + j][vc]; if (typeof yy === "number" && yy < 0) neg += '<c:dPt><c:idx val="' + j + '"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="3E6DB5"/></a:solidFill></c:spPr></c:dPt>'; }
      var sp = line ? '<c:spPr><a:ln w="22225"><a:solidFill><a:srgbClr val="' + col + '"/></a:solidFill></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>' : '<c:spPr><a:solidFill><a:srgbClr val="' + (ch.val.length === 1 ? "C0392B" : col) + '"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>';
      return '<c:ser><c:idx val="' + k + '"/><c:order val="' + k + '"/><c:tx><c:strRef><c:f>' + esc(absRef(sh, vc, typeof sh.head === "number" ? sh.head : 0)) + '</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>' + esc(hd) + "</c:v></c:pt></c:strCache></c:strRef></c:tx>" + sp + neg + (line ? "" : '<c:dLbls><c:numFmt formatCode="#,##0.0" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="800"/></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr><c:showLegendKey val="0"/><c:showVal val="' + (ch.val.length === 1 && n <= 30 ? 1 : 0) + '"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>') + cat + v + (line ? '<c:smooth val="0"/>' : "") + "</c:ser>";
    }).join("");
    var body = line ? '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + sers + '<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>'
      : '<c:barChart><c:barDir val="' + (type === "col" ? "col" : "bar") + '"/><c:grouping val="clustered"/><c:varyColors val="0"/>' + sers + '<c:gapWidth val="45"/><c:axId val="111"/><c:axId val="222"/></c:barChart>';
    var horiz = type === "bar";
    var catAx = '<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="' + (horiz ? "maxMin" : "minMax") + '"/></c:scaling><c:delete val="0"/><c:axPos val="' + (horiz ? "l" : "b") + '"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln><a:solidFill><a:srgbClr val="9AA3B2"/></a:solidFill></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="850"/></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr><c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>' + (line ? '<c:tickLblSkip val="' + Math.max(1, Math.round(n / 8)) + '"/>' : "") + '<c:noMultiLvlLbl val="0"/></c:catAx>';
    var valAx = '<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="' + (horiz ? "t" : "l") + '"/><c:majorGridlines><c:spPr><a:ln><a:solidFill><a:srgbClr val="E3E7EE"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="800"/></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr><c:crossAx val="111"/><c:crosses val="' + (horiz ? "max" : "autoZero") + '"/><c:crossBetween val="between"/></c:valAx>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:title>' + rich(ch.title, 1100) + '<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' + body + catAx + valAx + '<c:spPr><a:noFill/></c:spPr></c:plotArea>' + (ch.val.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : "") + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="' + (line ? "span" : "gap") + '"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="CFD6E2"/></a:solidFill></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr><a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/></a:defRPr></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr></c:chartSpace>';
  }
  function drawingXml(sh, P, charts, base) {
    var c0 = (P ? P.cols.length : 8) + 1, r = P ? P.hr : 1, x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">';
    charts.forEach(function (ch, k) {
      var n = ch.to - ch.from + 1, h = ch.type === "bar" ? Math.max(16, Math.min(46, Math.round(n * 1.25) + 6)) : 22, at = ch.at || { col: c0, row: r };
      x += '<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>' + at.col + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + at.row + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>' + (at.col + (ch.w || 9)) + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + (at.row + h) + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (k + 2) + '" name="차트 ' + (k + 1) + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId' + (k + 1) + '"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
      r = at.row + h + 1;
    });
    return x + "</xdr:wsDr>";
  }
  /* 내려받기 파일 끝 줄(assets/gb-core.js GB.exportFooter): 출처는 '출처·방법' 시트의 출처·원자료 줄에서 찾는다 */
  var FOOT = "";
  function srcOf(sheets) {
    var out = [];
    sheets.forEach(function (sh) { (sh.rows || []).forEach(function (r) { if (r && /^(출처|원자료|자료|공장|지수)$/.test(String(r[0])) && typeof r[1] === "string" && r[1]) out.push(r[1]); }); });
    return out.slice(0, 3).join(" / ").slice(0, 300);
  }
  function build(sheets) {
    FOOT = root.GB && root.GB.exportFooter ? root.GB.exportFooter(srcOf(sheets) || null) : "";
    var files = [], P = sheets.map(plan), CH = sheets.map(function (s, i) { return autoCharts(s, P[i]); }), ct = "", nChart = 0, nDraw = 0, extra = [];
    sheets.forEach(function (s, i) {
      if (!CH[i].length) return; nDraw++;
      var dn = nDraw, rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
      CH[i].forEach(function (ch, k) { nChart++; extra.push(["xl/charts/chart" + nChart + ".xml", chartXml(s, ch)]); ct += '<Override PartName="/xl/charts/chart' + nChart + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>'; rels += '<Relationship Id="rId' + (k + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart' + nChart + '.xml"/>'; });
      extra.push(["xl/drawings/drawing" + dn + ".xml", drawingXml(s, P[i], CH[i])], ["xl/drawings/_rels/drawing" + dn + ".xml.rels", rels + "</Relationships>"], ["xl/worksheets/_rels/sheet" + (i + 1) + ".xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing' + dn + '.xml"/></Relationships>']);
      ct += '<Override PartName="/xl/drawings/drawing' + dn + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
    });
    files.push(["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + (root.GB ? root.GB.XLSX_CORE_CT : "") + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + ct + "</Types>"]);
    files.push(["_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' + (root.GB ? root.GB.XLSX_CORE_REL : "") + '</Relationships>']);
    files.push(["xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + esc(s.name.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets>" + (function () { var d = ""; sheets.forEach(function (s, i) { var p = P[i]; if (p) d += '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">' + esc(absRef(s, 0, p.hr) + ":$" + colName(p.cols.length - 1) + "$" + (p.r1 + 1)) + "</definedName>"; }); return d ? "<definedNames>" + d + "</definedNames>" : ""; })() + "</workbook>"]);
    files.push(["xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>']);
    files.push(["xl/styles.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="10"/><name val="맑은 고딕"/></font><font><b/><sz val="10"/><name val="맑은 고딕"/></font><font><b/><sz val="12"/><color rgb="FF102347"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8ECF3"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thin"><color rgb="FF102347"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf fontId="0" fillId="0" borderId="0" xfId="0"/><xf fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>']);
    sheets.forEach(function (s, i) { files.push(["xl/worksheets/sheet" + (i + 1) + ".xml", sheetXml(s, P[i], CH[i].length > 0)]); });
    if (root.GB && root.GB.xlsxCore) files.push(["docProps/core.xml", root.GB.xlsxCore(FOOT)]); // 문서 속성: 작성자·주제(출처·생성 일시·면책)
    files = files.concat(extra);
    var parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = enc.encode(f[1]), c = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
      cd.setUint32(16, c, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true); cd.setUint16(28, name.length, true); cd.setUint32(42, off, true);
      central.push(new Uint8Array(cd.buffer), name);
      off += 30 + name.length + data.length;
    });
    var csize = central.reduce(function (s, a) { return s + a.length; }, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  var busyDl = false;
  function download(fname, sheets) {
    if (busyDl) return; // 연타 잠금(isExporting)
    busyDl = true;
    try {
      var url = URL.createObjectURL(build(sheets)), a = document.createElement("a");
      a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      if (root.GB && root.GB.toast) root.GB.toast("3/3 다운로드 완료 · " + fname);
    } finally { setTimeout(function () { busyDl = false; }, 800); }
  }
  var api = { build: build, download: download, crc32: crc32 };
  if (typeof module === "object" && module.exports) module.exports = api; else root.XLSX_LITE = api;
})(typeof self !== "undefined" ? self : this);
