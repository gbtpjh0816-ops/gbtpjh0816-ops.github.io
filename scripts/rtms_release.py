"""부동산 실거래가 원자료 보관: GitHub Release "rtms-raw" 자산 ↔ data/rtms/raw/<유형>/ (GitHub 작업 환경에서 gh 명령으로)

자산 이름(내려받는 사람이 보는 이름)
  <유형>_<연도>.csv.gz          그해 전국 거래(거래 한 건이 한 줄, API 항목 그대로, 맨 앞에 조회 코드·계약 연월)
  <유형>_<연도>_<시도>.csv.gz   그해 파일이 20MB를 넘으면 시도(법정동코드 앞 2자리)별로 나눈 것
  <유형>_index.csv.gz          받기를 마친 조회 코드×달(이어 받기용)
  <유형>_state.json            올린 자산의 해시(바뀐 것만 다시 올림)
작업 폴더(data/rtms/raw/<유형>/)는 언제나 연도×시도 조각(<연도>_<시도>.csv.gz)과 _index.csv 로 둔다.
쓰는 법: python3 scripts/rtms_release.py pull <유형...> | push <유형...> | list
표준 라이브러리와 gh 명령만 쓴다. GH_TOKEN 환경변수가 필요하다(작업 환경의 github.token, contents: write).
"""
import csv
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "rtms" / "raw"
TAG = os.environ.get("RTMS_TAG", "rtms-raw")
LIMIT = 20 * 1024 * 1024
TYPES = ["apt", "apt_rent", "apt_silv", "rh", "rh_rent", "sh", "sh_rent", "offi", "offi_rent", "land", "nrg", "indu"]
NAME = re.compile(r"^(?P<t>[a-z_]+?)_(?P<y>\d{4})(?:_(?P<sd>\d{2}))?\.csv\.gz$")
NOTES = ("국토교통부 부동산 실거래가 12종(공공데이터포털 오픈API) 전국 원자료. 유형_연도.csv.gz(20MB가 넘는 해는 유형_연도_시도코드.csv.gz) — "
         "거래 한 건이 한 줄, API 항목 이름 그대로(맨 앞 LAWD_CD 조회 지역 코드, DEAL_YMD 계약 연월), UTF-8. 해제된 거래도 들어 있음(cdealType·cdealDay). "
         "유형: apt 아파트 매매, apt_rent 아파트 전월세, apt_silv 분양권전매, rh 연립다세대 매매, rh_rent 연립다세대 전월세, sh 단독/다가구 매매, "
         "sh_rent 단독/다가구 전월세, offi 오피스텔 매매, offi_rent 오피스텔 전월세, land 토지 매매, nrg 상업업무용 매매, indu 공장·창고 등 매매.")


def gh(*args, check=True, capture=True, tries=4):
    """gh 명령. 잠깐의 연결 오류로 받은 자료를 잃지 않게 몇 번 다시 해 본다."""
    for i in range(tries):
        r = subprocess.run(["gh"] + list(args), capture_output=capture, text=True)
        if r.returncode == 0 or not check:
            return r.stdout if capture else ""
        if i + 1 < tries:
            time.sleep(10 * (i + 1))
    raise RuntimeError("gh %s: %s" % (" ".join(args[:3]), (r.stderr or "")[:300]))


def assets():
    try:
        j = json.loads(gh("release", "view", TAG, "--json", "assets", tries=1))
    except RuntimeError:
        return None
    return {a["name"]: a for a in j.get("assets") or []}


def ensure():
    """보관용 Release 가 없으면 만든다. 여러 유형 작업이 거의 같은 때 만들려고 겹쳐도(이미 있음 오류) 이어 간다."""
    for i in range(6):
        a = assets()
        if a is not None:
            return a
        gh("release", "create", TAG, "--title", "부동산 실거래가 원자료(국토교통부, 전국)", "--notes", NOTES, "--latest=false", check=False)
        time.sleep(5 + 5 * i)
    raise RuntimeError("Release %s 를 만들거나 찾지 못함" % TAG)


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def split_into_parts(src, t):
    """연도 파일(전국)을 연도×시도 조각으로 나눠 작업 폴더에 둔다(이미 있는 조각과 겹치는 시군구×달은 새 것으로)."""
    m = NAME.match(src.name)
    y = m.group("y")
    d = RAW / t
    d.mkdir(parents=True, exist_ok=True)
    with gzip.open(src, "rt", encoding="utf-8", newline="") as f:
        r = csv.reader(f)
        head = next(r, None)
        if not head:
            return
        outs = {}
        try:
            for row in r:
                sd = row[0][:2]
                if sd not in outs:
                    fh = io.TextIOWrapper(gzip.GzipFile(d / ("%s_%s.csv.gz" % (y, sd)), "wb", compresslevel=6, mtime=0), encoding="utf-8", newline="")
                    w = csv.writer(fh, lineterminator="\n")
                    w.writerow(head)
                    outs[sd] = (fh, w)
                outs[sd][1].writerow(row)
        finally:
            for fh, _ in outs.values():
                fh.close()


