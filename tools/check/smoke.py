"""화면 실행 점검(개편 각 단계 뒤): 모든 화면을 PC(1440)·휴대폰(375)으로 열어
자바스크립트 오류, 보안 정책(CSP) 위반, 법적 고지 바닥글, 가로 넘침을 확인한다.
실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 python3 tools/check/smoke.py
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8765/"
PAGES = ["index.html#home", "index.html#analysis/37", "index.html#indicators", "index.html#econ", "index.html#realty", "index.html#analysis/smart/" + "%EA%B2%BD%EB%B6%81%20%EC%9E%90%EB%8F%99%EC%B0%A8",
         "overview.html", "market.html", "sector-region.html", "compare.html?codes=005930", "stock-lookup.html?code=005930", "tech-analysis.html?code=005930",
         "value-analysis.html?code=005930", "map.html", "hq-map.html", "fac-map.html", "theory.html", "land/", "place/", "privacy/"]
res, bad = [], 0
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for w, h in ((1440, 900), (375, 812)):
        ctx = br.new_context(viewport={"width": w, "height": h})
        ctx.add_init_script("try{sessionStorage.setItem('gbs.siteNotice','1');sessionStorage.setItem('gbs.notice','1')}catch(e){}")
        for u in PAGES:
            pg = ctx.new_page()
            errs, csp = [], []
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.on("console", lambda m: csp.append(m.text[:160]) if "Content Security Policy" in m.text or "Refused to" in m.text else None)
            pg.goto(BASE + u, wait_until="load")
            pg.wait_for_timeout(3500 if "smart" in u else 2200)
            st = pg.evaluate("""() => ({legal: !!document.querySelector('.gb-legal'), legalText: (document.querySelector('.gb-legal')||{}).innerText||'',
                 over: document.documentElement.scrollWidth - window.innerWidth})""")
            prob = []
            if errs: prob.append("JS 오류: " + " / ".join(errs[:2]))
            if csp: prob.append("CSP: " + " / ".join(csp[:2]))
            if not st["legal"]: prob.append("법적 고지 없음")
            if st["over"] > 2 and "land/" not in u: prob.append("가로 넘침 %dpx" % st["over"])
            if prob:
                bad += 1
            res.append({"page": u, "w": w, "problems": prob})
            pg.close()
        ctx.close()
    br.close()
out = Path(__file__).resolve().parent / "sim_out" / "smoke.json"
out.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
print("화면 %d개 점검, 문제 있는 화면 %d개" % (len(res), bad))
for r in res:
    if r["problems"]:
        print("  ", r["w"], r["page"], r["problems"])
sys.exit(1 if bad else 0)
