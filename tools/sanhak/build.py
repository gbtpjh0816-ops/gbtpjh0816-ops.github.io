"""산학연 정보 화면 자료 만들기 → data/sanhak/

실행: python3 tools/sanhak/build.py
입력
- data/raw/place/sanhak/*.csv.gz   공공데이터포털 파일데이터(scripts/fetch_place.py 'sanhak' 작업). 대표자·사업자번호 칸은 받을 때 지웠고,
                                   이름에 법인 표기가 없는 기업(개인사업자)은 이름·주소를 비워 두었다(법인여부 'N'). 수는 모두 센다.
- data/raw/place/log_sanhak.json   파일 이름(기준일)·행 수
- data/region/index.json           17개 시도·시군구 이름과 코드
- data/region/r/<시도>.json         전국사업체조사(2024년) 사업체 수: 비율(1천 개 사업체당)의 분모
- data/region/ksic.json            제11차 한국표준산업분류 이름(벤처기업 업종명 → 업종코드)
출력
- data/sanhak/sanhak.json          시도·시군구·업종·연도별 집계(화면이 그래프·표·CSV를 만든다)
- data/sanhak/list/<종류>-<시도>.json  법인 명단(벤처·혁신형 중소기업·창업보육 입주기업), list/labco.json(연구소기업)
같은 원자료면 같은 파일이 나온다(정렬 고정, 만든 날 대신 원자료를 받은 날을 적는다).
"""
import csv
import gzip
import html
import io
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'data/raw/place/sanhak'
OUT = ROOT / 'data/sanhak'
LST = OUT / 'list'
OUT.mkdir(parents=True, exist_ok=True)
LST.mkdir(parents=True, exist_ok=True)

IDX = json.load(open(ROOT / 'data/region/index.json', encoding='utf-8'))
SIDO = [r for r in IDX['regions'] if r['level'] == 1 and r.get('short') and r.get('group') is not True]
assert len(SIDO) == 17, len(SIDO)
K = [r['short'] for r in SIDO]                     # 화면 순서(행정 코드 순)
ID = {r['short']: r['id'] for r in SIDO}
FULL = {r['short']: r['name'] for r in SIDO}
TO_K = {r['name']: r['short'] for r in SIDO}
TO_K.update({r['short']: r['short'] for r in SIDO})
TO_K.update({'강원도': '강원', '전라북도': '전북'})  # 특별자치도 출범 전 표기
JG = '전남광주'                                      # 2026년 7월 출범한 전남광주통합특별시(광주·전남을 나눌 수 없는 자료에서만 쓴다)
TO_K['전남광주통합특별시'] = JG
SGG = {}
for r in IDX['regions']:
    if r['level'] == 2:
        SGG[(next(x['short'] for x in SIDO if x['id'] == r['parent']), r['name'])] = r['id']
SGG_NAME = {v: k[1] for k, v in SGG.items()}
SGG_RENAME = {('인천', '남구'): '미추홀구'}          # 2018년 7월 이름 바뀜

LOG = json.load(open(ROOT / 'data/raw/place/log_sanhak.json', encoding='utf-8'))
INFO = LOG['info']


def base_date(name):
    m = re.search(r'_(\d{4})(\d{2})(\d{2})\s*$', INFO[name]['file'])
    return '%s-%s-%s' % m.groups() if m else ''


def rows_of(name):
    t = gzip.open(RAW / (name + '.csv.gz'), 'rt', encoding='utf-8-sig').read()
    r = list(csv.reader(io.StringIO(t)))
    head = [h.strip() for h in r[0]]
    return head, [[c.strip() for c in x] for x in r[1:]]


def n_of(s):
    s = (s or '').replace(',', '').replace('　', '').strip()
    if not s:
        return None
    return int(s) if re.fullmatch(r'-?\d+', s) else float(s)


def dump(obj, path):
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=False), encoding='utf-8')


def dump_list(path, cols, rows, cat=()):
    """명단 파일: 같은 값이 많은 칸(유형·업종·시군구 등)은 칸별 값 목록의 번호로 줄여 담는다(화면이 되돌려 읽는다). 첫 칸(연번)은 숫자."""
    ci = [cols.index(c) for c in cat]
    dic = {i: sorted({r[i] for r in rows}) for i in ci}
    pos = {i: {v: n for n, v in enumerate(dic[i])} for i in ci}
    out = []
    for r in rows:
        o = list(r)
        o[0] = int(o[0])
        for i in ci:
            o[i] = pos[i][r[i]]
        out.append(o)
    dump({'cols': cols, 'dict': {str(i): dic[i] for i in ci}, 'rows': out}, path)


def cnt(c):
    """Counter → 많은 순(같으면 이름순) 짝 목록."""
    return [[k, v] for k, v in sorted(c.items(), key=lambda x: (-x[1], x[0]))]


