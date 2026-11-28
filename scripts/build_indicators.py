"""지표 해설 화면의 실제 수치 예시 → data/region/ind.json

국가통계포털에서 받은 원자료(data/raw)만 쓰고, 화면은 이 파일의 원값으로 지표를 다시 계산해 그린다.
- 전국사업체조사(시도 × 산업, 종사자 1명 이상): 입지계수·점유율·집중도·다양성·증가율·변이할당·유사도
- 광업·제조업조사(시도, 종사자 10명 이상): 노동생산성·부가가치율
- 고용노동부 사업체노동실태현황: 통계마다 숫자가 다른 이유
- 관세청 시도별 품목(HS 2단위) 수출: 현시비교우위
"""
import csv
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "region" / "ind.json"

SIDO = [("11", "서울"), ("21", "부산"), ("22", "대구"), ("23", "인천"), ("24", "광주"), ("25", "대전"), ("26", "울산"), ("29", "세종"),
        ("31", "경기"), ("32", "강원"), ("33", "충북"), ("34", "충남"), ("35", "전북"), ("36", "전남"), ("37", "경북"), ("38", "경남"), ("39", "제주")]
SC = [c for c, _ in SIDO]
MOEL_NAME = {"서울특별시": "11", "부산광역시": "21", "대구광역시": "22", "인천광역시": "23", "광주광역시": "24", "대전광역시": "25",
             "울산광역시": "26", "세종특별자치시": "29", "경기도": "31", "강원특별자치도": "32", "강원도": "32", "충청북도": "33",
             "충청남도": "34", "전북특별자치도": "35", "전라북도": "35", "전라남도": "36", "경상북도": "37", "경상남도": "38", "제주특별자치도": "39"}


def rd(name):
    with gzip.open(RAW / name, "rt", encoding="utf-8") as f:
        r = csv.reader(f)
        next(r)
        yield from r


