"""관리자 전용 자료 금고: 주식시세(한국거래소 원자료, 공공누리 제4유형·제3자 재배포 금지)로 만든 파일을 암호화해 공개 저장소에는 암호문만 둔다.

열쇠 = PBKDF2-SHA256("아이디\\n비밀번호", 고정 소금, 600,000회) — 저장소 비밀값 ADMIN_ID·ADMIN_PASSWORD 로만 만든다(어디에도 저장하지 않음).
암호 = AES-256-GCM, 추가 인증 자료(AAD) = 파일 경로. 같은 내용이면 같은 암호문(IV = HMAC(열쇠, 경로·내용 해시) 앞 12바이트)이라 바뀐 파일만 커밋된다.
화면(assets/gb-core.js GB.vault)은 로그인 때 같은 방법으로 열쇠를 만들어 data/mv/*.enc 를 풀어 읽는다.

  python scripts/vault.py encrypt   data/market 의 관리자 전용 파일 → data/mv/…enc (+ keyring.json)
  python scripts/vault.py decrypt   data/mv/…enc → data/market 의 원래 자리(자동 갱신이 이어서 계산할 때)
  python scripts/vault.py check     열쇠가 맞는지만 확인
  python scripts/vault.py open      (자동 갱신 시작) 금고가 있으면 풀고, 아직 없으면 그냥 지나감
  python scripts/vault.py lock      (자동 갱신 끝) 비밀값이 있으면 잠그고 원문은 저장소에서 빼며 .gitignore 에 올림, 없으면 지나감
"""
import base64
import subprocess
import gzip
import hashlib
import hmac
import io
import json
import os
import sys
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
V = ROOT / "data" / "mv"
SALT = b"gbstatistics.kr/vault/v1"
ITER = 600000
CHECK = b"gbstatistics-vault-ok"
# 관리자 전용(공개 저장소에 원문을 두지 않는 것): 종목 시세표, 일별 종가, 거래일별 전 종목 종가, 시세로 산출한 업종·권역 지수, 기준가 조정, 증권사 API 투자자 매매·공매도
PRIVATE = ["stocks.json", "groups.json", "adj.json", "diag.json", "grp", "hist", "day", "kis", "ohlcv", "krx", "world", "dartfin", "deepfin.json", "deepfin", "guru.json", "guru"]


def is_private(rel):
    rel = rel.replace("\\", "/")
    return any(rel == p or rel.startswith(p + "/") for p in PRIVATE)


def key(prefix=""):
    i, p = os.environ.get(prefix + "ADMIN_ID", ""), os.environ.get(prefix + "ADMIN_PASSWORD", "")
    if not i or not p:
        sys.exit("저장소 비밀값 ADMIN_ID·ADMIN_PASSWORD 가 없습니다(설정 → Secrets and variables → Actions).")
    if len(p) < 12:
        sys.exit("ADMIN_PASSWORD 는 12자 이상이어야 합니다.")
    return hashlib.pbkdf2_hmac("sha256", (i + "\n" + p).encode("utf-8"), SALT, ITER, 32)


GZ = b"\x1f\x8b"


def pack(rel, data):
    """암호화 전에 압축(.gz 가 아닌 파일만). JSON 은 4~8배 줄어 공개 저장소·사이트 용량이 준다.
    mtime=0·최고 압축이라 같은 내용이면 같은 바이트 → 같은 암호문(바뀌지 않은 파일은 다시 올라가지 않음).
    푸는 쪽(decrypt·화면 gb-core.js)은 앞 두 바이트(1f 8b)로 압축 여부를 알아본다 — JSON 원문은 1f 로 시작하지 않음."""
    if rel.endswith(".gz") or data[:2] == GZ:
        return data
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=9, mtime=0) as f:
        f.write(data)
    return buf.getvalue()


def unpack(rel, data):
    return gzip.decompress(data) if not rel.endswith(".gz") and data[:2] == GZ else data


def seal(k, rel, data):
    iv = hmac.new(k, rel.encode("utf-8") + b"\0" + hashlib.sha256(data).digest(), hashlib.sha256).digest()[:12]
    return iv + AESGCM(k).encrypt(iv, data, rel.encode("utf-8"))


def unseal(k, rel, blob):
    return AESGCM(k).decrypt(blob[:12], blob[12:], rel.encode("utf-8"))


def private_files():
    for p in sorted(M.rglob("*")):
        if p.is_file():
            rel = p.relative_to(M).as_posix()
            if is_private(rel):
                yield rel, p


def keyring(k):
    return {"v": 1, "iter": ITER, "salt": SALT.decode(), "kdf": "PBKDF2-SHA256", "cipher": "AES-256-GCM",
            "check": base64.b64encode(seal(k, "keyring", CHECK)).decode(), "files": PRIVATE}


