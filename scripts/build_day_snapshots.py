"""거래일별 전 종목 종가 → data/market/day/

화면이 '어느 기간이든' 전 종목 수익률을 계산할 수 있게, 거래일마다 전 종목 종가를 한 파일에 담는다.
조회 때는 시작일·끝날 두 파일만 받으면 된다.
  day/codes.json        종목코드 순서(새 종목은 뒤에 덧붙이기만 해서 지난 파일의 순서가 바뀌지 않음)
  day/dates.json        거래일 목록
  day/adj.json          종목별 기준가 조정(수정주가) [[기준일, 비율], …] — data/market/adj.json 에서 화면에 필요한 것만
  day/jumps.json        종목별로 수정주가 기준 하루 변동이 ±30%를 넘은 날(가격제한폭 밖이라 조정 정보가 빠졌을 수 있는 날)
  day/YYYY/YYYYMMDD.json  codes.json 순서의 종가 배열(없으면 null, 조정 전 종가 — 화면이 adj.json 으로 수정주가로 바꾼다)
입력은 data/market/hist(종목별 일별 종가). 최근 15거래일과 아직 없는 날짜만 다시 쓴다. 표준 라이브러리만 쓴다.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import adjlib  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
OUT = M / "day"
JUMP = 0.305


def main():
    px, dates = {}, set()
    for yd in sorted((M / "hist").iterdir()):
        for f in sorted(yd.glob("*.json")):
            j = json.loads(f.read_text(encoding="utf-8"))
            for code, arr in j["s"].items():
                d = px.setdefault(code, {})
                for t, v in zip(j["d"], arr):
                    if v is not None and v > 0:
                        d[t] = v
                        dates.add(t)
    D = sorted(dates)
    OUT.mkdir(parents=True, exist_ok=True)
    cf = OUT / "codes.json"
    codes = json.loads(cf.read_text(encoding="utf-8")) if cf.exists() else []
    have = set(codes)
    codes += sorted(c for c in px if c not in have)
    cf.write_text(json.dumps(codes, separators=(",", ":")), encoding="utf-8")
    (OUT / "dates.json").write_text(json.dumps(D, separators=(",", ":")), encoding="utf-8")
    ev = adjlib.load()
    (OUT / "adj.json").write_text(json.dumps({c: [[d, f] for d, f in v] for c, v in sorted(ev.items())}, separators=(",", ":")), encoding="utf-8")
    jumps = {}
    for c, d in px.items():
        ts = sorted(d)
        d = adjlib.adjust_map(ev.get(c), d)
        for a, b in zip(ts, ts[1:]):
            if abs(d[b] / d[a] - 1) > JUMP:
                jumps.setdefault(c, []).append(b)
    (OUT / "jumps.json").write_text(json.dumps(jumps, separators=(",", ":")), encoding="utf-8")
    recent = set(D[-15:])
    n = 0
    for t in D:
        p = OUT / t[:4] / (t + ".json")
        if p.exists() and t not in recent:
            continue
        p.parent.mkdir(exist_ok=True)
        arr = [px[c].get(t) for c in codes]
        p.write_text(json.dumps(arr, separators=(",", ":")), encoding="utf-8")
        n += 1
    print("거래일", len(D), "종목", len(codes), "새로 쓴 파일", n, "조정 반영 종목", len(ev), "±30% 넘는 변동이 남은 종목", len(jumps))


if __name__ == "__main__":
    main()
