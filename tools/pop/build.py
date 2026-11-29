"""인구·지역소멸 화면 자료 만들기 → data/pop/

실행: python3 tools/pop/build.py
입력(국가통계포털 원자료를 GitHub 작업으로 받아 둔 것, data/raw/place/kosis_*.csv.gz)
- DT_1B040A3 행정구역(시군구)별·성별 주민등록인구(연말, 2010~2025)          ← 행정안전부 행정구역 코드
- DT_1B04006 행정구역(시군구)별·1세별 주민등록인구(2025년 12월)              ← 지방소멸위험지수·인구 피라미드
- DT_1B26001_A01 시군구별 이동자수(2016~2025)                                 ← 행정안전부 행정구역 코드
- DT_1B81A23 시군구 출생아수·합계출산율, DT_1IN2030 노령화지수·중위연령, DT_1YL* 지표, DT_1BPB002E 추계인구,
  DT_1YL12001E 인구감소지역 생활인구, DT_1ES3A01S 지역별고용조사(시군)       ← 통계청 시군구 코드(사이트 지역 코드와 같음)
- data/region/designations.json  인구감소지역·산업위기·고용위기 지정(공식 발표 근거)
- data/raw/place/nps_closed·nps_decline.csv.gz  국민연금 탈퇴·가입자 감소 법인(2026년 10월)
"""
import csv, gzip, json, re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'data/raw/place'
OUT = ROOT / 'data/pop'
OUT.mkdir(parents=True, exist_ok=True)
IDX = json.load(open(ROOT / 'data/region/index.json', encoding='utf-8'))
BY = {r['id']: r for r in IDX['regions']}
SGG = [r for r in IDX['regions'] if r['level'] == 2]
SIDO = [r['id'] for r in IDX['regions'] if r['level'] == 1 and r.get('group') is not True]
IDS = [r['id'] for r in SGG] + (['29'] if '29' not in [r['id'] for r in SGG] else [])  # 세종은 시도이자 시군구


def rows(t):
    return list(csv.DictReader(gzip.open(RAW / ('kosis_%s.csv.gz' % t), 'rt', encoding='utf-8')))


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def z(s):
    return re.sub(r'\s+', '', s or '')


# ── 행정안전부 행정구역 코드 → 사이트(통계청) 코드 ──
MOIS_SIDO = {'11': '11', '26': '21', '27': '22', '28': '23', '29': '24', '30': '25', '31': '26', '36': '29', '41': '31', '42': '32', '51': '32',
             '43': '33', '44': '34', '45': '35', '52': '35', '46': '36', '47': '37', '48': '38', '50': '39'}
NAME_IN = defaultdict(dict)
for r in SGG:
    NAME_IN[r['parent']][z(r['name'])] = r['id']
OLD_NAME = {('23', '남구'): '미추홀구'}  # 2018년 인천 남구 → 미추홀구


def mois_id(code, name):
    if len(code) == 2:
        return MOIS_SIDO.get(code) if code != '00' else '00'
    sd = MOIS_SIDO.get(code[:2])
    if not sd:
        return None
    if sd == '29':
        return '29'
    name = re.sub(r'\(.*?\)', '', name or '')  # '창원시(통합)' → '창원시'
    nm = OLD_NAME.get((sd, z(name)), z(name))
    if code[:2] == '47' and nm == '군위군':  # 2023년 7월 대구 편입 전 경북 군위군
        return '22520'
    if int(code[:2]) >= 41 and code[4] != '0' and z(name).endswith('구'):
        # 도의 통합시 안 일반구(수원시 장안구 등)는 빼고 시 합계를 쓴다(특별·광역시의 자치구는 그대로)
        return None
    return NAME_IN[sd].get(nm)


