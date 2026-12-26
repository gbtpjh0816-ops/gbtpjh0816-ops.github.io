"""실거래가 조회 지역 코드표: 국토교통부 「전국 법정동」(공공데이터포털 파일 15063424) → data/rtms/sgg_codes.json

실거래가 오픈API는 지역을 법정동코드 앞 5자리(LAWD_CD)로 받는다. 이 코드표로 정하는 것
  - 지금 쓰는 시군구 코드(구가 있는 시는 구 코드, 시 코드는 빼고), 이름, 시도, 생성일자, 법정동(읍·면·동) 이름 목록,
    법정동(리까지) 이름 → 법정동코드(지도 파일의 bjd)
  - 예전 코드: 시도·시군구가 바뀐 곳(강원특별자치도 2023년 6월, 대구 군위군 2023년 7월, 전북특별자치도 2024년 1월,
    전남광주통합특별시·인천광역시 2026년 7월 지방행정체제 개편, 세종특별자치시 2012년 7월, 인천 미추홀구 2018년 7월)의
    바뀌기 전 코드. 바뀌기 전 달은 예전 코드로도 부르고, 받은 거래는 법정동 이름으로 지금 시군구에 붙인다.
    (오픈API가 예전 달을 새 코드로도 주는지는 scripts/fetch_rtms.py 확인(probe) 때 시험해 data/rtms/probe.json 에 남긴다.)
실행: python3 scripts/rtms_codes.py [법정동 파일(csv 또는 csv.gz)]  — 파일을 주지 않으면 공공데이터포털에서 받는다(GitHub 작업 환경).
표준 라이브러리만 쓴다.
"""
import csv
import gzip
import io
import json
import re
import sys
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "rtms" / "sgg_codes.json"
LAWD_GZ = ROOT / "data" / "rtms" / "lawd.csv.gz"
PK, UDDI_KNOWN = "15063424", "uddi:5176efd5-da6e-42a0-b2cf-8512f74503ea"
UA = {"User-Agent": "Mozilla/5.0 (public data fetch)"}
KST = timezone(timedelta(hours=9))

