"""첫 화면 질문 카드 8개(4·2·2열), 지표 찾기(초성·약어·칩), 빠른 이동(Ctrl+K·방향키·Enter·Esc) 시험
실행: python3 -m http.server 8765 를 띄운 뒤 python3 tools/check/ux_test.py [그림 저장 폴더]"""
import sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else None
ok, bad = [], []
def chk(n, c, i=""): (ok if c else bad).append(n + ("" if c else " → " + str(i)))
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for w, cols in ((1440, 4), (768, 2), (375, 2)):
        ctx = br.new_context(viewport={"width": w, "height": 900}); ctx.add_init_script("try{sessionStorage.setItem('gbs.siteNotice','1');sessionStorage.setItem('gbs.notice','1')}catch(e){}")
        pg = ctx.new_page(); pg.goto("http://127.0.0.1:8765/#home"); pg.wait_for_timeout(1500)
        r = pg.evaluate("(() => { const c=[...document.querySelectorAll('.gb-qs-c')]; const tops=new Set(c.map(x=>Math.round(x.getBoundingClientRect().top))); return {n:c.length, perRow: c.length/tops.size, over: document.documentElement.scrollWidth-innerWidth}; })()")
        chk("빠른 시작 %dpx %d열" % (w, cols), r["n"] == 8 and r["perRow"] == cols and r["over"] <= 1, r)
        if OUT: pg.screenshot(path="%s/home_%d.png" % (OUT, w), clip={"x": 0, "y": 0, "width": w, "height": 700})
        ctx.close()
    ctx = br.new_context(viewport={"width": 1440, "height": 900}); ctx.add_init_script("try{sessionStorage.setItem('gbs.siteNotice','1');sessionStorage.setItem('gbs.notice','1')}catch(e){}")
    pg = ctx.new_page(); pg.goto("http://127.0.0.1:8765/#indicators"); pg.wait_for_selector(".ia-card", timeout=30000); pg.wait_for_timeout(600)
    vis = lambda: pg.evaluate("[...document.querySelectorAll('.ia-card')].filter(b=>!b.hidden).map(b=>b.dataset.id)")
    chk("지표 25개 전체", len(vis()) == 25, len(vis()))
    for q, want in (("ㅇㅈㄱㅅ", ["lq"]), ("LQ", ["lq"]), ("cagr", ["cagr"]), ("유발", ["outmult", "vamult", "empmult"])):
        pg.fill("#ia-search", q); pg.wait_for_timeout(150); v = vis(); chk("검색 '%s'" % q, all(x in v for x in want) and len(v) <= len(want) + 1, v)
    pg.fill("#ia-search", ""); pg.click(".ia-chip[data-c=grow]"); chk("성장성 칩", sorted(vis()) == ["cagr", "gap", "shift"], vis())
    pg.click(".ia-chip[data-c=conc]"); chk("집중도 칩(특화·집적 6)", len(vis()) == 6, vis())
    pg.click(".ia-chip[data-c=macro]"); chk("거시·부동산 칩 → 연결 화면 안내", len(vis()) == 0 and pg.is_visible(".ia-macro"), vis())
    pg.click(".ia-chip[data-c=all]"); chk("전체로 돌아옴", len(vis()) == 25)
    if OUT: pg.screenshot(path=OUT + "/indicators.png", clip={"x": 0, "y": 0, "width": 1440, "height": 900})
    pg2 = ctx.new_page(); pg2.goto("http://127.0.0.1:8765/#home"); pg2.wait_for_timeout(1500)
    pg2.keyboard.press("Control+k"); pg2.wait_for_timeout(200)
    chk("Ctrl+K 열림·검색칸 초점", pg2.evaluate("!!document.querySelector('.gb-qn.on') && document.activeElement.getAttribute('role')==='combobox'"))
    pg2.keyboard.type("ㅂㄷㅅ"); pg2.wait_for_timeout(150)
    first = pg2.evaluate("(document.querySelector('#gb-qn-list li[aria-selected=true] b')||{}).textContent")
    chk("초성 'ㅂㄷㅅ' → 부동산", first and first.startswith("부동산"), first)
    if OUT: pg2.screenshot(path=OUT + "/quicknav.png")
    pg2.keyboard.press("Escape"); chk("Esc 닫기", pg2.evaluate("document.querySelector('.gb-qn').hidden"))
    pg2.keyboard.press("Meta+k"); pg2.keyboard.type("입지계수"); pg2.keyboard.press("ArrowDown"); pg2.keyboard.press("ArrowUp"); pg2.keyboard.press("Enter"); pg2.wait_for_timeout(1500)
    chk("⌘K·방향키·Enter 로 지표 이동", "#indicators/lq" in pg2.url, pg2.url)
    pg3 = ctx.new_page(); pg3.goto("http://127.0.0.1:8765/market.html"); pg3.wait_for_timeout(1000)
    if pg3.is_visible(".hall-qn"): pg3.click(".hall-qn"); chk("머리띠 빠른 이동 단추", pg3.evaluate("!!document.querySelector('.gb-qn.on')"))
    br.close()
print("통과 %d · 실패 %d" % (len(ok), len(bad)))
for b in bad: print("  ✗", b)
sys.exit(1 if bad else 0)
