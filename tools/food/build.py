"""식품 가치사슬(원물 → 가공 → 수출) 화면 자료 → data/theme/foodchain.json

실행: python3 tools/food/build.py   (tools/theme/build.py 다음에)
입력
- data/theme/themes.json                  전국사업체조사 세세분류 사업체·종사자(2024)
- data/raw/place/kosis_DT_1FS1104_Y       광업제조업조사 시도·세세분류 생산액·부가가치·원재료비(10명 이상, 2020~2024)
- data/raw/place/kosis_DT_1FS1101_Y       광업제조업조사 시군구·중분류(C10·C11) 종사자·출하액·부가가치(2023~2024)
- data/raw/place/kosis_DT_1ET*            농작물생산조사(과실·채소·논벼·식량작물·특용작물)
- data/raw/place/kosis_DT_1EO251_Q        가축동향조사 시군구 한육우·젖소
- data/raw/place/kosis_DT_1EA1011_Y       농림어업조사 시군구 농가·농가인구
- data/raw/place/kosis_DT_MLTM_5002733_Y  해양수산부 수산물가공업 제품별·시군구별 생산량·생산액
- data/raw/place/kosis_DT_1C91_Y          지역소득 시도 경제활동별 지역내총생산
- data/raw/place/customs_food_hs4·hs6     관세청 시도별 품목별 수출입실적(HS 01~24장)
- data/raw/customs_sido_hs2               (HS 4단위가 없을 때 2단위로 대신)
"""
import csv, gzip, json, re, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from chains import CHAINS, ETC, hs_chain, HS4_SHORT  # noqa: E402

RAW = ROOT / 'data/raw/place'
IDX = json.load(open(ROOT / 'data/region/index.json', encoding='utf-8'))
BY = {r['id']: r for r in IDX['regions']}
SGG = [r for r in IDX['regions'] if r['level'] == 2]
SIDO = [r['id'] for r in IDX['regions'] if r['level'] == 1 and r.get('group') is not True]
TH = json.load(open(ROOT / 'data/theme/themes.json', encoding='utf-8'))
CID = [c['id'] for c in CHAINS]


def z(s):
    return re.sub(r'\s+', '', s or '')


NAME_IN = defaultdict(dict)
for r in SGG:
    NAME_IN[r['parent']][z(r['name'])] = r['id']


def num(x):
    try:
        return float(str(x).replace(',', ''))
    except (TypeError, ValueError):
        return None


def rows(t):
    p = RAW / ('kosis_%s.csv.gz' % t)
    if not p.exists():
        print('  (없음)', t)
        return []
    return list(csv.DictReader(gzip.open(p, 'rt', encoding='utf-8')))


def sid(c, nm):
    """국가통계포털 지역 코드·이름 → 사이트 지역 코드(통계청 체계)."""
    nm = re.sub(r'\(.*?\)', '', nm or '')
    if c in ('00', '0'):
        return '00'
    if len(c) == 2:
        return c if c in BY and c != '12' else None
    if len(c) == 5:
        if z(nm) == '군위군':
            return '22520'
        if c in BY and z(BY[c]['name']) == z(nm):
            return c
        return NAME_IN.get(c[:2], {}).get(z(nm))
    return None


def r1(x, d=0):
    return None if x is None else (round(x) if d == 0 else round(x, d))


# ───────── 가공: 종사자(전국사업체조사) ─────────
def est_sum(codes, s):
    e = n = 0
    nx = 0
    for c in codes:
        a = TH['est'].get(c, {}).get(s)
        if not a:
            continue
        n += a[0] or 0
        if a[1] is None:
            nx += 1
        else:
            e += a[1]
    return e, n, nx


