"""분양·임대 공고(청약홈·LH) 지도·화면 자료 만들기 → data/rtms/bunyang.json, data/rtms/bunyang/d_<시도>.json

실행: python3 tools/bunyang/build.py (표준 라이브러리만)
입력(scripts/fetch_bunyang.py 가 받은 것, 항목 이름 그대로)
  data/raw/place/bunyang/ch_<기능>.csv.gz   한국부동산원 청약홈 분양정보·주택형별 상세·경쟁률·당첨가점·특별공급 신청현황
  data/raw/place/bunyang/lh_list.csv.gz     한국토지주택공사 분양임대공고문
  data/raw/place/bunyang/lh_dtl.csv.gz      LH 공고별 상세정보(일정·단지·첨부, 진행 중인 공고)
  data/raw/place/bunyang/lh_spl.csv.gz      LH 공고별 공급정보(주택형·세대수·분양가·보증금·월임대료, 필지·예정가격)
  data/rtms/sgg_codes.json                  법정동 코드표(주소 → 시군구 코드·읍면동)
출력
  data/rtms/bunyang.json        지금 진행 중인 공고(접수 마감 전이거나 계약 기간이 끝나지 않은 것) — 지도(land/)·분양·임대 공고 화면이 읽음
  data/rtms/bunyang/d_<sd>.json 공고별 주택형·공급 표, 경쟁률, LH 일정·첨부(시도별, 카드를 열 때 읽음)
위치는 주소 글자를 법정동 코드표와 맞춰 시군구·읍면동만 정한다(좌표를 만들거나 저장하지 않음). 같은 입력이면 같은 출력('built' 만 다름).
"""
import csv
import gzip
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(os.environ.get("BUNYANG_RAW") or ROOT / "data" / "raw" / "place" / "bunyang")
OUT = Path(os.environ.get("BUNYANG_OUT") or ROOT / "data" / "rtms")
CODES = ROOT / "data" / "rtms" / "sgg_codes.json"
KST = timezone(timedelta(hours=9))
TODAY = os.environ.get("BUNYANG_TODAY") or datetime.now(KST).strftime("%Y-%m-%d")  # 시험할 때만 바꿈

SRC_CH = "한국부동산원 「청약홈 분양정보 조회 서비스」·「청약홈 청약접수 경쟁률 및 특별공급 신청현황 조회 서비스」(공공데이터포털 오픈API 15098547·15098905)"
SRC_LH = "한국토지주택공사 「분양임대공고문 조회 서비스」·「분양임대공고별 상세정보 조회 서비스」·「분양임대공고별 공급정보 조회 서비스」(공공데이터포털 오픈API 15058530·15057999·15056765)"
SIDO_ALIAS = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시", "대전": "대전광역시", "울산": "울산광역시",
              "세종": "세종특별자치시", "경기": "경기도", "강원": "강원특별자치도", "충북": "충청북도", "충남": "충청남도", "전북": "전북특별자치도", "전남": "전라남도",
              "경북": "경상북도", "경남": "경상남도", "제주": "제주특별자치도", "강원도": "강원특별자치도", "전라북도": "전북특별자치도", "제주도": "제주특별자치도"}
ORG_OK = re.compile(r"(주식회사|\(주\)|㈜|유한회사|\(유\)|공사|공단|조합|신탁|건설|개발|산업|종합|디앤씨|씨앤씨|에셋|자산|리츠|위탁관리|프로젝트|피에프브이|PFV|피에프|투자|홀딩스|엔지니어링|하우징|주택|도시|시청|군청|구청|재단|법인|토건|이앤씨|E&C|기업|그룹)")