SRC = {  # 화면의 '자료:' 줄과 보고서 출처
    'labco': ('연구개발특구진흥재단', '연구소기업 운영현황', '15089826'),
    'venture': ('중소벤처기업부', '벤처기업명단', '15084581'),
    'innobiz': ('중소벤처기업부', '혁신형중소기업 현황', '3033893'),
    'bi_tenant': ('중소벤처기업부', '창업보육센터 입주기업현황', '15122804'),
    'innopolis': ('과학기술정보통신부', '연구개발특구 통계조사 총괄표', '15120924'),
    'nst_staff': ('국가과학기술연구회', '소관 25개 출연(연) 인력 정보', '15045195'),
    'uni_tenant': ('한국연구재단', '대학산학협력활동실태조사 대학 내 입주기업 현황', '15153409'),
}
meta = {'fetched': (LOG.get('finished') or '')[:10], 'src': {}}
for k, (org, stat, pid) in SRC.items():
    meta['src'][k] = {'org': org, 'stat': stat, 'date': base_date(k), 'rows': INFO[k]['rows'], 'blanked': INFO[k].get('personal_blanked', 0),
                      'url': 'https://www.data.go.kr/data/%s/fileData.do' % pid}

# ── 분모: 전국사업체조사(등록기반) 사업체 수 ──
EST = {}
for k in K:
    r = json.load(open(ROOT / 'data/region/r' / (ID[k] + '.json'), encoding='utf-8'))
    EST[k] = r['est']['0'][0][-1]
    ey = r['years']['est'][-1]
r0 = json.load(open(ROOT / 'data/region/r/00.json', encoding='utf-8'))
EST['전국'] = r0['est']['0'][0][-1]
EST[JG] = EST['광주'] + EST['전남']
assert sum(EST[k] for k in K) == EST['전국'], (sum(EST[k] for k in K), EST['전국'])
meta['est'] = {'year': ey, 'stat': '국가데이터처 「전국사업체조사」(등록기반, 국가통계포털)', 'n': EST}

# ── 업종코드: 벤처기업 업종명(제11차) → 한국표준산업분류 코드(이름이 한 곳에만 맞을 때) ──
KS = json.load(open(ROOT / 'data/region/ksic.json', encoding='utf-8'))
zz = lambda s: re.sub(r'[\s,·ㆍ.()\-]', '', html.unescape(s or ''))
BYNAME = defaultdict(set)
for code, nm in KS.items():
    if code != '0':
        BYNAME[(len(code), zz(nm))].add(code)


def ksic_of(nm):
    for ln in (6, 5, 4, 3):  # 세세분류부터
        s = BYNAME.get((ln, zz(nm)))
        if s and len(s) == 1:
            return next(iter(s))
    return ''


D = {'meta': meta, 'regions': [{'k': k, 'id': ID[k], 'name': FULL[k]} for k in K]}

# ═════════ 1. 벤처기업 ═════════
h, rows = rows_of('venture')
ix = {c: h.index(c) for c in h}
V = {'n': len(rows), 'corp': 0, 'by': {k: {'n': 0, 'corp': 0, 'type': Counter(), 'gb': Counter(), 'nr': Counter()} for k in K}}
types, gbs, nrs = Counter(), Counter(), Counter()
ind = defaultdict(Counter)
sgg = Counter()
start = defaultdict(Counter)   # 'YYYY-MM' → (지역, 신규/재확인) 수
lists = defaultdict(list)
not3 = 0
for x in rows:
    k = TO_K[x[ix['지역']]]
    b = V['by'][k]
    corp = x[ix['법인여부']] == 'Y'
    b['n'] += 1; b['corp'] += corp; V['corp'] += corp
    b['type'][x[ix['벤처확인유형']]] += 1; types[x[ix['벤처확인유형']]] += 1
    b['gb'][x[ix['업종분류(기보)']]] += 1; gbs[x[ix['업종분류(기보)']]] += 1
    b['nr'][x[ix['신규_재확인']]] += 1; nrs[x[ix['신규_재확인']]] += 1
    ind[x[ix['업종명(11차)']]][k] += 1
    s0, e0 = x[ix['벤처유효시작일']], x[ix['벤처유효종료일']]
    start[s0[:7]][(k, x[ix['신규_재확인']])] += 1
    y, m, dd = int(s0[:4]), int(s0[5:7]), int(s0[8:10])
    if date(y + 3, m, dd) - timedelta(days=1) != date(int(e0[:4]), int(e0[5:7]), int(e0[8:10])):
        not3 += 1
    a = x[ix['주소']]
    sg = ''
    if a:
        p = a.split(' ', 1)
        nm = p[1].strip() if len(p) > 1 else ''
        if k == '세종':
            sid = '29'
        else:
            nm = SGG_RENAME.get((k, nm), nm)
            sid = SGG.get((k, nm))
        assert sid, (k, a)
        sgg[sid] += 1
        sg = '세종특별자치시' if sid == '29' else SGG_NAME[sid]
    if corp:
        lists[k].append([x[ix['연번']], x[ix['업체명']], x[ix['벤처확인유형']], sg, x[ix['업종분류(기보)']], x[ix['업종명(11차)']], x[ix['주생산품']], s0, e0, x[ix['신규_재확인']]])
for k in K:
    b = V['by'][k]
    for f in ('type', 'gb', 'nr'):
        b[f] = dict(sorted(b[f].items()))
