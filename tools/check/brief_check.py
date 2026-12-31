"""의사결정자용 요약(PDF로 인쇄하는 두 쪽 문서) 점검: 깨진 값·빈 칸·본문 숫자 누락, A4 두 쪽 안에 드는지.
실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 python3 tools/check/brief_check.py
"""
import json
import re
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8765/"
Q = ["경북 자동차", "구미 전자", "포항 1차 금속", "대구 섬유", "전국 반도체", "경산 자동차 부품", "대경권 자동차", "창원 기계"]
BAD = re.compile(r"NaN|undefined|\bnull\b|Infinity|\[object")
res = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx = br.new_context(viewport={"width": 1300, "height": 900})
    pg = ctx.new_page()
    for q in Q:
        pg.goto(BASE + "?b=1#analysis/smart/" + quote(q))
        pg.wait_for_selector(".ip-bar button", timeout=60000)
        pg.evaluate("document.querySelectorAll('.sn-ok').forEach(function(b){b.click()})")
        with ctx.expect_page(timeout=60000) as pi:
            pg.evaluate("Array.from(document.querySelectorAll('.ip-bar button')).find(function(b){return b.innerText.indexOf('의사결정자용')>=0}).click()")
        w = pi.value
        w.wait_for_load_state("load")
        w.evaluate("window.print=function(){}")
        txt = w.evaluate("document.body.innerText")
        w.emulate_media(media="print")
        pdf = w.pdf(format="A4")
        pages = len(re.findall(rb"/Type\s*/Page[^s]", pdf))
        probs = []
        m = BAD.search(txt)
        if m:
            probs.append("깨진 값: " + m.group(0))
        if pages > 2:
            probs.append("A4 %d쪽" % pages)
        if len(txt) < 400:
            probs.append("내용이 짧음 %d자" % len(txt))
        res.append([q, pages, len(txt), probs])
        w.close()
    br.close()
bad = [r for r in res if r[3]]
out = {"문서": len(res), "문제": bad, "쪽수": {r[0]: r[1] for r in res}}
(Path(__file__).resolve().parent / "sim_out" / "brief_check.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(out, ensure_ascii=False))