# ───────── 가공: 출하액·부가가치(광업제조업조사, 10명 이상) ─────────
# 시도는 소분류(3자리)까지만 공표된다. 한 소분류가 여러 사슬에 걸치면(104 유지·낙농, 108 기타식품) 전국사업체조사 종사자 비중으로 나눈다.
MM = defaultdict(lambda: defaultdict(dict))  # [sid][k3][(항목, 연도)] = 값
for r in csv.DictReader(gzip.open(ROOT / 'data/raw/mmc_sigungu_2020_2024.csv.gz', 'rt', encoding='utf-8')):
    c, k = r['지역코드'], r['산업코드']
    if not (c == '00' or (len(c) == 2 and c in BY)) or len(k) != 4 or not k.startswith(('C10', 'C11')) or r['항목'] not in ('출하액', '부가가치'):
        continue
    MM[c][k[1:]][(r['항목'], r['연도'])] = num(r['값'])
MM_Y = sorted({y for s in MM for c in MM[s] for (_, y) in MM[s][c]})
K3 = defaultdict(list)  # 소분류 → [(사슬, 세세분류 코드들)]
for c in CHAINS:
    by3 = defaultdict(list)
    for k in c['ksic']:
        by3[k[:3]].append(k)
    for k3, ks in by3.items():
        K3[k3].append((c['id'], ks))
MIXED = {k3 for k3, v in K3.items() if len(v) > 1 or sum(len(x[1]) for x in v) < len([k for k in TH['est'] if k.startswith(k3) and len(k) == 5])}


def k3_share(k3, ch, s):
    """소분류 k3 안에서 사슬 ch가 차지하는 종사자 비중(시도 값이 비공개면 전국 비중)."""
    parts = dict(K3[k3])
    if ch not in parts:
        return 0
    allk = [k for k in TH['est'] if k.startswith(k3) and len(k) == 5]
    for sid_ in (s, '00'):
        tot = sum((TH['est'][k].get(sid_) or [0, None])[1] or 0 for k in allk)
        miss = any(TH['est'][k].get(sid_) and TH['est'][k][sid_][1] is None and TH['est'][k][sid_][0] for k in allk)
        if tot and not miss:
            return sum((TH['est'][k].get(sid_) or [0, None])[1] or 0 for k in parts[ch]) / tot
    return None


def mm_sum(ch, s, item, y):
    """사슬 ch의 출하액(또는 부가가치). (합계, 추정 포함 여부, 비공개 소분류 수)"""
    tot, est, miss = 0, False, 0
    for k3, v in K3.items():
        if ch not in dict(v):
            continue
        x = MM[s].get(k3, {}).get((item, y))
        if x is None:
            miss += 1
            continue
        if k3 in MIXED:
            sh = k3_share(k3, ch, s)
            if sh is None:
                miss += 1
                continue
            tot += x * sh
            est = True
        else:
            tot += x
    return tot, est, miss


# ───────── 원물 ─────────
def latest(tbl, item, cond=None):
    """{지역: (연도, 값)} 가장 최근 해"""
    out = {}
    for r in rows(tbl):
        if r['ITM_ID'] != item or (cond and not cond(r)):
            continue
        s = sid(r['C1'], r['C1_NM'])
        v = num(r['DT'])
        if s is None or v is None:
            continue
        if s not in out or r['PRD_DE'] > out[s][0]:
            out[s] = (r['PRD_DE'], v)
    return out


def item_sum(tbl, items, year=None):
    """여러 항목 합계 {지역: (연도, 값)} — 항목 이름이 ':생산량'인 것"""
    acc = defaultdict(lambda: defaultdict(float))
    for r in rows(tbl):
        if r['ITM_ID'] not in items:
            continue
        s = sid(r['C1'], r['C1_NM'])
        v = num(r['DT'])
        if s is None or v is None:
            continue
        acc[s][r['PRD_DE']] += v
    out = {}
    for s, d in acc.items():
        ys = [y for y in d if not year or y == year]
        if ys:
            y = max(ys)
            out[s] = (y, d[y])
    return out


RAW_M = {}  # key → (이름, 단위, 묶음, {지역: (연도, 값)})
cattle = latest('DT_1EO251_Q', 'T12')
dairy = latest('DT_1EO251_Q', 'T06')
if cattle:
    RAW_M['cattle'] = ('한육우', '마리', 'meat', cattle)
if dairy:
    RAW_M['dairycow'] = ('젖소', '마리', 'dairy', dairy)
