"""스마트 분석 보고서 내려받기 파일(.hwpx·.xlsx) 점검

화면에서 실제로 보고서를 만든 뒤 '한글 파일로 저장'·'엑셀로 저장'을 눌러 받은 파일을 열어 본다.
  1) 화면 본문('문장 모두 복사'로 나오는 글)에 있는 숫자가 한글 파일 본문에 모두 있는지
  2) 두 파일 어디에도 NaN·undefined·null·Infinity·[object 같은 깨진 값이 없는지
  3) 한글 파일이 zip 구조(mimetype·Contents/section0.xml)를 갖췄는지, 엑셀 파일이 열리고 빈 시트가 없는지
실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 python3 tools/check/export_check.py
"""
import io
import json
import re
import sys
import zipfile
from pathlib import Path
from urllib.parse import quote

import openpyxl
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8765/"
Q = ["경북 자동차", "구미 전자", "경산 자동차 부품", "포항 1차 금속", "대구 섬유", "울산 화학", "전국 반도체", "경상북도 식료품", "영천 자동차 부품",
     "칠곡 전기장비", "김천 2020~2024 기계", "창원 기계", "서울 정보통신", "부산 운수", "광주 자동차", "충북 반도체", "경주 자동차 부품 2017~2024",
     "상주 식료품", "안동 의약품", "경기 전자부품", "구미·경산 전자", "대경권 자동차", "제주 숙박", "세종 공공행정", "전남 화학"]
BAD = re.compile(r"NaN|undefined|\bnull\b|Infinity|\[object")
NUM = re.compile(r"[+−-]?\d[\d,]*(?:\.\d+)?")


def hwpx_text(b):
    z = zipfile.ZipFile(io.BytesIO(b))
    names = z.namelist()
    ok = "mimetype" in names and any(n.startswith("Contents/section") for n in names)
    xml = "".join(z.read(n).decode("utf-8") for n in names if n.startswith("Contents/section"))
    txt = " ".join(re.findall(r"<hp:t>([^<]*)</hp:t>", xml))
    return ok, txt


def main():
    out, n_ok = [], 0
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = br.new_context(accept_downloads=True, viewport={"width": 1300, "height": 900})
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        for q in Q:
            pg.goto(BASE + "?e=1#analysis/smart/" + quote(q))
            try:
                pg.wait_for_selector(".ip-bar button", timeout=60000)
            except Exception:  # noqa: BLE001
                note = pg.evaluate("Array.from(document.querySelectorAll('.note.warn')).map(e=>e.innerText).join(' / ')")
                out.append([q, "보고서 없음", note[:200]])
                continue
            pg.evaluate("document.querySelectorAll('.sn-ok').forEach(function(b){b.click()})")
            pg.wait_for_timeout(300)
            pg.evaluate("navigator.clipboard && (navigator.clipboard.writeText = function(t){ window.__copied = t; return Promise.resolve(); })")
            btns = pg.locator(".ip-bar button")
            labels = btns.all_inner_texts()
            copy = btns.nth(labels.index("문장 모두 복사"))
            copy.click()
            pg.wait_for_timeout(600)
            body = pg.evaluate("window.__copied || ''")
            with pg.expect_download(timeout=120000) as dl:
                btns.nth(labels.index("한글 파일로 저장(.hwpx)")).click()
            hb = Path(dl.value.path()).read_bytes()
            with pg.expect_download(timeout=120000) as dl2:
                btns.nth(labels.index("엑셀로 저장(.xlsx)")).click()
            xb = Path(dl2.value.path()).read_bytes()
            zok, htxt = hwpx_text(hb)
            probs = []
            if not zok:
                probs.append("한글 파일 구조")
            if BAD.search(htxt):
                probs.append("한글 파일 깨진 값: " + BAD.search(htxt).group(0))
            wb = openpyxl.load_workbook(io.BytesIO(xb))
            for ws in wb.worksheets:
                vals = [c for row in ws.iter_rows(values_only=True) for c in row if c is not None]
                if not vals:
                    probs.append("빈 시트 " + ws.title)
                for v in vals:
                    if isinstance(v, str) and BAD.search(v):
                        probs.append("엑셀 깨진 값 %s: %s" % (ws.title, v[:60]))
                        break
                    if isinstance(v, float) and v != v:
                        probs.append("엑셀 NaN " + ws.title)
                        break
            if not body:
                probs.append("복사 글 없음")
            hn = set(x.replace("−", "-") for x in NUM.findall(htxt.replace(" ", "")))
            miss = sorted({x for x in (y.replace("−", "-") for y in NUM.findall(body.replace(" ", ""))) if x not in hn and len(x.strip("+-")) > 1})
            # 본문 숫자가 한글 파일에 없으면(부호·쉼표 표기까지 같게) 적는다
            if miss:
                probs.append("한글 파일에 없는 본문 숫자 %d개: %s" % (len(miss), ", ".join(miss[:8])))
            if probs:
                out.append([q, "문제", probs])
            else:
                n_ok += 1
        br.close()
    res = {"보고서": len(Q), "문제 없음": n_ok, "문제": out, "화면 오류": errs}
    (Path(__file__).resolve().parent / "sim_out" / "export_check.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(res, ensure_ascii=False, indent=1)[:4000])


if __name__ == "__main__":
    main()