V['types'] = cnt(types); V['gb'] = cnt(gbs); V['nr'] = cnt(nrs)
V['valid3'] = {'not3': not3}
codes = {}
V['ind'] = []
for nm, c in sorted(ind.items(), key=lambda x: (-sum(x[1].values()), x[0])):
    code = ksic_of(nm)
    codes[nm] = code
    V['ind'].append({'nm': nm, 'c': code, 'n': sum(c.values()), 'r': {k: c[k] for k in K if c[k]}})
used = set()
for it in V['ind']:
    if it['c']:
        used.add(it['c'][0]); used.add(it['c'][:3])
V['ks'] = {c: KS[c] for c in sorted(used)}
V['unmatched'] = sum(it['n'] for it in V['ind'] if not it['c'])
V['sgg'] = [[sid, ('세종' if sid == '29' else next(kk for kk in K if ID[kk] == sid[:2])), '세종특별자치시' if sid == '29' else SGG_NAME[sid], n]
            for sid, n in sorted(sgg.items(), key=lambda x: (-x[1], x[0]))]
V['sgg_n'] = sum(sgg.values())
V['start'] = {ym: {'신규': {k: c[(k, '신규')] for k in K if c[(k, '신규')]}, '재확인': {k: c[(k, '재확인')] for k in K if c[(k, '재확인')]}} for ym, c in sorted(start.items())}
D['venture'] = V
VCOLS = ['연번', '업체명', '벤처확인유형', '시군구', '업종분류(기보)', '업종명(11차)', '주생산품', '벤처유효시작일', '벤처유효종료일', '신규_재확인']
for k in K:
    dump_list(LST / ('venture-%s.json' % ID[k]), VCOLS, lists[k], ('벤처확인유형', '시군구', '업종분류(기보)', '업종명(11차)', '신규_재확인'))

# ═════════ 2. 혁신형 중소기업 ═════════
h, rows = rows_of('innobiz')
ix = {c: h.index(c) for c in h}
I = {'n': len(rows), 'corp': 0, 'by': {k: {'n': 0, 'corp': 0} for k in K}}
iind = defaultdict(Counter); iend = defaultdict(Counter)
lists = defaultdict(list)
for x in rows:
    k = TO_K[x[ix['지역']]]
    corp = x[ix['법인여부']] == 'Y'
    I['by'][k]['n'] += 1; I['by'][k]['corp'] += corp; I['corp'] += corp
    iind[x[ix['관련업종']]][k] += 1
    iend[x[ix['확인서유효기간종료일']][:7]][k] += 1
    if corp:
        lists[k].append([x[ix['연번']], x[ix['업체명']], x[ix['관련업종']], x[ix['확인서유효기간종료일']]])
I['ind'] = [{'nm': nm, 'n': sum(c.values()), 'r': {k: c[k] for k in K if c[k]}} for nm, c in sorted(iind.items(), key=lambda x: (-sum(x[1].values()), x[0]))]
I['end'] = {ym: {k: c[k] for k in K if c[k]} for ym, c in sorted(iend.items())}
D['innobiz'] = I
for k in K:
    dump_list(LST / ('innobiz-%s.json' % ID[k]), ['연번', '업체명', '관련업종', '확인서유효기간종료일'], lists[k], ('관련업종',))

# ═════════ 3. 창업보육센터 입주기업 ═════════
h, rows = rows_of('bi_tenant')
ix = {c: h.index(c) for c in h}
KB = [k for k in K if k not in ('광주', '전남')]
KB.insert(K.index('광주'), JG)  # 광주 자리에 전남광주(통합)
B = {'n': len(rows), 'corp': 0, 'keys': KB, 'by': {k: {'n': 0, 'corp': 0, 'form': Counter()} for k in KB}}
bind = defaultdict(Counter); cen = defaultdict(lambda: [0, 0]); fnd = defaultdict(Counter); mov = defaultdict(Counter)
lists = defaultdict(list)
for x in rows:
    k = TO_K[x[ix['소재지']]]
    assert k in B['by'], k
    corp = x[ix['법인여부']] == 'Y'
    b = B['by'][k]
    b['n'] += 1; b['corp'] += corp; B['corp'] += corp
    b['form'][x[ix['기업형태']]] += 1
    bind[x[ix['업종']]][k] += 1
    c = cen[(k, x[ix['센터명']], x[ix['기관명']])]; c[0] += 1; c[1] += corp
    fnd[x[ix['창업일']][:4]][k] += 1
    mov[x[ix['입주일']][:4]][k] += 1
    if corp:
        lists[k].append([x[ix['구분']], x[ix['기업명']], x[ix['센터명']], x[ix['기관명']], x[ix['창업일']], x[ix['입주일']], x[ix['기업형태']], x[ix['업종']], x[ix['주생산품']]])
for k in KB:
    B['by'][k]['form'] = dict(sorted(B['by'][k]['form'].items()))
