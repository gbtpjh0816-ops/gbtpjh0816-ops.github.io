"""스마트 분석 보고서의 수출·생산성·지역 분포 값을 원자료 CSV에서 따로 다시 계산해 대조한다(runs.jsonl은 sim.js가 만든 것).

- 수출(o.trade): 관세청 시도별 HS 2단위 원자료로 그 지역(권역은 소속 시도 합)·전국의 수출 합계와 상위 3개 품목
- 생산성(o.mmc): 광업·제조업조사 원자료로 그 지역·전국의 종사자·출하액·부가가치
- 지역 분포(o.dist): 시도 안 시군구(사업체노동실태·경북 사업체조사·광업제조업조사) 또는 권역 안 시도(전국사업체조사) 값의 합계·개수·상위 3곳
결과: tools/check/sim_out/verify2.json
"""
import csv, gzip, json, os, re
from collections import defaultdict, Counter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
RAW = os.path.join(ROOT, 'data', 'raw')
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sim_out') + '/'
IDX = json.load(open(os.path.join(ROOT, 'data', 'region', 'index.json'), encoding='utf-8'))
BY = {r['id']: r for r in IDX['regions']}


def map_sgg(code, name):
    """시군구 코드·이름 → 사이트 코드(군 코드가 x310대인 옛 표, 경북 군위군의 대구 편입)"""
    if code == '00' or (len(code) == 2 and code in BY):
        return code
    if len(code) != 5:
        return None
    nm = re.sub(r'\s', '', name or '')
    if nm == '군위군':
        return '22520'
    if code in BY and re.sub(r'\s', '', BY[code]['name']) == nm:
        return code
    return next((x['id'] for x in IDX['regions'] if x.get('parent') == code[:2] and re.sub(r'\s', '', x['name']) == nm), None)


def rd(n):
    return csv.DictReader(gzip.open(os.path.join(RAW, n), 'rt', encoding='utf-8'))


def num(x):
    x = (x or '').strip().replace(',', '')
    try:
        return float(x)
    except ValueError:
        return None


def z(s):
    return re.sub(r'\s', '', s or '')


SIDO = [r['id'] for r in IDX['regions'] if r['level'] == 1 and r.get('group') is not True]
# 수출
TR = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))  # [sid][year][hs] = exp
for r in rd('customs_sido_hs2.csv.gz'):
    v = num(r['수출(천달러)'])
    if v is not None:
        TR[r['시도코드']][int(r['연도'])][r['HS2']] += v


def trade_of(rid, y):
    ids = SIDO if rid == '00' else BY[rid].get('members') if BY[rid].get('group') is True else [rid]
    t = Counter()
    for s in ids:
        for h, v in TR[s][y].items():
            t[h] += v
    return t


# 광업·제조업조사
MM = defaultdict(lambda: defaultdict(dict))
for r in rd('mmc_hist_2007_2020.csv.gz'):
    if r['표'] == 'DT_1FS1101_R' and '2016' <= r['연도'] <= '2019':
        rid = map_sgg(r['분류1_코드'], r['분류1_명칭'])
        if rid:
            MM[(rid, r['분류2_코드'])][r['항목']][int(r['연도'])] = num(r['값'])
for r in rd('mmc_sigungu_2020_2024.csv.gz'):
    rid = map_sgg(r['지역코드'], r['지역'])
    if rid:
        MM[(rid, r['산업코드'])][r['항목']][int(r['연도'])] = num(r['값'])


def mm(rid, code, it, y):
    if BY.get(rid, {}).get('group') is True:
        vs = [MM.get((m, code), {}).get(it, {}).get(y) for m in BY[rid]['members']]
        return None if any(v is None for v in vs) else sum(vs)
    return MM.get((rid, code), {}).get(it, {}).get(y)


# 분포용: 시도 안 시군구 값
DIST = {'moel': defaultdict(lambda: defaultdict(dict)), 'gbs': defaultdict(lambda: defaultdict(dict)), 'mmc': defaultdict(lambda: defaultdict(dict)), 'est': defaultdict(lambda: defaultdict(dict))}
sido_by_name = {z(x['name']): x['id'] for x in IDX['regions'] if x['level'] == 1 and x.get('group') is not True}
alias = {'강원도': '32', '전라북도': '35', '제주도': '39'}
rows_m = list(rd('moel_sigungu_2017_2024.csv.gz'))
code_name = {(r['연도'], r['지역코드']): r['지역'] for r in rows_m}
for r in rows_m:
    if r['항목'] == '사업체수' or not r['상위지역코드']:
        continue
    pn = z(code_name.get((r['연도'], r['상위지역코드']), ''))
    sd = sido_by_name.get(pn) or alias.get(pn)
    if not sd:
        continue
    nm = z(r['지역'])
    rid = '22520' if (sd == '37' and nm == '군위군') else next((x['id'] for x in IDX['regions'] if x.get('parent') == sd and z(x['name']) == nm), None)
    if rid:
        DIST['moel'][(BY[rid]['parent'], re.sub(r'^.*INDUSTRY_1\dS', '', r['산업코드']))][rid][int(r['연도'])] = num(r['값'])