def rd(name):
    p = RAW / (name + ".csv.gz")
    if not p.exists():
        return []
    with gzip.open(p, "rt", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def num(v):
    s = re.sub(r"[,\s원㎡]", "", str(v if v is not None else ""))
    if not s or s in ("-", "null", "None"):
        return None
    try:
        x = float(s)
    except ValueError:
        return None
    return int(x) if x == int(x) and abs(x) < 1e15 else x


def day(s):
    """'20261207'·'2026-12-07'·'2026.12.07 10:00' → '2026-12-07'. '9999…' → '9999-12-31'(상시)."""
    m = re.search(r"(\d{4})[.\-]?(\d{2})[.\-]?(\d{2})", str(s or ""))
    if not m:
        return ""
    if m.group(1) == "9999":
        return "9999-12-31"
    return "%s-%s-%s" % (m.group(1), m.group(2), m.group(3))


def hm(s):
    m = re.search(r"(\d{1,2}):(\d{2})", str(s or ""))
    return "%02d:%s" % (int(m.group(1)), m.group(2)) if m else ""


def org(s):
    s = (s or "").strip()
    return s if s and ORG_OK.search(s) else ""


# ───────── 주소 → 시군구 코드·읍면동 ─────────
class Addr:
    def __init__(self):
        c = json.loads(CODES.read_text(encoding="utf-8"))
        self.sg, self.sido, old = c.get("sgg") or {}, c.get("sido") or {}, c.get("old") or {}
        keys = {}
        for k, x in self.sg.items():
            if not x.get("leaf"):
                continue
            sd = self.sido.get(x.get("sido"), "")
            nm = "세종특별자치시" if k == "36110" else x.get("name", "")
            for v in {sd + nm, sd + x.get("name", "")}:
                keys[v.replace(" ", "")] = k
            if k == "36110":  # 세종은 시도 이름 바로 뒤가 읍면동
                keys[sd.replace(" ", "")] = k
        for k, x in self.sg.items():  # 구가 있는 시(수원시 등)만 적은 주소: 읍면동으로 구를 찾음
            if not x.get("leaf") and x.get("kids"):
                nm = (self.sido.get(x.get("sido"), "") + x.get("name", "")).replace(" ", "")
                keys.setdefault(nm, "city:" + k)
        for k, o in old.items():  # 바뀌기 전 이름(광주광역시 북구 등) → 지금 코드(나뉜 곳은 읍면동으로)
            nm = re.sub(r"\(.*?\)", "", o.get("name") or "").replace(" ", "")
            if nm and nm not in keys:
                keys[nm] = "old:" + k
        self.old = old
        self.keys = sorted(keys.items(), key=lambda kv: -len(kv[0]))
        self.sd_names = sorted(((v, k) for k, v in self.sido.items()), key=lambda x: -len(x[0]))

    def sido_of(self, a):
        a = (a or "").strip().replace(" ", "")
        for nm, code in self.sd_names:
            if a.startswith(nm):
                return code
        for short, full in SIDO_ALIAS.items():
            if a.startswith(short):
                for nm, code in self.sd_names:
                    if nm == full:
                        return code
                if full in ("광주광역시", "전라남도"):
                    return "12"
        return ""

    def parse(self, addr, hint=""):
        """→ {'sd','sgg','dong','ri','bjd'} (모르는 칸은 빈 글자). hint: 괄호 밖에서 읍면동을 못 찾을 때 볼 글자(단지 상세주소 등)."""
        a = re.sub(r"\s+", " ", (addr or "").replace(",", " , ")).strip()
        a = re.sub(r"(수원|고양|용인|창원|화성)특례시", r"\1시", a)  # 특례시는 법정동 코드표에서 '시'
        for short, full in SIDO_ALIAS.items():
            if a.startswith(short + " "):
                a = full + a[len(short):]
                break
        comp = a.replace(" ", "")
        out = {"sd": self.sido_of(a), "sgg": "", "dong": "", "ri": "", "bjd": ""}
        code, rest = "", ""
        for key, k in self.keys:
            if comp.startswith(key):
                code = k
                # 원래 글자에서 key 만큼 건너뛴 나머지
                n, i = 0, 0
                while i < len(a) and n < len(key):
                    if a[i] != " ":
                        n += 1
                    i += 1
                rest = a[i:].strip()
                break
        if not code:
            m = re.search(r"\(([^()]*(?:시|도)\s[^()]*)\)", a)
            if m and not getattr(self, "_inner", False):
                self._inner = True
                try:
                    o2 = self.parse(m.group(1))
                finally:
                    self._inner = False
                if o2["sgg"]:
                    return o2
            return out
        toks = [t for t in re.split(r"[\s,()]+", rest) if t]
        if code.startswith("city:"):
            kids = (self.sg.get(code[5:]) or {}).get("kids") or []
            hit = [t for t in kids if toks and toks[0] in ((self.sg.get(t) or {}).get("dongs") or [])]
            if not hit:
                out["sd"] = code[5:7]
                return out
            code = hit[0]
        if code.startswith("old:"):
            o = self.old.get(code[4:]) or {}
            to = o.get("to") or []
            hit = [t for t in to if toks and toks[0] in ((self.sg.get(t) or {}).get("dongs") or [])]
            code = (hit or to or [""])[0]
            if not code:
                return out
        out["sgg"], out["sd"] = code, code[:2]
        x = self.sg.get(code) or {}
        dongs = set(x.get("dongs") or [])
        bjd = dict(x.get("bjd") or [])
        cand = []
        if toks:
            cand.append((toks[0], toks[1] if len(toks) > 1 else ""))
        for m in re.finditer(r"\(([^)]*)\)", rest + " " + (hint or "")):  # 도로명 주소의 (성산동, 단지명)
            p = [t.strip() for t in m.group(1).split(",") if t.strip()]
            if p:
                cand.append((p[0], ""))
        for t in re.split(r"[\s,()]+", hint or ""):
            if t:
                cand.append((t, ""))
        for d, ri in cand:
            if d in dongs:
                out["dong"] = d
                if ri and (d + " " + ri) in bjd and re.search(r"리$", ri):
                    out["ri"] = ri
                    out["bjd"] = code + bjd[d + " " + ri]
                elif d in bjd:
                    out["bjd"] = code + bjd[d]
                break
        return out

    def sgg_name(self, code):
        x = self.sg.get(code) or {}
        nm = x.get("name", "")
        if code == "36110":
            return ""
        m = re.match(r"^(.+?시)(.+구)$", nm)
        return m.group(1) + " " + m.group(2) if m else nm


# ───────── 청약홈 ─────────
CH_KIND = {"apt": "APT", "urbty": "오피스텔·도시형", "remndr": "무순위·잔여세대", "pvtrent": "공공지원 민간임대", "opt": "임의공급"}
CH_URL = "https://www.applyhome.co.kr/"


def ch_type(op, r):
    """(kind 분양/임대, 세부 구분 글자)."""
    if op == "apt":
        sec = (r.get("HOUSE_SECD_NM") or "APT").strip()
        dtl = (r.get("HOUSE_DTL_SECD_NM") or "").strip()
        rent = (r.get("RENT_SECD") or "0").strip() == "1"
        nm = {"APT": "아파트"}.get(sec, sec) + (" " + dtl if dtl else "") + (" · 분양전환 가능 임대" if rent else "")
        return ("임대" if rent else "분양"), nm
    if op == "urbty":
        d = (r.get("HOUSE_DTL_SECD_NM") or "").strip() or "오피스텔·도시형"
        return ("임대" if (r.get("HOUSE_DTL_SECD") or "") == "03" else "분양"), d
    if op == "remndr":
        return "분양", (r.get("HOUSE_SECD_NM") or "무순위·잔여세대").strip()
    if op == "pvtrent":
        return "임대", "공공지원 민간임대"
    return "분양", (r.get("HOUSE_SECD_NM") or "임의공급").strip()


def ch_dates(op, r):
    g = lambda k: day(r.get(k))  # noqa: E731
    pb = g("RCRIT_PBLANC_DE")
    starts = [g(k) for k in ("SPSPLY_RCEPT_BGNDE", "RCEPT_BGNDE", "SUBSCRPT_RCEPT_BGNDE", "GNRL_RCEPT_BGNDE", "GNRL_RNK1_CRSPAREA_RCPTDE")]
    ends = [g(k) for k in ("RCEPT_ENDDE", "SUBSCRPT_RCEPT_ENDDE", "GNRL_RCEPT_ENDDE", "SPSPLY_RCEPT_ENDDE", "GNRL_RNK2_CRSPAREA_ENDDE", "GNRL_RNK2_ETC_AREA_ENDDE",
                                 "GNRL_RNK2_ETC_GG_ENDDE", "GNRL_RNK1_CRSPAREA_ENDDE", "GNRL_RNK1_ETC_AREA_ENDDE", "GNRL_RNK1_ETC_GG_ENDDE")]
    starts, ends = [x for x in starts if x], [x for x in ends if x]
    sched = []
    if op == "apt":
        for a, b, nm in (("SPSPLY_RCEPT_BGNDE", "SPSPLY_RCEPT_ENDDE", "특별공급"), ("GNRL_RNK1_CRSPAREA_RCPTDE", "GNRL_RNK1_CRSPAREA_ENDDE", "1순위 해당지역"),
                         ("GNRL_RNK1_ETC_GG_RCPTDE", "GNRL_RNK1_ETC_GG_ENDDE", "1순위 경기지역"), ("GNRL_RNK1_ETC_AREA_RCPTDE", "GNRL_RNK1_ETC_AREA_ENDDE", "1순위 기타지역"),
                         ("GNRL_RNK2_CRSPAREA_RCPTDE", "GNRL_RNK2_CRSPAREA_ENDDE", "2순위 해당지역"), ("GNRL_RNK2_ETC_GG_RCPTDE", "GNRL_RNK2_ETC_GG_ENDDE", "2순위 경기지역"),
                         ("GNRL_RNK2_ETC_AREA_RCPTDE", "GNRL_RNK2_ETC_AREA_ENDDE", "2순위 기타지역")):
            if g(a) or g(b):
                sched.append([nm, g(a), g(b)])
    else:
        for a, b, nm in (("SPSPLY_RCEPT_BGNDE", "SPSPLY_RCEPT_ENDDE", "특별공급"), ("GNRL_RCEPT_BGNDE", "GNRL_RCEPT_ENDDE", "일반공급"), ("SUBSCRPT_RCEPT_BGNDE", "SUBSCRPT_RCEPT_ENDDE", "청약 접수")):
            if g(a) or g(b):
                sched.append([nm, g(a), g(b)])
    return {"pb": pb, "rs": min(starts) if starts else "", "re": max(ends) if ends else "", "wn": g("PRZWNER_PRESNATN_DE"),
            "cs": g("CNTRCT_CNCLS_BGNDE"), "ce": g("CNTRCT_CNCLS_ENDDE")}, sched


def ty_area(t):
    """주택형 '059.9390A' → 59.939(전용면적)."""
    m = re.match(r"^\s*0*(\d+(?:\.\d+)?)", str(t or ""))
    return float(m.group(1)) if m else None


def ch_models(op, rows):
    """주택형별 상세 → 표 줄(주택형, 전용면적㎡, 공급면적㎡, 일반공급, 특별공급, 공급금액 최고(원), 청약신청금(원))."""
    out = []
    for r in sorted(rows, key=lambda x: (x.get("MODEL_NO") or "")):
        if op in ("urbty", "pvtrent"):
            ty = " ".join(x for x in ((r.get("GP") or "").strip(" -"), (r.get("TP") or "").strip()) if x)
            ex = num(r.get("EXCLUSE_AR"))
            sp = num(r.get("SUPLY_AR"))
            gn = num(r.get("GNSPLY_HSHLDCO")) if op == "pvtrent" else num(r.get("SUPLY_HSHLDCO"))
            ss = sum(num(r.get(k)) or 0 for k in ("SPSPLY_YGMN_HSHLDCO", "SPSPLY_NEW_MRRG_HSHLDCO", "SPSPLY_AGED_HSHLDCO")) if op == "pvtrent" else None
            amt = num(r.get("SUPLY_AMOUNT"))
            req = num(r.get("SUBSCRPT_REQST_AMOUNT"))
            out.append([ty, ex, sp, gn, ss, amt * 10000 if amt is not None else None, req * 10000 if req is not None else None, num(r.get("SUPLY_HSHLDCO"))])
        else:
            ty = (r.get("HOUSE_TY") or "").strip()
            amt = num(r.get("LTTOT_TOP_AMOUNT"))
            gn, ss = num(r.get("SUPLY_HSHLDCO")), num(r.get("SPSPLY_HSHLDCO"))
            out.append([ty, ty_area(ty), num(r.get("SUPLY_AR")), gn, ss, amt * 10000 if amt is not None else None, None, (gn or 0) + (ss or 0) if (gn is not None or ss is not None) else None])
    return out


def rate(v):
    s = str(v or "").strip()
    m = re.match(r"^\(?\s*△\s*([\d,]+)\s*\)?$", s)  # 미달 '(△5)'
    if m:
        return -int(m.group(1).replace(",", ""))
    return num(s)


def ch_cmpet(op, rows, spsply_rows, score_rows):
    """경쟁률 표: [주택형, 구분, 공급세대, 접수건수, 경쟁률(글자 그대로)] 와 요약(일반공급 1순위 접수건수 합·공급세대 합)."""
    out, tot_req, tot_hh = [], 0, 0
    for r in rows:
        ty = (r.get("HOUSE_TY") or "").strip()
        if op == "apt":
            grp = ("%s순위 " % r.get("SUBSCRPT_RANK_CODE") if r.get("SUBSCRPT_RANK_CODE") else "") + (r.get("RESIDE_SENM") or "")
        elif op == "urbty":
            grp = (r.get("RESIDNT_PRIOR_SENM") or "").strip()
        elif op == "pvtrent":
            grp = (r.get("SPSPLY_KND_NM") or "").strip()
        elif op == "canc":
            grp = "일반공급"
        elif op == "remndr":
            grp = {"01": "사후", "02": "사전"}.get(str(r.get("REMNDR_HSHLD_PBLANC_TYCD") or ""), "")
        else:
            grp = ""
        if op == "canc":
            hh, req, rt = num(r.get("NORMAL_HSHLDCO")), num(r.get("NORMAL_REQ_CNT")), r.get("NORMAL_CMPET_RATE")
        elif op == "pvtrent":
            hh, req, rt = num(r.get("SPSPLY_KND_HSHLDCO")), num(r.get("REQ_CNT")), r.get("CMPET_RATE")
        else:
            hh, req, rt = num(r.get("SUPLY_HSHLDCO")), num(r.get("REQ_CNT")), r.get("CMPET_RATE")
        out.append([ty, grp.strip(), hh, req, (str(rt).strip() if rt not in (None, "") else "")])
        first = op != "apt" or str(r.get("SUBSCRPT_RANK_CODE") or "") == "1"
        if first and req is not None:
            tot_req += req
    if op == "apt":
        seen = {}
        for r in rows:
            if str(r.get("SUBSCRPT_RANK_CODE") or "") == "1":
                seen[(r.get("HOUSE_TY"), r.get("MODEL_NO"))] = num(r.get("SUPLY_HSHLDCO")) or 0
        tot_hh = sum(seen.values())
    else:
        seen = {}
        for r in rows:
            k = (r.get("HOUSE_TY"), r.get("MODEL_NO"), r.get("SPSPLY_KND_CODE"), r.get("RESIDNT_PRIOR_AT"), r.get("REMNDR_HSHLD_PBLANC_TYCD"))
            seen[k] = num(r.get("NORMAL_HSHLDCO") if op == "canc" else r.get("SPSPLY_KND_HSHLDCO") if op == "pvtrent" else r.get("SUPLY_HSHLDCO")) or 0
        tot_hh = sum(seen.values())
    sp = []
    for r in spsply_rows or []:
        hh = num(r.get("SPSPLY_HSHLDCO"))
        req = sum(num(v) or 0 for k, v in r.items() if k.endswith("_CNT"))
        sp.append([(r.get("HOUSE_TY") or "").strip(), hh, req])
    sc = []
    for r in score_rows or []:
        sc.append([(r.get("HOUSE_TY") or "").strip(), (r.get("RESIDE_SENM") or "").strip(), num(r.get("LWET_SCORE")), num(r.get("TOP_SCORE")), num(r.get("AVRG_SCORE"))])
    summ = {"req": tot_req, "hh": tot_hh} if out else None
    return out, summ, sp, sc


def by_no(rows):
    d = {}
    for r in rows:
        d.setdefault(str(r.get("HOUSE_MANAGE_NO") or ""), []).append(r)
    return d


def build_ch(A):
    items, details = [], {}
    mdl = {k: by_no(rd("ch_%s_mdl" % k)) for k in CH_KIND}
    cmp_ = {"apt": by_no(rd("ch_apt_cmpet")), "urbty": by_no(rd("ch_urbty_cmpet")), "remndr": by_no(rd("ch_remndr_cmpet")), "canc": by_no(rd("ch_canc_cmpet")),
            "pvtrent": by_no(rd("ch_pvtrent_cmpet")), "opt": by_no(rd("ch_opt_cmpet"))}
    spsply, score = by_no(rd("ch_apt_spsply")), by_no(rd("ch_apt_score"))
    for op in CH_KIND:
        for r in rd("ch_" + op):
            no = str(r.get("HOUSE_MANAGE_NO") or "")
            kind, tnm = ch_type(op, r)
            dt, sched = ch_dates(op, r)
            loc = A.parse(r.get("HSSPLY_ADRES"))
            if not loc["sd"]:
                loc["sd"] = A.sido_of(r.get("SUBSCRPT_AREA_CODE_NM"))
            models = ch_models(op, mdl[op].get(no, []))
            cop = "canc" if op == "remndr" and no[4:6] == "93" else op
            crow, csum, sp, sc = ch_cmpet(cop, cmp_[cop].get(no, []), spsply.get(no) if op == "apt" else None, score.get(no) if op == "apt" else None)
            ars = [m[1] for m in models if m[1]]
            prs = [m[5] for m in models if m[5]]
            hh = num(r.get("TOT_SUPLY_HSHLDCO"))
            url = (r.get("PBLANC_URL") or "").strip()
            it = {"id": "ch-%s-%s-%s" % (op, no, r.get("PBLANC_NO") or ""), "src": "ch", "kind": kind, "type": tnm, "name": (r.get("HOUSE_NM") or "").strip(),
                  "sd": loc["sd"], "locs": [{"sgg": loc["sgg"], "dong": loc["dong"], "ri": loc["ri"], "bjd": loc["bjd"], "addr": (r.get("HSSPLY_ADRES") or "").strip(), "nm": ""}],
                  "hh": hh, "ar": [min(ars), max(ars)] if ars else None, "pr": [min(prs), max(prs)] if prs else None, "pk": "분양가" if kind == "분양" else "공급금액",
                  "dt": dt, "url": url if url.startswith("https://www.applyhome.co.kr/") else CH_URL, "no": no,
                  "org": org(r.get("BSNS_MBY_NM")), "cons": org(r.get("CNSTRCT_ENTRPS_NM")), "tel": re.sub(r"[^\d-]", "", r.get("MDHS_TELNO") or ""),
                  "mvn": (r.get("MVN_PREARNGE_YM") or "").strip()}
            if csum:
                it["cmp"] = csum
            flags = [nm for k, nm in (("SPECLT_RDN_EARTH_AT", "투기과열지구"), ("MDAT_TRGET_AREA_SECD", "조정대상지역"), ("PARCPRC_ULS_AT", "분양가상한제"), ("IMPRMN_BSNS_AT", "정비사업"),
                                       ("PUBLIC_HOUSE_EARTH_AT", "공공주택지구"), ("LRSCL_BLDLND_AT", "대규모 택지개발지구")) if (r.get(k) or "").strip().upper() == "Y"]
            if flags:
                it["flags"] = flags
            items.append(it)
            det = {"models": models, "sched": sched}
            if crow:
                det["cmp"] = crow
            if sp:
                det["sp"] = sp
            if sc:
                det["score"] = sc
            details[it["id"]] = det
    return items, details


# ───────── LH ─────────
LH_KIND = {"01": "토지", "05": "분양", "06": "임대", "13": "임대", "22": "상가", "39": "분양"}
LH_URL = "https://apply.lh.or.kr/"


def lh_kind(r):
    u, a = (r.get("UPP_AIS_TP_CD") or "").strip(), (r.get("AIS_TP_CD") or "").strip()
    if u == "39":
        return "임대" if a == "42" else "분양"
    if u in LH_KIND:
        return LH_KIND[u]
    nm = (r.get("UPP_AIS_TP_NM") or "") + (r.get("AIS_TP_CD_NM") or "")  # 새로 생긴 유형(예: 54 이익공유형 분양주택)은 이름으로
    return "토지" if "토지" in nm else "상가" if "상가" in nm else "분양" if "분양" in nm else "임대"


def lh_key(r):
    return (r.get("PAN_ID"), r.get("CCR_CNNT_SYS_DS_CD"), r.get("UPP_AIS_TP_CD"), r.get("AIS_TP_CD"))


def span(t):
    """'2026.12.07 10:00 ~ 2026.12.08 17:00' → ('2026-12-07','2026-12-08', '10:00', '17:00')."""
    t = str(t or "")
    if "~" not in t:
        return "", "", "", ""
    a, b = t.split("~", 1)
    return day(a), day(b), hm(a), hm(b)


def lh_sched(ds):
    """상세의 일정 데이터셋들 → 날짜 요약과 표 줄. 공고 유형마다 항목 이름이 달라(활용가이드 상세기능별 명세) 아는 이름을 모두 본다:
    신청 ACP_DTTM·RQS_DTTM·RQS_SCD_3('시작 ~ 끝'), SBSC_ACP_ST_DT~SBSC_ACP_CLSG_DT, ACP_ST_DTTM~ACP_ED_DTTM, UST_ACP_ST_DTTM~UST_ACP_CLSG_DTTM, RQS_SCD('일정: 하루');
    발표 PZWR_ANC_DT·PZWR_NT_DTTM·OPB_RSL_NT_DTTM·OPB_ED_SCD_2·LTR_DTTM(추첨)·OPB_ST_SCD(개찰); 계약 CTRT_ST_DT~CTRT_ED_DT."""
    rs, re_, wn, cs, ce, rows = [], [], [], [], [], []
    for name, lst in ds.items():
        if not name.startswith("dsSplScdl"):
            continue
        for r in lst:
            a, b, ta, tb = span(r.get("ACP_DTTM") or r.get("RQS_DTTM") or r.get("RQS_SCD_3"))
            for k1, k2 in (("SBSC_ACP_ST_DT", "SBSC_ACP_CLSG_DT"), ("ACP_ST_DTTM", "ACP_ED_DTTM"), ("UST_ACP_ST_DTTM", "UST_ACP_CLSG_DTTM")):
                if not a and r.get(k1):
                    a, ta = day(r.get(k1)), hm(r.get(k1))
                if not b and r.get(k2):
                    b, tb = day(r.get(k2)), hm(r.get(k2))
            if not a and not b and r.get("RQS_SCD"):  # '일정: 2026.11.30 (10:00~16:00)'
                a = b = day(r.get("RQS_SCD"))
                m = re.search(r"(\d{1,2}:\d{2})\s*~\s*(\d{1,2}:\d{2})", r.get("RQS_SCD") or "")
                if m:
                    ta, tb = m.group(1), m.group(2)
            if a:
                rs.append(a)
            if b:
                re_.append(b)
            w = day(r.get("PZWR_ANC_DT") or r.get("PZWR_NT_DTTM") or r.get("OPB_RSL_NT_DTTM") or r.get("OPB_ED_SCD_2") or r.get("LTR_DTTM") or r.get("OPB_ST_SCD"))
            if w:
                wn.append(w)
            c1, c2 = day(r.get("CTRT_ST_DT")), day(r.get("CTRT_ED_DT"))
            if c1:
                cs.append(c1)
            if c2:
                ce.append(c2)
            label = (r.get("HS_SBSC_ACP_TRG_CD_NM") or r.get("SBD_LGO_NM") or ("%s순위" % r.get("RNK") if r.get("RNK") else "") or ("%s차" % r.get("TOY") if r.get("TOY") else "") or "").strip()
            if "OPB_DTTM" in r or "OPB_ST_SCD" in r:
                label = (label + " 입찰").strip()
            elif "LTR_DTTM" in r:
                label = (label + " 추첨").strip()
            rows.append([label, (a + (" " + ta if ta else "")) if a else "", (b + (" " + tb if tb else "")) if b else "", w, c1, c2, (r.get("RMK") or "").strip()])
    pick = lambda v, f: f(v) if v else ""  # noqa: E731
    return {"rs": pick(rs, min), "re": pick(re_, max), "wn": pick(wn, min), "cs": pick(cs, min), "ce": pick(ce, max)}, rows


def lh_supply(spl):
    """공급정보 → (표 머리, 표 줄, 세대 수 합, 전용면적 범위, 가격 범위들)."""
    out = {"rows": [], "hh": 0, "ar": [], "pr": [], "dep": [], "rent": [], "lots": 0, "first": []}
    for name in sorted(spl):
        for r in spl[name]:
            g = lambda *ks: next((r.get(k) for k in ks if r.get(k) not in (None, "")), "")  # noqa: E731
            if "LNO" in r or "LND_US_DS_CD_NM" in r:  # 토지(필지)
                ar = num(r.get("AR"))
                amt = num(g("SPL_AMT", "SPL_XPC_AMT"))
                out["rows"].append(["필지", (r.get("LGDN_DTL_ADR") or "").strip(), (r.get("LNO") or "").replace("-0", "").strip(), (r.get("LND_US_DS_CD_NM") or "").strip(), ar, amt,
                                    "공급가격" if r.get("SPL_AMT") not in (None, "") else "예정가격" if r.get("SPL_XPC_AMT") not in (None, "") else ""])
                out["lots"] += 1
                if ar:
                    out["ar"].append(ar)
                if amt:
                    out["pr"].append(amt)
                continue
            if r.get("ADR"):  # 매입임대 주택 한 호씩(주소·호·전용면적)
                ex = num(r.get("DDO_AR"))
                out["rows"].append(["호", str(r.get("SBD_LGO_NM") or "").strip(), " ".join(x for x in (str(r.get("VLD_VL_NM") or "").strip(), str(r.get("HO_NO") or "").strip()) if x), ex, r["ADR"].strip()])
                out["hh"] += 1
                if ex:
                    out["ar"].append(ex)
                continue
            if any(k in r for k in ("HO_NM", "HO_NO", "SST_SPL_PP_NM", "XPC_PR", "SUM_DPA_BLCE")) and not any(k in r for k in ("HTY_NM", "HTY_NNA")):  # 상가(호별)
                ex = num(r.get("DDO_AR"))
                ca = num(g("CTRT_AR", "SUM_AR", "SIL_AR"))
                xp = num(g("XPC_PR", "SPL_XPC_AMT"))
                dep = num(g("SUM_DPA_BLCE", "LS_GMY"))
                rent = num(g("MM_RFE", "RFE"))
                ho = " ".join(x for x in (str(g("FLR_CS_CD_NM", "FLR_NM") or "").strip() + ("층" if str(g("FLR_NM") or "").isdigit() else ""), str(g("HO_NM", "HO_NO") or "").strip() + "호") if x and x != "호")
                out["rows"].append(["상가", str(g("SBD_NM", "SBD_LGO_NM", "SST_NM", "BZDT_NM") or "").strip(), ho, ex, ca, xp, dep, rent, str(g("SST_SPL_PP_NM", "LTST_NM") or "").strip()])
                out["hh"] += 1
                if ex:
                    out["ar"].append(ex)
                if xp:
                    out["pr"].append(xp)
                if dep:
                    out["dep"].append(dep)
                if rent:
                    out["rent"].append(rent)
                continue
            if "QUP_CNT" in r and not any(k in r for k in ("HTY_NM", "HTY_NNA")):  # 매입·집주인임대(지역·주택별 모집)
                hh = num(r.get("LTR_SPL_RMNO"))
                out["rows"].append(["지역", str(g("SGG_NM", "SBD_LGO_ADR", "DNG_HS_ADR", "CNP_NM") or "").strip(), (r.get("HTY_DS_NM") or "").strip(), hh, num(r.get("QUP_CNT"))])
                out["hh"] += hh or 0
                continue
            ty = g("HTY_NM", "HTY_NNA", "HTY_DS_NM")
            ex = num(g("RSDN_DDO_AR", "DDO_AR"))
            sp = num(r.get("SPL_AR"))
            now = num(g("SIL_HSH_CNT", "NOW_HSH_CNT"))
            tot = num(g("TOT_HSH_CNT", "HSH_CNT"))
            amt = num(r.get("SIL_AMT"))
            dep = num(r.get("LS_GMY"))
            rent = num(g("MM_RFE", "RFE"))
            ely = num(r.get("ELY_DSU_AMT"))
            raw_dep, raw_rent = str(r.get("LS_GMY") or "").strip(), str(g("MM_RFE", "RFE") or "").strip()
            out["rows"].append(["주택", g("BZDT_NM", "SBD_LGO_NM").strip() if isinstance(g("BZDT_NM", "SBD_LGO_NM"), str) else "", str(ty).strip(), ex, sp, tot, now, amt,
                                dep if dep is not None else (raw_dep or None), rent if rent is not None else (raw_rent or None), ely])
            out["hh"] += now or 0
            if ex:
                out["ar"].append(ex)
            if amt:
                out["pr"].append(amt)
            if dep:
                out["dep"].append(dep)
            if rent:
                out["rent"].append(rent)
    return out


def rng(v):
    v = [x for x in v if x is not None]
    return [min(v), max(v)] if v else None


def build_lh(A):
    lst = rd("lh_list")
    dtl, spl = {}, {}
    for r in rd("lh_dtl"):
        dtl.setdefault(lh_key(r), {}).setdefault(r.get("DS"), []).append({k: v for k, v in r.items() if k not in ("PAN_ID", "CCR_CNNT_SYS_DS_CD", "UPP_AIS_TP_CD", "AIS_TP_CD", "SPL_INF_TP_CD", "DS", "SEQ") and v != ""})
    for r in rd("lh_spl"):
        spl.setdefault(lh_key(r), {}).setdefault(r.get("DS"), []).append({k: v for k, v in r.items() if k not in ("PAN_ID", "CCR_CNNT_SYS_DS_CD", "UPP_AIS_TP_CD", "AIS_TP_CD", "SPL_INF_TP_CD", "DS", "SEQ") and v != ""})
    items, details = [], {}
    for r in lst:
        k = lh_key(r)
        ds = dtl.get(k)
        if ds is None:  # 받은 상세가 없는 공고는 지금 진행 중이 아님(받는 단계에서 걸렀음)
            continue
        kind = lh_kind(r)
        dt, srows = lh_sched(ds)
        dt["pb"] = day(r.get("PAN_DT") or r.get("PAN_NT_ST_DT"))
        clsg = day(r.get("CLSG_DT"))
        if not dt["re"] and clsg:
            dt["re"] = clsg
        sup = lh_supply(spl.get(k) or {})
        # 위치: 단지 주소(분양·임대), 필지 소재지(토지), 모집 지역(매입임대) → 없으면 공고 지역(시도)
        locs = []
        for sb in ds.get("dsSbd") or []:
            ad = (sb.get("LGDN_ADR") or sb.get("LCT_ARA_ADR") or "").strip()
            hint = (sb.get("LGDN_DTL_ADR") or sb.get("LCT_ARA_DTL_ADR") or "").strip()
            if not ad:
                continue
            p = A.parse(ad, hint)
            if re.fullmatch(r"(산\s?)?\d+(-\d+)?", hint):  # 상세주소가 지번이면 붙여 위치를 찾음
                ad = ad + " " + hint
            locs.append({"sgg": p["sgg"], "dong": p["dong"], "ri": p["ri"], "bjd": p["bjd"], "addr": ad, "nm": (sb.get("LCC_NT_NM") or sb.get("BZDT_NM") or sb.get("SBD_LGO_NM") or "").strip(),
                         "hh": num(sb.get("HSH_CNT") or sb.get("SUM_TOT_HSH_CNT")), "mvn": (sb.get("MVIN_XPC_YM") or "").strip()})
        if not locs and lh_kind(r) == "상가":  # 단지 안 상가: 접수·계약 장소가 그 단지 관리사무소이면 그 주소가 상가 위치
            for c in ds.get("dsCtrtPlc") or []:
                if "관리사무소" in (c.get("CTRT_PLC_DTL_ADR") or "") and c.get("CTRT_PLC_ADR"):
                    ad = c["CTRT_PLC_ADR"].strip()
                    p = A.parse(ad)
                    nm = next((x.get("SBD_NM") or x.get("SBD_LGO_NM") for x in ds.get("dsSbd") or [] if x.get("SBD_NM") or x.get("SBD_LGO_NM")), "")
                    locs.append({"sgg": p["sgg"], "dong": p["dong"], "ri": p["ri"], "bjd": p["bjd"], "addr": ad, "nm": (nm or "").strip()})
                    break
        if not locs:
            seen = set()
            for row in sup["rows"]:
                if row[0] == "필지":
                    ad = (row[1] + " " + row[2]).strip()
                    p = A.parse(row[1])
                    key = (p["sgg"], p["dong"])
                    if key in seen:
                        continue
                    seen.add(key)
                    locs.append({"sgg": p["sgg"], "dong": p["dong"], "ri": p["ri"], "bjd": p["bjd"], "addr": ad, "nm": row[3]})
                elif row[0] == "호":  # 매입임대: 읍면동마다 한 곳(그 동 첫 주택 주소, 호 수)
                    p = A.parse(row[4])
                    key = (p["sgg"], p["dong"])
                    if not p["sgg"]:
                        continue
                    if key in seen:
                        for x in locs:
                            if (x["sgg"], x["dong"]) == key:
                                x["n"] = x.get("n", 1) + 1
                        continue
                    seen.add(key)
                    locs.append({"sgg": p["sgg"], "dong": p["dong"], "ri": p["ri"], "bjd": p["bjd"], "addr": row[4], "nm": row[1], "n": 1})
                elif row[0] == "지역":
                    p = A.parse(row[1])
                    key = (p["sgg"], p["dong"])
                    if key in seen or not p["sgg"]:
                        continue
                    seen.add(key)
                    full = bool(p["dong"] and re.search(r"\d", row[1]))  # 동·번지까지 적힌 주소면 위치도 찾음
                    locs.append({"sgg": p["sgg"], "dong": p["dong"], "ri": p["ri"], "bjd": p["bjd"], "addr": row[1] if full else "", "nm": "" if full else row[1]})
        sd = A.sido_of(r.get("CNP_CD_NM"))
        if not sd and locs:
            sd = locs[0]["sgg"][:2]
        hh = sup["hh"] or None
        if not hh and locs and all(x.get("hh") for x in locs) and kind in ("분양", "임대") and False:
            hh = None
        files = []
        for f in (ds.get("dsAhflInfo") or []):
            u = (f.get("AHFL_URL") or "").strip()
            if u.startswith("https://apply.lh.or.kr/") and re.search(r"공고문", f.get("SL_PAN_AHFL_DS_CD_NM") or ""):
                files.append([(f.get("SL_PAN_AHFL_DS_CD_NM") or "").strip(), u])
        place = []
        for c in ds.get("dsCtrtPlc") or []:
            ad = " ".join(x for x in ((c.get("CTRT_PLC_ADR") or "").strip(), (c.get("CTRT_PLC_DTL_ADR") or "").strip()) if x)
            if ad:
                place.append([ad, (c.get("SIL_OFC_TLNO") or "").strip(), " ~ ".join(x for x in (day(c.get("TSK_ST_DTTM") or c.get("SIL_OFC_OPEN_DT")), day(c.get("TSK_ED_DTTM") or c.get("SIL_OFC_BCLS_DT"))) if x)])
        url = (r.get("DTL_URL") or "").strip().replace("&amp;", "&")
        it = {"id": "lh-%s-%s-%s" % (r.get("PAN_ID"), r.get("UPP_AIS_TP_CD"), r.get("AIS_TP_CD")), "src": "lh", "kind": kind, "type": (r.get("AIS_TP_CD_NM") or r.get("UPP_AIS_TP_NM") or "").strip(),
              "name": (r.get("PAN_NM") or "").strip(), "sd": sd, "sdn": (r.get("CNP_CD_NM") or "").strip(), "locs": locs,
              "hh": hh, "ar": rng(sup["ar"]), "pr": rng(sup["pr"]), "pk": "공급가격" if kind == "토지" and any(x[-1] == "공급가격" for x in sup["rows"] if x[0] == "필지") else "예정가격" if kind == "토지" else "평균분양가" if kind == "분양" else "분양가",
              "dep": rng(sup["dep"]), "rent": rng(sup["rent"]), "dt": dt, "ss": (r.get("PAN_SS") or "").strip(), "clsg": clsg,
              "url": url if url.startswith("https://apply.lh.or.kr/") else LH_URL, "no": r.get("PAN_ID")}
        if not it["pr"]:
            it["pk"] = ""
        if sup["lots"]:
            it["lots"] = sup["lots"]
        items.append(it)
        det = {"lh": sup["rows"], "sched": srows}
        if files:
            det["files"] = files[:4]
        if place:
            det["place"] = place[:3]
        info = ds.get("dsEtcInfo") or []
        if info:
            t = {k: (v or "").strip() for k, v in info[0].items() if k in ("LSC_CTS", "LSTR_CTS", "ARAG_RCR_HSH_CTS")}
            t = {k: v for k, v in t.items() if v}
            if t:
                det["cond"] = t
        details[it["id"]] = det
    return items, details


def status(dt, ss=""):
    """오늘(한국 날짜) 기준 단계. 끝났으면 ''."""
    t = TODAY
    rs, re_, cs, ce, wn = dt.get("rs") or "", dt.get("re") or "", dt.get("cs") or "", dt.get("ce") or "", dt.get("wn") or ""
    if re_ == "9999-12-31":
        return "상시 모집"
    if rs and t < rs:
        return "접수 예정"
    if re_ and t <= re_:
        return "접수 중"
    if ce and t <= ce:
        if cs and t >= cs:
            return "계약 진행"
        return "당첨자 발표 대기" if wn and t < wn else "계약 예정"
    if not re_ and not ce and ss in ("공고중", "접수중", "정정공고중"):
        return "공고 중"
    return ""


def dump(p, obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    p.parent.mkdir(parents=True, exist_ok=True)
    try:
        old = json.loads(p.read_text(encoding="utf-8"))
        if {k: v for k, v in old.items() if k != "built"} == {k: v for k, v in obj.items() if k != "built"}:
            return False
    except (OSError, ValueError):
        pass
    p.write_text(s, encoding="utf-8")
    return True


def name_keys(s):
    """공고·단지 이름에서 견줄 낱말(한글·숫자 두 자 이상, 흔한 낱말 뺌)."""
    stop = {"공공분양", "분양", "주택", "입주자", "모집공고", "모집", "공고", "추가", "정정공고", "신혼희망타운", "아파트", "블록", "단지", "행복주택", "국민임대", "공공임대", "예비입주자", "잔여세대", "무순위"}
    toks = re.findall(r"[가-힣A-Za-z0-9]{2,}", re.sub(r"\[.*?\]|\(.*?\)", " ", s or ""))
    return {t for t in toks if t not in stop}


def dedupe(ch, lh, chd, lhd):
    """LH 공공분양·신혼희망타운 공고는 청약홈에도 같은 공고가 올라온다. 같은 시군구·같은 접수 기간이고 단지 이름 낱말이 겹치면
    청약홈 공고 하나로 두고(경쟁률·주택형 표가 있음), LH 공고 주소·평균분양가는 그 공고에 덧붙인다."""
    keep, dup = [], 0
    for it in lh:
        hit = None
        if it["kind"] == "분양":
            sg = {x.get("sgg") for x in it["locs"] if x.get("sgg")}
            nk = name_keys(it["name"]) | set().union(*[name_keys(x.get("nm")) for x in it["locs"]] or [set()])
            for c in ch:
                if c["kind"] != "분양" or not sg & {x.get("sgg") for x in c["locs"]}:
                    continue
                same = (c["dt"].get("rs") and c["dt"].get("rs") == it["dt"].get("rs")) or (c["dt"].get("re") and c["dt"].get("re") == it["dt"].get("re"))
                if same and len(nk & name_keys(c["name"])) >= 1:
                    hit = c
                    break
        if hit:
            if hit.get("lh"):  # 같은 단지의 LH 공고가 둘 이상(정정공고 등)이면 앞의 것을 보이고 번호만 더함
                hit["lh"].setdefault("more", []).append(it["id"])
                dup += 1
                continue
            hit["lh"] = {"id": it["id"], "url": it["url"], "name": it["name"], "pr": it.get("pr"), "pk": it.get("pk")}
            chd[hit["id"]]["lh"] = lhd[it["id"]].get("lh")
            if lhd[it["id"]].get("files"):
                chd[hit["id"]]["files"] = lhd[it["id"]]["files"]
            dup += 1
            continue
        keep.append(it)
    return keep, dup


def main():
    A = Addr()
    built = datetime.now(KST).isoformat(timespec="seconds")
    try:
        lg = json.loads((RAW / "log.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        lg = {}
    asof = (lg.get("run") or "")[:16].replace("T", " ")
    ch, chd = build_ch(A)
    lh, lhd = build_lh(A)
    dropped = {"ch": 0, "lh": 0}
    live = {"ch": [], "lh": []}
    for it in ch + lh:
        s = status(it["dt"], it.get("ss", ""))
        if not s:
            dropped[it["src"]] += 1
            continue
        it["st"] = s
        live[it["src"]].append(it)
    lh_live, dup = dedupe(live["ch"], live["lh"], chd, lhd)  # 진행 중인 공고끼리만 맞춤
    all_items = live["ch"] + lh_live
    details = {it["id"]: (chd if it["src"] == "ch" else lhd)[it["id"]] for it in all_items}
    # 접수 마감 가까운 순(상시·마감 없는 공고는 뒤), 같으면 이름
    def endk(it):
        d = it["dt"]
        e = d.get("re") if d.get("re") and d.get("re") >= TODAY else d.get("ce") or "9999-12-31"
        return (e, it["name"])
    all_items.sort(key=endk)
    try:  # 받은 자료가 지난번보다 크게 줄면(기관 서버 오류 등) 지난 자료를 그대로 둔다
        old_n = json.loads((OUT / "bunyang.json").read_text(encoding="utf-8")).get("n") or 0
    except (OSError, ValueError):
        old_n = 0
    if old_n >= 30 and len(all_items) < old_n * 0.4 and not os.environ.get("BUNYANG_FORCE"):
        raise SystemExit("진행 중 공고 %d건 → %d건으로 크게 줄어 저장하지 않음" % (old_n, len(all_items)))
    by = {}
    for it in all_items:
        by.setdefault(it["sd"] or "00", {})[it["id"]] = details[it["id"]]
    det_files = {}
    for sd, d in by.items():
        dump(OUT / "bunyang" / ("d_%s.json" % sd), {"built": built, "asof": asof, "items": d})
        det_files[sd] = len(d)
    # 지난 시도 파일 정리
    for p in (OUT / "bunyang").glob("d_*.json"):
        if p.stem[2:] not in det_files:
            p.unlink()
    for it in all_items:
        for x in it["locs"]:
            for k in [k for k, v in x.items() if v in ("", None)]:
                del x[k]
        for k in [k for k, v in it.items() if v in ("", None, []) and k != "locs"]:
            del it[k]
    counts = {}
    for it in all_items:
        counts.setdefault(it["kind"], 0)
        counts[it["kind"]] += 1
    sggn, sdn = {}, {}
    for it in all_items:
        for x in it.get("locs", []):
            if x.get("sgg"):
                sggn[x["sgg"]] = "세종특별자치시" if x["sgg"] == "36110" else A.sgg_name(x["sgg"])
                sdn[x["sgg"][:2]] = A.sido.get(x["sgg"][:2], "")
        if it.get("sd"):
            sdn[it["sd"]] = A.sido.get(it["sd"], "")
    out = {"built": built, "asof": asof, "today": TODAY, "src": {"ch": SRC_CH, "lh": SRC_LH}, "n": len(all_items), "counts": counts, "dropped_ended": dropped, "merged_lh": dup,
           "det": sorted(det_files), "sdn": dict(sorted(sdn.items())), "sggn": dict(sorted(sggn.items())), "items": all_items,
           "notes": ["접수 마감일이 지났고 계약 기간도 끝났거나(계약 일정이 없으면 접수 마감일) 공고 상태가 마감인 공고는 뺐습니다.",
                     "위치는 공고의 주소 글자를 법정동 코드표와 맞춰 시군구·읍면동만 정했습니다."]}
    ch_ = dump(OUT / "bunyang.json", out)
    print(json.dumps({"items": len(all_items), "counts": counts, "dropped": dropped, "merged_lh": dup, "det": det_files, "changed": ch_,
                      "no_sgg": sum(1 for it in all_items if not any(x.get("sgg") for x in it["locs"])),
                      "no_dong": sum(1 for it in all_items if not any(x.get("dong") for x in it["locs"]))}, ensure_ascii=False))


if __name__ == "__main__":
    main()
