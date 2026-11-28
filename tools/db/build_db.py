"""통합 엑셀 DB 만들기: 사이트가 쓰는 모든 통계를 통계별 시트로 묶은 .xlsx

사용: python3 tools/db/build_db.py [저장할 파일 경로]
자료: data/region(사이트가 화면에 쓰는 가공 자료), data/factory, data/dart
"""
import csv
import gzip
import io
import json
import sys
from datetime import date
from pathlib import Path

import xlsxwriter

ROOT = Path(__file__).resolve().parents[2]
REG = ROOT / "data" / "region"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / f"지역산업통계_통합DB_{date.today():%Y%m%d}.xlsx"

idx = json.load(open(REG / "index.json", encoding="utf-8"))
ksic = json.load(open(REG / "ksic.json", encoding="utf-8"))
regions = idx["regions"]
BY = {r["id"]: r for r in regions}
YEARS, LY = idx["years"], idx.get("long_years", {})
LV = {1: "대분류", 3: "중분류", 4: "소분류", 5: "세분류", 6: "세세분류"}


def full(r):
    if r.get("level") == 2 and r.get("parent") in BY:
        return BY[r["parent"]]["name"] + " " + r["name"]
    return r["name"]


def kind(r):
    if r.get("group"):
        return "권역"
    return {0: "전국", 1: "시도", 2: "시군구"}.get(r.get("level"), "")


def cname(code, total):
    return total if code == "0" else ksic.get(code, "")


def clevel(code):
    return "전체" if code == "0" else LV.get(len(code), "")


wb = xlsxwriter.Workbook(str(OUT), {"constant_memory": True, "strings_to_numbers": False})
F = "맑은 고딕"
f_head = wb.add_format({"bold": True, "font_name": F, "font_size": 10, "bg_color": "#1F3A5F", "font_color": "#FFFFFF", "border": 1, "border_color": "#9AA7B8", "align": "center", "valign": "vcenter", "text_wrap": True})
f_txt = wb.add_format({"font_name": F, "font_size": 10})
f_code = wb.add_format({"font_name": F, "font_size": 10, "align": "center"})
f_num = wb.add_format({"font_name": F, "font_size": 10, "num_format": "#,##0"})
f_year = wb.add_format({"font_name": F, "font_size": 10, "num_format": "0", "align": "center"})
f_title = wb.add_format({"bold": True, "font_name": F, "font_size": 14})
f_h = wb.add_format({"bold": True, "font_name": F, "font_size": 11, "font_color": "#1F3A5F"})
f_wrap = wb.add_format({"font_name": F, "font_size": 10, "text_wrap": True, "valign": "top"})
counts = {}


def sheet(name, cols, rows):
    """cols: [(머리글, 폭, 형식)] — rows: 행 목록을 내는 반복자"""
    ws = wb.add_worksheet(name)
    for i, (h, w, f) in enumerate(cols):
        ws.set_column(i, i, w, f)
    ws.set_row(0, 30)
    for i, (h, _, _) in enumerate(cols):
        ws.write(0, i, h, f_head)
    n = 0
    for row in rows:
        n += 1
        for i, v in enumerate(row):
            if v is None or v == "":
                continue
            f = cols[i][2]
            if isinstance(v, (int, float)):
                ws.write_number(n, i, v, f)
            else:
                ws.write_string(n, i, str(v), f)
    ws.freeze_panes(1, 0)
    ws.autofilter(0, 0, max(n, 1), len(cols) - 1)
    counts[name] = n
    return ws


def load(rid):
    return json.load(open(REG / "r" / f"{rid}.json", encoding="utf-8"))


# 안내는 맨 앞에 두되 행 수를 다 센 뒤에 채운다
guide = wb.add_worksheet("안내")

sheet("지역코드", [("지역코드", 11, f_code), ("지역명", 26, f_txt), ("구분", 8, f_code), ("상위 지역코드", 12, f_code), ("구성 시도(권역)", 30, f_txt)],
      ([r["id"], full(r), kind(r), r.get("parent", ""), "·".join(BY[m]["name"] for m in r.get("members", []))] for r in regions))
sheet("산업코드", [("산업코드", 11, f_code), ("산업명(한국표준산업분류 제11차)", 60, f_txt), ("단계", 9, f_code)],
      ([c, n, clevel(c)] for c, n in ksic.items()))

# 지역 자료를 한 번만 읽어 둔다
DATA = {r["id"]: load(r["id"]) for r in regions}


def stat_rows(ds, total, ns):
    ys = YEARS[ds]
    for r in regions:
        blk = DATA[r["id"]].get(ds)
        if not blk:
            continue
        for code in sorted(blk, key=lambda c: (c != "0", c)):
            row = blk[code]
            for yi, y in enumerate(ys):
                vals = [row[si][yi] if si < len(row) and yi < len(row[si]) else None for si in range(ns)]
                if all(v is None for v in vals):
                    continue
                yield [r["id"], full(r), kind(r), code, cname(code, total), clevel(code), y] + vals