def pull(types):
    al = assets() or {}
    for t in types:
        d = RAW / t
        d.mkdir(parents=True, exist_ok=True)
        mine = sorted(n for n in al if n.startswith(t + "_") and (NAME.match(n) and NAME.match(n).group("t") == t or n in (t + "_index.csv.gz", t + "_state.json")))
        if not mine:
            print(t, "보관된 자산 없음")
            continue
        tmp = Path(tempfile.mkdtemp())
        for n in mine:
            gh("release", "download", TAG, "-p", n, "-D", str(tmp), "--clobber")
        for n in mine:
            p = tmp / n
            if n == t + "_index.csv.gz":
                with gzip.open(p, "rb") as f, open(d / "_index.csv", "wb") as o:
                    shutil.copyfileobj(f, o)
            elif n == t + "_state.json":
                shutil.copy(p, d / "_state.json")
            else:
                mm = NAME.match(n)
                if mm.group("sd"):
                    shutil.copy(p, d / ("%s_%s.csv.gz" % (mm.group("y"), mm.group("sd"))))
                else:
                    split_into_parts(p, t)
        shutil.rmtree(tmp, ignore_errors=True)
        print(t, "받음", len(mine), "개 자산")


def merge_parts(parts, dst):
    """조각들을 한 파일로(머리글이 다르면 합친 머리글에 맞춰 옮김). 시도 순서대로."""
    heads = []
    for p in parts:
        with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
            heads.append(next(csv.reader(f), []) or [])
    cols = sorted(set(c for h in heads for c in h[2:]))
    with io.TextIOWrapper(gzip.GzipFile(dst, "wb", compresslevel=9, mtime=0), encoding="utf-8", newline="") as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(["LAWD_CD", "DEAL_YMD"] + cols)
        for p, h in zip(parts, heads):
            oi = {c: i for i, c in enumerate(h)}
            same = h[2:] == cols
            with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
                r = csv.reader(f)
                next(r, None)
                for row in r:
                    w.writerow(row if same else row[:2] + [row[oi[c]] if c in oi and oi[c] < len(row) else "" for c in cols])


def push(types):
    al = ensure()
    for t in types:
        d = RAW / t
        if not d.exists():
            continue
        try:
            state = json.loads((d / "_state.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            state = {}
        out = Path(tempfile.mkdtemp())
        want = {}
        by_y = {}
        for p in sorted(d.glob("[0-9][0-9][0-9][0-9]_[0-9][0-9].csv.gz")):
            by_y.setdefault(p.name[:4], []).append(p)
        for y, parts in sorted(by_y.items()):
            if sum(p.stat().st_size for p in parts) <= LIMIT:
                dst = out / ("%s_%s.csv.gz" % (t, y))
                merge_parts(parts, dst)
                want[dst.name] = dst
            else:
                for p in parts:
                    dst = out / ("%s_%s_%s.csv.gz" % (t, y, p.name[5:7]))
                    shutil.copy(p, dst)
                    want[dst.name] = dst
        if (d / "_index.csv").exists():
            dst = out / ("%s_index.csv.gz" % t)
            with open(d / "_index.csv", "rb") as f, gzip.GzipFile(dst, "wb", mtime=0) as o:
                shutil.copyfileobj(f, o)
            want[dst.name] = dst
        new_state = {n: sha(p) for n, p in want.items()}
        up = [str(p) for n, p in sorted(want.items()) if state.get(n) != new_state[n] or n not in al]
        for i in range(0, len(up), 20):
            gh("release", "upload", TAG, "--clobber", *up[i:i + 20])
        stale = [n for n in al if n not in want and n != t + "_state.json" and (NAME.match(n) and NAME.match(n).group("t") == t or n == t + "_index.csv.gz")]
        for n in stale:
            gh("release", "delete-asset", TAG, n, "-y", check=False)
        (d / "_state.json").write_text(json.dumps(new_state, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
        if up or stale or (t + "_state.json") not in al:
            shutil.copy(d / "_state.json", out / (t + "_state.json"))
            gh("release", "upload", TAG, "--clobber", str(out / (t + "_state.json")))
        shutil.rmtree(out, ignore_errors=True)
        print(t, "올림", len(up), "개, 지움", len(stale), "개, 보관 자산", len(want), "개")


def listing():
    """data/rtms/release.json: 내려받기 목록용(자산 이름·크기·주소). 집계(build_rtms.py)와 자료 출처 화면이 읽는다."""
    al = assets()
    if al is None:  # 목록을 못 읽으면(토큰 없음·연결 오류) 빈 목록을 쓰지 않고 멈춘다 — 빈 목록이면 저장소 원자료 정리도 건너뛰게 됨
        raise SystemExit("Release %s 목록을 읽지 못함(GH_TOKEN 확인)" % TAG)
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    out = {"tag": TAG, "repo": repo, "assets": sorted([{"name": n, "bytes": a.get("size"), "url": a.get("url") or ("https://github.com/%s/releases/download/%s/%s" % (repo, TAG, n))}
                                                        for n, a in al.items() if NAME.match(n)], key=lambda x: x["name"])}
    p = ROOT / "data" / "rtms" / "release.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    s = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    if not p.exists() or p.read_text(encoding="utf-8") != s:
        p.write_text(s, encoding="utf-8")
    print("자산", len(out["assets"]))


if __name__ == "__main__":
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else "list"), sys.argv[2:]
    ts = [t for t in (args or TYPES) if t in TYPES]
    if cmd == "pull":
        pull(ts)
    elif cmd == "push":
        push(ts)
    else:
        listing()