fruit = latest('DT_1ET0292_Y', 'T04')
if fruit:
    RAW_M['fruit'] = ('과실 생산량', '톤', 'fruitveg', fruit)
apple = latest('DT_1ET0292_Y', 'T10')
VEG_T = {'DT_1ET0291_Y': 'T04'}
veg_parts = []
for t in ('DT_1ET0027_Y', 'DT_1ET0028_Y', 'DT_1ET0029_Y', 'DT_1ET0291_Y'):
    rr = rows(t)
    if not rr:
        continue
    # 각 표의 합계 생산량 항목(이름이 '…:생산량'이고 가장 앞 번호)
    its = sorted({(r['ITM_ID'], r['ITM_NM']) for r in rr if r['ITM_NM'].endswith(':생산량')})
    if its:
        veg_parts.append((t, its[0][0]))
if veg_parts:
    vacc = defaultdict(dict)
    for t, it in veg_parts:
        for s, (y, v) in latest(t, it).items():
            vacc[s][t] = (y, v)
    veg = {}
    for s, d in vacc.items():
        y = min(x[0] for x in d.values())
        veg[s] = (y, sum(x[1] for x in d.values()))
    RAW_M['veg'] = ('채소 생산량', '톤', 'fruitveg', veg)
rice = latest('DT_1ET0034_Y', 'T30', lambda r: r['PRD_DE'] <= '2025')
if rice:
    RAW_M['rice'] = ('논벼 생산량', '톤', 'grain', rice)
# 특용작물(참깨·들깨·땅콩)과 인삼은 표가 있을 때만
sp = rows('DT_1ET0293_Y')
if sp:
    its = sorted({(r['ITM_ID'], r['ITM_NM']) for r in sp if r['ITM_NM'].endswith(':생산량') and any(k in r['ITM_NM'] for k in ('참깨', '들깨', '땅콩'))})
    if its:
        RAW_M['oilseed'] = ('참깨·들깨·땅콩 생산량', '톤', 'oil', item_sum('DT_1ET0293_Y', [i for i, _ in its]))
gin = rows('DT_1ET0016_Y')
if gin:
    its = [(r['ITM_ID'], r['ITM_NM']) for r in gin if '인삼' in r['ITM_NM']]
    if its:
        RAW_M['ginseng'] = ('인삼 재배면적', 'ha', 'health', latest('DT_1ET0016_Y', its[0][0]))
pig = latest('DT_1EO311_Q', 'T02', lambda r: r['C2'] == '00')
if pig:
    RAW_M['pig'] = ('돼지', '마리', 'meat', pig)
broiler = latest('DT_1EO071_Q', 'T04', lambda r: r['C2'] == '00')
if broiler:
    RAW_M['broiler'] = ('육용계', '마리', 'meat', broiler)
layer = latest('DT_1EO071_Q', 'T02', lambda r: r['C2'] == '00')
if layer:
    RAW_M['layer'] = ('산란계', '마리', 'dairy', layer)
# 어업생산동향(연근해·양식·내수면, 원양 제외): 시도는 C2, 이름으로 맞춤(세종 코드가 27)
fish = {}
for r in rows('DT_1EW0001_Y'):
    if r['ITM_ID'] != 'T01' or r['C1'] != '0' or r['C3'] != '0':
        continue
    c2 = r['C2']
    s_ = '00' if c2 == '10' else next((x for x in SIDO if z(BY[x]['name']) == z(r['C2_NM'])), None)
    v = num(r['DT'])
    if s_ and v is not None and (s_ not in fish or r['PRD_DE'] > fish[s_][0]):
        fish[s_] = (r['PRD_DE'], v)
if fish:
    RAW_M['fish'] = ('어업 생산량(원양 제외)', '톤', 'sea', fish)