BASE = [("지역코드", 10, f_code), ("지역명", 22, f_txt), ("구분", 7, f_code), ("산업코드", 10, f_code), ("산업명", 40, f_txt), ("단계", 8, f_code), ("연도", 7, f_year)]
sheet("전국사업체조사", BASE + [("사업체수(개)", 13, f_num), ("종사자수(명)", 14, f_num)], stat_rows("est", "전체 산업", 2))
sheet("광업제조업조사", BASE + [("사업체수(개)", 13, f_num), ("종사자수(명)", 14, f_num), ("출하액(백만 원)", 16, f_num), ("부가가치(백만 원)", 16, f_num)], stat_rows("mmc", "광업·제조업 전체", 4))
sheet("사업체노동실태현황", BASE + [("사업체수(개)", 13, f_num), ("종사자수(명)", 14, f_num)], stat_rows("moel", "전체 산업", 2))
sheet("경북사업체조사", BASE + [("사업체수(개)", 13, f_num), ("종사자수(명)", 14, f_num)], stat_rows("gbs", "전체 산업", 2))


def trade_rows():
    ys = YEARS["trade"]
    for r in regions:
        t = DATA[r["id"]].get("trade")
        if not t or "hs" not in t:
            continue
        for hs in sorted(t["hs"]):
            row = t["hs"][hs]
            for yi, y in enumerate(ys):
                ex, im = row[0][yi], row[1][yi]
                if ex is None and im is None:
                    continue
                yield [r["id"], full(r), kind(r), hs, t.get("full", {}).get(hs) or t.get("names", {}).get(hs, ""), y, ex, im]


sheet("시도수출입", [("지역코드", 10, f_code), ("지역명", 18, f_txt), ("구분", 7, f_code), ("HS 2단위", 9, f_code), ("품목명", 50, f_txt), ("연도", 7, f_year), ("수출액(천 달러)", 16, f_num), ("수입액(천 달러)", 16, f_num)], trade_rows())


def long_rows(ds, total, ns):
    ys = LY.get(ds, [])
    for r in regions:
        blk = DATA[r["id"]].get("long", {}).get(ds)
        if not blk:
            continue
        for code in sorted(blk, key=lambda c: (c != "0", c)):
            row = blk[code]
            for yi, y in enumerate(ys):
                vals = [row[si][yi] for si in range(ns)]
                if all(v is None for v in vals):
                    continue
                yield [r["id"], full(r), kind(r), code, cname(code, total), clevel(code), y] + vals


sheet("20년_사업체조사(조사기반)", BASE + [("사업체수(개)", 13, f_num), ("종사자수(명)", 14, f_num)], long_rows("esh", "전체 산업", 2))
sheet("20년_광업제조업(제10차)", BASE + [("사업체수(개)", 13, f_num), ("종사자수(명)", 14, f_num), ("출하액(백만 원)", 16, f_num), ("부가가치(백만 원)", 16, f_num)], long_rows("mmh", "광업·제조업 전체", 4))
sheet("20년_고용노동부(제8·9차)", BASE + [("사업체수(개)", 13, f_num), ("종사자수(명)", 14, f_num)], long_rows("moh", "전체 산업", 2))


def csv_rows(path, gz):
    fh = io.TextIOWrapper(gzip.open(path), encoding="utf-8", newline="") if gz else open(path, encoding="utf-8-sig", newline="")
    with fh:
        r = csv.reader(fh)
        head = next(r)
        yield head
        for row in r:
            yield row


lst = csv_rows(ROOT / "data" / "dart" / "listed.csv", False)
lh = next(lst)
sheet("상장기업", [(h, w, f_code if h in ("종목코드", "시장", "업종코드", "설립일") else f_txt) for h, w in zip(lh, (30, 10, 9, 10, 10, 12, 11, 34))], lst)
fac = csv_rows(ROOT / "data" / "factory" / "factories.csv.gz", True)
fh_ = next(fac)
sheet("등록공장", [(h, w, f_code if h in ("시도", "시군구", "법인") else f_txt) for h, w in zip(fh_, (10, 12, 34, 30, 50, 7))],
      ([a, b, c, d, e, "법인" if f == "1" else "개인"] for a, b, c, d, e, f in fac))

