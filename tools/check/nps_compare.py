"""국민연금 가입 사업장 요약: 지금 저장소 자료(old)와 새로 만든 자료(new)를 비교한다.

쓰는 법: python tools/check/nps_compare.py data/nps /tmp/nps_new
- 기준월·전국 합계·지역 수·지역별 차이를 찍는다.
- 새 자료의 전국 사업장 수가 지난 자료보다 10% 넘게 적거나 시군구가 20곳 넘게 빠지면(내려받기 실패·형식 변경 의심) 실패(종료 코드 1)로 끝내
  자동 갱신이 자료를 올리지 않게 한다.
"""
import json
import sys
from pathlib import Path


def load(d):
    d = Path(d)
    s = json.loads((d / "summary.json").read_text(encoding="utf-8"))
    idx = json.loads((d / "companies-index.json").read_text(encoding="utf-8"))
    n_co = 0
    for fn in set(idx.values()):
        n_co += len(json.loads((d / "companies" / fn).read_text(encoding="utf-8")))
    return s, idx, n_co


def main():
    old_dir, new_dir = sys.argv[1], sys.argv[2]
    s1, i1, c1 = load(old_dir)
    s2, i2, c2 = load(new_dir)
    m1, m2 = s1.get("meta", {}), s2.get("meta", {})
    r1, r2 = s1["regions"], s2["regions"]
    print("기준월 %s → %s · 공개일 %s → %s" % (m1.get("ym"), m2.get("ym"), m1.get("released"), m2.get("released")))
    for k in ("n", "corp", "emp", "new", "lost"):
        print("전국 %-4s %12s → %12s" % (k, format(r1["전국"][k], ","), format(r2["전국"][k], ",")))
    print("지역 수 %d → %d · 목록 법인 %s → %s · 목록 파일 %d → %d" % (len(r1), len(r2), format(c1, ","), format(c2, ","), len(i1), len(i2)))
    gone = sorted(set(r1) - set(r2))
    new = sorted(set(r2) - set(r1))
    if gone:
        print("빠진 지역(%d):" % len(gone), ", ".join(gone[:40]))
    if new:
        print("새 지역(%d):" % len(new), ", ".join(new[:40]))
    diff = []
    for k in sorted(set(r1) & set(r2)):
        a, b = r1[k], r2[k]
        if (a["n"], a["emp"]) != (b["n"], b["emp"]):
            diff.append((abs(b["emp"] - a["emp"]), k, a["n"], b["n"], a["emp"], b["emp"]))
    diff.sort(reverse=True)
    same = len(set(r1) & set(r2)) - len(diff)
    print("사업장 수·가입자 수가 같은 지역 %d곳, 다른 지역 %d곳" % (same, len(diff)))
    for _, k, n1, n2, e1, e2 in diff[:25]:
        print("  %s: 사업장 %s → %s, 가입자 %s → %s" % (k, format(n1, ","), format(n2, ","), format(e1, ","), format(e2, ",")))
    ind_same = sum(1 for k in set(r1) & set(r2) if r1[k].get("ind") == r2[k].get("ind"))
    print("업종 순위까지 같은 지역 %d곳" % ind_same)
    bad = []
    if r2["전국"]["n"] < 0.9 * r1["전국"]["n"]:
        bad.append("전국 사업장 수가 10% 넘게 줄었음")
    if len([k for k in gone if "|" in k]) > 20:
        bad.append("시군구가 20곳 넘게 빠졌음")
    odd = [k for k in new if "|" not in k]
    if odd:
        bad.append("처음 보는 시도 이름: " + ", ".join(odd))
    if m1.get("ym") and m2.get("ym") and m2["ym"] < m1["ym"]:
        bad.append("새 자료의 기준월이 더 이름")
    if bad:
        print("올리지 않음:", "; ".join(bad))
        sys.exit(1)
    print("비교 통과")


if __name__ == "__main__":
    main()