def by_year(table, item, idf, kind='sum'):
    """{지역: {연도: 값}}  같은 지역에 여러 행(통합시 등)이 겹치면 지역 합계 행을 우선한다"""
    out = defaultdict(dict)
    for r in rows(table):
        if r['ITM_ID'] != item:
            continue
        rid = idf(r)
        v = num(r['DT'])
        if rid and v is not None:
            out[rid][r['PRD_DE']] = v
    return out


# 1) 주민등록인구(연말) 2010~2025
popY = by_year('DT_1B040A3_Y', 'T20', lambda r: mois_id(r['C1'], r['C1_NM']))
YEARS = sorted({y for v in popY.values() for y in v})
# 2) 이동(순이동·총전입·총전출) 2016~2025
mig = {k: by_year('DT_1B26001_A01_Y', k, lambda r: mois_id(r['C1'], r['C1_NM'])) for k in ('T10', 'T20', 'T25')}
# 3) 통계청 코드 표
def sid(r, col='C1'):
    c, nm = r[col], re.sub(r'\(.*?\)', '', r.get(col + '_NM') or '')
    if c == '00':
        return '00'
    if len(c) == 2:
        return c if c in BY else None
    if len(c) == 5:
        if c in BY and z(BY[c]['name']) == z(nm):
            return c
        return NAME_IN.get(c[:2], {}).get(z(nm))  # 군 코드가 x310대 등으로 다른 표
    return None
birth = by_year('DT_1B81A23_Y', 'T1', sid)
tfr = by_year('DT_1B81A23_Y', 'T2', sid)
aging = {k: by_year('DT_1IN2030_Y', k, lambda r: sid(r, 'C2') if r['C1'] == '01' else None) for k in ('T4', 'T5')}
old = by_year('DT_1YL20631_Y', 'T10', sid)
vac = by_year('DT_1YL202005_Y', 'T10', sid)
oldh = by_year('DT_1YL202004_Y', 'T10', sid)
fin = by_year('DT_1YL20921_Y', 'T20', sid)
doc = by_year('DT_1YL20981_Y', 'T10', sid)
mfg = by_year('DT_1YL5802_Y', 'T10', sid)
emp_reg = by_year('DT_1YL15014_Y', 'T001', sid)
youth = defaultdict(dict)
for r in rows('DT_1YL20642_Y'):
    if r['C2'] == '11':
        i = sid(r); v = num(r['DT'])
        if i and v is not None:
            youth[i][r['PRD_DE']] = v
# 지역별고용조사(시군 4자리 코드 → 끝에 0)
emp = defaultdict(dict)
for r in rows('DT_1ES3A01S_H'):
    if r['ITM_ID'] != 'T7':
        continue
    # 지역별고용조사 시군 코드는 별도 체계라 이름으로 맞춘다('서울 종로구', '대구 군위군' 등)
    c, nm = r['C1'], r['C1_NM']
    sdn = {x['short']: x['id'] for x in IDX['regions'] if x['level'] == 1 and x.get('short')}
    parts = nm.split()
    sd = sdn.get(parts[0]) if len(parts) > 1 else c[:2]
    i = NAME_IN.get(sd, {}).get(z(parts[-1])) if sd else None
    v = num(r['DT'])
    if i and v is not None:
        emp[i][r['PRD_DE']] = v
# 생활인구(인구감소지역, 분기 평균의 월별 값) — 가장 최근 분기 3개월 평균
live = defaultdict(dict)
for r in rows('DT_1YL12001E_Q'):
    if r['ITM_ID'] == 'T001' and r['C1'] in BY:
        v = num(r['DT'])
        if v is not None:
            live[r['C1']][r['PRD_DE']] = v
# 추계인구(장래인구추계, 성·연령별 합) 2022~2042
proj = defaultdict(lambda: defaultdict(float))
for r in rows('DT_1BPB002E_Y'):
    if r['C2'] != '0':
        continue
    i = sid(r); v = num(r['DT'])
    if i and v is not None and r['ITM_NM'].replace(' ', '')[:1].isdigit():
        proj[i][r['PRD_DE']] += v

