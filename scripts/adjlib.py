"""수정주가 계산 공통 함수(표준 라이브러리만).

data/market/adj.json(scripts/fetch_adjust.py)에 적힌 기준가 조정 비율로 과거 종가를 수정주가로 바꾼다.
  수정주가(t) = 종가(t) × (t 다음부터 오늘까지 있었던 모든 조정 비율의 곱)
조정 비율 = 한국거래소가 조정한 기준가 ÷ 전 거래일 종가(권리락·액면분할·병합·무상증자·감자·재상장 등이 있던 날).
오늘 종가는 바뀌지 않고, 조정이 있던 날 '하루 전 종가'는 그날 기준가와 같아진다.
화면 쪽 같은 계산: assets/adj.js
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ADJ = ROOT / "data" / "market" / "adj.json"


def tick(p):
    """한국거래소 호가 단위(2023년 1월 개편 기준, 유가증권·코스닥 같음)."""
    return 1 if p < 2000 else 5 if p < 5000 else 10 if p < 20000 else 50 if p < 50000 else 100 if p < 200000 else 500 if p < 500000 else 1000


def real(prev, base):
    """기준가가 전 거래일 종가와 호가 한 단위 넘게 다를 때만 실제 조정으로 본다(1원·1호가 차이는 공표 값 반올림 차이)."""
    return prev and base and abs(base - prev) > tick(prev)


def load(path=ADJ):
    """{종목코드: [(기준일, 비율), …]} — 날짜 순. 호가 한 단위 이하 차이는 뺀다."""
    p = Path(path)
    if not p.exists():
        return {}
    e = json.loads(p.read_text(encoding="utf-8")).get("e", {})
    out = {}
    for c, v in e.items():
        ev = sorted((x[0], float(x[1])) for x in v if len(x) < 4 or real(x[2], x[3]))
        if ev:
            out[c] = ev
    return out


def factors(ev, dates):
    """dates(오름차순)마다 곱할 비율: 그날 뒤(그날 제외)에 있는 조정 비율의 곱."""
    out = [1.0] * len(dates)
    if not ev:
        return out
    k = len(ev) - 1
    m = 1.0
    for i in range(len(dates) - 1, -1, -1):
        while k >= 0 and ev[k][0] > dates[i]:
            m *= ev[k][1]
            k -= 1
        out[i] = m
    return out


def adjust(ev, dates, arr):
    """종가 목록 → 수정주가 목록(소수 넷째 자리까지, None 은 그대로)."""
    if not ev:
        return list(arr)
    fs = factors(ev, dates)
    return [None if v is None else (v if f == 1.0 else round(v * f, 4)) for v, f in zip(arr, fs)]


def adjust_map(ev, d):
    """{날짜: 종가} → {날짜: 수정주가}"""
    if not ev:
        return d
    ts = sorted(d)
    return dict(zip(ts, adjust(ev, ts, [d[t] for t in ts])))
