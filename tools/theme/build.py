"""산업테마 분석 자료 만들기 → data/theme/

테마(분류 체계 → 테마 → 세세분류 업종) 정의와, 그 업종들의 시도별 전국사업체조사 값, 시군구별 국민연금 가입 법인 값을 묶는다.
실행: python3 tools/theme/build.py

입력
- data/region/ksic.json                 제11차 한국표준산업분류 업종명(국가데이터처 분류목록)
- data/region/r/00.json, c/est-00.json, c/est-00-x.json   전국사업체조사 시도·산업(세세분류) 사업체·종사자(2020~2024)
- data/raw/place/ge_notice/file2·3.txt  산업통상부 공고 제2026-690호 붙임1(정의·핵심 품목)·붙임2(KSIC 코드)
- data/raw/est_hist_2006_2020.csv.gz    제10차 업종명(국민연금 업종명을 업종코드로 바꿀 때)
- data/nps/companies/*.json, data/region/r/<시군구>.json  국민연금 가입 법인(가입자 10명 이상) 목록과 지역 연결
"""
import csv, difflib, gzip, html, json, re, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import parse_ge  # noqa: E402

OUT = ROOT / 'data/theme'
OUT.mkdir(parents=True, exist_ok=True)
KS = json.load(open(ROOT / 'data/region/ksic.json', encoding='utf-8'))
K5 = {k[1:]: k for k in KS if len(k) == 6}          # '30320' → 'C30320'
NAME = lambda c: KS[K5[c]]


def z(s):
    return re.sub(r'[\s,·ㆍ.()\-]', '', html.unescape(s or ''))


# ───────────────────────── 1. 테마 정의 ─────────────────────────
# 1-1. 5극3특 권역별 성장엔진(산업통상부 공고 제2026-690호, 2026.11.6.)
GE_NAMES = {  # 공고 본문 표기(붙임마다 띄어쓰기가 달라 본문 표기로 통일)
    '중부권': ['고부가 바이오의약·소재', '차세대 디스플레이·반도체', '첨단 배터리', '미래 방산·수송 시스템'],
    '서남권': ['미래 전력시스템', '첨단 반도체 혁신제조', 'AI 자율주행', '차세대 백신·정밀의료'],
    '대경권': ['반도체 첨단소재·부품', '이차전지 핵심소재·자원순환', '첨단 모빌리티 부품', '첨단 AI 로봇'],
    '동남권': ['첨단 조선·해운', '우주항공·방산', '미래모빌리티 혁신제조', '차세대 원전·에너지'],
    '전북': ['그린수소 플랫폼', '첨단로봇 파운드리', '농·생명 바이오'],
    '강원': ['스마트바이오·의료기기', '특수 반도체·세라믹', '청정 자원·관광'],
    '제주': ['재생에너지 융복합시스템', '소형위성시스템', '청정바이오 웰니스'],
}
GE_ALIAS = {z('고부가 바이오·의약'): z('고부가 바이오의약·소재')}
GE_REGION_ID = {'중부권': 'jungbu', '서남권': 'honam', '대경권': 'daegyeong', '동남권': 'dongnam', '전북': '35', '강원': '32', '제주': '39'}
GE_SIDO = {'중부권': ['25', '29', '33', '34'], '서남권': ['24', '36'], '대경권': ['22', '37'], '동남권': ['21', '26', '38'], '전북': ['35'], '강원': ['32'], '제주': ['39']}


SECTOR = {'A': '농림어업', 'B': '광업', 'D': '전기가스', 'E': '환경', 'F': '건설', 'G': '도소매', 'H': '운수', 'I': '숙박음식', 'J': '정보통신',
          'M': '연구개발', 'N': '사업지원', 'Q': '보건', 'R': '여가', 'S': '기타 서비스'}