def encrypt():
    k = key()
    V.mkdir(parents=True, exist_ok=True)
    kr = V / "keyring.json"
    new_kr = json.dumps(keyring(k), ensure_ascii=False, indent=1)
    if not kr.exists() or kr.read_text(encoding="utf-8") != new_kr:
        kr.write_text(new_kr, encoding="utf-8")
    keep, n, w = set(), 0, 0
    for rel, p in private_files():
        out = V / (rel + ".enc")
        keep.add(out)
        blob = seal(k, rel, pack(rel, p.read_bytes()))
        n += 1
        if not out.exists() or out.read_bytes() != blob:
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(blob)
            w += 1
    gone = 0
    for e in V.rglob("*.enc"):
        if e not in keep:
            e.unlink()
            gone += 1
    print("암호화: 관리자 전용 파일 %d개 · 새로 쓴 것 %d · 지운 것 %d" % (n, w, gone))


def decrypt():
    k = key()
    kr = V / "keyring.json"
    if kr.exists():
        chk = base64.b64decode(json.loads(kr.read_text(encoding="utf-8"))["check"])
        try:
            unseal(k, "keyring", chk)
        except Exception:  # noqa: BLE001
            # 비밀번호를 바꾼 경우: 저장소 비밀값 OLD_ADMIN_ID·OLD_ADMIN_PASSWORD(예전 값)가 있으면 그 열쇠로 풀고, 다음 encrypt 가 새 열쇠로 다시 잠근다
            if not os.environ.get("OLD_ADMIN_PASSWORD"):
                sys.exit("저장된 자료를 지금 아이디·비밀번호로 풀 수 없습니다. 비밀번호를 바꿨다면 예전 값을 OLD_ADMIN_ID·OLD_ADMIN_PASSWORD 로 등록해 한 번 돌려야 합니다.")
            k = key("OLD_")
            unseal(k, "keyring", chk)
            print("예전 열쇠로 풀어 새 열쇠로 다시 잠급니다.")
    n = 0
    for e in sorted(V.rglob("*.enc")):
        rel = e.relative_to(V).as_posix()[:-4]
        if not is_private(rel):
            continue
        out = M / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(unpack(rel, unseal(k, rel, e.read_bytes())))
        n += 1
    print("복호화: %d개 파일" % n)


IGN_HEAD = "# 관리자 금고 원문(scripts/vault.py): 공개 저장소에는 data/mv 의 암호문만 올린다"


def has_secrets():
    return bool(os.environ.get("ADMIN_ID") and os.environ.get("ADMIN_PASSWORD"))


def do_open():
    if not (V / "keyring.json").exists():
        print("금고가 아직 없음 — 원문 그대로 진행")
        return
    decrypt()


def do_lock():
    if not has_secrets():
        print("ADMIN_ID·ADMIN_PASSWORD 가 아직 없음 — 잠그지 않고 지나감(원문이 공개 저장소에 남음)")
        return
    encrypt()
    gi = ROOT / ".gitignore"
    lines = gi.read_text(encoding="utf-8").splitlines() if gi.exists() else []
    want = [IGN_HEAD] + ["data/market/" + p + ("/" if not p.endswith(".json") else "") for p in PRIVATE]
    miss = [w for w in want if w not in lines]
    if miss:  # 관리자 전용 경로가 새로 늘면 빠진 줄만 덧붙인다
        gi.write_text("\n".join(lines + ([""] if IGN_HEAD in miss else []) + miss) + "\n", encoding="utf-8")
        print(".gitignore 에 관리자 원문 경로를 올림: " + ", ".join(m for m in miss if m != IGN_HEAD))
    # 이미 저장소에 올라가 있던 원문은 추적에서 뺀다(파일은 작업 폴더에 남는다)
    tracked = subprocess.run(["git", "ls-files", "-z", "--"] + ["data/market/" + p for p in PRIVATE], cwd=ROOT, capture_output=True, text=True).stdout.split("\0")
    tracked = [t for t in tracked if t]
    for i in range(0, len(tracked), 500):
        subprocess.run(["git", "rm", "-q", "--cached", "--"] + tracked[i:i + 500], cwd=ROOT, check=True)
    if tracked:
        print("저장소 추적에서 뺀 원문 %d개" % len(tracked))


def check():
    k = key()
    chk = base64.b64decode(json.loads((V / "keyring.json").read_text(encoding="utf-8"))["check"])
    print("열쇠 확인:", unseal(k, "keyring", chk) == CHECK)


if __name__ == "__main__":
    {"encrypt": encrypt, "decrypt": decrypt, "check": check, "open": do_open, "lock": do_lock}[sys.argv[1] if len(sys.argv) > 1 else "check"]()
