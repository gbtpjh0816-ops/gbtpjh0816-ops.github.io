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

  /* ── 화면 HTML 정제(XSS 방어) ──
   * 화면 코드가 innerHTML 등에 넣는 글자에서 실행될 수 있는 것(<script>, on… 속성, javascript: 주소, <iframe>·<object>·<embed>)을 지운다.
   * 크롬 계열은 화면의 보안 정책(require-trusted-types-for 'script')으로 모든 HTML 주입이 이 함수를 반드시 거친다(Trusted Types 기본 정책). */
  var RX_BLOCK = /<(script|iframe|object|embed|frameset|frame|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
  var RX_OPEN = /<\/?(script|iframe|object|embed|frameset|frame|base|meta|noscript)\b[^>]*>/gi;
  var RX_ON = /(<[a-z][^>]*?)\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
  var RX_JS = /(<[a-z][^>]*?\s(?:href|src|xlink:href|action|formaction)\s*=\s*["']?)\s*(?:javascript|vbscript|data:text\/html)\s*:/gi;
  GB.sanitizeHtml = function (h) {
    h = String(h == null ? "" : h);
    if (!/[<]/.test(h)) return h;
    var prev;
    h = h.replace(RX_BLOCK, "").replace(RX_OPEN, "");
    do { prev = h; h = h.replace(RX_ON, "$1"); } while (h !== prev);
    return h.replace(RX_JS, "$1#blocked:");
  };
  var OK_SCRIPT = /^(https:\/\/(dapi\.kakao\.com|[a-z0-9-]+\.kakaocdn\.net|[a-z0-9-]+\.daumcdn\.net|api\.vworld\.kr)\/|\/|\.\.?\/|assets\/|place\/|land\/|sw\.js|blob:)/i;
  if (root.trustedTypes && root.trustedTypes.createPolicy && !root.__gbTT) {
    try {
      root.trustedTypes.createPolicy("default", {
        createHTML: function (h) { return GB.sanitizeHtml(h); },
        createScriptURL: function (u) {
          var s = String(u); if (OK_SCRIPT.test(s) || s.indexOf(root.location.origin + "/") === 0) return s;
          console.warn("허용하지 않은 스크립트 주소를 막음:", s); return "about:blank#blocked";
        },
        createScript: function (s) { return s; } // 문자열 실행(eval 등)은 화면 보안 정책이 따로 막는다
      });
      root.__gbTT = true;
    } catch (e) { /* 이미 있으면 그대로 */ }
  }

  /* ── 무단 복제(미러링) 막기: 허용한 주소가 아닌 곳에서 이 파일이 실행되면 화면을 가리고 원래 사이트의 같은 화면으로 보낸다 ──
   * 허용: 본 사이트, 예비 사이트(Cloudflare Pages), 저장소 기본 주소, 내 컴퓨터 점검용, 구글 번역으로 본 화면.
   * 브라우저 쪽 장치라 코드를 고쳐서 옮기는 복제까지 막지는 못한다(근본 대책은 저장소 비공개 전환). */
  GB.hostAllowed = function (h) {
    h = String(h || "").toLowerCase().replace(/\.$/, "");
    return h === "" || /^(www\.)?gbstatistics\.kr$/.test(h) || /^([a-z0-9-]+\.)?gbstatistics\.pages\.dev$/.test(h) || h === "gbtpjh0816-ops.github.io" ||
      h === "localhost" || h === "127.0.0.1" || h === "[::1]" || /^(www-)?gbstatistics-kr\.translate\.goog$/.test(h);
  };
  if (doc && root.location && /^https?:$/.test(root.location.protocol) && !GB.hostAllowed(root.location.hostname)) {
    doc.documentElement.style.visibility = "hidden";
    var here = root.location;
    here.replace("https://gbstatistics.kr" + here.pathname.replace(/^\/+/, "/") + here.search + here.hash);
    return;
  }

  /* ── 화면 캡처 출처 표시: 캡처해 가도 사이트 이름이 남도록 아주 옅은 글자를 화면 전체에 깐다(누르기·글자 읽기에는 영향 없음) ── */
  GB.watermark = function () {
    if (!doc || !doc.body || doc.getElementById("gb-wm")) return;
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='340' height='220'><text x='30' y='130' transform='rotate(-24 170 110)' font-family='sans-serif' font-size='20' font-weight='700' fill='#808a99'>gbstatistics.kr</text></svg>";
    var d = doc.createElement("div");
    d.id = "gb-wm";
    d.setAttribute("aria-hidden", "true");
    d.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;opacity:.13;background-repeat:repeat";
    d.style.backgroundImage = 'url("data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, "%27") + '")';
    doc.body.appendChild(d);
  };
  if (doc) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", GB.watermark); else GB.watermark(); }

  /* ── 무단 끼워 넣기(iframe) 막기: 서버 헤더(X-Frame-Options·frame-ancestors)를 못 쓰는 호스팅에서도 동작 ── */
  if (doc && root.top !== root.self) {
    var allowFrame = false;
    try { allowFrame = root.top.location.origin === root.location.origin; } catch (e) { allowFrame = false; }
    if (!allowFrame) {
      doc.documentElement.style.visibility = "hidden";
      try { root.top.location = root.location.href; } catch (e) { /* 다른 사이트 창: 내용을 숨긴 채 둔다 */ }
    }
  }

  /* ── 공공 API 프록시(workers/api-proxy.js) 토글 ──
   * <meta name="gb-api-proxy" content="https://…workers.dev"> 가 있으면 GB.apiUrl 이 프록시 주소를, 없으면 directUrl(지금 방식)을 돌려준다.
   * 이 사이트의 통계는 서버 쪽 자동 갱신(GitHub Actions)이 미리 받아 두므로, 브라우저가 인증키로 기관 API 를 직접 부르는 곳은 없다. */
  GB.apiProxy = (function () { try { var m = doc && doc.querySelector('meta[name="gb-api-proxy"]'); var v = m ? String(m.getAttribute("content") || "").trim() : ""; return /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(v) ? v.replace(/\/$/, "") : ""; } catch (e) { return ""; } })();
  GB.apiUrl = function (service, pathAndQuery, directUrl) {
    if (GB.apiProxy && /^(ecos|kosis|datagokr|dart)$/.test(service)) return GB.apiProxy + "/" + service + "/" + String(pathAndQuery || "").replace(/^\/+/, "");
    return directUrl || null;
  };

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

  /* ══ 자료 불러오기: 3단 저장(IndexedDB → localStorage → 메모리)·중복 요청 합치기·SWR·재시도·만료 자료 대체 ══ */
  var CK = "gbstat_cache_v1:", DBN = "gbstat_cache", DBV = 1, ST = "kv", LRU_MAX = 200, MAX_SAVE = 4 * 1024 * 1024;
  var mem = new Map(), inflight = new Map(), dbp = null;
  function idb() {
    if (dbp) return dbp;
    dbp = new Promise(function (ok) {
      try {
        if (!root.indexedDB) return ok(null);
        var rq = root.indexedDB.open(DBN, DBV);
        rq.onupgradeneeded = function () { var d = rq.result; if (!d.objectStoreNames.contains(ST)) d.createObjectStore(ST, { keyPath: "k" }).createIndex("a", "a"); };
        rq.onsuccess = function () { ok(rq.result); };
        rq.onerror = rq.onblocked = function () { ok(null); };
      } catch (e) { ok(null); } // 시크릿 창 등
    });
    return dbp;
  }
  function tx(db, mode, fn) { return new Promise(function (ok) { try { var t = db.transaction(ST, mode), r = fn(t.objectStore(ST)); t.oncomplete = function () { ok(r && r.result); }; t.onerror = t.onabort = function () { ok(null); }; } catch (e) { ok(null); } }); }
  function lruTrim(db) { // 200건 넘으면 오래 안 쓴 것부터 지운다
    return tx(db, "readonly", function (st) { return st.count(); }).then(function (n) {
      if (!n || n <= LRU_MAX) return;
      return new Promise(function (ok) { try { var t = db.transaction(ST, "readwrite"), cur = t.objectStore(ST).index("a").openCursor(), left = n - LRU_MAX;
        cur.onsuccess = function () { var c = cur.result; if (c && left-- > 0) { c.delete(); c.continue(); } }; t.oncomplete = t.onerror = function () { ok(); }; } catch (e) { ok(); } });
    });
  }
  function cacheGet(k) {
    return idb().then(function (db) {
      if (db) return tx(db, "readonly", function (st) { return st.get(k); }).then(function (e) { if (e) tx(db, "readwrite", function (st) { e.a = Date.now(); st.put(e); }); return e || null; });
      return null;
    }).then(function (e) {
      if (e) return e;
      try { var x = root.localStorage && root.localStorage.getItem(k); if (x) return JSON.parse(x); } catch (er) { /* 저장소 막힘 */ }
      return mem.get(k) || null;
    });
  }
  function cacheSet(k, v) {
    var e = { k: k, v: v, t: Date.now(), a: Date.now() };
    mem.set(k, e); if (mem.size > 60) mem.delete(mem.keys().next().value);
    if (v.length > MAX_SAVE) return Promise.resolve();
    return idb().then(function (db) {
      if (db) return tx(db, "readwrite", function (st) { return st.put(e); }).then(function () { return lruTrim(db); });
      try { if (root.localStorage && v.length < 1500000) root.localStorage.setItem(k, JSON.stringify(e)); } catch (er) { // 용량 초과: 이 사이트 저장분을 비우고 한 번 더
        try { Object.keys(root.localStorage).forEach(function (x) { if (x.indexOf(CK) === 0) root.localStorage.removeItem(x); }); root.localStorage.setItem(k, JSON.stringify(e)); } catch (e2) { /* 메모리만 */ }
      }
    });
  }
  function gunzipText(buf) {
    if (typeof root.DecompressionStream === "undefined") return Promise.reject(new Error("이 브라우저는 압축 풀기를 지원하지 않습니다. 최신 브라우저로 열어 주세요."));
    return new Response(new Blob([buf]).stream().pipeThrough(new root.DecompressionStream("gzip"))).text();
  }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  /* 네트워크: 10초 제한, 429·5xx·연결 오류면 1초·2초 쉬고 두 번 더(404 등은 바로 실패) */
  function netText(url, options, cfg) {
    var tries = 0, max = cfg.retries == null ? 2 : cfg.retries;
    if (GB.vault && GB.vault.rel(url)) return GB.vault.open(url, options); // 관리자 전용 자료(암호문)
    function once() {
      var ac = typeof AbortController !== "undefined" ? new AbortController() : null, to = ac ? setTimeout(function () { ac.abort(); }, cfg.timeout || 10000) : null;
      var o = {}; for (var x in (options || {})) o[x] = options[x]; if (ac) o.signal = ac.signal;
      return fetch(url, o).then(function (r) {
        if (to) clearTimeout(to);
        if (!r.ok) { var e = new Error(url + " " + r.status); e.status = r.status; e.retry = r.status === 429 || r.status >= 500; throw e; }
        return /\.gz($|\?)/.test(url) ? r.arrayBuffer().then(gunzipText) : r.text();
      }, function (e) { if (to) clearTimeout(to); e.retry = true; throw e; });
    }
    function go() { return once().catch(function (e) { if (e.retry && tries < max) { var ms = 1000 * Math.pow(2, tries++); return wait(ms).then(go); } throw e; }); }
    return go();
  }
  /* ══ 관리자 금고: 주식시세로 만든 파일(data/market/stocks.json·groups.json·adj.json·grp/·hist/·day/)은 공개 저장소에 암호문(data/mv/…enc)만 있다.
   * 로그인 때 "아이디\n비밀번호"로 PBKDF2-SHA256(600,000회) 열쇠를 만들어 keyring.json 확인값을 풀어 보고, 맞으면 이 기기에 열쇠를 둔다(scripts/vault.py 와 같은 규칙). ══ */
  var VK = "gb.vk", VPRIV = /(?:^|\/)data\/market\/((?:stocks\.json|groups\.json|adj\.json|diag\.json|deepfin\.json|guru\.json)|(?:grp|hist|day|kis|ohlcv|krx|world|dartfin|deepfin|guru)\/[^?#]+)/;
  var vkey = null;
  function b64d(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function b64e(u) { var s = ""; u = new Uint8Array(u); for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function vstore() { try { return root.sessionStorage.getItem(VK) || root.localStorage.getItem(VK); } catch (e) { return null; } }
  GB.vault = {
    rel: function (url) { var m = VPRIV.exec(String(url).split("?")[0]); return m ? m[1] : null; },
    unlocked: function () { return !!vstore(); },
    key: function () {
      if (vkey) return vkey;
      var raw = vstore(); if (!raw || !root.crypto || !crypto.subtle) return Promise.resolve(null);
      vkey = crypto.subtle.importKey("raw", b64d(raw), "AES-GCM", false, ["decrypt"]);
      return vkey;
    },
    /* 로그인: 맞으면 true. keep 이면 이 기기에 계속(브라우저 저장소), 아니면 이 탭을 닫을 때까지 */
    login: function (id, pw, keep) {
      var enc = new TextEncoder();
      return fetch(GB.vault.base + "data/mv/keyring.json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("관리자 자료가 아직 준비되지 않았습니다."); return r.json(); }).then(function (kr) {
        return crypto.subtle.importKey("raw", enc.encode(String(id) + "\n" + String(pw)), "PBKDF2", false, ["deriveBits"]).then(function (base) {
          return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(kr.salt), iterations: kr.iter }, base, 256);
        }).then(function (bits) {
          return crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt"]).then(function (k) {
            var blob = b64d(kr.check);
            return crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.slice(0, 12), additionalData: enc.encode("keyring") }, k, blob.slice(12)).then(function () {
              try { (keep ? root.localStorage : root.sessionStorage).setItem(VK, b64e(bits)); } catch (e) { /* 저장 막힘: 이 화면에서만 */ }
              vkey = Promise.resolve(k); return true;
            }, function () { return false; });
          });
        });
      });
    },
    logout: function () {
      try { root.sessionStorage.removeItem(VK); root.localStorage.removeItem(VK); } catch (e) { /* 무시 */ }
      vkey = null; mem.clear();
    },
    /* 암호문을 받아 풀어 글자로(원래 .gz 면 압축까지 푼다) */
    open: function (url, options) {
      var rel = GB.vault.rel(url);
      return GB.vault.key().then(function (k) {
        if (!k) return new Promise(function () { /* 잠김: 로그인 전에는 기다리기만 한다 */ });
        var u = GB.vault.base + "data/mv/" + rel + ".enc";
        return fetch(u, options).then(function (r) { if (!r.ok) { var e = new Error(u + " " + r.status); e.status = r.status; e.retry = r.status >= 500; throw e; } return r.arrayBuffer(); })
          .then(function (buf) { var b = new Uint8Array(buf); return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12), additionalData: new TextEncoder().encode(rel) }, k, b.slice(12)); })
          .then(function (plain) { var h = new Uint8Array(plain, 0, Math.min(2, plain.byteLength)); return /\.gz$/.test(rel) || (h[0] === 0x1f && h[1] === 0x8b) ? gunzipText(plain) : new TextDecoder().decode(plain); }); // 금고는 .gz 아닌 파일도 압축해 잠근다(scripts/vault.py pack)
      });
    }
  };
  /* 관리자 로그인 창(아이디·비밀번호). 성공하면 onOk(기본: 새로 고침) */
  GB.adminLogin = function (onOk, opt) {
    opt = opt || {}; GB.addCss("gb-core-css", CSS);
    var old = doc.querySelector(".gb-adm"); if (old) old.parentNode.removeChild(old);
    var ov = doc.createElement("div"); ov.className = "gb-adm" + (opt.gate ? " gate" : ""); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "gb-adm-t");
    var f = doc.createElement("form"); f.className = "gb-adm-f"; f.setAttribute("autocomplete", "on");
    var h = doc.createElement("h2"); h.id = "gb-adm-t"; h.textContent = opt.title || "관리자 로그인";
    var p = doc.createElement("p"); p.className = "gb-adm-d"; p.textContent = opt.desc || "이 화면은 한국거래소 시세 자료(재배포 금지)를 쓰는 관리자 전용 분석입니다. 관리자 아이디와 비밀번호로 들어갑니다.";
    function field(lab, type, name, ac) { var l = doc.createElement("label"); var sp = doc.createElement("span"); sp.textContent = lab; var i = doc.createElement("input"); i.type = type; i.name = name; i.required = true; i.autocomplete = ac; i.spellcheck = false; l.appendChild(sp); l.appendChild(i); f.appendChild(l); return i; }
    f.appendChild(h); f.appendChild(p);
    var iid = field("아이디", "text", "username", "username"), ipw = field("비밀번호", "password", "password", "current-password");
    var kl = doc.createElement("label"); kl.className = "gb-adm-k"; var kc = doc.createElement("input"); kc.type = "checkbox"; var ks = doc.createElement("span"); ks.textContent = "이 기기에서 로그인 유지(개인 기기에서만)"; kl.appendChild(kc); kl.appendChild(ks); f.appendChild(kl);
    var msg = doc.createElement("p"); msg.className = "gb-adm-m"; msg.setAttribute("role", "alert"); f.appendChild(msg);
    var bar = doc.createElement("div"); bar.className = "gb-adm-b";
    var go = doc.createElement("button"); go.type = "submit"; go.textContent = "로그인"; bar.appendChild(go);
    if (!opt.gate) { var cx = doc.createElement("button"); cx.type = "button"; cx.className = "ghost"; cx.textContent = "닫기"; cx.addEventListener("click", function () { ov.parentNode.removeChild(ov); }); bar.appendChild(cx); }
    else { var hm = doc.createElement("a"); hm.href = GB.vault.base + "index.html"; hm.className = "gb-adm-home"; hm.textContent = "첫 화면으로"; bar.appendChild(hm); }
    f.appendChild(bar); ov.appendChild(f); doc.body.appendChild(ov);
    var fails = 0;
    f.addEventListener("submit", function (e) {
      e.preventDefault(); if (go.disabled) return;
      go.disabled = true; go.textContent = "확인 중…"; msg.textContent = "";
      GB.vault.login(iid.value.trim(), ipw.value, kc.checked).then(function (ok) {
        if (ok) { msg.textContent = "로그인했습니다."; ipw.value = ""; (onOk || function () { root.location.reload(); })(); return; }
        fails++; ipw.value = "";
        msg.textContent = "아이디 또는 비밀번호가 맞지 않습니다." + (fails >= 3 ? " 잠시 뒤 다시 시도하세요." : "");
        setTimeout(function () { go.disabled = false; go.textContent = "로그인"; ipw.focus(); }, Math.min(30000, 800 * Math.pow(2, fails)));
      }, function (er) { msg.textContent = (er && er.message) || "로그인하지 못했습니다."; go.disabled = false; go.textContent = "로그인"; });
    });
    setTimeout(function () { iid.focus(); }, 30);
    return ov;
  };
  /* 관리자 전용 화면: 잠겨 있으면 화면 내용을 가리고 로그인 창을 띄운다 */
  GB.adminGate = function () {
    if (GB.vault.unlocked()) return true;
    var go = function () { doc.documentElement.classList.add("gb-locked"); GB.adminLogin(null, { gate: true }); };
    if (doc.body) go(); else doc.addEventListener("DOMContentLoaded", go);
    return false;
  };
  GB.adminLogout = function () { GB.vault.logout(); GB.toast("로그아웃했습니다."); setTimeout(function () { root.location.reload(); }, 500); };

  /* 사이트 맨 위 주소(하위 폴더 화면에서도 같은 자리를 가리키게) */
  GB.vault.base = (function () { try { var s = doc && doc.currentScript && doc.currentScript.src; return s ? s.replace(/assets\/gb-core\.js.*$/, "") : ""; } catch (e) { return ""; } })();

  GB.staleUsed = false;
  /**
   * fetchWithCache(url, options, config) → Promise<{ data, isStale, fromCache, savedAt }>
   *  config: ttl(ms, 기본 24시간) · swr(만료 자료를 바로 주고 뒤에서 새로 받기, 기본 true) · parse('json'|'text') · timeout · retries · store(false면 저장 안 함)
   *  같은 주소를 동시에 부르면 한 번만 받는다. 받지 못하면 만료된 저장 자료를 { isStale: true } 로 준다(없으면 오류).
   */
  GB.fetchWithCache = function (url, options, config) {
    var cfg = config || {}, ttl = cfg.ttl == null ? 86400000 : cfg.ttl, swr = cfg.swr !== false, parse = cfg.parse || "json";
    if (GB.vault && GB.vault.rel(url)) { cfg = { ttl: 0, swr: false, parse: parse, store: false, timeout: cfg.timeout, retries: cfg.retries }; ttl = 0; swr = false; } // 관리자 자료: 기기에 저장하지 않는다
    var abs = String(url); try { abs = new URL(url, root.location && root.location.href).href; } catch (e) { /* 그대로 */ }
    var key = CK + abs + "|" + parse;
    if (inflight.has(key)) return inflight.get(key);
    function conv(text) { return parse === "json" ? JSON.parse(text) : text; }
    function fresh() {
      return netText(url, options, cfg).then(function (text) {
        var data = conv(text); // 해석이 되는 응답만 저장
        if (cfg.store !== false) cacheSet(key, text);
        return { data: data, isStale: false, fromCache: false, savedAt: Date.now() };
      });
    }
    var p = (cfg.store === false ? Promise.resolve(null) : cacheGet(key).catch(function () { return null; })).then(function (e) {
      var age = e ? Date.now() - e.t : Infinity;
      if (e && age < ttl) return { data: conv(e.v), isStale: false, fromCache: true, savedAt: e.t };
      if (e && swr) { // 만료 자료를 바로 보여 주고 뒤에서 새로 받아 둔다
        fresh().catch(function () { /* 다음에 다시 */ });
        return { data: conv(e.v), isStale: true, fromCache: true, savedAt: e.t, revalidating: true };
      }
      return fresh().catch(function (err) {
        if (e) { GB.staleUsed = true; GB.emit("stale", { url: abs, savedAt: e.t }); return { data: conv(e.v), isStale: true, fromCache: true, savedAt: e.t, error: String(err && err.message || err) }; }
        throw err;
      });
    });
    inflight.set(key, p);
    var clear = function () { inflight.delete(key); };
    p.then(clear, clear);
    return p;
  };
  /* 화면 자료용: 공표 자료가 하루 여러 번 바뀌므로 10분 안 다시 열 때만 저장분, 그 뒤엔 서버 먼저(실패하면 저장분) */
  GB.json = function (url, options) { return GB.fetchWithCache(url, options, { ttl: 10 * 60 * 1000, swr: false }).then(function (r) { return r.data; }); };

  /* ══ 화면별 지연 로딩: <script type="text/gb-lazy" data-src="…" data-views="analysis explorer"> 를 그 화면을 열 때(또는 첫 화면 뒤 한가할 때) 문서 순서대로 불러온다 ══ */
  var lazyDone = {}, lazyChain = Promise.resolve();
  function lazyLoad(el) {
    var src = el.getAttribute("data-src");
    if (lazyDone[src]) return lazyDone[src];
    lazyDone[src] = lazyChain = lazyChain.then(function () {
      return new Promise(function (ok) {
        var sc = doc.createElement("script"); sc.src = src; sc.async = false;
        sc.onload = function () { ok(true); }; sc.onerror = function () { console.error("불러오지 못함:", src); ok(false); };
        doc.body.appendChild(sc);
      });
    });
    return lazyDone[src];
  }
  GB.need = function (view) {
    if (!doc) return Promise.resolve();
    var els = Array.prototype.slice.call(doc.querySelectorAll('script[type="text/gb-lazy"]'));
    var want = els.filter(function (e) { return view === "*" || (" " + (e.getAttribute("data-views") || "") + " ").indexOf(" " + String(view).split("/")[0] + " ") >= 0; });
    var pending = want.filter(function (e) { return !lazyDone[e.getAttribute("data-src")]; });
    var sk = null, vw = view !== "*" && doc.getElementById(String(view).split("/")[0]);
    if (pending.length && vw && !vw.hidden) { // 화면 모듈을 받는 동안 자리 표시
      var at = vw.querySelector(".wrap") || vw; sk = GB.Skeleton(null, { variant: "chart", height: 260, label: "화면을 불러오는 중" });
      at.insertBefore(sk, at.firstChild);
    }
    return Promise.all(want.map(lazyLoad)).then(function (r) { if (sk && sk.parentNode) sk.parentNode.removeChild(sk); return r; });
  };
  /* 첫 화면을 그린 뒤 한가할 때 나머지를 미리 불러 둔다(다른 메뉴로 옮길 때 기다리지 않게) */
  GB.prefetchLazy = function () {
    var go = function () { GB.need("*"); };
    if (root.requestIdleCallback) root.requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500);
  };
  if (root.addEventListener && doc) root.addEventListener("load", function () { setTimeout(GB.prefetchLazy, 1200); });

  /* ══ 스켈레톤(자리 표시): 자료가 오기 전 같은 크기의 회색 판을 먼저 그려 화면 밀림(CLS)을 막는다 ══ */
  var SK_H = { chart: 280, table: 220, map: 420, card: 120 };
  GB.Skeleton = function (host, o) {
    o = o || {}; GB.addCss("gb-core-css", CSS);
    var v = o.variant || "card", box = doc.createElement("div");
    box.className = "gb-skel gb-skel-" + v; box.setAttribute("aria-busy", "true"); box.setAttribute("aria-label", o.label || "불러오는 중");
    box.style.width = o.width || "100%"; box.style.height = (o.height || SK_H[v] || 120) + (typeof (o.height || 0) === "number" || !o.height ? "px" : "");
    if (v === "table") for (var i = 0; i < 6; i++) { var r = doc.createElement("i"); box.appendChild(r); }
    if (host) { if (o.replace !== false) host.textContent = ""; host.appendChild(box); }
    return box;
  };
  GB.unskeleton = function (host) { Array.prototype.forEach.call((host || doc).querySelectorAll(".gb-skel"), function (x) { x.parentNode && x.parentNode.removeChild(x); }); };

  /* ══ 한글·엑셀 내려받기 잠금과 단계 표시: 1/3 데이터 집계 → 2/3 문서 조판 → 3/3 다운로드 완료 ══ */
  GB.isExporting = false;
  var expBtn = null, STAGES = ["", "1/3 데이터 집계 중...", "2/3 문서 조판 중...", "3/3 다운로드 완료"];
  GB.exportStage = function (btn, k) {
    var b = btn || expBtn; if (!b) return;
    b.textContent = STAGES[k] || ""; b.setAttribute("aria-busy", k < 3 ? "true" : "false");
  };
  /* run(stage) 는 Promise 를 돌려준다. 이미 만드는 중이면 무시. 성공·실패 모두 finally 에서 단추를 되살린다 */
  GB.exportRun = function (btn, run) {
    if (btn ? btn.__gbExp : GB.isExporting) return Promise.resolve(null); // 같은 단추 연타는 무시
    GB.isExporting = true; expBtn = btn;
    var label = btn ? btn.innerHTML : "", ok = false;
    if (btn) { btn.__gbExp = true; btn.disabled = true; }
    GB.exportStage(btn, 1);
    return Promise.resolve().then(function () { return run(function (k) { GB.exportStage(btn, k); }); })
      .then(function (r) { ok = true; GB.exportStage(btn, 3); if (!btn) GB.toast(STAGES[3]); return r; })
      .finally(function () {
        GB.isExporting = false; expBtn = null;
        var restore = function () { if (btn) { btn.innerHTML = label; btn.disabled = false; btn.__gbExp = false; btn.removeAttribute("aria-busy"); } };
        if (ok) setTimeout(restore, 1200); else restore();
      });
  };

  /* ══ 한글 검색(초성 포함): "ㅇㅈㄱㅅ"·"입지"·"lq" 모두 입지계수에 맞는다 ══ */
  var CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  GB.choseong = function (t) { return String(t || "").replace(/[\uAC00-\uD7A3]/g, function (c) { return CHO.charAt(Math.floor((c.charCodeAt(0) - 0xAC00) / 588)); }); };
  GB.matchKo = function (q, text) {
    q = String(q || "").toLowerCase().replace(/\s+/g, ""); if (!q) return true;
    var t = String(text || "").toLowerCase().replace(/\s+/g, "");
    if (t.indexOf(q) >= 0) return true;
    return /^[ㄱ-ㅎ]+$/.test(q) && GB.choseong(t).indexOf(q) >= 0;
  };

  /* ══ 빠른 이동(Ctrl+K · ⌘K · 검색 단추): 25종 지표와 핵심 메뉴를 키보드만으로 ══ */
  var QN_ITEMS = [["홈", "/#home", "처음 화면", "메뉴"], ["스마트 분석 보고서", "/#analysis/smart", "지역·업종을 고르면 한글·엑셀 보고서", "메뉴"], ["지역산업 분석", "/#analysis", "전국·시도·시군구 산업 구조", "메뉴"], ["산업테마 분석", "/#analysis/theme", "테마별 산업 묶음", "메뉴"], ["경제지표(한국은행)", "/#econ", "물가·금리·환율·수출입·경기", "메뉴"], ["주요 경제지표 소개(25종)", "/#indicators", "입지계수·증가율 등 뜻과 계산법", "메뉴"], ["부동산 실거래", "/#realty", "아파트·연립 매매·전월세", "메뉴"], ["부동산 경기지표", "/#rmarket", "가격지수·거래량·공급", "메뉴"], ["부동산 세금 계산기", "/#taxcalc", "취득세·양도세·재산세·종부세", "메뉴"], ["산학연 협력", "/#sanhak", "대학·연구기관", "메뉴"], ["자료 탐색", "/#explorer", "통계표 직접 고르기", "메뉴"], ["부동산 지도", "/land/", "카카오맵 필지·실거래·생활시설", "메뉴"], ["입지·산업단지 정보", "/place/", "산업단지·입지 지도", "메뉴"], ["증시 한눈에", "/overview.html", "증시·상장기업 특별관", "메뉴"], ["오늘의 시황", "/market.html", "업종·지역 등락", "메뉴"], ["종목 순위", "/market.html#rank", "전 종목 순위", "메뉴"], ["시가총액 지도", "/map.html", "면적·색으로 보는 시장", "메뉴"], ["본사 위치 지도", "/hq-map.html", "상장기업 본사 위치", "메뉴"], ["공장 지도", "/fac-map.html", "상장사·전체 등록공장", "메뉴"], ["업종·지역 흐름", "/sector-region.html", "업종·지역 주가지수", "메뉴"], ["비교 차트", "/compare.html", "종목·지수 장단기 비교", "메뉴"], ["종목 정보", "/stock-lookup.html", "종목 하나 자세히", "메뉴"], ["기술적 분석", "/tech-analysis.html", "이론별 현황판", "메뉴"], ["재무·가치 분석", "/value-analysis.html", "재무제표·가치 지표", "메뉴"], ["투자 이론·대가", "/theory.html", "투자 이론 정리", "메뉴"], ["자료 출처", "/#sources", "기관·통계 목록", "메뉴"], ["사용 안내", "/#guide", "화면 쓰는 법", "메뉴"], ["개인정보처리방침", "/privacy/", "개인정보 처리", "메뉴"], ["산업분류 코드 (KSIC)", "/#indicators/ksic", "기초 용어", "지표"], ["통계마다 숫자가 다른 이유 (3가지)", "/#indicators/diff", "기초 용어", "지표"], ["비공개 값 (X)", "/#indicators/xcell", "기초 용어", "지표"], ["입지계수 (LQ)", "/#indicators/lq", "특화·집적", "지표"], ["전국 대비 점유율 (%)", "/#indicators/share", "특화·집적", "지표"], ["지역 집중도 (HHI)", "/#indicators/hhi", "특화·집적", "지표"], ["현시비교우위지수 (RCA)", "/#indicators/rca", "특화·집적", "지표"], ["산업다양성 지수 (H)", "/#indicators/entropy", "특화·집적", "지표"], ["크루그만 특화지수 (KSI)", "/#indicators/krugman", "특화·집적", "지표"], ["연평균 증가율 (CAGR)", "/#indicators/cagr", "성장성", "지표"], ["성장격차 (%p)", "/#indicators/gap", "성장성", "지표"], ["변이할당분석 (SS)", "/#indicators/shift", "성장성", "지표"], ["노동생산성 (₩/인)", "/#indicators/prod", "생산성·규모", "지표"], ["부가가치율 (VA%)", "/#indicators/varatio", "생산성·규모", "지표"], ["사업체당 종사자 (명/곳)", "/#indicators/size", "생산성·규모", "지표"], ["산업연관표와 투입계수 (A)", "/#indicators/iotable", "산업연관", "지표"], ["생산유발계수 ((I−A)⁻¹)", "/#indicators/outmult", "산업연관", "지표"], ["부가가치유발계수 (VA×)", "/#indicators/vamult", "산업연관", "지표"], ["취업·고용유발계수 (명/10억)", "/#indicators/empmult", "산업연관", "지표"], ["영향력계수와 감응도계수 (BL·FL)", "/#indicators/link", "산업연관", "지표"], ["지역산업연관표 쓸 때 유의점 (지역표)", "/#indicators/regio", "산업연관", "지표"], ["Z점수와 가중합산 (Z)", "/#indicators/z", "종합평가", "지표"], ["계층화 분석법 (AHP)", "/#indicators/ahp", "종합평가", "지표"], ["포트폴리오 매트릭스 (2×2)", "/#indicators/pf", "종합평가", "지표"], ["산업구조 유사도 (cos)", "/#indicators/cos", "종합평가", "지표"]];
  GB.QuickNav = (function () {
    var box = null, inp = null, list = null, hits = [], at = 0, back = null;
    function href(u) { return u.charAt(0) === "/" ? u : u; }
    function render() {
      var q = inp.value, qq = String(q).toLowerCase().replace(/\s+/g, "");
      var rank = function (x) { var n = x[0].toLowerCase().replace(/\s+/g, ""); return !qq ? 0 : n.indexOf(qq) === 0 ? 0 : n.indexOf(qq) > 0 ? 1 : GB.matchKo(q, x[0]) ? 2 : 3; }; // 이름 앞부분 일치 → 이름 안 → 초성 → 설명
      hits = QN_ITEMS.map(function (x, i) { return [x, i]; }).filter(function (p) { var x = p[0]; return GB.matchKo(q, x[0] + " " + x[2] + " " + x[3]) || GB.matchKo(q, x[1]); })
        .sort(function (a, b) { return rank(a[0]) - rank(b[0]) || a[1] - b[1]; }).map(function (p) { return p[0]; }).slice(0, 40);
      at = Math.min(at, Math.max(0, hits.length - 1)); list.textContent = "";
      hits.forEach(function (x, i) {
        var li = doc.createElement("li"); li.id = "gb-qn-" + i; li.setAttribute("role", "option"); li.setAttribute("aria-selected", i === at ? "true" : "false");
        var a = doc.createElement("a"); a.href = href(x[1]); a.tabIndex = -1;
        var k = doc.createElement("span"); k.className = "k"; k.textContent = x[3];
        var b = doc.createElement("b"); b.textContent = x[0];
        var sm = doc.createElement("small"); sm.textContent = x[2];
        a.appendChild(k); a.appendChild(b); a.appendChild(sm); li.appendChild(a); list.appendChild(li);
        a.addEventListener("click", function () { close(); });
      });
      if (!hits.length) { var e = doc.createElement("li"); e.className = "none"; e.textContent = "맞는 메뉴·지표가 없습니다."; list.appendChild(e); }
      inp.setAttribute("aria-activedescendant", hits.length ? "gb-qn-" + at : "");
      var cur = doc.getElementById("gb-qn-" + at); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
    }
    function build() {
      GB.addCss("gb-core-css", CSS);
      box = doc.createElement("div"); box.className = "gb-qn"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "빠른 이동");
      var pan = doc.createElement("div"); pan.className = "gb-qn-p";
      inp = doc.createElement("input"); inp.type = "search"; inp.placeholder = "메뉴·지표 이름이나 초성(예: ㅇㅈㄱㅅ, LQ, CAGR)"; inp.setAttribute("aria-label", "빠른 이동 검색");
      inp.setAttribute("role", "combobox"); inp.setAttribute("aria-controls", "gb-qn-list"); inp.setAttribute("aria-expanded", "true"); inp.autocomplete = "off";
      list = doc.createElement("ul"); list.id = "gb-qn-list"; list.setAttribute("role", "listbox");
      var tip = doc.createElement("p"); tip.className = "gb-qn-tip"; tip.textContent = "↑↓ 고르기 · Enter 이동 · Esc 닫기 · Ctrl+K(⌘K)로 언제든 열기";
      pan.appendChild(inp); pan.appendChild(list); pan.appendChild(tip); box.appendChild(pan); doc.body.appendChild(box);
      box.addEventListener("click", function (e) { if (e.target === box) close(); });
      inp.addEventListener("input", function () { at = 0; render(); });
      inp.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown") { e.preventDefault(); at = Math.min(hits.length - 1, at + 1); render(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, at - 1); render(); }
        else if (e.key === "Enter") { e.preventDefault(); var x = hits[at]; if (x) { close(); root.location.href = href(x[1]); } }
        else if (e.key === "Escape") { e.preventDefault(); close(); }
        else if (e.key === "Tab") { e.preventDefault(); }
      });
    }
    function open() { if (!doc || !doc.body) return; back = doc.activeElement; if (!box) build(); box.hidden = false; box.classList.add("on"); inp.value = ""; at = 0; render(); inp.focus(); }
    function close() { if (!box) return; box.hidden = true; box.classList.remove("on"); if (back && back.focus) try { back.focus(); } catch (e) { /* 무시 */ } }
    if (doc) doc.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K")) { e.preventDefault(); if (box && !box.hidden) close(); else open(); }
    });
    return { open: open, close: close, items: QN_ITEMS };
  })();

  /* ══ '한 장으로 돌아가기': 지역·업종·기업 한 장에서 상세 화면으로 간 뒤, 그 화면 왼쪽 아래에 되돌아가는 단추를 띄운다.
     한 장이 GB.oneBack.set({back, label, to, what}) 으로 이 창(sessionStorage)에 적고, 상세 화면 주소가 to 와 같은 화면일 때만 보인다(3시간 지나면 지움) ══ */
  GB.oneBack = (function () {
    var KEY = "gb.oneback", chip = null;
    function read() { try { var o = JSON.parse(root.sessionStorage.getItem(KEY) || "null"); return o && Date.now() - o.t < 3 * 3600e3 ? o : null; } catch (e) { return null; } }
    function abs(u) { try { return new URL(u, root.location.href); } catch (e) { return null; } }
    function head(h) { h = String(h || "").replace(/^#/, ""); var p = h.split("/"); return p[0] === "analysis" && p[1] === "pop" ? "analysis/pop" : p[0]; } // 같은 화면인지는 해시 첫 조각으로
    function same(o) {
      var t = abs(o.to), here = root.location; if (!t) return false;
      var p1 = t.pathname.replace(/index\.html$/, ""), p2 = here.pathname.replace(/index\.html$/, "");
      if (p1 !== p2) return false;
      if (p2 !== "/") return true; // 부동산 지도 등 별도 화면은 같은 화면이면 됨(지도 주소는 계속 바뀜)
      return !t.hash || head(t.hash) === head(here.hash);
    }
    function hide() { if (chip) { chip.remove(); chip = null; } }
    function show() {
      var o = read(); if (!o || !doc || !doc.body) { hide(); return; }
      var b = abs(o.back);
      if (b && b.pathname.replace(/index\.html$/, "") === root.location.pathname.replace(/index\.html$/, "") && b.hash === root.location.hash) { try { root.sessionStorage.removeItem(KEY); } catch (e) { /* 무시 */ } hide(); return; } // 돌아왔으면 지움
      if (!same(o)) { hide(); return; }
      if (!chip) {
        chip = doc.createElement("a"); chip.className = "gb-oneback";
        var s = chip.style; s.position = "fixed"; s.left = "14px"; s.bottom = "calc(14px + env(safe-area-inset-bottom, 0px))"; s.zIndex = "70"; s.display = "inline-flex"; s.alignItems = "center"; s.gap = "6px";
        s.padding = "9px 14px"; s.borderRadius = "22px"; s.background = "#1b3561"; s.color = "#fff"; s.fontSize = "13px"; s.fontWeight = "600"; s.lineHeight = "1.3"; s.fontFamily = "inherit"; s.textDecoration = "none"; s.boxShadow = "0 4px 14px rgba(0,0,0,.25)"; s.maxWidth = "calc(100vw - 28px)";
        chip.addEventListener("click", function () { try { root.sessionStorage.removeItem(KEY); } catch (e) { /* 무시 */ } });
        doc.body.appendChild(chip);
      }
      chip.textContent = "← " + o.label + "으로";
      chip.href = o.back;
      chip.title = (o.what ? o.what + " 상세에서 " : "") + o.label + "으로 돌아갑니다";
    }
    if (doc) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", show); else setTimeout(show, 0); root.addEventListener("hashchange", function () { setTimeout(show, 0); }); }
    return {
      set: function (o) { try { var b = abs(o.back); root.sessionStorage.setItem(KEY, JSON.stringify({ back: b ? b.pathname + b.hash : o.back, label: String(o.label || "한 장"), to: (abs(o.to) || {}).href || o.to, what: o.what || "", t: Date.now() })); } catch (e) { /* 저장소가 없으면 단추 없이 */ } setTimeout(show, 50); },
      show: show, read: read
    };
  })();

  /* ══ 분석 상태를 주소(쿼리)와 맞추기: 해시(#…) 경로는 그대로 두고 ?키=값 만 바꾼다 ══ */
  GB.urlState = {
    get: function (k) { try { return new URL(root.location.href).searchParams.get(k); } catch (e) { return null; } },
    all: function () { var o = {}; try { new URL(root.location.href).searchParams.forEach(function (v, k) { o[k] = v; }); } catch (e) { /* 무시 */ } return o; },
    /* obj 의 값이 null·빈 글자면 그 키를 지운다. 허용 글자(영문·숫자·한글·.-_,|:)만 남겨 주소에 이상한 값이 들어가지 않게 한다 */
    set: function (obj, push) {
      try {
        var u = new URL(root.location.href);
        Object.keys(obj || {}).forEach(function (k) {
          var v = obj[k]; v = v == null ? "" : String(v).replace(/[^\w.\-,|:\uAC00-\uD7A3]/g, "").slice(0, 200);
          if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
        });
        if (u.href !== root.location.href) root.history[push ? "pushState" : "replaceState"](root.history.state, "", u.pathname + u.search + u.hash);
      } catch (e) { /* 주소를 못 바꿔도 화면은 그대로 */ }
    }
  };
  /* 현재 분석 링크 복사: 클립보드 → 안 되면 숨긴 글상자 복사 → 그래도 안 되면 주소를 보여 준다 */
  GB.copyLink = function (url) {
    url = url || root.location.href;
    var done = function () { GB.toast("현재 분석 링크를 복사했습니다. 붙여 넣으면 지금 화면이 그대로 열립니다."); };
    var fallback = function () {
      try {
        var ta = doc.createElement("textarea"); ta.value = url; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; doc.body.appendChild(ta); ta.select();
        var ok = doc.execCommand && doc.execCommand("copy"); doc.body.removeChild(ta);
        if (ok) return done();
      } catch (e) { /* 아래로 */ }
      root.prompt && root.prompt("아래 주소를 복사하세요.", url);
    };
    if (root.navigator && navigator.clipboard && navigator.clipboard.writeText && root.isSecureContext) navigator.clipboard.writeText(url).then(done, fallback); else fallback();
  };
  if (doc) doc.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-copylink]"); if (b) { e.preventDefault(); GB.copyLink(); } });

  /* ══ 검색엔진·공유 미리보기 정보: 화면을 옮길 때 제목·설명·og·twitter·canonical 을 맞춘다(태그가 없으면 만든다) ══ */
  GB.SITE_ORIGIN = "https://gbstatistics.kr";
  function metaTag(attr, key, val) {
    var m = doc.head.querySelector("meta[" + attr + '="' + key + '"]');
    if (!m) { m = doc.createElement("meta"); m.setAttribute(attr, key); doc.head.appendChild(m); }
    m.setAttribute("content", val);
  }
  GB.setPageMeta = function (o) {
    if (!doc || !doc.head || !o) return;
    var t = String(o.title || doc.title || "").slice(0, 120), d = String(o.description || "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (t) { doc.title = t; metaTag("property", "og:title", t); metaTag("name", "twitter:title", t); }
    if (d) { metaTag("name", "description", d); metaTag("property", "og:description", d); metaTag("name", "twitter:description", d); }
    metaTag("name", "twitter:card", "summary_large_image");
    if (o.canonicalPath != null) {
      var href = GB.SITE_ORIGIN + (String(o.canonicalPath).charAt(0) === "/" ? "" : "/") + String(o.canonicalPath).replace(/[^\w\-./]/g, "");
      var l = doc.head.querySelector('link[rel="canonical"]'); if (!l) { l = doc.createElement("link"); l.rel = "canonical"; doc.head.appendChild(l); }
      l.href = href; metaTag("property", "og:url", href);
    }
  };

  /* ── 작은 알림 모음(이벤트) ── */
  var EV = {};
  GB.on = function (n, f) { (EV[n] = EV[n] || []).push(f); };
  GB.emit = function (n, d) { (EV[n] || []).forEach(function (f) { try { f(d); } catch (e) { /* 무시 */ } }); };

  /* ── 오류 대체 화면: 기관 서버 응답 지연 안내 + 다시 시도 + 저장해 둔 자료 보기 ── */
  GB.ErrorFallback = function (host, o) {
    o = o || {}; GB.addCss("gb-core-css", CSS);
    var box = doc.createElement("div"); box.className = "gb-err"; box.setAttribute("role", "alert");
    var t = doc.createElement("p"); t.className = "gb-err-t"; t.textContent = o.title || "자료를 불러오지 못했습니다";
    var m = doc.createElement("p"); m.textContent = o.message || "기관 서버나 이 사이트 서버의 응답이 늦거나 일시적으로 끊겼습니다. 잠시 뒤 다시 시도해 주세요.";
    box.appendChild(t); box.appendChild(m);
    var bar = doc.createElement("div"); bar.className = "gb-err-b";
    if (o.onRetry) { var b1 = doc.createElement("button"); b1.type = "button"; b1.textContent = "다시 시도"; b1.addEventListener("click", function () { o.onRetry(); }); bar.appendChild(b1); }
    if (o.hasStaleCache && o.onUseStale) { var b2 = doc.createElement("button"); b2.type = "button"; b2.className = "ghost"; b2.textContent = "저장해 둔 지난 자료 보기"; b2.addEventListener("click", function () { o.onUseStale(); }); bar.appendChild(b2); }
    if (bar.childNodes.length) box.appendChild(bar);
    if (host) { host.textContent = ""; host.appendChild(box); }
    return box;
  };
  /* 화면 한 부분 그리기를 감싸 오류가 나도 그 부분만 대체 화면으로(나머지는 계속 동작) */
  GB.guard = function (host, fn, retry) {
    try { var r = fn(); if (r && r.then) return r.catch(function (e) { console.error(e); GB.ErrorFallback(host, { onRetry: retry }); }); return r; }
    catch (e) { console.error(e); GB.ErrorFallback(host, { onRetry: retry }); }
  };

  /* ── 전역 오류 격리: 한 그래프·지도의 오류가 화면 전체를 멈추지 않게 기록하고 한 번만 알린다 ── */
  var toldErr = false;
  function onErr(msg) {
    GB.errors = (GB.errors || []).concat([String(msg).slice(0, 300)]).slice(-20);
    if (toldErr || !doc || !doc.body || /ResizeObserver|Script error\.?$/.test(String(msg))) return;
    toldErr = true; GB.toast("화면 일부를 그리지 못했습니다. 새로 고침하면 대부분 해결됩니다.", 6000);
  }
  if (root.addEventListener && doc) {
    root.addEventListener("error", function (e) { if (e && e.message) onErr(e.message); });
    root.addEventListener("unhandledrejection", function (e) { var r = e && e.reason; if (r && r.name === "AbortError") return; onErr(r && r.message ? r.message : r); });
  }

  /* ── 짧은 알림(토스트) ── */
  GB.toast = function (text, ms) {
    if (!doc || !doc.body) return;
    GB.addCss("gb-core-css", CSS);
    var t = doc.querySelector(".gb-toast"); if (!t) { t = doc.createElement("div"); t.className = "gb-toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite"); doc.body.appendChild(t); }
    t.textContent = text; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove("on"); }, ms || 2600);
  };

  /* ── 오프라인 배너 ── */
  function netBanner() {
    if (!doc || !doc.body) return;
    GB.addCss("gb-core-css", CSS);
    var b = doc.querySelector(".gb-off");
    if (root.navigator && navigator.onLine === false) {
      if (!b) { b = doc.createElement("div"); b.className = "gb-off"; b.setAttribute("role", "status"); b.textContent = "인터넷 연결이 끊겼습니다. 이 기기에 저장해 둔 자료가 있으면 그것으로 보여 드립니다."; doc.body.insertBefore(b, doc.body.firstChild); }
    } else if (b) { b.parentNode.removeChild(b); GB.toast("인터넷에 다시 연결됐습니다."); }
  }
  if (root.addEventListener) { root.addEventListener("online", netBanner); root.addEventListener("offline", netBanner); }

  /* ── 모양(한 번만 넣음) ── */
  var CSS = [
    ".gb-legal{border-top:1px solid var(--line,#dfe3ea);margin-top:28px;padding:16px 16px calc(18px + env(safe-area-inset-bottom));font-size:12.5px;line-height:1.65;color:var(--muted,#4b5565)}",
    ".gb-legal .gb-in{max-width:1180px;margin:0 auto}",
    ".gb-legal p{margin:0 0 4px}",
    ".gb-legal p:last-child{margin:6px 0 0;color:var(--ink,#2b3442);font-weight:600}",
    "footer .gb-legal{border-top:0;margin-top:6px;padding:8px 0 0;flex-basis:100%;width:100%}",
    ".gb-src{margin:8px 0 0;font-size:12px;line-height:1.55;color:var(--muted,#4b5565)}",
    ".gb-badge{display:inline-block;padding:1px 7px;border-radius:9px;background:#fff4d6;border:1px solid #e2c46e;color:#5b4512;font-size:11.5px;font-weight:600;vertical-align:1px}",
    ".gb-err{border:1px solid #e2c46e;background:#fffaf0;border-radius:10px;padding:14px 16px;margin:8px 0;color:#3d3420;font-size:14px;line-height:1.6}",
    ".gb-err-t{font-weight:700;margin:0 0 4px;color:#5b4512}.gb-err p{margin:0}.gb-err-b{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}",
    ".gb-err button{font:inherit;font-size:13.5px;padding:7px 14px;border-radius:8px;border:1px solid #1b3561;background:#1b3561;color:#fff;cursor:pointer}.gb-err button.ghost{background:#fff;color:#1b3561}",
    ".gb-toast{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translate(-50%,20px);opacity:0;pointer-events:none;background:#1c2433;color:#fff;padding:10px 16px;border-radius:10px;font-size:13.5px;max-width:min(92vw,520px);z-index:9999;transition:opacity .2s,transform .2s;box-shadow:0 6px 20px rgba(0,0,0,.25)}",
    ".gb-toast.on{opacity:1;transform:translate(-50%,0)}",
    ".gb-off{position:sticky;top:0;z-index:9998;background:#5b4512;color:#fff;text-align:center;font-size:13px;padding:7px 12px}",
    "button:focus-visible,a:focus-visible,[tabindex]:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #2f6fd6;outline-offset:2px}",
    ".gb-qn{position:fixed;inset:0;z-index:10000;background:rgba(15,22,34,.45);display:flex;align-items:flex-start;justify-content:center;padding:10vh 12px 12px}.gb-qn[hidden]{display:none}",
    ".gb-qn-p{width:min(640px,100%);background:#fff;border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.3);overflow:hidden;display:flex;flex-direction:column;max-height:76vh;color:#1c2433}",
    ".gb-qn-p input{font:inherit;font-size:16px;padding:15px 18px;border:0;border-bottom:1px solid #dfe3ea;outline:none;width:100%;box-sizing:border-box;background:#fff;color:#1c2433}",
    ".gb-qn-p ul{list-style:none;margin:0;padding:6px;overflow:auto}.gb-qn-p li a{display:flex;gap:10px;align-items:baseline;padding:9px 12px;border-radius:9px;color:inherit;text-decoration:none}",
    ".gb-qn-p li[aria-selected=true] a{background:#e8eef8}.gb-qn-p li a:hover{background:#f1f4f9}.gb-qn-p .k{flex:0 0 auto;font-size:11.5px;font-weight:700;color:#1b3561;background:#e3e9f3;border-radius:6px;padding:1px 6px}",
    ".gb-qn-p b{font-weight:700}.gb-qn-p small{color:#4b5565;font-size:12.5px;margin-left:auto;text-align:right}.gb-qn-p li.none{padding:14px;color:#4b5565}",
    ".gb-qn-tip{margin:0;padding:8px 14px;font-size:12px;color:#4b5565;border-top:1px solid #eef1f5;background:#fafbfc}",
    "@media (max-width:600px){.gb-qn{padding:0}.gb-qn-p{max-height:100vh;height:100%;border-radius:0}.gb-qn-p small{display:none}}",
    "html:not(.gb-admin) [data-admin]{display:none!important}",
    ".gb-adm{position:fixed;inset:0;z-index:10001;background:rgba(15,22,34,.55);display:flex;align-items:center;justify-content:center;padding:16px}",
    ".gb-adm.gate{background:#eef1f6}html.gb-locked body > *:not(.gb-adm):not(.gb-toast){visibility:hidden}",
    ".gb-adm-f{width:min(400px,100%);background:#fff;color:#1c2433;border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.25);padding:24px 24px 20px;display:flex;flex-direction:column;gap:12px}",
    ".gb-adm-f h2{margin:0;font-size:20px;color:#1b3561}.gb-adm-d{margin:0;font-size:13px;line-height:1.6;color:#4b5565}",
    ".gb-adm-f label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600;color:#2b3442}.gb-adm-f input[type=text],.gb-adm-f input[type=password]{font:inherit;font-size:15px;font-weight:400;padding:10px 12px;border:1px solid #c9d0db;border-radius:9px}",
    ".gb-adm-f .gb-adm-k{flex-direction:row;align-items:center;gap:8px;font-weight:400;color:#4b5565}.gb-adm-m{margin:0;min-height:1.2em;font-size:13px;color:#b42318}",
    ".gb-adm-b{display:flex;gap:8px;align-items:center}.gb-adm-b button{font:inherit;font-size:14px;padding:9px 18px;border-radius:9px;border:1px solid #1b3561;background:#1b3561;color:#fff;cursor:pointer}.gb-adm-b button.ghost{background:#fff;color:#1b3561}.gb-adm-b button:disabled{opacity:.6;cursor:wait}",
    ".gb-adm-home{margin-left:auto;font-size:13px;color:#1b3561}",
    "@keyframes gb-shimmer{0%{background-position:-480px 0}100%{background-position:480px 0}}",
    ".gb-skel{display:block;border-radius:10px;background:#e9edf2 linear-gradient(90deg,#e9edf2 0,#f5f7fa 40%,#e9edf2 80%) no-repeat;background-size:960px 100%;animation:gb-shimmer 1.3s linear infinite;margin:8px 0;overflow:hidden}",
    ".gb-skel-table{display:flex;flex-direction:column;justify-content:space-around;padding:10px}.gb-skel-table i{display:block;height:12px;border-radius:6px;background:rgba(255,255,255,.55)}",
    "@media (prefers-reduced-motion:reduce){.gb-skel{animation:none}}",
    "@media print{.gb-legal{font-size:9pt;color:#333}.gb-toast,.gb-off,.gb-skel{display:none}}"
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
    netBanner();
    // 관리자 표시: 로그인했으면 <html class="gb-admin">, 아니면 data-admin 붙은 메뉴·링크를 숨긴다(모두 관리자 링크인 묶음도 함께)
    var adm = GB.vault && GB.vault.unlocked();
    doc.documentElement.classList.toggle("gb-admin", !!adm);
    Array.prototype.forEach.call(doc.querySelectorAll(".nav-col, .ms-grid, .ms-sec + .ms-grid"), function (c) { var a = c.querySelectorAll("a"); if (a.length && c.querySelectorAll("a[data-admin]").length === a.length) c.setAttribute("data-admin", ""); });
    Array.prototype.forEach.call(doc.querySelectorAll("[data-adm-login]"), function (a) { (a.querySelector("[data-adm-t]") || a).textContent = adm ? "관리자 로그아웃" : "관리자 로그인"; }); // 아이콘이 있는 메뉴(휴대폰 전체 메뉴)는 글자 칸만 바꿈
    doc.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("[data-adm-login]"); if (!a) return; e.preventDefault(); if (GB.vault.unlocked()) GB.adminLogout(); else GB.adminLogin(); });
    // 화면 모듈이 제목을 따로 바꿔도 공유 미리보기 제목(og·twitter)이 따라가게
    var te = doc.querySelector("title");
    if (te && root.MutationObserver) new MutationObserver(function () { if (doc.head.querySelector('meta[property="og:title"]')) { metaTag("property", "og:title", doc.title); metaTag("name", "twitter:title", doc.title); } }).observe(te, { childList: true, characterData: true, subtree: true });
    var ft = doc.querySelector("body > footer:not(.gb-legal)");
    GB.LegalFooter(ft ? (ft.querySelector(".wrap") || ft) : null);
  }
  if (doc) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot); else boot();
  }
})(this);