B['forms'] = cnt(Counter({f: sum(B['by'][k]['form'].get(f, 0) for k in KB) for f in {f for k in KB for f in B['by'][k]['form']}}))
B['ind'] = [{'nm': nm, 'n': sum(c.values()), 'r': {k: c[k] for k in KB if c[k]}} for nm, c in sorted(bind.items(), key=lambda x: (-sum(x[1].values()), x[0]))]
B['centers'] = [[k, c, o, v[0], v[1]] for (k, c, o), v in sorted(cen.items(), key=lambda x: (-x[1][0], x[0][1], x[0][0]))]
B['found'] = {y: {k: c[k] for k in KB if c[k]} for y, c in sorted(fnd.items())}
B['movein'] = {y: {k: c[k] for k in KB if c[k]} for y, c in sorted(mov.items())}
D['bi'] = B
BID = {k: (ID[k] if k != JG else '24-36') for k in KB}
B['ids'] = BID
for k in KB:
    dump_list(LST / ('bi-%s.json' % BID[k]), ['구분', '기업명', '센터명', '기관명', '창업일', '입주일', '기업형태', '업종', '주생산품'], lists[k], ('센터명', '기관명', '기업형태', '업종'))

# ═════════ 4. 연구소기업 ═════════
h, rows = rows_of('labco')
ix = {c: h.index(c) for c in h}
ZONE_SIDO = {  # 특구가 걸친 시도(연구개발특구진흥재단·과학기술정보통신부 지정 고시). 광역특구 두 곳은 이웃 도에 일부 구역이 있다
    '대덕': ['대전'], '광주': ['광주', '전남'], '대구': ['대구', '경북'], '부산': ['부산'], '전북': ['전북'], '강원': ['강원'],
    '강소(구미)': ['경북'], '강소(포항)': ['경북'], '강소(인천)': ['인천'], '강소(홍릉)': ['서울'], '강소(천안아산)': ['충남'], '강소(진주)': ['경남'],
    '강소(나주)': ['전남'], '강소(울주)': ['울산'], '강소(김해)': ['경남'], '강소(안산)': ['경기'], '강소(군산)': ['전북'], '강소(창원)': ['경남'], '강소(청주)': ['충북'],
}
ZONE_NOTE = {'광주': '광주광역시와 전남 장성군 일원', '대구': '대구광역시와 경북 경산시 일원'}
L = {'n': len(rows), 'corp': 0}
zc = defaultdict(lambda: {'n': 0, 'corp': 0, 'y': Counter()})
yrs = defaultdict(Counter)
lst = []
for x in rows:
    z = x[ix['현행특구']]
    assert z in ZONE_SIDO, z
    kind = '강소' if x[ix['강소특구여부']] == '강소' else '광역'
    assert (kind == '강소') == z.startswith('강소'), (z, kind)
    y = x[ix['등록연도']]
    corp = x[ix['법인여부']] == 'Y'
    zc[z]['n'] += 1; zc[z]['corp'] += corp; zc[z]['y'][y] += 1; L['corp'] += corp
    yrs[y][kind] += 1
    if corp:
        lst.append([x[ix['구분']], x[ix['기업명']], y, z, '강소특구' if kind == '강소' else '연구개발특구'])
L['zones'] = [{'z': z, 'kind': '강소' if z.startswith('강소') else '광역', 'sido': ZONE_SIDO[z], 'note': ZONE_NOTE.get(z, ''), 'n': v['n'], 'corp': v['corp'],
               'y': dict(sorted(v['y'].items()))} for z, v in sorted(zc.items(), key=lambda x: (-x[1]['n'], x[0]))]
L['years'] = {y: {'광역': c['광역'], '강소': c['강소']} for y, c in sorted(yrs.items())}
D['labco'] = L
dump_list(LST / 'labco.json', ['구분', '기업명', '등록연도', '현행특구', '특구 종류'], lst, ('등록연도', '현행특구', '특구 종류'))

# ═════════ 5. 연구개발특구 통계 총괄표 ═════════
h, rows = rows_of('innopolis')
D['innopolis'] = {'cols': h, 'rows': [[int(x[0])] + [n_of(c) for c in x[1:]] for x in rows]}

# ═════════ 6. 출연연 인력 ═════════
h, rows = rows_of('nst_staff')
D['nst'] = {'cols': h, 'rows': [[x[0]] + [n_of(c) for c in x[1:]] for x in rows]}

# ═════════ 7. 대학 내 입주기업 ═════════
h, rows = rows_of('uni_tenant')
D['uni'] = {'cols': h, 'rows': [[int(x[0]), x[1]] + [n_of(c) for c in x[2:]] for x in rows]}

# ═════════ 8. 대학알리미(한국대학교육협의회 오픈API, scripts/fetch_place.py 'uni') → data/sanhak/uni.json ═════════
# 대학 화면에서만 읽는 따로 된 파일이다. 학교 이름은 기관 이름이라 그대로 싣는다(사람 이름·연락처는 원자료에 없음).
UD = ROOT / 'data/raw/place/uni'
ZN = dict(TO_K)
ZN.update({'서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천', '광주광역시': '광주', '대전광역시': '대전', '울산광역시': '울산',
           '세종특별자치시': '세종', '경기도': '경기', '강원특별자치도': '강원', '충청북도': '충북', '충청남도': '충남', '전북특별자치도': '전북', '전라남도': '전남',
           '경상북도': '경북', '경상남도': '경남', '제주특별자치도': '제주', '제주도': '제주', '전라북도': '전북', '강원도': '강원'})