def ge_frame():
    K = parse_ge.ksic(); D = parse_ge.defs()
    dmap = {(r, GE_ALIAS.get(z(n), z(n))): v for (r, n), v in D.items()}
    groups = []
    for reg, names in GE_NAMES.items():
        mine = [e for e in K if e['region'] == reg]
        assert len(mine) == len(names), (reg, len(mine))
        for i, nm in enumerate(names):
            e = next(x for x in mine if GE_ALIAS.get(z(x['name']), z(x['name'])) == z(nm))
            d = dmap.get((reg, z(nm))) or {}
            codes = [c for c, _ in e['codes']]
            assert all(c in K5 for c in codes), (nm, [c for c in codes if c not in K5])
            dup = sorted({c for c in codes if codes.count(c) > 1})
            groups.append({'id': 'ge-%s-%d' % (GE_REGION_ID[reg], i + 1), 'name': nm, 'region': reg, 'home': GE_SIDO[reg],
                           'def': html.unescape(d.get('def', '')), 'items': [[html.unescape(a), html.unescape(b)] for a, b in d.get('items', [])],
                           'codes': list(dict.fromkeys(codes)), 'listed': len(codes), 'dup': dup})
            cs = groups[-1]['codes']
            mfg = [c for c in cs if K5[c][0] == 'C']; other = [c for c in cs if K5[c][0] != 'C']
            if mfg and other:  # 소프트웨어·연구개발 등 제조업 밖 업종이 섞이면 나눠 볼 수 있게
                groups[-1]['subs'] = [{'name': '제조업 업종', 'codes': mfg}, {'name': '제조업 밖 업종(' + ', '.join(sorted({SECTOR[K5[c][0]] for c in other})) + ')', 'codes': other}]
    return {'id': 'ge', 'name': '5극3특 성장엔진', 'tab': '5극3특 성장엔진',
            'lead': '정부가 2026년 11월 공고한 7개 권역의 성장엔진 25개를 공고에 적힌 업종코드(제11차 한국표준산업분류 세세분류)로 묶어 봅니다.',
            'src': '산업통상부 공고 제2026-690호 「5극3특 권역별 성장엔진 산업 공고」(2026. 11. 6.) 붙임1 산업 정의 및 핵심 품목, 붙임2 성장엔진 산업별 KSIC 코드',
            'note': '공고는 업종코드의 분류 차수를 적지 않았으며, 코드명이 제11차 분류와 같아 제11차 기준으로 집계했습니다. 공고의 업종명 표기가 공식 분류명과 다른 곳(데이터베이스 및 온라인 정보 제공업, 태양력 발전업 등)은 공식 분류명으로 적었습니다. 업종코드 전체를 더한 값이라 성장엔진과 관계없는 사업체도 들어 있습니다.',
            'groups': groups}


# 1-2. 식품산업(제11차 한국표준산업분류 C10·C11, 관리자 정의)
def kids(prefix, n=5):
    return sorted(k[1:] for k in KS if len(k) == 6 and k[1:].startswith(prefix))


def food_frame():
    sub3 = [('101', None), ('102', None), ('103', None), ('104', None), ('105', None), ('106', None), ('107', None), ('108', None), ('111', None), ('112', None)]
    core = []
    subs = []
    for p, _ in sub3:
        cs = kids(p); core += cs
        subs.append({'name': KS['C' + p], 'codes': cs})
    feed = kids('109')
    gb = [  # 경북 특화(원료·정책·전통 기반) — 2026. 11. 관리자 정의
        ('축산물 도축·가공', ['10111', '10122', '10129']),
        ('수산물 가공', ['10211', '10212', '10213', '10219']),
        ('과실·채소 가공', ['10302', '10309']),
        ('발효 조미(식초·장류)', ['10831', '10833']),
        ('차류 가공', ['10892']),
        ('인삼식품', ['10895']),
        ('건강기능·액상식품', ['10896', '10897']),
        ('전통주', ['11111', '11119', '11122', '11129']),
        ('착즙·추출 음료', ['11209']),
        ('푸드테크 신식품(세포배양식품 등)', ['10899']),
    ]
    dg = [
        ('경북 주도: 원료·전통 기반 가공', ['10111', '10122', '10129', '10211', '10212', '10213', '10219', '10302', '10309', '10831', '10833', '10892', '10895', '11111', '11119', '11122', '11129', '11209', '10899', '10901', '10902', '10903']),
        ('대구 주도: 떡·빵·과자, 커피, 제과점·커피전문점', ['10601', '10602', '10603', '10891', '56150', '56221']),
        ('권역 공통: 간편식, 건강기능·액상식품', ['10701', '10709', '10896', '10897']),
        ('권역 연계 지원: 식품기계·포장·콜드체인·연구개발', ['29250', '25992', '17223', '22231', '22232', '25991', '52102', '52103', '70112', '72911', '29280']),
    ]
    for _, cs in gb + dg:
        assert all(c in K5 for c in cs), [c for c in cs if c not in K5]
    flat = lambda L: list(dict.fromkeys(c for _, cs in L for c in cs))
    groups = [
        {'id': 'food-all', 'name': '식품 제조업 전체', 'def': '식료품 제조업(사료 제외)과 음료 제조업의 세세분류 업종 전체', 'codes': core,
         'subs': subs},
        {'id': 'food-gb', 'name': '경북 특화 식품', 'def': '원료 생산, 정책·거점, 전통·브랜드 기반 가운데 둘 이상에 해당하는 경북 특화 업종(기반형 20개)과 신산업 1개(세포배양식품 등 그 외 기타 식료품)',
         'codes': flat(gb), 'subs': [{'name': a, 'codes': b} for a, b in gb]},
        {'id': 'food-dg', 'name': '대경권 식품', 'def': '대구·경북이 함께 키울 식품 업종: 경북 주도·대구 주도·권역 공통 업종과 식품기계·포장·콜드체인·연구개발 등 권역 연계 지원 업종',
         'codes': flat(dg), 'subs': [{'name': a, 'codes': b} for a, b in dg]},
        {'id': 'food-feed', 'name': '사료·반려동물 사료', 'def': '동물용 사료 및 조제식품 제조업(반려동물용 사료 포함)', 'codes': feed},
    ]
    for p, _ in sub3:
        groups.append({'id': 'food-' + p, 'name': KS['C' + p], 'def': '제11차 분류 소분류 ' + p + '의 세세분류 업종', 'codes': kids(p), 'small': True})
    return {'id': 'food', 'name': '식품산업', 'tab': '식품산업',
            'lead': '식료품·음료 제조업을 세세분류 업종까지 나누고, 경북 특화 업종과 대경권 협력 업종으로 묶어 봅니다.',
            'src': '국가데이터처 「한국표준산업분류」 제11차 개정(2024. 7. 1. 시행) C10 식료품 제조업·C11 음료 제조업. 경북 특화·대경권 묶음은 관리자 정의(2026. 11.)',
            'note': '경북 특화는 원료(한우 사육 전국 1위, 사과 생산 전국 62% 등), 정책·거점(의성 세포배양식품 규제자유특구, 안동 식품 공유공장 등), 전통·브랜드(장류·전통주 식품명인 등) 가운데 둘 이상에 해당하는 업종입니다. 권역 연계 지원의 산업용 로봇 제조업(29280)은 식품 로봇과 관계없는 사업체도 들어 있습니다.',
            'groups': groups}