farm = latest('DT_1EA1011_Y', 'T00')
# 수산가공품(해양수산부): 지역 코드가 자체 체계라 시도는 이름으로
SEA = {}
SEA_ITEMS = defaultdict(lambda: defaultdict(float))
sea_rows = rows('DT_MLTM_5002733_Y')
if sea_rows:
    sido_name = {z(BY[s]['name']): s for s in SIDO}
    alias = {'강원도': '32', '전라북도': '35', '제주도': '39'}
    code_sido = {}
    for r in sea_rows:
        if len(r['C1']) == 3:
            nm = z(r['C1_NM'])
            code_sido[r['C1']] = '00' if r['C1'] == '001' else sido_name.get(nm) or alias.get(nm) or next((v for k, v in sido_name.items() if k[:2] == nm[:2]), None)
    ys = sorted({r['PRD_DE'] for r in sea_rows})
    ylast = ys[-1]
    for r in sea_rows:
        if r['ITM_ID'] != 'T002' or r['PRD_DE'] != ylast:
            continue
        v = num(r['DT'])
        if v is None:
            continue
        c1 = r['C1']
        s = code_sido.get(c1[:3])
        if not s:
            continue
        if len(c1) == 3 and r['C2'] == '000':
            SEA[s] = (ylast, v / 1000)  # 천원 → 백만원
        if len(c1) == 3 and len(r['C2']) == 3 and r['C2'] != '000':
            SEA_ITEMS[s][r['C2_NM']] += v / 1000
    sea_sgg = {}
    for r in sea_rows:
        if r['ITM_ID'] != 'T002' or r['PRD_DE'] != ylast or len(r['C1']) != 6 or r['C2'] != '000':
            continue
        s = code_sido.get(r['C1'][:3])
        v = num(r['DT'])
        if s and s != '00' and v is not None:
            i = NAME_IN.get(s, {}).get(z(re.sub(r'\(.*?\)', '', r['C1_NM'])))
            if s == '29':
                i = '29'
            if i:
                sea_sgg[i] = sea_sgg.get(i, 0) + v / 1000
# 지역내총생산(명목): 농림어업(A00), 음식료품·담배 제조업(C01)
GRDP = defaultdict(dict)
for r in rows('DT_1C91_Y'):
    if r['ITM_ID'] != 'T1' or r['C2'] not in ('A00', 'C01', 'Z10'):
        continue
    s = '00' if r['C1'] in ('00', '0') else (r['C1'] if r['C1'] in BY else None)
    v = num(r['DT'])
    if s and v is not None:
        GRDP[s][(r['C2'], r['PRD_DE'])] = v
GY = max((y for s in GRDP for (_, y) in GRDP[s]), default=None)

# ───────── 수출 ─────────
EXP = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))  # [sid][chain][year]
HS4 = defaultdict(lambda: defaultdict(dict))  # [sid][hs4][year] = 수출
HS4N = {}
hs4p = RAW / 'customs_food_hs4.csv.gz'
EXP_SRC = 'hs4' if hs4p.exists() else 'hs2'
if EXP_SRC == 'hs4':
    for r in csv.DictReader(gzip.open(hs4p, 'rt', encoding='utf-8')):
        y, s, h = int(r['연도']), r['시도코드'], r['HS4']
        v = num(r['수출(천달러)']) or 0
        ch = hs_chain(h)
        if not ch:
            continue
        EXP[s][ch][y] += v
        EXP['00'][ch][y] += v
        HS4[s][h][y] = HS4[s][h].get(y, 0) + v
        HS4['00'][h][y] = HS4['00'][h].get(y, 0) + v
        HS4N.setdefault(h, r['품목'])
else:
    H2 = {'01': 'meat', '02': 'meat', '03': 'sea', '04': 'dairy', '07': 'fruitveg', '08': 'fruitveg', '20': 'fruitveg', '10': 'grain', '11': 'grain', '19': 'grain',
          '15': 'oil', '16': 'meat', '17': 'sauce', '18': 'sauce', '21': 'sauce', '09': 'sauce', '12': 'health', '13': 'health', '22': 'bev', '23': 'feed'}
    for r in csv.DictReader(gzip.open(ROOT / 'data/raw/customs_sido_hs2.csv.gz', 'rt', encoding='utf-8')):
        h = r['HS2']
        if not h.isdigit() or int(h) > 24:
            continue
        y, s = int(r['연도']), r['시도코드']
        v = num(r['수출(천달러)']) or 0
        ch = H2.get(h, 'etc')
        EXP[s][ch][y] += v
        EXP['00'][ch][y] += v