ZN['전남광주'] = JG  # 대학알리미 학교 목록은 광주·전남 학교를 모든 공시연도에 '전남광주'(지역코드 12) 한 지역으로 적는다
KU = [k for k in K if k not in ('광주', '전남')]
KU.insert(K.index('광주'), JG)  # 학교 목록·산학협력(학교별) 집계 지역: 광주 자리에 전남광주(통합), 16개 지역
COOP_OP = {  # 산학협력(학교별) 기능 → 원자료 이름(공공데이터포털 명세)
    'getStdnStupSuptCstt': '학생의 창업 및 창업지원 현황', 'getTcherStupSuptCstt': '교원의 창업 및 창업지원 현황', 'getStupEdcSuptCstt': '창업교육 지원 현황',
    'getGrndsPrcOperCstt': '현장실습 운영 현황', 'getCsptDsgnOperCstt': '캡스톤디자인 운영 현황', 'getCntrctmjrInstOperCstt': '계약학과 설치·운영 현황',
    'getOrdmthEdcCrseInstOper': '주문식 교육과정 설치·운영 현황'}
# 화면 항목: (키, 화면 이름, 단위, 기능, 더할 원자료 칸, 원자료 칸 이름)
COOP_M = [
    ('stu_firm', '학생 창업기업', '곳', 'getStdnStupSuptCstt', ['indctVal3', 'indctVal4'], '교내창업기업수 + 교외창업기업수'),
    ('stu_n', '학생 창업자', '명', 'getStdnStupSuptCstt', ['indctVal2'], '창업자수'),
    ('stu_emp', '학생 창업기업 고용', '명', 'getStdnStupSuptCstt', ['indctVal5'], '창업기업고용인원수'),
    ('stu_sales', '학생 창업기업 매출액', '백만 원', 'getStdnStupSuptCstt', ['indctVal6'], '창업기업매출액(원)'),
    ('tch_firm', '교원 창업기업', '곳', 'getTcherStupSuptCstt', ['indctVal3', 'indctVal4'], '교내창업기업수 + 교외창업기업수'),
    ('tch_n', '교원 창업자', '명', 'getTcherStupSuptCstt', ['indctVal2'], '창업자수'),
    ('tch_emp', '교원 창업기업 고용', '명', 'getTcherStupSuptCstt', ['indctVal5'], '창업기업고용인원수'),
    ('edu_take', '창업강좌 이수자', '명', 'getStupEdcSuptCstt', ['indctVal3', 'indctVal5', 'indctVal7', 'indctVal9'], '교양·전공 이론형·실습형 과목 이수자수 합계'),
    ('club', '창업동아리', '개', 'getStupEdcSuptCstt', ['indctVal10'], '창업동아리수'),
    ('club_n', '창업동아리 참여', '명', 'getStupEdcSuptCstt', ['indctVal11'], '창업동아리참여인원수'),
    ('field', '현장실습 이수학생', '명', 'getGrndsPrcOperCstt', ['indctVal9'], '이수학생수(학과·학기별 합계)'),
    ('capstone', '캡스톤디자인 이수학생', '명', 'getCsptDsgnOperCstt', ['indctVal9'], '해당학과이수학생수(교과목별 합계)'),
    ('contract', '계약학과 재학생', '명', 'getCntrctmjrInstOperCstt', ['indctVal11'], '재학생수(계약학과별 합계)'),
    ('order', '주문식 교육과정 참여학생', '명', 'getOrdmthEdcCrseInstOper', ['indctVal8'], '참여학생수(과정별 합계)'),
]


def urows(name):
    with gzip.open(UD / (name + '.csv.gz'), 'rt', encoding='utf-8') as f:
        return [{k: (v or '').strip() for k, v in x.items()} for x in csv.DictReader(f)]


def fnum(s):
    s = (s or '').replace(',', '').strip()
    try:
        return float(s)
    except ValueError:
        return None


def r2(v):
    v = round(v, 2)
    return int(v) if v == int(v) else v