def jr_frame():
    """경상북도 5대 주력산업(지역별 주력(육성)산업 업종 조사 경북 작성본) — 산업별 세세분류, 앵커(★), AI·소프트웨어 공통코드"""
    J = json.load(open(Path(__file__).resolve().parent / 'jr_codes.json', encoding='utf-8'))
    order = list(dict.fromkeys(r['ind'] for r in J['rows']))
    kind = {'미래차첨단소재부품': '성장엔진 연계', '이차전지모듈시스템': '성장엔진 연계', '첨단로봇시스템': '성장엔진 연계', '지능형디지털부품': '지역자율', '차세대융합바이오산업': '지역자율'}  # 2026년 하반기 지역주력산업 개편
    ids = {'미래차첨단소재부품': 'mobility', '이차전지모듈시스템': 'battery', '지능형디지털부품': 'digital', '차세대융합바이오산업': 'bio', '첨단로봇시스템': 'robot'}
    groups, allm, alla = [], [], []
    for ind in order:
        rs = [r for r in J['rows'] if r['ind'] == ind]
        codes = list(dict.fromkeys(r['c11'] for r in rs))
        assert all(c in K5 for c in codes), [c for c in codes if c not in K5]
        anchor = list(dict.fromkeys(r['c11'] for r in rs if r['anchor']))
        ai = list(dict.fromkeys(r['c11'] for r in rs if r['ai']))
        mfg = [c for c in codes if c not in ai]
        food = [c for c in mfg if c[:2] in ('10', '11')]
        subs = [{'name': '앵커 업종', 'codes': anchor}, {'name': '제조업 업종', 'codes': mfg}]
        if food:
            subs.append({'name': '식품 업종', 'codes': food})
        if ai:
            subs.append({'name': 'AI·소프트웨어 공통', 'codes': ai})
        allm += mfg; alla += ai
        groups.append({'id': 'jr-' + ids.get(ind, str(len(groups))), 'name': ind, 'home': ['37'], 'anchor': anchor, 'ai': ai, 'kind': kind.get(ind),
                       'def': '경상북도 주력산업 업종 %d개(제조업 %d개, AI·소프트웨어 공통 %d개). 앵커 업종 %d개는 산업을 이끄는 핵심 업종입니다.' % (len(codes), len(mfg), len(ai), len(anchor)),
                       'items': [['앵커 업종', ', '.join(NAME(c).replace(' 제조업', '') for c in anchor)]], 'codes': codes, 'subs': subs})
    allm = list(dict.fromkeys(allm)); alla = list(dict.fromkeys(alla))
    anc = list(dict.fromkeys(c for g in groups for c in g['anchor']))
    groups.insert(0, {'id': 'jr-all', 'name': '5대 주력산업 전체', 'home': ['37'], 'anchor': anc, 'ai': alla,
                      'def': '5대 주력산업 업종을 한 번씩만 센 합계(제조업 %d개, AI·소프트웨어 공통 %d개). 여러 산업에 함께 든 업종은 한 번만 더했습니다.' % (len(allm), len(alla)),
                      'codes': allm + alla, 'subs': [{'name': '앵커 업종', 'codes': anc}, {'name': '제조업 업종', 'codes': allm}, {'name': 'AI·소프트웨어 공통', 'codes': alla}]})
    return {'id': 'jr', 'name': '경북 5대 주력산업', 'tab': '경북 주력산업',
            'lead': '경상북도 지역주력산업 5개(2026년 하반기 개편: 성장엔진 연계 미래차첨단소재부품·이차전지모듈시스템·첨단로봇시스템, 지역자율 지능형디지털부품·차세대융합바이오)를 세세분류 업종까지 나눠 봅니다.',
            'src': J['source'] + ', 한국표준산업분류 제11차 세세분류',
            'note': '산업별 값은 그 산업에 속한 업종을 한 번씩 더했고, 전체 합계는 여러 산업에 함께 든 업종(26294 전자 감지장치 등)을 한 번만 셌습니다. AI·소프트웨어 공통 업종(시스템·응용 소프트웨어, 데이터베이스)은 제조업이 아니므로 제조업 업종만 따로 볼 수 있게 나눴습니다.',
            'groups': groups}