# 4) 1세별 인구(2025년 12월): 소멸위험지수 = 20~39세 여성 ÷ 65세 이상 인구, 5세 단위 피라미드
age = defaultdict(lambda: {'f2039': 0.0, 'p65': 0.0, 'm': [0.0] * 21, 'f': [0.0] * 21, 'tot': 0.0})
for r in rows('DT_1B04006_M_202512'):
    rid = mois_id(r['C1'], r['C1_NM'])
    if not rid or r['C2'] == '000':
        if rid and r['C2'] == '000' and r['ITM_ID'] == 'T2':
            age[rid]['tot'] = num(r['DT']) or 0
        continue
    m = re.match(r'(\d+)', r['C2_NM'])
    if not m:
        continue
    a = int(m.group(1)); v = num(r['DT']) or 0
    g = min(a // 5, 20)
    if r['ITM_ID'] == 'T3':
        age[rid]['m'][g] += v
    elif r['ITM_ID'] == 'T4':
        age[rid]['f'][g] += v
        if 20 <= a <= 39:
            age[rid]['f2039'] += v
    elif r['ITM_ID'] == 'T2' and a >= 65:
        age[rid]['p65'] += v


def grade(x):  # 한국고용정보원 지방소멸위험지수 5단계
    if x is None:
        return None
    return 1 if x < 0.2 else 2 if x < 0.5 else 3 if x < 1.0 else 4 if x < 1.5 else 5


DES = json.load(open(ROOT / 'data/region/designations.json', encoding='utf-8'))
pop_kind = {d['id']: d for d in DES['pop']['list']}
crisis = defaultdict(list)
for k in ('ind', 'emp'):
    for d in DES[k]['list']:
        crisis[d['id']].append([k, d['label']])


def last(d, n=1):
    ks = sorted(d)
    return (ks[-1], d[ks[-1]]) if ks else (None, None)


def growth(d, a, b):
    if d.get(a) and d.get(b):
        return (d[b] / d[a] - 1) * 100
    return None


R = {}
for rid in ['00'] + SIDO + [r['id'] for r in SGG]:
    p = popY.get(rid, {})
    a = age.get(rid)
    idx = a['f2039'] / a['p65'] if a and a['p65'] else None
    ly = YEARS[-1]
    yb, bv = last(birth.get(rid, {})); yt, tv = last(tfr.get(rid, {}))
    o = {
        'pop': [p.get(y) for y in YEARS],
        'g5': growth(p, str(int(ly) - 5), ly), 'g10': growth(p, str(int(ly) - 10), ly),
        'idx': idx, 'grade': grade(idx), 'f2039': a['f2039'] if a else None, 'p65': a['p65'] if a else None,
        'net5': sum(v for y, v in mig['T25'].get(rid, {}).items() if int(y) > int(ly) - 5) if mig['T25'].get(rid) else None,
        'netY': [mig['T25'].get(rid, {}).get(str(y)) for y in range(int(ly) - 9, int(ly) + 1)],
        'youth': last(youth.get(rid, {}))[1], 'birth': bv, 'birthY': yb, 'tfr': tv,
        'birthS': [birth.get(rid, {}).get(str(y)) for y in range(int(ly) - 9, int(ly) + 1)],
        'old': (a['p65'] / a['tot'] * 100) if a and a.get('tot') else last(old.get(rid, {}))[1], 'agingIdx': last(aging['T4'].get(rid, {}))[1], 'median': last(aging['T5'].get(rid, {}))[1],
        'vacant': last(vac.get(rid, {}))[1], 'oldHouse': last(oldh.get(rid, {}))[1], 'fin': last(fin.get(rid, {}))[1], 'doctor': last(doc.get(rid, {}))[1],
        'mfg': [mfg.get(rid, {}).get(str(y)) for y in range(2020, 2025)], 'jobs': [emp_reg.get(rid, {}).get(str(y)) for y in range(2020, 2025)],
        'empRate': last(emp.get(rid, {}))[1],
        'live': last(live.get(rid, {}))[1],
        'proj': {y: round(v) for y, v in sorted(proj.get(rid, {}).items())} if rid in proj else None,
    }
    m0, m1 = o['mfg'][0], o['mfg'][-1]
    o['mfgG'] = (m1 / m0 - 1) * 100 if m0 and m1 else None
    j0, j1 = o['jobs'][0], o['jobs'][-1]
    o['jobsG'] = (j1 / j0 - 1) * 100 if j0 and j1 else None
    if rid in pop_kind:
        o['des'] = pop_kind[rid]['kind'] + ('+' if pop_kind[rid].get('plus') else '')
    if crisis.get(rid):
        o['crisis'] = crisis[rid]
    R[rid] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in o.items()}

