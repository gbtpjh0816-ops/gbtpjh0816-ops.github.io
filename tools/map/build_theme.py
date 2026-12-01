"""부동산 지도 주제 층(동네의 체력·산업과 일자리)에 쓰는 시군구 값 묶기 → data/region/theme_map.json

입력(모두 이 저장소에 이미 있는 자료):
  data/region/index.json          사이트 지역 목록(시군구는 일반구를 시로 묶은 228곳)
  data/pop/pop.json               인구·지역소멸(tools/pop/build.py): 지방소멸위험지수·인구 5년 증감·빈집 비율·생활인구
  data/region/r/<지역>.json        등록공장 수(팩토리온), 국민연금 가입 사업장(가입자·이달 신규·상실)
  data/rtms/sgg_codes.json         국토교통부 법정동 코드(지도는 법정 시군구 코드로 그린다)
  data/rtms/sgg_centroids.json     법정 시군구 대표점(행정동 대표점 평균)
실행: python3 tools/map/build_theme.py   (월간·국민연금 갱신 때 scripts/build_regions.py 다음에 돈다)
사이트 시군구 → 법정 시군구: 같은 시도 안에서 이름으로 맞춘다. 구가 있는 시는 시 코드(구들의 대표점 평균),
인천·광주처럼 코드가 바뀐 곳은 옛 코드의 '지금 코드' 대표점 평균에 둔다(통계는 옛 경계 기준).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
J = lambda p: json.load(open(ROOT / p, encoding='utf-8'))
IDX = J('data/region/index.json')
POP = J('data/pop/pop.json')
CODES = J('data/rtms/sgg_codes.json')
CEN = J('data/rtms/sgg_centroids.json')['sgg']
SG, OLD = CODES['sgg'], CODES.get('old', {})
# 사이트 시도 코드 → 법정 시도 코드(2026년 7월 광주·전남은 전남광주통합특별시 12로)
BJD = {'11': '11', '21': '26', '22': '27', '23': '28', '24': '12', '25': '30', '26': '31', '29': '36', '31': '41', '32': '51',
       '33': '43', '34': '44', '35': '52', '36': '12', '37': '47', '38': '48', '39': '50'}
OLD_SIDO = {'23': '인천광역시', '24': '광주광역시'}
BY = {r['id']: r for r in IDX['regions']}


def z(s):
    return str(s or '').replace(' ', '')


FALLBACK = {'28260': [37.5456, 126.676]}  # 인천 옛 서구: 새 서해구·검단구 대표점이 아직 없어 옛 서구청 자리


def pos(code):
    if code in CEN:
        return CEN[code]
    if code in FALLBACK:
        return FALLBACK[code]
    kids = SG.get(code, {}).get('kids') or OLD.get(code, {}).get('to') or []
    pts = [CEN[k] for k in kids if k in CEN]
    if not pts:
        return None
    return [round(sum(p[0] for p in pts) / len(pts), 5), round(sum(p[1] for p in pts) / len(pts), 5)]


def bjd_of(r):
    sd = BJD.get(r['parent'])
    if not sd:
        return None
    nm = z(r['name'])
    if r['parent'] in OLD_SIDO:  # 옛 코드(인천 옛 구·광주 구)
        full = OLD_SIDO[r['parent']] + nm
        for c, o in OLD.items():
            if z(o['name']).startswith(full) and o.get('to'):
                return c
    hits = [c for c, o in SG.items() if o['sido'] == sd and z(o['name']) == nm]
    if not hits and r['parent'] == '22' and nm == '군위군':
        hits = ['27720']
    if not hits:
        return None
    # 구가 있는 시: 시 코드(kids 있음)를 쓴다
    hits.sort(key=lambda c: (0 if SG[c].get('kids') else 1, c))
    return hits[0]


def r1(v, d=1):
    return None if v is None else round(v, d)


P = POP['r']
items, miss = [], []
for r in IDX['regions']:
    if r.get('level') != 2 or r.get('group') is True:
        continue
    code = bjd_of(r)
    p = pos(code) if code else None
    if not code or not p:
        miss.append(r['id'] + ' ' + r['name'])
        continue
    o = P.get(r['id'], {})
    f = {}
    rp = ROOT / 'data/region/r' / (r['id'] + '.json')
    if rp.exists():
        R = json.load(open(rp, encoding='utf-8'))
        if R.get('factory'):
            f['fac'] = R['factory'].get('n')
        nps = R.get('nps') or []
        if nps:
            f['emp'] = sum(x.get('emp', 0) for x in nps)
            f['net'] = sum(x.get('new', 0) - x.get('lost', 0) for x in nps)
    sd = BY.get(r['parent'], {})
    sdc = (OLD.get(code, {}).get('to') or [code])[0][:2]  # 지금 법정 시도 코드(지도에서 조회한 시도만 보일 때 씀)
    kids = SG.get(code, {}).get('kids') or []
    to = OLD.get(code, {}).get('to') or []
    lc = to[0] if to else code[:4] if kids else code   # 부동산 지도 조회 코드(구가 있는 시는 앞 4자리, 바뀐 코드는 지금 코드)
    rc = to[0] if to else kids[0] if kids else code   # 실거래 화면 시군구 코드(구가 있는 시는 첫 구)
    row = {'id': r['id'], 'c': code, 'sd': sdc, 'lc': lc, 'rc': rc, 'nm': (sd.get('short') or '') + ' ' + r['name'], 'p': p,
           'idx': r1(o.get('idx'), 3), 'gr': o.get('grade'), 'g5': r1(o.get('g5')), 'vac': r1(o.get('vacant')),
           'live': o.get('live'), 'pop': (o.get('pop') or [None])[-1], 'des': o.get('des')}
    row.update(f)
    items.append({k: v for k, v in row.items() if v is not None})
# 세종(시도이자 시군구 하나)
s = P.get('29', {})
if '36110' in CEN:
    items.append({k: v for k, v in {'id': '29', 'c': '36110', 'sd': '36', 'lc': '36110', 'rc': '36110', 'nm': '세종특별자치시', 'p': CEN['36110'], 'idx': r1(s.get('idx'), 3), 'gr': s.get('grade'),
                                    'g5': r1(s.get('g5')), 'vac': r1(s.get('vacant')), 'pop': (s.get('pop') or [None])[-1]}.items() if v is not None})
nps_ym = IDX.get('nps', {}).get('ym')
out = {
    'built': POP['meta'].get('built'),
    'periods': {'idx': '2025년 12월', 'g5': '2020→2025년', 'vac': POP['meta'].get('periods', {}).get('vacant'),
                'live': POP['meta'].get('periods', {}).get('live'), 'fac': '2024년 12월 31일', 'nps': nps_ym},
    'src': {'pop': POP['meta']['src'].get('pop'), 'vac': POP['meta']['src'].get('kosis_idx'), 'live': POP['meta']['src'].get('live'),
            'fac': '한국산업단지공단 「전국등록공장현황」(팩토리온)', 'nps': '국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털)'},
    'items': items}
dst = ROOT / 'data/region/theme_map.json'
json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('theme_map', len(items), '곳', '· 못 맞춘 곳', len(miss), miss[:10])
