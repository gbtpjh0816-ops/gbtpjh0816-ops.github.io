"""한국산업단지공단 「전국산업단지현황통계」 분기별 단지 자료 → data/raw/kicox_complex.csv.gz

공공데이터포털 파일데이터의 자동 변환 오픈API(api.odcloud.kr)를 쓴다. 분기마다 따로 올라온 판(2018년 1분기~)을 모두 받는다.
- 15085874 국가산업단지, 15085886 일반(일반·도시첨단·농공 포함 여부는 '유형' 열로 구분)
- 2025년 3분기부터 생산·수출·고용은 공표가 일시 중지되어 빈칸이다(공단 안내).
GitHub Actions에서 실행하며, 인증키는 저장소 비밀값 DATA_GO_KR_KEY에서 읽는다. 키는 기록에 남기지 않는다.
"""
import csv
import gzip
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
JOBS = os.environ.get("JOBS", "").split()
OUT = Path(__file__).resolve().parent.parent / "data" / "raw"
SETS = [("15085874", "국가"), ("15085886", "일반")]
COLS = ["분기", "자료", "유형", "시도", "시군", "단지명", "조성상태", "지정면적", "관리면적", "산업시설면적", "분양대상면적", "분양면적",
        "미분양면적", "분양률", "입주업체", "가동업체", "고용", "누계생산", "누계수출"]
PICK = [("유형", ["유형"]), ("시도", ["시도"]), ("시군", ["시군"]), ("단지명", ["단지명"]), ("조성상태", ["조성상태"]),
        ("지정면적", ["지정면적"]), ("관리면적", ["관리면적"]), ("산업시설면적", ["전체면적"]), ("분양대상면적", ["분양대상"]),
        ("분양면적", ["산업시설구역_분양(", "분양(천"]), ("미분양면적", ["미분양"]), ("분양률", ["분양률"]),
        ("입주업체", ["입주업체", "입주계약"]), ("가동업체", ["가동업체"]), ("고용", ["고용현황(명)_계", "고용(명)", "고용현황(명)"]),
        ("누계생산", ["누계생산", "생산"]), ("누계수출", ["누계수출", "수출"])]
log = {"started": datetime.now(timezone.utc).isoformat(), "sets": {}, "errors": []}



def gz_wt(path, newline=""):
    """내용이 같으면 바이트도 같은 .gz(압축 시각을 0으로) — 자동 갱신 때 바뀐 것이 없으면 커밋이 생기지 않게."""
    import gzip as _g, io as _io
    return _io.TextIOWrapper(_g.GzipFile(path, "wb", mtime=0), encoding="utf-8", newline=newline)

def get(url, tries=4):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (gbstatistics.kr data update)", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")[:300]
            last = f"HTTP {e.code} {body}"
            if e.code in (401, 403):
                break
        except Exception as e:  # noqa: BLE001
            last = str(e)
        time.sleep(4 * (i + 1))
    raise RuntimeError((last or "").replace(KEY, "***"))


def pick(row, names):
    keys = list(row.keys())
    for n in names:
        for k in keys:
            if n in k and not (n == "분양" and "미분양" in k):
                v = row[k]
                return "" if v is None else str(v).strip()
    return ""


def main():
    if JOBS and "kicox" not in JOBS:
        print("kicox: 이번 작업 목록에 없어 건너뜀")
        return
    if not KEY:
        sys.exit("DATA_GO_KR_KEY is empty")
    recs = []
    for ns, label in SETS:
        oas = get(f"https://infuser.odcloud.kr/oas/docs?namespace={ns}/v1")
        vers = {}
        for path, v in oas["paths"].items():
            m = re.search(r"_(\d{8})$", v["get"].get("summary", ""))
            if m:
                vers[m.group(1)] = path  # 같은 분기가 두 번 올라오면 뒤의 것(정정판)을 쓴다
        got = 0
        for q in sorted(vers):
            page, n = 1, 0
            while True:
                url = "https://api.odcloud.kr/api" + vers[q] + "?" + urllib.parse.urlencode({"page": page, "perPage": 1000, "returnType": "JSON", "serviceKey": KEY})
                try:
                    d = get(url)
                except Exception as e:  # noqa: BLE001
                    log["errors"].append(f"{label} {q}: {e}"[:300])
                    print(f"  {label} {q}: {e}"[:200], file=sys.stderr)
                    break
                rows = d.get("data") or []
                for r in rows:
                    rec = {"분기": q, "자료": label}
                    for col, names in PICK:
                        rec[col] = pick(r, names)
                    recs.append([rec.get(c, "") for c in COLS])
                n += len(rows)
                if not rows or n >= int(d.get("totalCount") or 0):
                    break
                page += 1
            got += n
            print(f"  {label} {q}: {n} rows")
            time.sleep(0.5)
            if log["errors"] and re.search(r"HTTP 40[13]", log["errors"][-1]):
                break  # 활용신청이 안 된 키: 더 시도하지 않는다
        log["sets"][ns] = {"label": label, "versions": len(vers), "rows": got, "first": min(vers) if vers else None, "last": max(vers) if vers else None}
    OUT.mkdir(parents=True, exist_ok=True)
    if recs:
        with gz_wt(OUT / "kicox_complex.csv.gz") as f:
            w = csv.writer(f)
            w.writerow(COLS)
            w.writerows(recs)
    log["finished"] = datetime.now(timezone.utc).isoformat()
    log["rows"] = len(recs)
    (OUT / "kicox_log.json").write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")
    print("kicox rows", len(recs), "errors", len(log["errors"]))


if __name__ == "__main__":
    main()
