"""JSON 파일을 gzip(.json.gz)으로 쓰고 읽는 도움 함수 — 사이트 용량(GitHub Pages 1GB 한도)을 줄이려고 큰 자료(부동산 지도·시군구 실거래·생활 인프라)는 압축해 둔다.
화면에서는 같은 경로에 .gz 를 붙여 받아 브라우저(DecompressionStream)에서 푼다. 같은 내용이면 다시 쓰지 않는다(저장소 이력 크기)."""
import gzip
import io
from pathlib import Path


def gz_path(p):
    p = Path(p)
    return p if p.name.endswith(".gz") else p.with_name(p.name + ".gz")


def write(p, s):
    """p(…/x.json)를 …/x.json.gz 로 쓴다. 압축 안 된 옛 파일이 있으면 지운다. 돌려주는 것: 압축 전 바이트 수."""
    p = Path(p)
    g = gz_path(p)
    b = s.encode("utf-8")
    g.parent.mkdir(parents=True, exist_ok=True)
    same = False
    if g.exists():
        try:
            same = gzip.decompress(g.read_bytes()) == b
        except OSError:
            same = False
    if not same:
        buf = io.BytesIO()
        with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=9, mtime=0) as f:
            f.write(b)
        g.write_bytes(buf.getvalue())
    if p != g and p.exists():
        p.unlink()
    return len(b)


def read_text(p):
    """…/x.json 을 읽는다(압축본 …/x.json.gz 가 있으면 그것)."""
    p = Path(p)
    g = gz_path(p)
    if g.exists():
        return gzip.decompress(g.read_bytes()).decode("utf-8")
    return p.read_text(encoding="utf-8")