# 바뀌기 전 시군구 코드(지금 법정동 파일에는 없는 코드). (예전 코드, 예전 이름, 지금 시도 이름에 들어 있는 말, 지금 시군구 이름 후보)
# 지금 파일에 시군구로 남아 있는 코드는 건너뛴다. 예전 코드가 실제로 거래를 내주는지는 실거래가 확인(probe) 때 시험한다(내주지 않으면 0건).
# 지금 코드는 지금 파일에서 시도·시군구 이름으로 찾는다(새 코드 번호를 미리 알 수 없는 2026년 개편 지역도 같은 방법).
OLD = [
    ("47720", "경상북도 군위군", "대구", ["군위군"]),
    ("44730", "충청남도 연기군", "세종", ["세종시", "세종특별자치시", ""]),
    ("28170", "인천광역시 남구", "인천", ["미추홀구"]),
    # 광주광역시·전라남도 → 전남광주통합특별시(2026년 7월). 지금 이름이 같은 시군구로 잇는다(광주의 구는 이름이 바뀌었을 수 있어 후보를 둠)
    ("29110", "광주광역시 동구", "광주", ["동구", "광주동구", "광주 동구"]), ("29140", "광주광역시 서구", "광주", ["서구", "광주서구", "광주 서구"]),
    ("29155", "광주광역시 남구", "광주", ["남구", "광주남구", "광주 남구"]), ("29170", "광주광역시 북구", "광주", ["북구", "광주북구", "광주 북구"]),
    ("29200", "광주광역시 광산구", "광주", ["광산구", "광주광산구", "광주 광산구"]),
    ("46110", "전라남도 목포시", "전남", ["목포시"]), ("46130", "전라남도 여수시", "전남", ["여수시"]), ("46150", "전라남도 순천시", "전남", ["순천시"]),
    ("46170", "전라남도 나주시", "전남", ["나주시"]), ("46230", "전라남도 광양시", "전남", ["광양시"]), ("46710", "전라남도 담양군", "전남", ["담양군"]),
    ("46720", "전라남도 곡성군", "전남", ["곡성군"]), ("46730", "전라남도 구례군", "전남", ["구례군"]), ("46770", "전라남도 고흥군", "전남", ["고흥군"]),
    ("46780", "전라남도 보성군", "전남", ["보성군"]), ("46790", "전라남도 화순군", "전남", ["화순군"]), ("46800", "전라남도 장흥군", "전남", ["장흥군"]),
    ("46810", "전라남도 강진군", "전남", ["강진군"]), ("46820", "전라남도 해남군", "전남", ["해남군"]), ("46830", "전라남도 영암군", "전남", ["영암군"]),
    ("46840", "전라남도 무안군", "전남", ["무안군"]), ("46860", "전라남도 함평군", "전남", ["함평군"]), ("46870", "전라남도 영광군", "전남", ["영광군"]),
    ("46880", "전라남도 장성군", "전남", ["장성군"]), ("46890", "전라남도 완도군", "전남", ["완도군"]), ("46900", "전라남도 진도군", "전남", ["진도군"]),
    ("46910", "전라남도 신안군", "전남", ["신안군"]),
    # 인천광역시 행정체제 개편(2026년 7월): 중구·동구 → 제물포구·영종구, 서구 → 서구·검단구. 거래는 법정동 이름으로 나눈다
    ("28110", "인천광역시 중구", "인천", ["중구", "제물포구", "영종구"]), ("28140", "인천광역시 동구", "인천", ["동구", "제물포구"]),
    ("28260", "인천광역시 서구", "인천", ["서구", "서해구", "검단구"]),
    # 그 밖에 2006년 이후 시군구 코드가 바뀐 곳(국토교통부 실거래가 공개 기간 안)
    ("50710", "제주도 북제주군", "제주", ["제주시"]), ("50730", "제주도 남제주군", "제주", ["서귀포시"]),
    ("48120", "경상남도 창원시(통합 전)", "경상남도", ["창원시의창구", "창원시성산구"]), ("48160", "경상남도 마산시", "경상남도", ["창원시마산합포구", "창원시마산회원구"]),
    ("48190", "경상남도 진해시", "경상남도", ["창원시진해구"]),
    ("41730", "경기도 여주군", "경기", ["여주시"]), ("44830", "충청남도 당진군", "충청남도", ["당진시"]),
    ("43710", "충청북도 청원군", "충청북도", ["청주시청원구", "청주시서원구", "청주시상당구", "청주시흥덕구"]),
    ("41190", "경기도 부천시(구 없던 때)", "경기", ["부천시원미구", "부천시소사구", "부천시오정구"]),
    ("41195", "경기도 부천시 원미구(2016년 6월까지)", "경기", ["부천시원미구"]), ("41197", "경기도 부천시 소사구(2016년 6월까지)", "경기", ["부천시소사구"]),
    ("41199", "경기도 부천시 오정구(2016년 6월까지)", "경기", ["부천시오정구"]),
    ("41590", "경기도 화성시(구 없던 때)", "경기", ["화성시만세구", "화성시효행구", "화성시병점구", "화성시동탄구"]),
]
# 위 목록에서 생성일자로 바뀐 달을 알 수 없는 곳(바뀐 첫 달, 그 달은 예전·새 코드를 둘 다 부름)
UNTIL = {"41195": "201607", "41197": "201607", "41199": "201607", "47720": "202307", "44730": "201207", "28170": "201807"}
# 시도가 통째로 새 번호를 받은 곳: 지금 코드의 앞 두 자리만 바꾸면 예전 코드(뒤 세 자리 같음)
PREFIX = [("51", "42", "강원도"), ("52", "45", "전라북도")]


def http(url, data=None, timeout=300):
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=UA), timeout=timeout) as r:
        return r.read()


def text_of(b):
    if b[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(b))
        b = z.read([n for n in z.namelist() if not n.endswith("/")][0])
    for enc in ("utf-8-sig", "cp949", "euc-kr"):
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            continue
    return b.decode("utf-8", "replace")


def portal_uddi(pk):
    """파일데이터 화면에서 지금 올라 있는 파일의 상세 번호(uddi)를 찾는다."""
    try:
        t = http("https://www.data.go.kr/data/%s/fileData.do" % pk, timeout=60).decode("utf-8", "replace")
        m = re.findall(r"uddi:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_\d+)?", t)
        return m[0] if m else None
    except Exception:  # noqa: BLE001
        return None


