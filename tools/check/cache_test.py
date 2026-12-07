"""assets/gb-core.js 자료 불러오기 시험: 중복 요청 합치기, 저장(IndexedDB), 신선 저장분 사용, 끊김 때 만료 자료 대체, 404 즉시 실패, 오프라인 배너, 오류 대체 화면
※ 관리자 금고 자료(groups.json 등)는 잠긴 상태에서 로그인을 기다리므로, 저장·대체 시험은 공개 자료(대응표)로 한다.
실행: python3 -m http.server 8765 를 띄운 뒤 python3 tools/check/cache_test.py"""
import json, sys
from playwright.sync_api import sync_playwright
ok, bad = [], []
def chk(name, cond, info=""):
    (ok if cond else bad).append(name + ("" if cond else " → " + str(info)))
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx = br.new_context(); ctx.add_init_script("try{sessionStorage.setItem('gbs.siteNotice','1');sessionStorage.setItem('gbs.notice','1')}catch(e){}")
    pg = ctx.new_page(); reqs = []
    pg.on("request", lambda r: reqs.append(r.url) if "sggmap.json" in r.url or "nope" in r.url else None)
    pg.goto("http://127.0.0.1:8765/theory.html"); pg.wait_for_timeout(1500)
    r = pg.evaluate("""async () => { const u='data/region/sggmap.json';
        const a = await Promise.all([GB.fetchWithCache(u,{}, {ttl:600000}), GB.fetchWithCache(u,{}, {ttl:600000}), GB.fetchWithCache(u,{}, {ttl:600000})]);
        await new Promise(r=>setTimeout(r,800));
        const b = await GB.fetchWithCache(u,{}, {ttl:600000});
        return {same: a.every(x=>x===a[0]), fresh: a[0].isStale===false && a[0].fromCache===false, cached: b.fromCache, n: Object.keys(b.data.k).length}; }""")
    chk("동시 3번 요청 → 결과 하나로 합침", r["same"], r); chk("첫 요청은 서버에서", r["fresh"], r); chk("두 번째는 저장분(IndexedDB)", r["cached"], r)
    chk("서버 요청 1회만", len([u for u in reqs if "sggmap.json" in u]) == 1, reqs)
    ctx.set_offline(True)
    r2 = pg.evaluate("""async () => { const t0=Date.now(); const x = await GB.fetchWithCache('data/region/sggmap.json',{cache:'no-store'}, {ttl:0, swr:false}); return {stale:x.isStale, has: !!x.data.k, ms: Date.now()-t0, banner: !!document.querySelector('.gb-off')}; }""")
    chk("끊겼을 때 만료 저장분 대체(isStale)", r2["stale"] and r2["has"], r2); chk("재시도 2회(1초·2초) 후 대체", r2["ms"] >= 2900, r2); chk("오프라인 배너", r2["banner"], r2)
    ctx.set_offline(False); pg.wait_for_timeout(300)
    chk("다시 연결되면 배너 사라짐", not pg.evaluate("!!document.querySelector('.gb-off')"))
    r3 = pg.evaluate("""async () => { const t0=Date.now(); try { await GB.fetchWithCache('data/nope.json'); return {err:false}; } catch(e){ return {err:true, ms: Date.now()-t0}; } }""")
    chk("404는 재시도 없이 바로 실패", r3["err"] and r3["ms"] < 900, r3)
    r4 = pg.evaluate("""() => { const d=document.createElement('div'); document.body.appendChild(d); let n=0; GB.ErrorFallback(d,{onRetry:()=>n++, hasStaleCache:true, onUseStale:()=>n+=10}); d.querySelectorAll('button').forEach(b=>b.click()); return {n, txt:d.innerText}; }""")
    chk("오류 대체 화면 단추 두 개(다시 시도·저장 자료)", r4["n"] == 11, r4)
    r5 = pg.evaluate("""async () => { setTimeout(()=>{ throw new Error('그래프 시험 오류'); }, 0); await new Promise(r=>setTimeout(r,200)); return {errs: (GB.errors||[]).length, toast: !!document.querySelector('.gb-toast.on'), alive: typeof GB.json}; }""")
    chk("전역 오류 격리(기록·알림, 화면 계속 동작)", r5["errs"] >= 1 and r5["toast"] and r5["alive"] == "function", r5)
    r6 = pg.evaluate("""async () => { localStorage.clear(); const db = await new Promise(r=>{const q=indexedDB.open('gbstat_cache',1); q.onsuccess=()=>r(q.result);}); 
        const cnt = await new Promise(r=>{const t=db.transaction('kv').objectStore('kv').count(); t.onsuccess=()=>r(t.result);}); return cnt; }""")
    chk("IndexedDB 저장 건수 200 이하", 0 < r6 <= 200, r6)
    br.close()
print("통과 %d · 실패 %d" % (len(ok), len(bad)))
for b in bad: print("  ✗", b)
sys.exit(1 if bad else 0)
