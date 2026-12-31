"""국민연금 사업장 업종 보정표(scripts/nps_fix.csv)를 읽는다.

국민연금 원자료의 업종은 사업장이 신고한 국세청 업종코드의 이름이라, 큰 사업장 가운데 실제 주된 사업과 크게 다른 곳이 있다
(예: 한국수력원자력 '태양력 발전업', 한국도로공사 '그 외 기타 분류 안된 운송관련 서비스업').
가입자 1,000명 이상 사업장을 모두 확인해, 한국표준산업분류 소분류 이상이 다른 곳만 보정표에 올렸다.
근거: 상장사는 금융감독원 전자공시 업종, 그 밖은 기관 설립 목적·회사 주된 사업(제품)·사업장 이름.
원자료 값은 바꾸지 않는다. 화면에는 보정 업종에 ※를 붙이고, 목록과 CSV에는 원자료 업종을 함께 둔다.
업종 미상(999999·000000) 사업장은 보정하지 않는다.
"""
import csv
import re
from pathlib import Path

FILE = Path(__file__).resolve().parent / "nps_fix.csv"
UNKNOWN = ("999999", "000000")


def norm(s):
    return re.sub(r"\s+", "", (s or "").replace("（", "(").replace("）", ")"))


def load():
    with open(FILE, encoding="utf-8") as f:
        return {norm(r["사업장명"]): (r["보정 업종"].strip(), r["근거"].strip()) for r in csv.DictReader(f)}


def apply(table, name, code, raw):
    """(표시 업종, 원자료 업종 또는 None). 보정하지 않으면 두 번째 값이 None."""
    if code in UNKNOWN:
        return "업종 미상", None
    hit = table.get(norm(name))
    if hit and hit[0] != raw:
        return hit[0], raw
    return raw, None
