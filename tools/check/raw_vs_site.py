"""원자료(data/raw/*.csv.gz) ↔ 사이트 지역 자료(data/region/r/*.json) 전수 대조.

사이트 빌드 코드와 따로, 원자료 CSV를 직접 읽어 지역·업종·연도별 값을 다시 모은 뒤 사이트 파일의 값과 칸마다 맞춰 본다.
- est   전국사업체조사(시도·전국) 사업체·종사자, 2020~2024
- mmc   광업·제조업조사(전국·시도·시군구) 사업체·종사자·출하액·부가가치, 2020~2024
- gbs   경상북도 사업체조사(경북·시군) 사업체·종사자, 2020~2023
- trade 관세청 시도별 품목별(HS 2단위) 수출·수입, 2020~2025
비공개(X)·빈칸은 사이트에서 null이어야 한다. 결과는 tools/check/sim_out/raw_vs_site.json
"""
import csv, gzip, json, os, re
from collections import defaultdict, Counter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
RAW = os.path.join(ROOT, 'data', 'raw')
REG = os.path.join(ROOT, 'data', 'region')
IDX = json.load(open(os.path.join(REG, 'index.json'), encoding='utf-8'))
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


def rd(name):
    return csv.DictReader(gzip.open(os.path.join(RAW, name), 'rt', encoding='utf-8'))


def num(x):
    x = (x or '').strip().replace(',', '')
    try:
        return float(x)
    except ValueError:
        return None


site = {}
for f in os.listdir(os.path.join(REG, 'r')):
    if f.endswith('.json'):
        site[f[:-5]] = json.load(open(os.path.join(REG, 'r', f), encoding='utf-8'))

res = {'checked': Counter(), 'mismatch': Counter(), 'null_mismatch': Counter(), 'missing_in_site': Counter(), 'examples': defaultdict(list)}


def cmp(ds, rid, code, k, yi, raw_v, site_v):
    res['checked'][ds] += 1
    if raw_v is None and site_v is None:
        return
    if (raw_v is None) != (site_v is None):
        res['null_mismatch'][ds] += 1
        if len(res['examples'][ds + '_null']) < 12:
            res['examples'][ds + '_null'].append([rid, code, k, yi, raw_v, site_v])
        return
    if abs(raw_v - site_v) > max(0.5, abs(raw_v) * 1e-9):
        res['mismatch'][ds] += 1
        if len(res['examples'][ds]) < 12:
            res['examples'][ds].append([rid, code, k, yi, raw_v, site_v])


def run(ds, raw, years_key, items):
    """raw[(rid, code)][item][year] = v → site[rid][ds][code][item_index][year_index]"""
    for (rid, code), d in raw.items():
        S = site.get(rid)
        if not S or ds not in S:
            res['missing_in_site'][ds + ':region'] += 1
            continue
        Y = S['years'][years_key]
        blk = S[ds].get(code)
        if blk is None:
            if any(v is not None for it in d.values() for v in it.values()):
                res['missing_in_site'][ds] += 1
                if len(res['examples'][ds + '_missing']) < 12:
                    res['examples'][ds + '_missing'].append([rid, code])
            continue
        for k, it in enumerate(items):
            for y, v in d.get(it, {}).items():
                if y in Y:
                    cmp(ds, rid, code, it, y, v, blk[k][Y.index(y)])


# ── 전국사업체조사(시도) ──
est = defaultdict(lambda: defaultdict(dict))
for r in rd('establishments_sido_2020_2024.csv.gz'):
    est[(r['시도코드'], r['산업코드'])][r['항목코드']][int(r['연도'])] = num(r['값'])
run('est', est, 'est', ['T1', 'T2'])

# ── 광업·제조업조사(2020~2024) ──
mmc = defaultdict(lambda: defaultdict(dict))
for r in rd('mmc_hist_2007_2020.csv.gz'):  # 2016~2019년(DT_1FS1101_R)
    if r['표'] != 'DT_1FS1101_R' or not ('2016' <= r['연도'] <= '2019'):
        continue
    rid = map_sgg(r['분류1_코드'], r['분류1_명칭'])
    if not rid:
        continue
    mmc[(rid, r['분류2_코드'])][r['항목']][int(r['연도'])] = num(r['값'])
for r in rd('mmc_sigungu_2020_2024.csv.gz'):
    rid = map_sgg(r['지역코드'], r['지역'])
    if not rid:
        continue
    mmc[(rid, r['산업코드'])][r['항목']][int(r['연도'])] = num(r['값'])
run('mmc', mmc, 'mmc', ['사업체수', '종사자수', '출하액', '부가가치'])

# ── 경상북도 사업체조사 ──
gbs = defaultdict(lambda: defaultdict(dict))
for r in rd('gyeongbuk_sigun_sobunryu.csv.gz'):
    m = re.search(r'A(37\d{3}|37)$', r['지역코드'])
    if not m:
        continue
    rid = m.group(1)
    if rid not in BY:
        nm = r['지역']
        rid = next((x['id'] for x in IDX['regions'] if x.get('parent') == '37' and x['name'] == nm), None)
        if not rid:
            res['missing_in_site']['gbs:name:' + nm] += 1
            continue
    ic = r['산업코드']
    if len(ic) == 6:
        ic = ic[0] + ic[3:]  # 'Q87871'(대·중·소분류를 이어 적음) → 'Q871'
    gbs[(rid, ic)][r['항목']][int(r['연도'])] = num(r['값'])