EY = sorted({y for s in EXP for c in EXP[s] for y in EXP[s][c]})
HS6 = defaultdict(lambda: defaultdict(dict))
HS6N = {}
hs6p = RAW / 'customs_food_hs6.csv.gz'
if hs6p.exists():
    for r in csv.DictReader(gzip.open(hs6p, 'rt', encoding='utf-8')):
        HS6[r['시도코드']][r['HS6']][int(r['연도'])] = num(r['수출(천달러)']) or 0
        HS6N.setdefault(r['HS6'], r['품목'])


# ───────── 시도 묶기 ─────────
def share_rank(vals, s):
    """vals {지역: 값} → (전국 대비 %, 17개 시도 중 순위)"""
    nat = vals.get('00')
    v = vals.get(s)
    if v is None:
        return None, None
    rk = sorted([x for x in SIDO if vals.get(x) is not None], key=lambda x: -vals[x])
    return (round(v / nat * 100, 2) if nat else None), (rk.index(s) + 1 if s in rk else None)


PY = MM_Y[-1] if MM_Y else None
proc_e = {c['id']: {s: est_sum(c['ksic'], s)[0] for s in SIDO + ['00']} for c in CHAINS}
proc_v = {c['id']: {s: mm_sum(c['id'], s, '출하액', PY)[0] for s in SIDO + ['00']} for c in CHAINS} if PY else {}
ey1 = EY[-1] if EY else None
exp_v = {c: {s: EXP[s][c].get(ey1, 0) for s in SIDO + ['00']} for c in CID + ['etc']}

out_sido = {}
for s in SIDO + ['00']:
    o = {'raw': {}, 'proc': {}, 'exp': {}, 'agr': {}}
    for k, (nm, unit, ch, d) in RAW_M.items():
        if s in d:
            sh, rk = share_rank({x: d[x][1] for x in d}, s)
            o['raw'].setdefault(ch, []).append([k, r1(d[s][1]), d[s][0], sh, rk])
    if s in SEA:
        sh, rk = share_rank({x: SEA[x][1] for x in SEA}, s)
        o['raw'].setdefault('sea', []).append(['seaproc', r1(SEA[s][1]), SEA[s][0], sh, rk])
    if s in farm:
        o['agr']['farm'] = [r1(farm[s][1]), farm[s][0]]
    for c in CHAINS:
        i = c['id']
        e, n, nx = est_sum(c['ksic'], s)
        sh_e, rk_e = share_rank(proc_e[i], s)
        p = {'e': e, 'n': n, 'nx': nx, 'she': sh_e, 'rke': rk_e}
        if PY:
            pv, est, miss = mm_sum(i, s, '출하액', PY)
            va, _, _ = mm_sum(i, s, '부가가치', PY)
            sh_v, rk_v = share_rank(proc_v[i], s)
            p.update({'pv': r1(pv), 'va': r1(va), 'pvE': est, 'pvx': miss, 'shv': sh_v, 'rkv': rk_v,
                      'pvS': [r1(mm_sum(i, s, '출하액', y)[0]) for y in MM_Y]})
        o['proc'][i] = p
    for i in CID + ['etc']:
        ser = [r1(EXP[s][i].get(y, 0)) for y in EY]
        sh, rk = share_rank(exp_v[i], s)
        o['exp'][i] = {'s': ser, 'sh': sh, 'rk': rk}
    if GY:
        o['agr'].update({'grdpA': GRDP[s].get(('A00', GY)), 'grdpF': GRDP[s].get(('C01', GY)), 'grdp': GRDP[s].get(('Z10', GY)), 'gy': GY})
    # 수출 상위 품목(HS 4단위)
    if EXP_SRC == 'hs4':
        lst = []
        for h, d in HS4[s].items():
            v1 = d.get(ey1, 0)
            if v1 <= 0 and not d.get(EY[0]):
                continue
            lst.append([h, hs_chain(h)] + [r1(d.get(y, 0)) for y in EY])
        lst.sort(key=lambda x: -(x[-1] or 0))
        o['hs4'] = lst[:60]
    if s in HS6:
        ys6 = sorted({y for h in HS6[s] for y in HS6[s][h]})
        lst = [[h, hs_chain(h[:4])] + [r1(HS6[s][h].get(y)) for y in ys6] for h in HS6[s]]
        lst.sort(key=lambda x: -(x[-1] or 0))
        o['hs6'] = {'y': ys6, 'l': lst[:80]}
    out_sido[s] = o

