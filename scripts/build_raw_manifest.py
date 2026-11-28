"""원자료 내려받기 목록(data/region/raw-files.json) 만들기.

data/raw 등에 받아 둔 원자료 파일마다 기관·통계·기간·행 수·크기를 적어, 사이트 '자료 출처'의
'원자료 내려받기' 표가 읽는다. 행이 없는(받기에 실패한) 파일은 목록에서 뺀다.
"""
import csv
import gzip
import io
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "region" / "raw-files.json"

# 파일 이름 → (기관, 통계, 범위 설명, 내려받을 때 붙일 이름)
INFO = {
    "data/raw/establishments_sido_2020_2024.csv.gz": ("국가데이터처", "전국사업체조사(등록기반, 제11차 산업분류)", "전국·17개 시도 · 산업 세세분류까지 · 사업체수·종사자수", "전국사업체조사_시도_등록기반"),
    "data/raw/est_hist_2006_2020.csv.gz": ("국가데이터처", "전국사업체조사(조사기반, 제10차 산업분류)", "14개 시도(시도별 표) · 산업 중분류~세세분류(해마다 다름) · 사업체수·종사자수", "전국사업체조사_시도_조사기반"),
    "data/raw/est_hist_fill_2006_2020.csv.gz": ("국가데이터처", "전국사업체조사(조사기반, 제10차 산업분류)", "전국·경기·경북·경남(전국 표) · 사업체수·종사자수", "전국사업체조사_전국경기경북경남_조사기반"),
    "data/raw/mmc_sigungu_2020_2024.csv.gz": ("국가데이터처", "광업·제조업조사(종사자 10명 이상)", "시도(시군구) · 산업분류 · 사업체수·종사자수·출하액·부가가치", "광업제조업조사_시군구"),
    "data/raw/mmc_hist_2007_2020.csv.gz": ("국가데이터처", "광업·제조업조사(종사자 10명 이상)", "제10차 산업분류 2007~2020년(DT_1FS1001)과 제11차로 다시 분류한 2016~2019년(DT_1FS1101_R) · 시도(시군구) · 사업체수·종사자수·출하액·부가가치", "광업제조업조사_시군구_2007_2020"),
    "data/raw/moel_sigungu_2017_2024.csv.gz": ("고용노동부", "사업체노동실태현황", "전국 시군구 · 대분류와 제조업 중분류 · 사업체수·종사자수", "사업체노동실태현황_시군구"),
    "data/raw/moel_hist_2004_2016.csv.gz": ("고용노동부", "사업체노동실태현황(제8·9차 산업분류)", "전국 시군구 · 산업 · 사업체수·종사자수", "사업체노동실태현황_시군구_2004_2016"),
    "data/raw/gyeongbuk_sigun_sobunryu.csv.gz": ("경상북도", "경상북도 사업체조사", "경북 22개 시군 · 산업 소분류까지 · 사업체수·종사자수", "경상북도사업체조사_시군"),
    "data/raw/customs_sido_hs2.csv.gz": ("관세청", "시도별 품목별 수출입실적", "17개 시도 · HS 2단위 · 수출액·수입액", "관세청_시도별_수출입"),
    "data/raw/ksic11_names.csv.gz": ("국가데이터처", "한국표준산업분류(제11차) 업종 이름", "대분류~세세분류 코드와 이름", "한국표준산업분류_11차_코드"),
    "data/factory/factories.csv.gz": ("한국산업단지공단", "전국등록공장현황", "시도·시군구·단지·생산품 · 회사명은 법인만(개인사업자는 비움)", "전국등록공장현황"),
    "data/dart/listed.csv": ("금융감독원", "전자공시시스템(DART) 상장기업 개황", "상장기업 · 종목코드·업종·소재지·설립일", "상장기업_개황"),
}


# 연도 열이 없는 파일의 기준 시점
FIXED = {"data/raw/ksic11_names.csv.gz": "제11차(2024년 시행)", "data/factory/factories.csv.gz": "2024년 12월 31일 기준",
         "data/dart/listed.csv": "2026년 11월 조회"}


def open_text(p):
    if p.suffix == ".gz":
        return io.TextIOWrapper(gzip.open(p), encoding="utf-8", newline="")
    return open(p, encoding="utf-8-sig", newline="")


def period(p):
    """첫 열이 연도인 긴 표면 연도 범위를, 아니면 빈 값을 돌려준다."""
    with open_text(p) as f:
        r = csv.reader(f)
        head = next(r, [])
        n, lo, hi = 0, None, None
        yi = 0 if head and head[0] in ("연도", "year", "PRD_DE") else None
        for row in r:
            n += 1
            if yi is not None and row and row[yi][:4].isdigit():
                y = int(row[yi][:4]); lo = y if lo is None else min(lo, y); hi = y if hi is None else max(hi, y)
    return n, head, (f"{lo}~{hi}년" if lo is not None and lo != hi else f"{lo}년" if lo is not None else "")


def main():
    files = []
    for rel, (org, stat, scope, name) in INFO.items():
        p = ROOT / rel
        if not p.exists():
            continue
        n, head, per = period(p)
        if n < 1:
            continue
        files.append({"path": rel, "org": org, "stat": stat, "scope": scope, "period": per or FIXED.get(rel, ""), "rows": n,
                      "cols": len(head), "bytes": p.stat().st_size, "name": name})
    out = {"built": datetime.now(timezone.utc).isoformat()[:10], "files": files}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"raw-files.json: {len(files)} files")


if __name__ == "__main__":
    main()