def build_alimi():
    lg = json.load(open(ROOT / 'data/raw/place/log_uni.json', encoding='utf-8'))
    lgj = (lg.get('jobs') or {}).get('uni', lg)
    A = {'fetched': (lg.get('finished') or '')[:10], 'src': {'org': '한국대학교육협의회', 'stat': '대학알리미 대학공시', 'url': 'https://www.data.go.kr/data/15158626/openapi.do'}}
    S = urows('schools')
    yrs = sorted({x['요청 공시연도'] for x in S})
    sk, nb, bad = {}, {}, Counter()
    for x in S:
        y, k = x['요청 공시연도'], ZN.get(x.get('znNm', ''))
        if not k:
            bad[x.get('znNm', '')] += 1
            continue
        sk[(y, x['schlId'])] = k
        kd = x.get('schlDivNm') or '기타'
        nb.setdefault(y, {}).setdefault(k, Counter())[kd] += 1
    # 「대학 코드조회」 목록은 그해 공시한 학교만이 아니다(폐교·통합된 학교도 남아 있음). 화면의 학교 수는 산학협력 공시 값이 있는 학교로 센다(아래)
    A['keys'] = KU
    A['codelist_n'] = {y: sum(sum(c.values()) for c in v.values()) for y, v in sorted(nb.items())}
    assert not bad, ('학교 목록 지역 이름', dict(bad))
    # 산학협력: 학교별 값을 연도·시도로 더한다
    cache = {op: (urows('coop_' + op) if (UD / ('coop_' + op + '.csv.gz')).exists() else []) for op in COOP_OP}
    cy = sorted({x['요청 공시연도'] for op in cache for x in cache[op]})
    sch = {}  # 연도 → 학교아이디 → [항목 값]
    A['coop'] = {'years': cy, 'ops': COOP_OP, 'm': [], 'base': {}, 'rows': {}}
    for op, xs in cache.items():  # 공시연도마다 원자료 '기준연도'(indctVal1) 값과 받은 줄 수
        bc = {}
        for x in xs:
            bc.setdefault(x['요청 공시연도'], Counter())[x.get('indctVal1', '')] += 1
        A['coop']['base'][op] = {y: [[b, n] for b, n in sorted(c.items(), key=lambda z: (-z[1], z[0]))] for y, c in sorted(bc.items())}
        A['coop']['rows'][op] = {y: sum(c.values()) for y, c in sorted(bc.items())}
    nomatch = Counter()  # 그 공시연도 학교 목록에 없는 학교 아이디의 줄(집계에서 빠짐)
    # 예전 받기는 학교마다 한 쪽(1,000줄)만 받았다: 한 학교 줄 수가 꼭 1,000이면 잘린 것으로 보고 그 기능·연도 값은 싣지 않는다(다시 받으면 실림)
    trunc = {}
    for op, xs in cache.items():
        for (y, sid), n in Counter((x['요청 공시연도'], x['요청 학교아이디']) for x in xs).items():
            if n == 1000:
                trunc.setdefault(op, Counter())[y] += 1
    A['coop']['incomplete'] = {op: dict(sorted(c.items())) for op, c in sorted(trunc.items())}
    for mi, (key, nm, u, op, cols, raw) in enumerate(COOP_M):
        by, nat = {}, {}
        for x in cache[op]:
            y, sid = x['요청 공시연도'], x['요청 학교아이디'] or x.get('schlId', '')
            k = sk.get((y, sid))
            v = sum(fnum(x.get(c)) or 0 for c in cols)
            if key.endswith('_sales'):
                v = v / 1e6
            if not k:
                nomatch[op] += 1
                continue
            row = sch.setdefault(y, {}).setdefault(sid, [0] * len(COOP_M))
            if trunc.get(op, {}).get(y):
                row[mi] = None
                continue
            by.setdefault(y, Counter())[k] += v
            nat[y] = nat.get(y, 0) + v
            row[mi] += v
        A['coop']['m'].append({'k': key, 'nm': nm, 'u': u, 'op': op, 'raw': raw,
                               'by': {y: {k: r2(v) for k, v in sorted(c.items())} for y, c in sorted(by.items())},
                               'nat': {y: r2(v) for y, v in sorted(nat.items())}})
    for mi, (key, nm, u, op, cols, raw) in enumerate(COOP_M):  # 잘린 기능·연도는 학교 표에서도 모든 학교를 빈 값으로
        for y, d in sch.items():
            if trunc.get(op, {}).get(y):
                for vals in d.values():
                    vals[mi] = None
    names = {(x['요청 공시연도'], x['schlId']): [x.get('schlKrnNm', ''), x.get('clgcpDivNm', ''), x.get('schlDivNm', ''), x.get('estbDivNm', '')] for x in S}
    A['coop']['sch'] = {y: sorted([[sid] + names.get((y, sid), ['', '', '', '']) + [sk.get((y, sid), '')] + [None if v is None else r2(v) for v in vals] for sid, vals in d.items()],
                                  key=lambda r: (KU.index(r[5]) if r[5] in KU else 99, r[1], r[2])) for y, d in sorted(sch.items())}
    A['coop']['have'] = lgj.get('coop_years', {})
    A['coop']['nomatch'] = dict(sorted(nomatch.items()))
    # 산학협력 공시 학교 수: 공시연도마다 7개 기능 가운데 하나라도 값(줄)이 있는 학교(본교·분교 따로), 지역·학교 종류는 학교 목록에서
    nb2, kinds = {}, Counter()
    for y, d in sch.items():
        for sid in d:
            kd = names[(y, sid)][2] or '기타'
            nb2.setdefault(y, {}).setdefault(sk[(y, sid)], Counter())[kd] += 1
            kinds[kd] += 1
    A['years'] = sorted(nb2)
    A['kinds'] = [k for k, _ in sorted(kinds.items(), key=lambda x: (-x[1], x[0]))]
    A['n'] = {y: {k: dict(sorted(c.items())) for k, c in sorted(v.items())} for y, v in sorted(nb2.items())}
    A['reg'] = build_regional()
    return A


