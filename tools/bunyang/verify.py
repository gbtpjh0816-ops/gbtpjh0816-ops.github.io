"""분양·임대 공고 화면 자료 검증: 원자료(data/raw/place/bunyang)에서 build.py 를 쓰지 않고 따로 다시 세어 data/rtms/bunyang.json 과 맞춰 본다.

실행: python3 tools/bunyang/verify.py   (BUNYANG_RAW·BUNYANG_OUT·BUNYANG_TODAY 로 바꿀 수 있음)
확인: 공고마다 단계(접수 예정·접수 중·발표·계약), 진행 중 공고 수(구분별), 공급 세대, 가격·면적 범위, 원문 주소.
"""
import csv
import gzip
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(os.environ.get("BUNYANG_RAW") or ROOT / "data" / "raw" / "place" / "bunyang")
OUT = Path(os.environ.get("BUNYANG_OUT") or ROOT / "data" / "rtms")
J = json.loads((OUT / "bunyang.json").read_text(encoding="utf-8"))
T = os.environ.get("BUNYANG_TODAY") or J.get("today") or datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")


def rows(n):
    p = RAW / (n + ".csv.gz")
    if not p.exists():
        return []
    with gzip.open(p, "rt", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def d(s):
    m = re.search(r"(\d{4})\D?(\d{2})\D?(\d{2})", s or "")
    return "" if not m else "9999-12-31" if m.group(1) == "9999" else "-".join(m.groups())


def n(s):
    s = re.sub(r"[^\d.\-]", "", str(s or ""))
    try:
        return float(s) if s not in ("", "-", ".") else None
    except ValueError:
        return None


def stage(rs, re_, cs, ce, wn, ss=""):
    if re_ == "9999-12-31":
        return "상시 모집"
    if rs and T < rs:
        return "접수 예정"
    if re_ and T <= re_:
        return "접수 중"
    if ce and T <= ce:
        return "계약 진행" if cs and T >= cs else ("당첨자 발표 대기" if wn and T < wn else "계약 예정")
    if not re_ and not ce and ss in ("공고중", "접수중", "정정공고중"):
        return "공고 중"
    return ""


exp = {}
# 청약홈
for op in ("apt", "urbty", "remndr", "pvtrent", "opt"):
    mdl = {}
    for r in rows("ch_%s_mdl" % op):
        mdl.setdefault(r["HOUSE_MANAGE_NO"], []).append(r)
    for r in rows("ch_" + op):
        g = lambda k: d(r.get(k))  # noqa: E731
        st_ = [x for x in (g("SPSPLY_RCEPT_BGNDE"), g("RCEPT_BGNDE"), g("SUBSCRPT_RCEPT_BGNDE"), g("GNRL_RCEPT_BGNDE"), g("GNRL_RNK1_CRSPAREA_RCPTDE")) if x]
        en = [g(k) for k in r if k.endswith("ENDDE") and ("RCEPT" in k or "GNRL_RNK" in k)]
        en = [x for x in en if x]
        s = stage(min(st_) if st_ else "", max(en) if en else "", g("CNTRCT_CNCLS_BGNDE"), g("CNTRCT_CNCLS_ENDDE"), g("PRZWNER_PRESNATN_DE"))
        if not s:
            continue
        ms = mdl.get(r["HOUSE_MANAGE_NO"], [])
        amts = [n(m.get("LTTOT_TOP_AMOUNT") or m.get("SUPLY_AMOUNT")) for m in ms]
        amts = [a * 10000 for a in amts if a]
        kind = "임대" if (op == "pvtrent" or (op == "apt" and r.get("RENT_SECD") == "1") or (op == "urbty" and r.get("HOUSE_DTL_SECD") == "03")) else "분양"
        exp["ch-%s-%s-%s" % (op, r["HOUSE_MANAGE_NO"], r.get("PBLANC_NO") or "")] = {"st": s, "kind": kind, "hh": n(r.get("TOT_SUPLY_HSHLDCO")),
                                                                                  "pr": [min(amts), max(amts)] if amts else None, "url": r.get("PBLANC_URL")}
# LH
dtl, spl = {}, {}
for r in rows("lh_dtl"):
    dtl.setdefault((r["PAN_ID"], r["UPP_AIS_TP_CD"], r["AIS_TP_CD"]), []).append(r)
for r in rows("lh_spl"):
    spl.setdefault((r["PAN_ID"], r["UPP_AIS_TP_CD"], r["AIS_TP_CD"]), []).append(r)
for r in rows("lh_list"):
    k = (r["PAN_ID"], r["UPP_AIS_TP_CD"], r["AIS_TP_CD"])
    if k not in dtl:
        continue
    rs, re_, wn, cs, ce = [], [], [], [], []
    for x in dtl[k]:
        if not x["DS"].startswith("dsSplScdl"):
            continue
        t = x.get("ACP_DTTM") or x.get("RQS_DTTM") or x.get("RQS_SCD_3") or ""
        a, b = (t.split("~", 1) + [""])[:2] if "~" in t else ("", "")
        a = d(a) or d(x.get("SBSC_ACP_ST_DT")) or d(x.get("ACP_ST_DTTM")) or d(x.get("UST_ACP_ST_DTTM")) or d(x.get("RQS_SCD"))
        b = d(b) or d(x.get("SBSC_ACP_CLSG_DT")) or d(x.get("ACP_ED_DTTM")) or d(x.get("UST_ACP_CLSG_DTTM")) or d(x.get("RQS_SCD"))
        rs += [a] if a else []
        re_ += [b] if b else []
        w = d(x.get("PZWR_ANC_DT") or x.get("PZWR_NT_DTTM") or x.get("OPB_RSL_NT_DTTM") or x.get("OPB_ED_SCD_2") or x.get("LTR_DTTM") or x.get("OPB_ST_SCD"))
        wn += [w] if w else []
        cs += [d(x.get("CTRT_ST_DT"))] if d(x.get("CTRT_ST_DT")) else []
        ce += [d(x.get("CTRT_ED_DT"))] if d(x.get("CTRT_ED_DT")) else []
    R = max(re_) if re_ else d(r.get("CLSG_DT"))
    s = stage(min(rs) if rs else "", R, min(cs) if cs else "", max(ce) if ce else "", min(wn) if wn else "", r.get("PAN_SS", ""))
    if not s:
        continue
    hh, prs = 0, []
    for x in spl.get(k, []):
        has = lambda f: bool(x.get(f))  # noqa: E731
        if has("LNO") or has("LND_US_DS_CD_NM"):                      # 토지 필지
            a = n(x.get("SPL_AMT") or x.get("SPL_XPC_AMT"))
        elif has("ADR"):                                                # 매입임대 주택 한 호
            hh += 1
            continue
        elif not (has("HTY_NM") or has("HTY_NNA")) and has("QUP_CNT"):  # 지역별 모집
            hh += n(x.get("LTR_SPL_RMNO")) or 0
            continue
        elif not (has("HTY_NM") or has("HTY_NNA")) and any(has(f) for f in ("HO_NM", "HO_NO", "SST_SPL_PP_NM", "XPC_PR", "SUM_DPA_BLCE")):  # 상가 한 호
            hh += 1
            a = n(x.get("XPC_PR") or x.get("SPL_XPC_AMT"))
        else:                                                           # 주택형
            hh += n(x.get("SIL_HSH_CNT") or x.get("NOW_HSH_CNT")) or 0
            a = n(x.get("SIL_AMT"))
        if a:
            prs.append(a)
    u, a = r["UPP_AIS_TP_CD"], r["AIS_TP_CD"]
    nm = (r.get("UPP_AIS_TP_NM") or "") + (r.get("AIS_TP_CD_NM") or "")
    kind = "토지" if u == "01" else "상가" if u == "22" else "분양" if u in ("05", "54") or (u == "39" and a != "42") else "임대" if u in ("06", "13", "39") else \
        "토지" if "토지" in nm else "상가" if "상가" in nm else "분양" if "분양" in nm else "임대"
    exp["lh-%s-%s-%s" % k] = {"st": s, "kind": kind, "hh": hh or None, "pr": [min(prs), max(prs)] if prs else None, "url": (r.get("DTL_URL") or "").replace("&amp;", "&")}

got = {it["id"]: it for it in J["items"]}
for it in J["items"]:  # 청약홈 공고에 합친 LH 같은 공고(build.py dedupe): 진행 중이었는지만 보고 비교에서 뺌
    if it.get("lh"):
        for lid in [it["lh"]["id"]] + it["lh"].get("more", []):
            if lid not in exp:
                print("합친 LH 공고가 진행 중이 아님:", lid)
            exp.pop(lid, None)
bad = []
for i in sorted(set(exp) | set(got)):
    e, g = exp.get(i), got.get(i)
    if not e or not g:
        bad.append((i, "빠짐" if not g else "더 있음"))
        continue
    for k in ("st", "kind", "hh", "pr", "url"):
        gv = g.get(k)
        ev = e[k]
        if k == "hh" and ev is not None:
            ev = int(ev)
        if k == "pr" and ev:
            ev = [int(x) if x == int(x) else x for x in ev]
        if (ev or None) != (gv or None):
            bad.append((i, k, ev, gv))
kc = {}
for e in exp.values():
    kc[e["kind"]] = kc.get(e["kind"], 0) + 1
print("기준일", T, "| 다시 센 진행 중 공고", len(exp), kc, "| 화면 자료", len(got), J.get("counts"))
print("어긋남", len(bad))
for b in bad[:40]:
    print("  ", b)
sys.exit(1 if bad else 0)
