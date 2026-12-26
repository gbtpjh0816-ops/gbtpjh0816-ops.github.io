"""지역 코드 대응표 — 통계 시군구 코드(국가데이터처 5자리, 지역 분석·인구·산학연·공장 자료) ↔ 법정동 코드 앞 5자리
(국토교통부 실거래가 LAWD_CD, 생활 인프라·부동산 지도 자료). 새 자료가 아니라 사이트에 이미 있는 두 목록을 잇는 표다.

입력  data/region/index.json(통계 지역 목록), data/rtms/sgg_codes.json(국토교통부 전국 법정동, 옛 코드 포함)
결과  data/region/sggmap.json
  k   {통계코드: {n 전체 이름, sd 통계 시도, l [법정동 5자리], rel 관계, note}}
      rel  1 = 한 곳씩 같음 · sum = 구가 있는 시(법정동은 구별) → 더하면 시 · part = 행정구역 개편으로 경계가 달라 일부만 겹침
  sd  {통계 시도: {n, l [법정동 5자리](세종처럼 시군구가 없는 시도만), lsd [법정동 시도 2자리]}}
  l   {법정동 5자리: [통계코드]} 거꾸로 찾기
  nm  {'시도이름|시군구이름'(띄어쓰기 없앰): 통계코드} 이름으로 된 자료(상장사 공장 등) 잇기용
  un  연결 못 한 목록(통계·법정동 양쪽)
규칙(행정구역 변경)은 RULES 에 적고 화면 출처에도 같은 표를 보여 준다.
"""
import json
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IDX = json.loads((ROOT / "data/region/index.json").read_text(encoding="utf-8"))
LC = json.loads((ROOT / "data/rtms/sgg_codes.json").read_text(encoding="utf-8"))

# 통계 시도 → 법정동 시도(2026.7 전남광주통합특별시는 법정동 12, 통계는 옛 광주 24·전남 36 그대로)
SD = {"11": ["11"], "21": ["26"], "22": ["27"], "23": ["28"], "24": ["12"], "25": ["30"], "26": ["31"], "29": ["36"], "31": ["41"],
      "32": ["51"], "33": ["43"], "34": ["44"], "35": ["52"], "36": ["12"], "37": ["47"], "38": ["48"], "39": ["50"]}
ALIAS = {"강원도": "32", "강원특별자치도": "32", "전라북도": "35", "전북특별자치도": "35", "제주도": "39", "제주특별자치도": "39", "세종시": "29", "세종특별자치시": "29",
         "광주광역시": "24", "전라남도": "36"}
# 이름으로 맞지 않는 곳(행정구역 개편): 통계코드 → (법정동 코드, 관계, 설명)
RULES = {
    "23010": (["28125", "28155"], "part", "2026년 7월 인천 행정구역 개편: 옛 중구는 영종구와 제물포구(옛 동구와 합침)로 나뉨. 실거래·시설은 새 구 기준이라 두 구 값을 따로 보여 줌"),
    "23020": (["28125"], "part", "2026년 7월 인천 행정구역 개편: 옛 동구는 옛 중구 내륙과 합쳐 제물포구가 됨. 실거래·시설은 제물포구 값(옛 중구 일부 포함)"),
    "23080": (["28275", "28290"], "sum", "2026년 7월 인천 행정구역 개편: 옛 서구가 서해구·검단구로 나뉨. 두 구를 더하면 옛 서구"),
    "22520": (["27720"], "1", "2023년 7월 경상북도에서 대구광역시로 편입(법정동 47720 → 27720). 통계는 대구 군위군(22520)"),
}
OLD_NAMES = {"충청북도|청원군": "33040"}  # 2014년 7월 청주시에 통합


def nz(s):
    return str(s or "").replace(" ", "")