def num(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


# ── 전국사업체조사 ───────────────────────────────────────────────
est = {}      # (year, sido, code) -> [사업체수, 종사자수]
names = {}
for y, sc, _sn, code, nm, itm, _in, v in rd("establishments_sido_2020_2024.csv.gz"):
    k = (int(y), sc, code)
    est.setdefault(k, [None, None])[0 if itm == "T1" else 1] = num(v)
    names.setdefault(code, nm)
YEARS = sorted({k[0] for k in est})
Y1 = YEARS[-1]

dae = sorted(c for c in names if len(c) == 1 and c != "0")                     # 대분류 A~U
mid_c = sorted(c for c in names if len(c) == 3 and c.startswith("C"))           # 제조업 중분류 C10~C34
codes = ["0"] + dae + mid_c


def series(sc, code, i=1):
    return [est.get((y, sc, code), [None, None])[i] for y in YEARS]


E = {c: {"name": names[c], "emp": {sc: series(sc, c) for sc in ["00"] + SC}} for c in codes}
for c in ("0", "C"):
    E[c]["est"] = {sc: series(sc, c, 0) for sc in ["00"] + SC}

# KSIC 단계: 제조업 → 자동차 → 자동차 신품 부품 → 동력전달·전기장치 → 전기장치
chain = []
for c in ("C", "C30", "C303", "C3033", "C30332"):
    chain.append({"code": c, "name": names.get(c, ""), "nat": est.get((Y1, "00", c), [None, None])[1],
                  "gb": est.get((Y1, "37", c), [None, None])[1], "dg": est.get((Y1, "22", c), [None, None])[1]})

# 비공개(X) 칸 세기: 최근 해 시도 × 세세분류(5자리) 종사자
x_tot = x_n = 0
x_gb = [0, 0]
for (y, sc, code), (_n, e) in est.items():
    if y == Y1 and sc in SC and len(code) == 6:
        x_tot += 1
        x_n += e is None
        if sc == "37":
            x_gb[0] += 1
            x_gb[1] += e is None

# ── 광업·제조업조사(10명 이상) 시도 제조업 ────────────────────────────
MI = {"T01": 0, "T02": 1, "T04": 2, "T06": 3}
mmc = {}
mmc_years = set()
for y, rc, _rn, code, _nm, itm, _in, _unit, v in rd("mmc_sigungu_2020_2024.csv.gz"):
    if code == "C" and itm in MI and (rc in SC or rc == "00"):
        mmc.setdefault(rc, {}).setdefault(int(y), [None] * 4)[MI[itm]] = num(v)
        mmc_years.add(int(y))
MY = sorted(mmc_years)
M = {sc: [mmc.get(sc, {}).get(y, [None] * 4) for y in MY] for sc in ["00"] + SC}

# ── 고용노동부(임금근로자 등 1명 이상, 공공행정 제외) 시도 제조업 ──────────────
moel = {}
for y, _g, _zc, zn, up, ic, _inm, itm, _iname, v in rd("moel_sigungu_2017_2024.csv.gz"):
    if up or itm != "16118ED_9A" or not (ic.endswith("SC") or ic.endswith("S0")):
        continue
    sc = MOEL_NAME.get(zn)
    if sc:
        moel.setdefault(int(y), {}).setdefault(sc, {})["C" if ic.endswith("SC") else "0"] = num(v)
three = []
for y in sorted(set(YEARS) & set(moel) & set(MY)):
    for sc in ("37", "22"):
        three.append({"year": y, "sido": sc, "est": est.get((y, sc, "C"), [None, None])[1],
                      "moel": moel[y].get(sc, {}).get("C"), "mmc": M[sc][MY.index(y)][1]})

# ── 관세청 수출(HS 2단위, 천 달러) ─────────────────────────────────────
trade = {}
tnames = {}
for y, sc, _sn, hs, nm, ex, _im, *_ in rd("customs_sido_hs2.csv.gz"):
    trade.setdefault(int(y), {}).setdefault(sc, {})[hs] = num(ex) or 0
    tnames[hs] = nm
TY = max(y for y in trade if len(trade[y]) >= 17)
T = trade[TY]
hs_all = sorted({h for sc in T for h in T[sc]})
nat = {h: sum(T.get(sc, {}).get(h, 0) for sc in SC) for h in hs_all}
X_nat = sum(nat.values())


SHORT_HS = {"85": "전기기기·부품", "84": "기계류·부품", "87": "자동차·부품", "72": "철강", "73": "철강 제품", "39": "플라스틱 제품",
            "90": "광학·정밀·의료기기", "29": "유기화학품", "38": "기타 화학제품", "27": "광물성 연료", "40": "고무 제품", "76": "알루미늄",
            "74": "구리", "30": "의약품", "33": "화장품·향료", "89": "선박", "88": "항공기·부품", "71": "귀금속·보석", "28": "무기화학품",
            "48": "종이 제품", "54": "인조 필라멘트", "55": "인조 스테이플섬유", "60": "편물", "21": "기타 조제 식료품", "19": "곡물·곡분 조제품",
            "03": "어류·갑각류", "20": "채소·과실 조제품", "22": "음료·주류", "94": "가구·조명", "95": "완구·운동용품", "70": "유리 제품",
            "69": "도자 제품", "68": "석·시멘트 제품", "32": "염료·도료", "34": "비누·세제", "35": "단백질계 물질·접착제", "37": "사진·영화용 재료",
            "75": "니켈", "79": "아연", "81": "기타 비금속", "82": "공구", "83": "각종 비금속 제품", "86": "철도 차량", "93": "무기", "96": "잡품",
            "16": "육·어류 조제품", "18": "코코아·초콜릿", "23": "사료·식품 잔재물", "24": "담배", "25": "소금·석회·시멘트", "26": "광석", "61": "편물 의류",
            "62": "의류", "63": "기타 섬유 제품", "64": "신발", "56": "부직포·끈", "59": "특수 직물", "47": "펄프", "44": "목재", "31": "비료", "36": "화약류",
            "08": "과실·견과", "07": "채소", "02": "육류", "04": "낙농품·알", "09": "커피·차·향신료", "10": "곡물", "12": "채유용 종자", "15": "동식물성 유지",
            "17": "당류", "05": "기타 동물성 생산품", "06": "식물·꽃", "11": "제분 공업 생산품", "13": "식물성 액즙", "14": "기타 식물성 생산품", "01": "산 동물",
            "41": "원피·가죽", "42": "가죽 제품·가방", "43": "모피", "45": "코르크", "46": "짚·바구니", "49": "인쇄물", "50": "견", "51": "양모", "52": "면",
            "53": "기타 식물성 섬유", "57": "양탄자", "58": "특수 직물", "65": "모자", "66": "우산", "67": "조제 깃털", "78": "납", "80": "주석", "91": "시계",
            "92": "악기", "97": "예술품", "99": "기타"}


def rca_rows(sc, k=12):
    xr = T.get(sc, {})
    X_r = sum(xr.values())
    out = []
    for h in hs_all:
        x = xr.get(h, 0)
        if x <= 0 or nat[h] <= 0:
            continue
        out.append([h, SHORT_HS.get(h, tnames[h].split(',')[0][:12]), x, round((x / X_r) / (nat[h] / X_nat), 3), round(x / X_r * 100, 2)])
    out.sort(key=lambda r: -r[2])
    return {"total": X_r, "items": out[:k]}


res = {
    "built": __import__("datetime").date.today().isoformat(),
    "years": YEARS, "sido": SIDO,
    "est": E,
    "chain": chain,
    "xcells": {"year": Y1, "all": x_tot, "x": x_n, "gb_all": x_gb[0], "gb_x": x_gb[1]},
    "mmc_years": MY, "mmc": M,
    "three": three,
    "trade": {"year": TY, "nat_total": X_nat, "by": {sc: rca_rows(sc) for sc in SC}},
}
OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("wrote", OUT, OUT.stat().st_size, "bytes; est years", YEARS, "mmc years", MY, "trade year", TY)