# ── 안내 시트 ──
g = guide
g.set_column(0, 0, 26)
g.set_column(1, 1, 96)
g.write(0, 0, "박종혁의 지역산업 스마트 통계분석 — 통합 DB", f_title)
g.write(1, 0, f"만든 날 {date.today():%Y-%m-%d} · 자료 묶은 날 {idx.get('built', '')[:10]} · gbstatistics.kr 이 화면에 쓰는 값과 같습니다.", f_txt)
rows = [
    ("시트", "내용 · 출처 · 범위"),
    ("지역코드", "사이트 지역 코드와 이름. 구분: 전국·시도·시군구·권역(5극3특·대경권, 소속 시도를 더한 값)"),
    ("산업코드", "한국표준산업분류 제11차 코드와 이름(대분류~세세분류)"),
    ("전국사업체조사", f"국가데이터처 「전국사업체조사」 등록기반 · {YEARS['est'][0]}~{YEARS['est'][-1]}년 · 전국·시도·권역 · 세세분류까지 · 사업체수·종사자수"),
    ("광업제조업조사", f"국가데이터처 「광업·제조업조사」 종사자 10명 이상 · {YEARS['mmc'][0]}~{YEARS['mmc'][-1]}년(2016~2019년은 제11차 산업분류로 다시 분류해 공표한 표) · 시도는 소분류, 시군구는 중분류 · 출하액·부가가치(백만 원)"),
    ("사업체노동실태현황", f"고용노동부 「사업체노동실태현황」 · {YEARS['moel'][0]}~{YEARS['moel'][-1]}년 · 전국 시군구 · 대분류와 제조업 중분류"),
    ("경북사업체조사", f"경상북도 「경상북도 사업체조사」 · {YEARS['gbs'][0]}~{YEARS['gbs'][-1]}년 · 경북 22개 시군 · 소분류까지"),
    ("시도수출입", f"관세청 「시도별 품목별 수출입실적」 · {YEARS['trade'][0]}~{YEARS['trade'][-1]}년 · 17개 시도 · HS 2단위 · 천 달러"),
    ("20년_사업체조사(조사기반)", f"국가데이터처 「전국사업체조사」 조사기반(제10차 산업분류로 소급) · {LY.get('esh', [0])[0]}~{LY.get('esh', [0])[-1]}년 · 전국·시도·권역 · 대분류·중분류. 등록기반 값과 기준이 달라 이어 붙이지 않음"),
    ("20년_광업제조업(제10차)", f"국가데이터처 「광업·제조업조사」 제10차 산업분류(DT_1FS1001) · {LY.get('mmh', [0])[0]}~{LY.get('mmh', [0])[-1]}년(2010년 값 없음) · 시도·시군구 · 대분류·중분류"),
    ("20년_고용노동부(제8·9차)", f"고용노동부 「사업체노동실태현황」 옛 통계표 · {LY.get('moh', [0])[0]}~{LY.get('moh', [0])[-1]}년(2004~2006년 제8차, 2007~2016년 제9차) · 시도·시군구 · 전체 산업과 제조업"),
    ("상장기업", "금융감독원 전자공시시스템(DART) 상장기업 개황(2026년 11월 조회)"),
    ("등록공장", "한국산업단지공단 「전국등록공장현황」(2024.12.31. 기준) · 회사명·생산품은 법인만 싣고 개인사업자는 비움"),
]
for i, (a, b) in enumerate(rows):
    g.write(3 + i, 0, a, f_head if i == 0 else f_h)
    g.write(3 + i, 1, b, f_head if i == 0 else f_wrap)
base = 3 + len(rows) + 1
notes = [
    "읽는 법",
    "· 한 줄 = 한 지역 · 한 업종 · 한 해. 시트마다 머리글의 거르기 단추로 지역·업종·연도를 골라 봅니다.",
    "· 빈칸은 비공개(사업체가 적어 개별 기업이 드러날 수 있어 공표되지 않은 값)이거나 그 해·그 단계가 공표되지 않은 값입니다. 0으로 보지 않습니다.",
    "· 권역 값은 소속 시도를 더한 값이며, 한 시도라도 비공개면 비워 둡니다.",
    "· 옛 시군(마산·진해→창원, 청원→청주 등)은 지금 시에 더했습니다. 대구 군위군은 2023년 7월 편입 전 해에도 대구 군위군 줄에 있습니다.",
    "· 20년 시트의 값은 지금 통계와 조사 방식·산업분류가 달라, 증감은 같은 시트 안에서만 견줍니다.",
    "· 원자료(기관이 공개한 그대로의 표)는 사이트 ‘자료 출처 › 원자료 내려받기’에서 받습니다.",
]
for i, t in enumerate(notes):
    g.write(base + i, 0 if i == 0 else 0, t, f_h if i == 0 else f_txt)
cnt0 = base + len(notes) + 1
g.write(cnt0, 0, "시트별 행 수", f_h)
for i, (k, v) in enumerate(counts.items()):
    g.write(cnt0 + 1 + i, 0, k, f_txt)
    g.write_number(cnt0 + 1 + i, 1, v, wb.add_format({"font_name": F, "font_size": 10, "num_format": "#,##0", "align": "left"}))
wb.close()
print(OUT, counts)