def portal_file(pk, detail):
    """공공데이터포털 파일데이터 내려받기(scripts/fetch_place.py portal_file 과 같은 두 단계)."""
    j = json.loads(http("https://www.data.go.kr/tcs/dss/selectFileDataDownload.do?recommendDataYn=Y&publicDataPk=%s&publicDataDetailPk=%s" % (pk, urllib.parse.quote(detail)), timeout=60))
    aid, sn = j.get("atchFileId"), j.get("fileDetailSn")
    nm = (j.get("dataSetFileDetailInfo") or {}).get("dataNm", "data")
    chk = http("https://www.data.go.kr/cmm/cmm/check-limit.json", data=urllib.parse.urlencode({"atchFileId": aid, "fileDetailSn": sn}).encode(), timeout=60).decode("utf-8", "replace")
    if '"needCaptcha":true' in chk.replace(" ", ""):
        raise RuntimeError("보안문자 필요(내려받기 한도)")
    return nm, http("https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=%s&fileDetailSn=%s&dataNm=%s" % (aid, sn, urllib.parse.quote(nm)), timeout=900)


def download():
    errs = []
    for d in [x for x in (portal_uddi(PK), UDDI_KNOWN) if x]:
        try:
            nm, b = portal_file(PK, d)
            t = text_of(b)
            if "법정동" in t[:200]:
                LAWD_GZ.parent.mkdir(parents=True, exist_ok=True)
                with io.TextIOWrapper(gzip.GzipFile(LAWD_GZ, "wb", mtime=0), encoding="utf-8", newline="") as f:
                    f.write(t.lstrip("﻿"))
                return nm
            errs.append("%s: 법정동 파일이 아님" % d)
        except Exception as e:  # noqa: BLE001
            errs.append("%s: %s" % (d, str(e)[:200]))
    raise SystemExit("법정동 파일을 받지 못함: " + " / ".join(errs))


def ymd(s):
    s = re.sub(r"\D", "", s or "")
    return s[:8] if len(s) >= 8 else ""


