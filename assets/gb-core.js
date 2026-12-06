/* gbstatistics.kr 공통 기반 모듈(모든 화면이 맨 먼저 읽음, 표준 자바스크립트만)
 *  - 문자 이스케이프: GB.escapeXml(한글·엑셀 파일), GB.escapeHtml(화면)
 *  - 법적 고지 바닥글: GB.LegalFooter() — 화면 맨 아래에 비공식 고지·출처 면책·저작권 세 줄
 *  - 출처 줄: GB.DataSourceFooter({ source, period }) → "출처: … | 기준 시점: …"
 *  - 내려받기 파일 끝 줄: GB.exportFooter(source) → [출처 | 생성 일시 | 면책]
 */
(function (root) {
  "use strict";
  var GB = root.GB || (root.GB = {});
  var doc = root.document;

  /* ── 이스케이프 ── */
  var XML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
  var HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  /* XML 1.0에 쓸 수 없는 제어 문자(탭·줄바꿈 제외)는 지운다 */
  GB.escapeXml = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return XML[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, ""); };
  GB.escapeHtml = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return HTML[c]; }); };

  /* ── 날짜 ── */
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  GB.stamp = function (d) { d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()); };

  /* ── 고지 문구(한 곳에서만 고친다) ── */
  GB.LEGAL = [
    "본 사이트(gbstatistics.kr)는 비영리 연구·분석 목적으로 개인이 운영하는 플랫폼이며, 경상북도·통계청·한국은행 등 특정 공공기관의 공식 사이트가 아닙니다.",
    "제공되는 모든 데이터는 통계청(KOSIS·MDIS 집계치), 한국은행(ECOS), 국토교통부 등 공개된 공공데이터를 기반으로 가공되었으며, 데이터의 정확성·최신성이나 이를 활용한 정책·투자·부동산 의사결정의 최종 책임은 이용자 본인에게 있습니다.",
    "© 2026 gbstatistics.kr. 무단 복제 및 상업적 재배포 금지."
  ];
  GB.EXPORT_NOTICE = "비영리 개인 운영 플랫폼(gbstatistics.kr)이 공개 공공데이터를 가공한 자료로, 공공기관의 공식 자료가 아니며 이를 활용한 의사결정의 책임은 이용자에게 있음";

  /* 내려받기 파일 맨 끝 줄: [출처 | 생성 일시 | 면책] */
  GB.exportFooter = function (source) {
    return "출처: " + (source || "공공데이터(각 표·그림에 적은 기관 원자료)") + " | 생성 일시: " + GB.stamp() + " | " + GB.EXPORT_NOTICE;
  };

  /* 엑셀 문서 속성(docProps/core.xml): 작성자 gbstatistics.kr, 주제·설명에 [출처 | 생성 일시 | 면책] */
  GB.XLSX_CORE_CT = '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>';
  GB.XLSX_CORE_REL = '<Relationship Id="rIdCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>';
  GB.xlsxCore = function (footer) {
    var e = GB.escapeXml, now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      "<dc:creator>gbstatistics.kr</dc:creator><cp:lastModifiedBy>gbstatistics.kr</cp:lastModifiedBy><dc:subject>" + e(footer) + "</dc:subject><dc:description>" + e(GB.EXPORT_NOTICE) + "</dc:description>" +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + "</dcterms:modified></cp:coreProperties>";
  };

  /* ── 모양(한 번만 넣음) ── */
  var CSS = [
    ".gb-legal{border-top:1px solid var(--line,#dfe3ea);margin-top:28px;padding:16px 16px calc(18px + env(safe-area-inset-bottom));font-size:12.5px;line-height:1.65;color:var(--muted,#4b5565)}",
    ".gb-legal .gb-in{max-width:1180px;margin:0 auto}",
    ".gb-legal p{margin:0 0 4px}",
    ".gb-legal p:last-child{margin:6px 0 0;color:var(--ink,#2b3442);font-weight:600}",
    "footer .gb-legal{border-top:0;margin-top:6px;padding:8px 0 0;flex-basis:100%;width:100%}",
    ".gb-src{margin:8px 0 0;font-size:12px;line-height:1.55;color:var(--muted,#4b5565)}",
    ".gb-badge{display:inline-block;padding:1px 7px;border-radius:9px;background:#fff4d6;border:1px solid #e2c46e;color:#5b4512;font-size:11.5px;font-weight:600;vertical-align:1px}",
    "@media print{.gb-legal{font-size:9pt;color:#333}}"
  ];
  GB.addCss = function (id, rules) {
    if (!doc || doc.getElementById(id)) return;
    var st = doc.createElement("style"); st.id = id; st.textContent = rules.join("\n");
    (doc.head || doc.documentElement).appendChild(st);
  };

  /* 법적 고지 바닥글: 화면에 이미 있으면 다시 만들지 않는다. host(기존 footer 안 등)를 주면 그 안에 넣는다 */
  GB.LegalFooter = function (host) {
    if (!doc || doc.querySelector(".gb-legal")) return doc && doc.querySelector(".gb-legal");
    GB.addCss("gb-core-css", CSS);
    var f = doc.createElement(host ? "div" : "footer");
    f.className = "gb-legal";
    if (!host) f.setAttribute("role", "contentinfo");
    f.setAttribute("aria-label", "법적 고지");
    var inner = doc.createElement("div"); inner.className = "gb-in";
    GB.LEGAL.forEach(function (t) { var p = doc.createElement("p"); p.textContent = t; inner.appendChild(p); });
    f.appendChild(inner);
    (host || doc.body).appendChild(f);
    return f;
  };

  /* 출처 줄: 표·그림 바로 아래에 붙인다. el 을 주면 그 뒤에 넣고, 같은 자리에 있던 출처 줄은 바꾼다 */
  GB.DataSourceFooter = function (o, el) {
    GB.addCss("gb-core-css", CSS);
    var p = doc.createElement("p"); p.className = "gb-src";
    p.textContent = "출처: " + (o && o.source ? o.source : "-") + " | 기준 시점: " + (o && o.period ? o.period : "-");
    if (o && o.stale) { var b = doc.createElement("span"); b.className = "gb-badge"; b.textContent = "저장해 둔 자료"; b.title = "서버에 닿지 못해 이 기기에 저장해 둔 지난 자료를 보여 주고 있습니다."; p.appendChild(doc.createTextNode(" ")); p.appendChild(b); }
    if (el) {
      var nx = el.nextElementSibling;
      if (nx && nx.classList && nx.classList.contains("gb-src")) nx.parentNode.replaceChild(p, nx);
      else el.parentNode.insertBefore(p, el.nextSibling);
    }
    return p;
  };

  function boot() {
    var ft = doc.querySelector("body > footer:not(.gb-legal)");
    GB.LegalFooter(ft ? (ft.querySelector(".wrap") || ft) : null);
  }
  if (doc) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot); else boot();
  }
})(this);
