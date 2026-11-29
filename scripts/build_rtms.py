"""data/rtms/raw/*.csv.gz → data/rtms/summary.json (화면용 집계). 다음 단계에서 채운다."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent / "data" / "rtms"
if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    print("집계 준비 중")