REG_SVC = [('faculty', '교원·연구'), ('finance', '재정'), ('edu', '교육여건')]
REG_OP = {  # 지역별 통계 기능 → 명세(swagger)의 기능 이름. 지표 이름·단위는 원자료 '주요지표 코드표'(지표아이디)를 먼저 쓴다
    'getRegionalGypsyScholarFacultyLectureChargeRatio': '비전임교원 강의담당비율', 'getRegionalForeignFullTimeFacultyCrntSt': '외국인 전임교원 현황',
    'getRegionalFullTimeFacultyForPersonBookTranslatedBook': '전임교원 1인당 저역서', 'getRegionalFullTimeFacultyForPersonStudentNumberEnrolledStudent': '전임교원 1인당 학생수(재학생)',
    'getRegionalFullTimeFacultyForPersonStudentNumberFixedNumber': '전임교원 1인당 학생수(편제정원기준)', 'getRegionalLectureChargeRatio': '전임교원 강의담당비율',
    'getRegionalFullTimeFacultyInsideOfSchoolForPersonResearchGrant': '전임교원 교내 1인당 연구비', 'getRegionalFullTimeFacultyOutsideOfSchoolForPersonResearchGrant': '전임교원 교외 1인당 연구비',
    'getRegionalFullTimeFacultyResearchCrntSt': '전임교원 연구 실적 현황', 'getRegionalFullTimeFacultyEnsureCrntSt': '전임교원 확보 현황',
    'getRegionalEducationalExpensesReductionCrntSt': '학생 1인당 교육비 환원 현황', 'getRegionalTuitionCrntSt': '등록금 현황', 'getRegionalScholarshipBenefitCrntSt': '장학금 수혜 현황',
    'getRegionalEducationExpensesLoanCrntSt': '학자금 대출 현황', 'getRegionalEducationExpensesLoanUseStudentRatioTuition': '학자금대출 이용학생비율(등록금(학비))',
    'getRegionalSchoolGroundsAndBdsEnsureRate': '교지·교사 확보율', 'getRegionalDormitoryAcceptanceCrntSt': '기숙사 수용 현황', 'getRegionalLibraryBudgetCrntSt': '도서관예산 현황',
    'getRegionalBasicPropertiesForProfitBurdenRate': '수익용 기본재산 부담률', 'getRegionalBasicPropertiesForprofitCrntSt': '수익용기본재산 확보 현황',
    'getRegionalStudentForPersonDataPurchasePrice': '학생 1인당 자료 구입비'}


# 원자료 값이 코드표 단위(천원)가 아니라 원 단위로 오는 지표: 코드표 단위로 볼 때 나올 수 없는 크기(천 원 기준 상한)를 넘으면 1,000으로 나눠 천 원으로 적는다.
# 38 평균등록금·45 재학생 1인당 장학금(상한 1억 원), 40 학생 1인당 교육비(10억 원), 69 학생 1인당 자료 구입비(500만 원). 41·42 연구비는 천 원 값 그대로 온다.
WON_CEIL = {'38': 100000, '40': 1000000, '45': 100000, '69': 5000}