FRAMES = [jr_frame(), ge_frame(), food_frame()]
ALL = sorted({c for f in FRAMES for g in f['groups'] for c in g['codes']})

# ───────────────────────── 2. 시도별 값(전국사업체조사) ─────────────────────────
R00 = json.load(open(ROOT / 'data/region/r/00.json', encoding='utf-8'))
C0 = json.load(open(ROOT / 'data/region/c/est-00.json', encoding='utf-8'))
CX = json.load(open(ROOT / 'data/region/c/est-00-x.json', encoding='utf-8'))
IDX = json.load(open(ROOT / 'data/region/index.json', encoding='utf-8'))
YEARS = IDX['years']['est']
SIDO = [r['id'] for r in IDX['regions'] if r['level'] == 1 and r.get('group') is not True]
assert len(SIDO) == 17, SIDO

est = {}
for c in ALL:
    k = K5[c]
    row = {}
    a = R00['est'].get(k)  # 전국: [[사업체 5년], [종사자 5년]]
    row['00'] = [a[0][-1], a[1][-1], a[1]] if a else None
    for s in SIDO:
        x = CX.get(s, {}).get(k)
        row[s] = [x[0], x[1], x[2]] if x else None
    est[c] = row
tot = {'00': [R00['est']['0'][0][-1], R00['est']['0'][1][-1], R00['est']['0'][1]]}
for s in SIDO:
    x = C0[s]['0']; tot[s] = [x[0], x[1], x[2]]

# ───────────────────────── 3. 시군구별 국민연금 가입 법인 ─────────────────────────
# 국민연금 업종명(제10차 세세분류 이름이 대부분)을 제11차 코드로: ① 제11차 이름과 같으면 그 코드 ② 제10차 이름과 같으면 그 제10차 코드와
# 이름이 같은 제11차 코드, 없으면 같은 번호의 제11차 코드(번호가 다른 업종으로 쓰이는 경우 제외)
n10 = {}
with gzip.open(ROOT / 'data/raw/est_hist_2006_2020.csv.gz', 'rt', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f):
        c = r['분류2_코드']
        if len(c) == 6 and r['연도'] in ('2019', '2020'):
            n10[c[1:]] = r['분류2_명칭']
z11 = {z(KS[k]): k[1:] for k in KS if len(k) == 6}
z11u = {z(KS[k]): k[1:] for k in KS if len(k) in (4, 5)}  # 소분류·세분류 이름(국민연금 업종이 상위 단계로 적힌 경우)
z10 = {z(v): c for c, v in n10.items()}
claimed = {z11[z(v)] for v in n10.values() if z(v) in z11}  # 제10차 다른 업종이 이름으로 가져간 제11차 코드
# 제11차 개정에서 나뉜 업종(제10차 → 제11차): 승용차 → 내연기관·전기, 화물·특수목적 자동차 → 내연기관·전기, 축전지 → 운송장비용·기타 이차전지, 산업용 가스 → 수소·기타 산업용 가스
SPLIT = {'30121': ('30121', '30122'), '30122': ('30123', '30124'), '28202': ('28202', '28209'), '20121': ('20121', '20122')}


