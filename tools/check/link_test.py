"""현재 분석 링크 복사·주소 상태 시험(시황 기간 조회 ?ps·pe, 지역 분석 해시, 특별관 머리띠 단추, 클립보드 막힌 환경 대체)"""
import sys
from playwright.sync_api import sync_playwright
ok, bad = [], []
def chk(n, c, i=""): (ok if c else bad).append(n + ("" if c else " → " + str(i)))
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
    ctx.add_init_script("try{sessionStorage.setItem('gbs.siteNotice','1');sessionStorage.setItem('gbs.notice','1')}catch(e){}")
    pg = ctx.new_page(); pg.goto("http://127.0.0.1:8765/market.html"); pg.wait_for_selector("#pPre button", timeout=30000)
    pg.click("#pPre button:nth-child(2)"); pg.wait_for_timeout(2500)
    u = pg.url; chk("기간 조회 → 주소에 ps·pe", "ps=" in u and "pe=" in u, u)
    pg.click(".hall-copy"); pg.wait_for_timeout(400)
    clip = pg.evaluate("navigator.clipboard.readText()"); chk("링크 복사 = 지금 주소", clip == pg.url, clip)
    chk("복사 알림", pg.evaluate("!!document.querySelector('.gb-toast.on')"))
    pg2 = ctx.new_page(); pg2.goto(u); pg2.wait_for_timeout(5000)
    out = pg2.evaluate("(document.getElementById('pOut')||{}).innerText||''"); chk("공유 링크로 열면 같은 기간 바로 계산", "거래일" in out, out[:120])
    pg3 = ctx.new_page(); pg3.goto("http://127.0.0.1:8765/#analysis/37050"); pg3.wait_for_timeout(2500)
    pg3.click(".find-btn.gb-copy-btn"); pg3.wait_for_timeout(300)
    cl3 = pg3.evaluate("navigator.clipboard.readText()"); chk("지역 분석 링크 복사(해시 경로 포함)", "#analysis/37050" in cl3 and cl3 == pg3.url, cl3)
    pg3.evaluate("GB.urlState.set({x:'<script>', y:'정상값_1'})"); u3 = pg3.url
    chk("주소 상태 정제(허용 글자만)·해시 유지", "x=script" in u3 and "%EC%A0%95%EC%83%81%EA%B0%92_1" in u3 and "#analysis/37050" in u3, u3)
    ctx2 = br.new_context(); pg4 = ctx2.new_page(); pg4.goto("http://127.0.0.1:8765/market.html"); pg4.wait_for_timeout(800)
    pg4.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined})"); pg4.evaluate("GB.copyLink()"); pg4.wait_for_timeout(200)
    chk("클립보드 없는 환경 대체 복사", pg4.evaluate("!!document.querySelector('.gb-toast.on')"))
    for w in (375, 1440):
        c = br.new_context(viewport={"width": w, "height": 800}); c.add_init_script("try{sessionStorage.setItem('gbs.siteNotice','1');sessionStorage.setItem('gbs.notice','1')}catch(e){}")
        q = c.new_page(); q.goto("http://127.0.0.1:8765/#home"); q.wait_for_timeout(1200)
        q.screenshot(path="/tmp/mob/ux/head_%d.png" % w, clip={"x": 0, "y": 0, "width": w, "height": 230})
        chk("머리띠 가로 넘침 없음 %d" % w, q.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1)
        q2 = c.new_page(); q2.goto("http://127.0.0.1:8765/market.html"); q2.wait_for_timeout(1200); q2.screenshot(path="/tmp/mob/ux/hall_%d.png" % w, clip={"x": 0, "y": 0, "width": w, "height": 160})
    br.close()
print("통과 %d · 실패 %d" % (len(ok), len(bad)))
for b in bad: print("  ✗", b)
sys.exit(1 if bad else 0)