def build_regional():
    """지역별 공시 통계(학교구분마다 최근 공시연도 2~3개): 대학알리미가 계산해 공개한 지역 값을 그대로 싣는다(평균·비율을 다시 계산하지 않음).
    한 기능이 지표 여럿(지표아이디)을 돌려주므로 (기능, 학교구분, 지표아이디)마다 따로 묶는다.
    응답 모양이 두 가지다. ① znNm·indctFirst/Second/ThirdSvyYr·Val·SchlCnt  ② fieldVal7(지역)·fieldType4~6(연도)·fieldVal4~6(값)·fieldVal1~3(학교 수)."""
    codes = urows('codes') if (UD / 'codes.csv.gz').exists() else []
    KI = {}
    for x in codes:
        if x.get('코드 구분') == '주요지표' and x.get('cdid') and x['cdid'] not in KI:
            KI[x['cdid']] = (x.get('cdnm', ''), x.get('rmk', ''))
    DIV = {x['cdid']: x['cdnm'] for x in codes if x.get('코드 구분') == '학교종류' and x.get('cdid')}
    cand, dropped = [], []
    for svc, sname in REG_SVC:
        if not (UD / ('regional_' + svc + '.csv.gz')).exists():
            continue
        g = {}
        for x in urows('regional_' + svc):
            op, dv, iid = x['기능'], x['요청 학교구분 코드'], x.get('indctId', '')
            if x.get('indctFirstSvyYr') or x.get('znNm'):
                zn = x.get('znNm', '')
                trip = [(x.get('indct%sSvyYr' % o, ''), x.get('indct%sVal' % o, ''), x.get('indct%sSchlCnt' % o, '')) for o in ('First', 'Second', 'Third')]
            else:
                zn = x.get('fieldVal7', '')
                trip = [(x.get('fieldType%d' % (i + 4), ''), x.get('fieldVal%d' % (i + 4), ''), x.get('fieldVal%d' % (i + 1), '')) for i in range(3)]
            k = '전국' if zn == '전체' else zn if zn in ('수도권', '비수도권') else ZN.get(zn)
            assert k and k != JG, ('지역별 통계 지역 이름', op, zn)
            e = g.setdefault((op, dv, iid), {'v': {}, 'n': {}})
            for y, v, n in trip:
                if re.fullmatch(r'\d{4}', y or ''):
                    if fnum(v) is not None:
                        e['v'].setdefault(k, {})[y] = fnum(v)
                    if fnum(n) is not None:
                        e['n'].setdefault(k, {})[y] = int(fnum(n))
        for op in REG_OP:
            for (o, dv, iid) in sorted([t for t in g if t[0] == op], key=lambda t: (t[1], int(t[2]) if t[2].isdigit() else 999, t[2])):
                e = g[(o, dv, iid)]
                ys = sorted({y for k in e['v'] for y in e['v'][k]})
                vals = [e['v'].get(k, {}).get(y) for k in ['전국'] + K for y in ys]
                if not ys or not any(vals):
                    dropped.append([op, dv, iid, '값이 모두 0이거나 없음'])
                    continue
                nm, u = KI.get(iid, ('', ''))
                sc = 1
                if iid in WON_CEIL and max(abs(v) for v in vals if v is not None) > WON_CEIL[iid]:
                    sc = 1000
                cand.append({'svc': svc, 'sname': sname, 'op': op, 'fn': REG_OP[op], 'id': iid, 'nm': nm, 'u': u, 'div': dv, 'divNm': DIV.get(dv, dv), 'years': ys,
                             'won': sc == 1000,
                             'v': {k: [None if e['v'].get(k, {}).get(y) is None else r2(e['v'][k][y] / sc) for y in ys] for k in ['전국', '수도권', '비수도권'] + K if k in e['v']},
                             'n': {k: [e['n'].get(k, {}).get(y) for y in ys] for k in ['전국', '수도권', '비수도권'] + K if k in e['n']}, '_sig': (dv, tuple(ys), tuple(vals))})
    # 값이 모두 같은 지표가 둘이면(원자료 오류로 보임) 하나만 싣는다: 코드표에 이름이 있는 지표, 그다음 명세 순서가 앞선 지표
    out, keep = [], {}
    for c in cand:
        keep.setdefault(c['_sig'], []).append(c)
    for c in cand:
        grp = keep[c['_sig']]
        win = ([x for x in grp if x['nm']] or grp)[0]
        if c is not win:
            dropped.append([c['op'], c['div'], c['id'], '값이 %s(지표아이디 %s)와 모두 같음' % (win['op'], win['id'])])
            continue
        assert c['nm'], ('코드표에 이름이 없는 지표', c['op'], c['id'])
        del c['_sig']
        c['key'] = c['op'] + '.' + c['id']
        out.append(c)
    # 수를 센 지표(외국인 전임교원 수 등): 해마다 시도 값의 합(빈 칸은 0)이 전국 값과 같고 수도권+비수도권도 전국과 같으면 '합계형'으로 표시한다.
    # 화면은 합계형이면 전국 값과 견주지 않고 전국에서 차지하는 비중을 적는다
    add = defaultdict(list)
    for c in out:
        for i in range(len(c['years'])):
            nat = (c['v'].get('전국') or [None] * 9)[i]
            ss = sum((c['v'].get(k) or [None] * 9)[i] or 0 for k in K)
            cap = [(c['v'].get(k) or [None] * 9)[i] for k in ('수도권', '비수도권')]
            add[c['id']].append(nat is not None and nat >= 10 and abs(ss - nat) <= 0.005 * nat and None not in cap and abs(sum(cap) - nat) <= 0.005 * nat)
    for c in out:
        c['cnt'] = all(add[c['id']])
    return {'m': out, 'dropped': dropped}


if (UD / 'schools.csv.gz').exists():
    # 대학알리미 원자료 모양이 바뀌어 묶기에 실패해도 다른 산학연 자료(월간 작업의 인구·식품 자료와 함께 올라감)는 막지 않는다:
    # 지난 uni.json을 그대로 두고 작업 기록에 경고를 남긴다
    try:
        dump(build_alimi(), OUT / 'uni.json')
    except Exception as e:  # noqa: BLE001
        print('::warning::대학알리미 묶기 실패, 지난 data/sanhak/uni.json 유지: %r' % (e,), file=sys.stderr)


# ── 점검: 합계가 원자료 행 수와 같은지 ──
assert V['n'] == INFO['venture']['rows'] == sum(V['by'][k]['n'] for k in K)
assert V['corp'] + INFO['venture']['personal_blanked'] == V['n']
assert V['sgg_n'] == V['corp'], (V['sgg_n'], V['corp'])  # 시군구는 주소가 남아 있는 법인만
assert I['n'] == INFO['innobiz']['rows'] == sum(I['by'][k]['n'] for k in K)
assert B['n'] == INFO['bi_tenant']['rows'] == sum(B['by'][k]['n'] for k in KB)
assert L['n'] == INFO['labco']['rows'] == sum(z['n'] for z in L['zones'])
dump(D, OUT / 'sanhak.json')
print('sanhak.json: 벤처 %d · 혁신형 %d · 창업보육 %d · 연구소기업 %d · 특구 총괄 %d년 · 출연연 %d곳' % (V['n'], I['n'], B['n'], L['n'], len(D['innopolis']['rows']), len(D['nst']['rows'])))