def main():
    regs = IDX["regions"]
    sdn = {x["id"]: x["name"] for x in regs if x["level"] == 1 and x["id"] in SD}
    lsg = {c: v for c, v in LC["sgg"].items() if v.get("leaf")}
    lsdn = LC["sido"]
    k, used = {}, set()
    for x in regs:
        if x["level"] != 2:
            continue
        sd, nm = x["parent"], x["name"]
        if x["id"] in RULES:
            ls, rel, note = RULES[x["id"]]
        else:
            cand = sorted(c for c, v in lsg.items() if v["sido"] in SD[sd] and (nz(v["name"]) == nz(nm) or nz(v["name"]).startswith(nz(nm)) and nz(v["name"])[len(nz(nm)):].endswith("구") and nm.endswith("시")))
            # 광주(24)·전남(36)은 법정동에서 한 시도(12)라 이름이 겹치지 않는지 확인
            ls, rel, note = cand, ("1" if len(cand) == 1 else "sum"), ("구가 있는 시: 법정동은 구별(" + "·".join(lsg[c]["name"].replace(nm, "", 1) for c in cand) + ") → 더하면 시" if len(cand) > 1 else "")
        k[x["id"]] = {"n": sdn[sd] + " " + nm, "sd": sd, "l": ls, "rel": rel}
        if note:
            k[x["id"]]["note"] = note
        used.update(ls)
    sdo = {}
    for c, n in sdn.items():
        sdo[c] = {"n": n, "lsd": SD[c]}
    sdo["29"]["l"] = [c for c, v in lsg.items() if v["sido"] == "36"]  # 세종: 시군구 없이 시도 하나
    used.update(sdo["29"]["l"])
    rev = {}
    for kc, v in k.items():
        for c in v["l"]:
            rev.setdefault(c, []).append(kc)
    rev.update({c: ["29"] for c in sdo["29"]["l"]})
    # 이름 찾기: 통계 이름 + 법정동 이름(구 포함) 모두
    nm = {}
    for kc, v in k.items():
        sd = v["sd"]
        names = [sdn[sd]] + [a for a, s in ALIAS.items() if s == sd]
        short = v["n"].split(" ", 1)[1]
        for s in names:
            nm[nz(s) + "|" + nz(short)] = kc
        for c in v["l"]:
            if v["rel"] in ("1", "sum"):
                for s in names + [lsdn.get(lsg[c]["sido"], "")]:
                    nm[nz(s) + "|" + nz(lsg[c]["name"])] = kc
    for s in [sdn["29"], "세종시"]:  # 세종: 시군구가 없어 자료에 읍·면·동 이름이 오기도 함
        nm[nz(s) + "|"] = "29"
        nm[nz(s) + "|" + nz(s)] = "29"
        for c in sdo["29"]["l"]:
            for d in lsg[c].get("dongs", []):
                nm[nz(s) + "|" + nz(d)] = "29"
    for key, kc in OLD_NAMES.items():  # 없어진 시군 이름(통합 전 이름으로 적힌 자료)
        nm[key] = kc
    un_l = sorted(c for c in lsg if c not in used)
    un_k = sorted(kc for kc, v in k.items() if not v["l"])
    rel_n = {}
    for v in k.values():
        rel_n[v["rel"]] = rel_n.get(v["rel"], 0) + 1
    out = {"meta": {"built": datetime.now().strftime("%Y-%m-%d"), "n": len(k), "rel": rel_n,
                    "src": "통계 지역: 국가데이터처 행정구역(이 사이트 지역 분석 목록) · 법정동: 국토교통부 「전국 법정동」(공공데이터포털 15063424)",
                    "rules": [[kc, k[kc]["n"], "·".join(lsg[c]["name"] for c in RULES[kc][0]), RULES[kc][2]] for kc in RULES]},
           "k": k, "sd": sdo, "l": rev, "nm": nm, "un": {"lawd": [[c, lsdn.get(lsg[c]["sido"], ""), lsg[c]["name"]] for c in un_l], "kosis": [[c, k[c]["n"]] for c in un_k]}}
    (ROOT / "data/region/sggmap.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("대응표: 통계 시군구 %d곳 %s · 연결 못 한 법정동 %d · 통계 %d" % (len(k), rel_n, len(un_l), len(un_k)))
    for c in un_l:
        print("  법정동 미연결", c, lsdn.get(lsg[c]["sido"]), lsg[c]["name"])
    for c in un_k:
        print("  통계 미연결", c, k[c]["n"])


if __name__ == "__main__":
    main()