for r in rd('gyeongbuk_sigun_sobunryu.csv.gz'):
    m = re.search(r'A(37\d{3})$', r['지역코드'])
    gid = map_sgg(m.group(1), r['지역']) if m else None
    if gid and gid.startswith('37') and r['항목'] == '종사자수':
        ic = r['산업코드']
        ic = ic[0] + ic[3:] if len(ic) == 6 else ic
        DIST['gbs'][('37', ic)][gid][int(r['연도'])] = num(r['값'])
for (rid, code), d in MM.items():
    if len(rid) == 5 and rid in BY and '종사자수' in d:
        DIST['mmc'][(BY[rid]['parent'], code)][rid] = d['종사자수']
for r in rd('establishments_sido_2020_2024.csv.gz'):
    if r['항목코드'] == 'T2' and r['시도코드'] in SIDO:
        DIST['est'][('00', r['산업코드'])][r['시도코드']][int(r['연도'])] = num(r['값'])

res = {'checked': Counter(), 'bad': Counter(), 'ex': defaultdict(list)}


def bad(k, run, msg):
    res['bad'][k] += 1
    if len(res['ex'][k]) < 15:
        res['ex'][k].append([run['id'], run['code'], run['yq'], msg])


def close(a, b, tol=0.5):
    if a is None or b is None:
        return a is None and b is None
    return abs(a - b) <= max(tol, abs(a) * 1e-9)


for line in open(D + 'runs.jsonl'):
    run = json.loads(line)
    o = run.get('o') or {}
    rid = run['id']
    t = o.get('trade')
    if t:
        res['checked']['trade'] += 1
        a, b, n1, n0 = trade_of(rid, t['Y']), trade_of(rid, t['Ys']), trade_of('00', t['Y']), trade_of('00', t['Ys'])
        for k, mine in (('x', sum(a.values())), ('xs', sum(b.values())), ('n', sum(n1.values())), ('ns', sum(n0.values()))):
            if not close(mine, t[k]):
                bad('trade_' + k, run, [mine, t[k]])
        top = [h for h, _ in sorted(a.items(), key=lambda x: -x[1])[:3]]
        if [round(v) for v in sorted(a.values(), reverse=True)[:3]] != [round(x[1]) for x in t['top']]:
            bad('trade_top', run, [top, t['top']])
    m = o.get('mmc')
    if m:
        res['checked']['mmc'] += 1
        for k, it, who in (('e', '종사자수', rid), ('ship', '출하액', rid), ('va', '부가가치', rid), ('nE', '종사자수', '00'), ('nShip', '출하액', '00'), ('nVa', '부가가치', '00')):
            mine = mm(who, m['node'], it, m['Y'])
            if mine is None and m.get(k) is None:
                continue
            if mine is None or m.get(k) is None or not close(mine, m[k]):
                if run['code'] != '@':
                    bad('mmc_' + k, run, [m['node'], m['Y'], mine, m.get(k)])
    dq = o.get('dist')
    if dq and run['code'] != '@':
        res['checked']['dist'] += 1
        par = '00' if BY[rid].get('group') is True else rid
        src = DIST[dq['ds']].get((par, dq['node']), {})
        if BY[rid].get('group') is True:
            src = {k: v for k, v in src.items() if k in BY[rid]['members']}
        vals = sorted([(k, d.get(dq['Y'])) for k, d in src.items() if d.get(dq['Y']) not in (None, 0)], key=lambda x: -x[1])
        if len(vals) != dq['n']:
            bad('dist_n', run, [dq['ds'], dq['node'], dq['Y'], len(vals), dq['n']])
        elif not close(sum(v for _, v in vals), dq['sum']):
            bad('dist_sum', run, [dq['ds'], dq['node'], dq['Y'], sum(v for _, v in vals), dq['sum']])
        elif [round(v) for _, v in vals[:3]] != [round(x[1]) for x in dq['top']]:
            bad('dist_top', run, [vals[:3], dq['top']])

out = {'checked': dict(res['checked']), 'bad': dict(res['bad']), 'ex': res['ex']}
json.dump(out, open(D + 'verify2.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('checked', dict(res['checked']))
print('bad', dict(res['bad']))
for k, v in res['ex'].items():
    print(' ', k, v[:3])
