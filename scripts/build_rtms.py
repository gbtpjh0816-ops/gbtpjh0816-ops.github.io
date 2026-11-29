"""data/rtms/raw/*.csv.gz → data/rtms/rtms.json (화면용 집계). 아직 만드는 중: 항목 확인(probe) 뒤 완성한다."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent / "data" / "rtms"
if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    print("집계는 다음 단계에서 만든다")
