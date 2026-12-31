"""자동 갱신 안전장치: 새로 받은 원자료가 지난번보다 크게 줄었으면(기관 서버 오류로 일부만 받은 경우) 지난 파일로 되돌린다.

쓰는 법: python scripts/guard_raw.py data/raw/place data/ecos
- 저장소에 이미 있던 파일만 비교한다(새 파일은 그대로 둔다).
- .csv.gz·.csv는 행 수, 그 밖의 파일은 크기로 비교하고, 절반 아래로 줄면 되돌린다.
- 되돌린 파일은 화면에 적고, 작업은 실패로 끝내지 않는다(나머지 새 자료는 반영).
- data/rtms·data/mv·data/raw 는 GitHub이 아니라 Cloudflare R2에 있으므로, 작업 시작 때 R2에서 받은 직후의 사본
  (scripts/r2.sh pull 이 R2_BASE 폴더에 남김)과 비교해 되돌린다.
"""
import os
import shutil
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


R2_ROOTS = ("data/rtms", "data/mv", "data/raw")


def is_r2(d: str) -> bool:
    d = d.strip("./").rstrip("/")
    return any(d == r or d.startswith(r + "/") for r in R2_ROOTS)


def guard_r2(dirs, back):
    """R2에서 받은 직후의 사본(R2_BASE)과 비교한다. 사본이 없으면 비교하지 않는다."""
    base = Path(os.environ.get("R2_BASE") or Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "r2base")
    n = 0
    for d in dirs:
        bd = base / d
        if not bd.is_dir():
            if bd.is_file():
                files = [bd]
            else:
                continue
        else:
            files = [f for f in bd.rglob("*") if f.is_file()]
        for old_p in files:
            rel = old_p.relative_to(base).as_posix()
            p = ROOT / rel
            n += 1
            if not p.exists():
                p.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(old_p, p)
                back.append((rel, "없어짐"))
                continue
            old = old_p.read_bytes()
            new = p.read_bytes()
            if old == new:
                continue
            a, b = measure(old, rel), measure(new, rel)
            if a > 20 and b < a * RATIO:
                shutil.copy2(old_p, p)
                back.append((rel, "%d → %d" % (a, b)))
    return n


def main(dirs):
    r2dirs = [d.strip("./").rstrip("/") for d in dirs if is_r2(d)]
    dirs = [d for d in dirs if not is_r2(d)]
    back = []
    n_r2 = guard_r2(r2dirs, back) if r2dirs else 0
    changed = subprocess.run(["git", "diff", "--name-only", "--", *dirs], cwd=ROOT, capture_output=True, text=True).stdout.split() if dirs else []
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
    print("점검한 파일 %d개, 되돌린 파일 %d개" % (len(changed) + n_r2, len(back)))


if __name__ == "__main__":
    main(sys.argv[1:] or ["data/raw", "data/ecos"])