run('gbs', gbs, 'gbs', ['사업체수', '종사자수'])

# ── 고용노동부 사업체노동실태현황(2017~2024): 지역은 이름으로 맞춘다 ──
moel = defaultdict(lambda: defaultdict(dict))
sido_by_name = {re.sub(r'\s', '', x['name']): x['id'] for x in IDX['regions'] if x['level'] == 1 and x.get('group') is not True}
alias = {'강원도': '32', '전라북도': '35', '제주도': '39'}
rows_m = list(rd('moel_sigungu_2017_2024.csv.gz'))
code_name = {(r['연도'], r['지역코드']): r['지역'] for r in rows_m}
for r in rows_m:
    nm, par = re.sub(r'\s', '', r['지역']), r['상위지역코드']
    if not par:
        rid = sido_by_name.get(nm) or alias.get(nm)
        if nm in ('전국', '합계', '계'):
            rid = '00'
    else:
        pn = re.sub(r'\s', '', code_name.get((r['연도'], par), ''))
        sd = sido_by_name.get(pn) or alias.get(pn)
        if not sd:
            continue  # 통합시 안 일반구
        rid = '22520' if (sd == '37' and nm == '군위군') else next((x['id'] for x in IDX['regions'] if x.get('parent') == sd and re.sub(r'\s', '', x['name']) == nm), None)
        if sd == '29':
            rid = '29'
    if not rid:
        res['missing_in_site']['moel:name:' + r['지역']] += 1
        continue
    ic = re.sub(r'^.*INDUSTRY_1\dS', '', r['산업코드'])
    it = 'n' if r['항목'] == '사업체수' else 'e'
    moel[(rid, ic)][it][int(r['연도'])] = num(r['값'])
run('moel', moel, 'moel', ['n', 'e'])

# ── 관세청 HS 2단위 ──
for r in rd('customs_sido_hs2.csv.gz'):
    S = site.get(r['시도코드'])
    if not S or 'trade' not in S:
        res['missing_in_site']['trade:region'] += 1
        continue
    Y = S['years']['trade']
    blk = S['trade']['hs'].get(r['HS2'])
    y = int(r['연도'])
    if blk is None:
        res['missing_in_site']['trade'] += 1
        continue
    cmp('trade', r['시도코드'], r['HS2'], 'exp', y, num(r['수출(천달러)']), blk[0][Y.index(y)])
    cmp('trade', r['시도코드'], r['HS2'], 'imp', y, num(r['수입(천달러)']), blk[1][Y.index(y)])

# ── 20년 추이 옛 전국사업체조사(esh, 2006~2020, 제10차 분류 소급): 대·중분류, 사업체구분 '계' ──
LY = IDX['long_years']['esh']
for f in ('est_hist_2006_2020.csv.gz', 'est_hist_fill_2006_2020.csv.gz'):
    for r in rd(f):
        code, rid = r['분류2_코드'], r['분류1_코드']
        if len(code) > 3 or r['분류3_명칭'] != '계' or rid not in site or 'long' not in site[rid]:
            continue
        blk = site[rid]['long'].get('esh', {}).get(code)
        y = int(r['연도'])
        if blk is None or y not in LY:
            continue
        cmp('esh', rid, code, r['항목'], y, num(r['값']), blk[0 if r['항목'] == '사업체수' else 1][LY.index(y)])

out = {k: (dict(v) if isinstance(v, Counter) else v) for k, v in res.items()}
os.makedirs(os.path.join(ROOT, 'tools', 'check', 'sim_out'), exist_ok=True)
json.dump(out, open(os.path.join(ROOT, 'tools', 'check', 'sim_out', 'raw_vs_site.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for k in ('checked', 'mismatch', 'null_mismatch', 'missing_in_site'):
    print(k, dict(res[k]))
for k, v in res['examples'].items():
    print(' ', k, v[:4])
# 매일 자동 검증(.github/workflows/verify-readings.yml)용 요약 → data/check/raw_check.json(자료 출처 화면에 표시)
# 군위군(2023년 7월 대구 편입)의 경상북도 사업체조사 줄은 경북 자료 화면에 일부러 넣지 않으므로 '알려진 제외'로 센다.
KNOWN = {'gbs:name:군위군'}
odd = {k: v for k, v in res['missing_in_site'].items() if k not in KNOWN}
from datetime import datetime, timezone, timedelta
summ = {'checked_at': datetime.now(timezone(timedelta(hours=9))).isoformat(timespec='minutes'),
        'cells': sum(res['checked'].values()), 'by': dict(res['checked']),
        'mismatch': sum(res['mismatch'].values()), 'null_mismatch': sum(res['null_mismatch'].values()),
        'missing': odd, 'known_skip': {k: v for k, v in res['missing_in_site'].items() if k in KNOWN},
        'examples': {k: v[:6] for k, v in res['examples'].items()}}
summ['ok'] = not (summ['mismatch'] or summ['null_mismatch'] or odd)
os.makedirs(os.path.join(ROOT, 'data', 'check'), exist_ok=True)
json.dump(summ, open(os.path.join(ROOT, 'data', 'check', 'raw_check.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('원자료 대조', summ['cells'], '칸 · 다름', summ['mismatch'], '· 비공개 처리 다름', summ['null_mismatch'], '· 빠짐', sum(odd.values()))
if not summ['ok']:
    raise SystemExit(1)