def build(path, src=""):
    op = gzip.open if str(path).endswith(".gz") else open
    with op(path, "rt", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))
    h = [x.strip() for x in rows[0]]
    col = lambda *ks: next((h.index(k) for k in ks if k in h), None)  # noqa: E731
    ic, isd, isg, iem, iri, icr = col("법정동코드"), col("시도명"), col("시군구명"), col("읍면동명"), col("리명"), col("생성일자")
    idel = col("삭제일자", "폐지여부")
    iname = col("법정동명")
    sido, sgg, dongs, bjd = {}, {}, {}, {}
    for r in rows[1:]:
        if not r or ic is None:
            continue
        c = re.sub(r"\D", "", r[ic])
        if len(c) != 10:
            continue
        if idel is not None and idel < len(r) and r[idel].strip() not in ("", "존재"):
            continue  # 예전 판(폐지 표시가 있는 판)의 없어진 코드
        g = lambda i: (r[i].strip() if i is not None and i < len(r) else "")  # noqa: E731
        if iname is not None and isd is None:  # 예전 판: '법정동명' 한 칸('경상북도 포항시 북구 흥해읍')
            parts = g(iname).split()
            sdn, sgn, emd, ri = (parts + ["", "", "", ""])[0], "", "", ""
            sgn = " ".join(parts[1:3]) if len(parts) > 2 and parts[2].endswith("구") and parts[1].endswith("시") else (parts[1] if len(parts) > 1 else "")
            rest = parts[1 + len(sgn.split()):] if sgn else parts[1:]
            emd, ri = (rest + ["", ""])[0], (rest + ["", ""])[1]
        else:
            sdn, sgn, emd, ri = g(isd), g(isg), g(iem), g(iri)
        if c[2:] == "00000000":
            sido[c[:2]] = sdn
        elif c[5:] == "00000":
            sgg[c[:5]] = {"sido": c[:2], "name": sgn, "created": ymd(g(icr))}
        elif emd:
            if not ri:
                dongs.setdefault(c[:5], set()).add(emd)
            bjd.setdefault(c[:5], {})[(emd + " " + ri) if ri else emd] = c[5:]
    # 세종특별자치시처럼 시군구 이름이 없는 곳(코드 36110)
    for c, s in sgg.items():
        if not s["name"]:
            s["name"] = sido.get(s["sido"], "")
    # 구가 있는 시: 같은 앞 네 자리에 끝자리가 0이 아니고 이름이 그 시 이름으로 시작하는 코드(포항시북구 등)가 있으면 시 코드(부모).
    # 앞 네 자리만 같은 다른 군(영동군 43740 · 증평군 43745)은 부모·자식이 아니다.
    nm0 = lambda x: (x or "").replace(" ", "")  # noqa: E731
    for c, s in sgg.items():
        kids = sorted(k for k in sgg if k != c and k[:4] == c[:4] and c[4] == "0" and nm0(s["name"]).endswith("시")
                      and nm0(sgg[k]["name"]).startswith(nm0(s["name"])) and nm0(sgg[k]["name"]) != nm0(s["name"]))
        s["kids"] = kids
        s["leaf"] = 0 if kids else 1
        s["dongs"] = sorted(dongs.get(c, set()))
        s["bjd"] = dict(sorted(bjd.get(c, {}).items()))  # 법정동(리까지) 이름 → 법정동코드 뒤 5자리
    # 예전 코드 → 지금 코드 후보
    old = {}
    for oc, onm, sdw, names in OLD:
        cand = [c for c, s in sgg.items() if s["leaf"] and sdw in sido.get(s["sido"], "") and s["name"] in names]
        if sdw in ("광주", "전남"):  # 통합특별시 출범 때 새로 생긴 코드만(같은 이름의 예전 코드가 남아 있으면 그대로 씀)
            cand = [c for c in cand if c == oc or sgg[c]["created"] >= "20260101"]
        if oc in sgg and sgg[oc]["leaf"]:  # 지금도 다른(또는 같은) 시군구가 쓰는 코드는 예전 코드로 부르지 않는다(다른 지역 거래가 섞임)
            continue
        cand = sorted(set(cand))
        if not cand:
            continue
        until = UNTIL.get(oc) or min((sgg[c]["created"][:6] for c in cand if sgg[c]["created"][:6] > "200601" and c != oc), default="")
        if not until:
            continue
        old[oc] = {"name": onm, "until": until, "to": cand}
    for new2, old2, onm in PREFIX:
        for c, s in sgg.items():
            if c[:2] == new2 and s["leaf"]:
                oc = old2 + c[2:]
                old[oc] = {"name": onm + " " + s["name"], "until": (s["created"][:6] if s["created"][:6] > "200601" else ("202306" if new2 == "51" else "202401")), "to": [c]}
    out = {"built": datetime.now(KST).strftime("%Y-%m-%d"), "src": src or Path(path).name, "rows": len(rows) - 1,
           "sido": dict(sorted(sido.items())), "sgg": dict(sorted(sgg.items())), "old": dict(sorted(old.items())),
           "note": "LAWD_CD = 법정동코드 앞 5자리. leaf=1 이 실거래가를 부르는 코드(구가 있는 시의 시 코드는 0). old = 바뀌기 전 코드(until 달까지 부르고, until 달은 새 코드도 부름), to = 지금 코드 후보(여럿이면 법정동 이름으로 나눔)"}
    return out


def main():
    src = ""
    if len(sys.argv) > 1:
        p = Path(sys.argv[1])
        src = "공공데이터포털 %s(국토교통부_전국 법정동)" % PK
    else:
        src = download()
        p = LAWD_GZ
    out = build(p, src)
    s = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
        if {k: v for k, v in old.items() if k != "built"} == {k: v for k, v in out.items() if k != "built"}:
            print("변경 없음")
            return
    except (OSError, ValueError):
        pass
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(s, encoding="utf-8")
    leaves = [c for c, x in out["sgg"].items() if x["leaf"]]
    print("시도 %d · 시군구 코드 %d(부를 코드 %d) · 예전 코드 %d · 파일 %s" % (len(out["sido"]), len(out["sgg"]), len(leaves), len(out["old"]), out["src"]))


if __name__ == "__main__":
    main()