def to11(name):
    """(코드, 하위 세세분류 묶음, 방식). 상위 단계 이름이면 그 아래 세세분류 전부가 테마에 들 때만 테마에 넣는다."""
    q = z(name)
    if q in z11:
        return z11[q], (z11[q],), 'name11'
    c10 = z10.get(q)
    if c10:
        if c10 in SPLIT:  # 제11차에서 둘로 나뉜 업종: 두 업종이 모두 테마에 들 때만 넣는다
            return c10, SPLIT[c10], 'split'
        if c10 in K5 and c10 not in claimed and difflib.SequenceMatcher(None, q, z(NAME(c10))).ratio() >= 0.7:
            return c10, (c10,), 'num'
        return None, (), 'gone'
    if q in z11u:
        u = z11u[q]
        ch = tuple(sorted(c for c in K5 if c.startswith(u)))
        return u, ch, 'upper'
    return None, (), 'none'


rid_file = {}
for r in IDX['regions']:
    if r['level'] != 2:
        continue
    try:
        d = json.load(open(ROOT / 'data/region/r' / (r['id'] + '.json'), encoding='utf-8'))
    except FileNotFoundError:
        continue
    for b in d.get('nps') or []:
        fn = b.get('file')
        if fn and fn not in rid_file:
            rid_file[fn] = r['id']
firms_all = []
miss = defaultdict(int); how = defaultdict(int)
for fn, rid in rid_file.items():
    for x in json.load(open(ROOT / fn, encoding='utf-8')):
        name, iname, emp, since = x[0], x[1], x[2], x[5]
        c, ch, h = to11(iname); how[h] += emp
        if c is None:
            if iname != '업종 미상':
                miss[iname] += emp
            continue
        firms_all.append((rid, name, iname, emp, since, ch))

nps = {'ym': IDX['nps'].get('ym')}
ND = OUT / 'nps'
ND.mkdir(exist_ok=True)
for old in ND.glob('*.json'):
    old.unlink()
for old in OUT.glob('nps-*.json'):
    old.unlink()
def nps_file(fid, codes):
    cs = set(codes)
    sel = [x for x in firms_all if x[5] and all(c in cs for c in x[5])]
    by = defaultdict(lambda: [0, 0])
    for rid, _, _, emp, _, _ in sel:
        by[rid][0] += 1; by[rid][1] += emp
    top = sorted(sel, key=lambda x: (-x[3], x[1]))
    keep, per = [], defaultdict(int)
    for i, x in enumerate(top):  # 전국 상위 100곳과 시도마다 상위 40곳
        sd = x[0][:2]
        if i < 100 or per[sd] < 40:
            keep.append(x); per[sd] += 1
    json.dump({'ym': nps['ym'], 'sgg': {k: v for k, v in sorted(by.items())}, 'n': len(sel), 'emp': sum(x[3] for x in sel),
               'firms': [[x[1], x[0], x[2], x[3], x[4]] for x in keep]},
              open(ND / (fid + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    return [len(sel), sum(x[3] for x in sel)]


for f in FRAMES:
    for g in f['groups']:
        g['nps'] = nps_file(g['id'], g['codes'])
        for i, sb in enumerate(g.get('subs') or []):
            sb['nps'] = nps_file('%s-s%d' % (g['id'], i), sb['codes'])

meta = {'built': __import__('datetime').date.today().isoformat(), 'years': YEARS, 'sido': SIDO,
        'est_src': '국가데이터처 「전국사업체조사」 시도·산업·사업체구분별 사업체수, 종사자수(DT_1K52F01), 제11차 산업분류',
        'nps_src': '국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털)', 'nps_ym': nps['ym'],
        'nps_map': {'업종명 일치': how['name11'], '같은 번호·비슷한 이름': how['num'], '나뉜 업종': how['split'], '상위 단계 업종명': how['upper'], '대응 없음': how['gone'] + how['none']}}
names = {c: NAME(c) for c in ALL}
json.dump({'meta': meta, 'frames': FRAMES, 'names': names, 'est': est, 'tot': tot}, open(OUT / 'themes.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('frames', [(f['id'], len(f['groups'])) for f in FRAMES], 'codes', len(ALL))
print('nps firms mapped', len(firms_all), dict(how))
print('top unmapped', sorted(miss.items(), key=lambda x: -x[1])[:12])
for p in sorted(OUT.glob('*.json')) + sorted(ND.glob('*.json'))[:3]:
    print(p.name, p.stat().st_size)
print('nps files', len(list(ND.glob('*.json'))), sum(p.stat().st_size for p in ND.glob('*.json')))
