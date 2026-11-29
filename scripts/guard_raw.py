"""자동 갱신 안전장치: 새로 받은 원자료가 지난번보다 크게 줄었으면(기관 서버 오류로 일부만 받은 경우) 지난 파일로 되돌린다.

쓰는 법: python scripts/guard_raw.py data/raw/place data/ecos
- 저장소에 이미 있던 파일만 비교한다(새 파일은 그대로 둔다).
- .csv.gz·.csv는 행 수, 그 밖의 파일은 크기로 비교하고, 절반 아래로 줄면 되돌린다.
- 되돌린 파일은 화면에 적고, 작업은 실패로 끝내지 않는다(나머지 새 자료는 반영).
"""
import gzip
import io
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RATIO = 0.5


def rows_of(data: bytes, name: str) -> int:
    if name.endswith(".gz"):
        try:
            data = gzip.decompress(data)
        except OSError:
            return 0
    return data.count(b"\n")


def measure(data: bytes, name: str) -> int:
    return rows_of(data, name) if name.endswith((".csv", ".csv.gz")) else len(data)


def main(dirs):
    changed = subprocess.run(["git", "diff", "--name-only", "--", *dirs], cwd=ROOT, capture_output=True, text=True).stdout.split()
    back = []
    for f in changed:
        p = ROOT / f
        if not p.exists():  # 지워진 파일은 되살린다
            subprocess.run(["git", "checkout", "--", f], cwd=ROOT)
            back.append((f, "없어짐"))
            continue
        old = subprocess.run(["git", "show", "HEAD:" + f], cwd=ROOT, capture_output=True).stdout
        if not old:
            continue
        a, b = measure(old, f), measure(p.read_bytes(), f)
        if a > 20 and b < a * RATIO:
            subprocess.run(["git", "checkout", "--", f], cwd=ROOT)
            back.append((f, "%d → %d" % (a, b)))
    for f, why in back:
        print("되돌림(새 자료가 지난번보다 크게 줄어듦):", f, why)
    print("점검한 파일 %d개, 되돌린 파일 %d개" % (len(changed), len(back)))


if __name__ == "__main__":
    main(sys.argv[1:] or ["data/raw", "data/ecos"])