pyr = {rid: {'m': [round(x) for x in a['m']], 'f': [round(x) for x in a['f']]} for rid, a in age.items() if rid in R}

meta = {
    'built': __import__('datetime').date.today().isoformat(), 'years': YEARS,
    'netYears': list(range(int(YEARS[-1]) - 9, int(YEARS[-1]) + 1)),
    'periods': {'birth': max((k for v in birth.values() for k in v), default=None), 'youth': max((k for v in youth.values() for k in v), default=None),
                'old': max((k for v in old.values() for k in v), default=None), 'vacant': max((k for v in vac.values() for k in v), default=None),
                'fin': max((k for v in fin.values() for k in v), default=None), 'doctor': max((k for v in doc.values() for k in v), default=None),
                'emp': max((k for v in emp.values() for k in v), default=None), 'live': max((k for v in live.values() for k in v), default=None),
                'aging': max((k for v in aging['T4'].values() for k in v), default=None), 'age': '202512'},
    'src': {
        'pop': '행정안전부 「주민등록인구현황」(국가통계포털 DT_1B040A3·DT_1B04006)',
        'mig': '국가데이터처 「국내인구이동통계」(DT_1B26001_A01)', 'birth': '국가데이터처 「인구동향조사」 시군구 출생아수·합계출산율(DT_1B81A23)',
        'kosis_idx': '국가데이터처 「지역통계 지표」(DT_1YL 계열, 국가통계포털)', 'aging': '국가데이터처 「인구총조사」 주요 인구지표(DT_1IN2030)',
        'emp': '국가데이터처 「지역별고용조사」 시군구 경제활동인구 총괄(DT_1ES3A01S)', 'live': '국가데이터처·행정안전부 「인구감소지역 생활인구」(DT_1YL12001E)',
        'proj': '국가데이터처 「장래인구추계(시군구)」(DT_1BPB002E)'},
}
json.dump({'meta': meta, 'r': R}, open(OUT / 'pop.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(pyr, open(OUT / 'pyramid.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# 5) 국민연금 탈퇴·가입자 감소 법인(사업장명·업종·도로명/지번 앞부분만 공개된 자료) → 시군구별 파일
FD = OUT / 'firms'
FD.mkdir(exist_ok=True)
for f in FD.glob('*.json'):
    f.unlink()
NAME_ADDR = {}
for r in SGG:
    NAME_ADDR[(z(BY[r['parent']]['name']), z(r['name']))] = r['id']
SIDO_FULL = {z(BY[s]['name']): s for s in SIDO}
ALIAS = {'강원도': '강원특별자치도', '전라북도': '전북특별자치도', '전남광주통합특별시': None}


def addr_id(addr):
    parts = (addr or '').split()
    if len(parts) < 2:
        return None
    sd = parts[0]
    if sd == '세종특별자치시':
        return '29'
    if sd == '전남광주통합특별시':  # 2026년 7월 통합: 옛 광주 5개 구와 전남 시군으로 나눈다
        g = parts[1]
        if g in ('동구', '서구', '남구', '북구', '광산구'):
            return NAME_ADDR.get((z('광주광역시'), z(g)))
        return NAME_ADDR.get((z('전라남도'), z(g)))
    sd = ALIAS.get(sd, sd)
    key = (z(sd), z(parts[1]))
    if key in NAME_ADDR:
        return NAME_ADDR[key]
    if len(parts) > 2 and (z(sd), z(parts[1] + parts[2])) in NAME_ADDR:
        return NAME_ADDR[(z(sd), z(parts[1] + parts[2]))]
    return None


KS = json.load(open(ROOT / 'data/region/ksic.json', encoding='utf-8'))
MFG = {z(v) for k, v in KS.items() if k.startswith('C')}
with gzip.open(ROOT / 'data/raw/est_hist_2006_2020.csv.gz', 'rt', encoding='utf-8-sig') as f:
    for r0 in csv.DictReader(f):
        if r0['분류2_코드'].startswith('C'):
            MFG.add(z(r0['분류2_명칭']))


def is_mfg(name):  # 제조업(한국표준산업분류 C) 업종만 '공장'으로 본다
    q = z(name)
    return q in MFG or q.endswith('제조업')


firms = defaultdict(lambda: {'closed': [], 'decline': [], 'all': [0, 0]})
miss = 0
INCHEON_NEW = {'제물포구': '23020', '영종구': '23010', '서해구': '23080', '검단구': '23080'}
for kind, fn in (('closed', 'nps_closed'), ('decline', 'nps_decline')):
    for r in csv.DictReader(gzip.open(RAW / (fn + '.csv.gz'), 'rt', encoding='utf-8')):
        a = r['지번주소'] or r['도로명주소']
        rid = addr_id(a)
        if not rid and a.startswith('인천광역시'):
            rid = INCHEON_NEW.get((a.split() + ['', ''])[1])
        if not rid:
            miss += 1
            continue
        firms[rid]['all'][0 if kind == 'closed' else 1] += 1
        if not is_mfg(r['업종']) or '/' in r['사업장명']:  # '회사/상용/○○공사'처럼 공사 현장 단위로 신고한 사업장은 뺀다
            continue
        rec = [r['사업장명'], r['업종'], r['지번주소'], r['도로명주소']]
        if kind == 'closed':
            rec += [r['탈퇴일자']]
        else:
            rec += [int(r['가입자수'] or 0), int(r['신규취득자수'] or 0), int(r['상실가입자수'] or 0)]
        firms[rid][kind].append(rec)
cnt = {}
for rid, d in firms.items():
    d['closed'].sort(key=lambda x: x[4], reverse=True)
    d['decline'].sort(key=lambda x: (x[5] - x[6], -x[4]))
    cnt[rid] = [len(d['closed']), len(d['decline'])] + d['all']
    d = {'closed': d['closed'][:300], 'decline': d['decline'][:300], 'n': cnt[rid]}  # 제조업 법인, 최근·감소 폭이 큰 순으로 300곳까지
    json.dump(d, open(FD / (rid + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump({'ym': '2026-10', 'n': cnt}, open(OUT / 'firms-index.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

print('regions', len(R), 'years', YEARS[0], '~', YEARS[-1], 'age regions', len(age), 'firms regions', len(firms), 'firm rows unmatched', miss)
for rid in ('00', '37', '37010', '37050', '37570', '22520', '23020', '29'):
    o = R.get(rid, {}); print(rid, BY.get(rid, {}).get('name'), o.get('pop', [None])[-1], o.get('g5'), o.get('idx'), o.get('grade'), o.get('tfr'), o.get('des'), o.get('crisis'), o.get('empRate'), o.get('mfgG'))
missing = [r['id'] for r in SGG if R[r['id']]['pop'][-1] is None or R[r['id']]['idx'] is None]
print('missing pop/idx', missing)