# ───────── 시군구 ─────────
SG = defaultdict(dict)
for k, d in (('cattle', cattle), ('dairycow', dairy), ('rice', rice), ('farm', farm)):
    for s, (y, v) in (d or {}).items():
        if len(s) == 5 or s == '29':
            SG[s][k] = r1(v)
for s, v in (sea_sgg if sea_rows else {}).items():
    SG[s]['seaproc'] = r1(v)
mm_sgg_y = None
for r in rows('DT_1FS1101_Y'):
    if r['C2'] not in ('C10', 'C11') or r['ITM_ID'] not in ('T02', 'T04', 'T06'):
        continue
    s = sid(r['C1'], r['C1_NM'])
    if not s or len(s) != 5:
        if r['C1'] == '29':
            s = '29'
        else:
            continue
    v = num(r['DT'])
    if v is None:
        continue
    mm_sgg_y = max(mm_sgg_y or r['PRD_DE'], r['PRD_DE'])
    SG[s].setdefault('_mm', {})[(r['C2'], r['ITM_ID'], r['PRD_DE'])] = v
for s, d in SG.items():
    mm = d.pop('_mm', None)
    if mm:
        for c2, key in (('C10', 'f'), ('C11', 'b')):
            for it, k2 in (('T02', 'e'), ('T04', 's'), ('T06', 'a')):
                v = mm.get((c2, it, mm_sgg_y))
                if v is not None:
                    d[key + k2] = r1(v)
# 국민연금 식품 제조업(법인) 가입자
NPS = json.load(open(ROOT / 'data/theme/nps/food-all.json', encoding='utf-8'))
for s, (n, e) in NPS['sgg'].items():
    SG[s]['nps'] = e

RAWN = {k: [v[0], v[1], v[2]] for k, v in RAW_M.items()}
if SEA:
    RAWN['seaproc'] = ['수산가공품 생산액', '백만원', 'sea']
meta = {
    'sido': SIDO, 'ey': EY, 'py': MM_Y, 'expSrc': EXP_SRC, 'gy': GY, 'sggY': mm_sgg_y, 'npsYm': NPS.get('ym'),
    'raw': RAWN,
    'rawY': {k: max(y for (y, _) in v[3].values()) for k, v in RAW_M.items()},
    'seaY': (max(y for (y, _) in SEA.values()) if SEA else None),
    'hs4n': {h: HS4_SHORT.get(h) or HS4N.get(h, '') for s in out_sido for h in [x[0] for x in out_sido[s].get('hs4', [])]},
    'hs6n': {h: HS6N.get(h, '') for s in out_sido if out_sido[s].get('hs6') for h in [x[0] for x in out_sido[s]['hs6']['l']]},
}
chains = [{k: c[k] for k in ('id', 'name', 'raw', 'desc', 'ksic')} for c in CHAINS] + [dict(ETC, ksic=[], raw='', desc='화훼·담배·기타 동식물성 산물 등 가공 사슬 밖 수출')]
D = {'meta': meta, 'chains': chains, 'sido': out_sido, 'sgg': SG}
p = ROOT / 'data/theme/foodchain.json'
json.dump(D, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('foodchain.json', round(p.stat().st_size / 1024), 'KB · 수출', EXP_SRC, EY, '· 가공', MM_Y, '· 원물', list(RAW_M), '· 시군구', len(SG))
