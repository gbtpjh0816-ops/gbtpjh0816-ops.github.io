"""지역 분석 화면 숫자(screen.js가 모은 것)를 data/region/r/*.json에서 따로 계산한 값과 대조한다.
- 요약 수치: 종사자·사업체·연평균 증가율·제조업 비중·입지계수·제조업 출하액·전국 대비·수출액·국민연금 가입자·등록공장
- 분석지표 표: 업종별 입지계수(두 해), 전국 내 점유율, 지역·전국 연평균 증가율, 격차, 실제 증감, 변이할당 세 효과(정수 배분이라 ±1 허용)
"""
import json, os, re
from collections import Counter, defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sim_out') + '/'
IDX = json.load(open(os.path.join(ROOT, 'data/region/index.json'), encoding='utf-8'))
YEARS = IDX['years']
FILES = {}


def F(i):
    if i not in FILES:
        FILES[i] = json.load(open(os.path.join(ROOT, 'data/region/r', i + '.json'), encoding='utf-8'))
    return FILES[i]


def val(i, ds, code, k, y):
    b = F(i).get(ds) or {}
    x = b.get(code)
    if not x or y not in YEARS[ds]:
        return None
    return x[k][YEARS[ds].index(y)]


def pnum(s):
    s = (s or '').replace(',', '').replace('−', '-').replace('+', '')
    m = re.search(r'-?\d+(\.\d+)?', s)
    return float(m.group(0)) if m else None


def r1(x, d):
    return float(f'{x:.{d}f}')


res = {'ok': Counter(), 'bad': Counter(), 'ex': defaultdict(list)}


def chk(k, rid, got, want, tol):
    if got is None or want is None:
        res['bad'][k + '_missing'] += 1
        if len(res['ex'][k]) < 10:
            res['ex'][k].append([rid, got, want])
        return
    if abs(got - want) <= tol:
        res['ok'][k] += 1
    else:
        res['bad'][k] += 1
        if len(res['ex'][k]) < 10:
            res['ex'][k].append([rid, got, want])


DSN = {'전국사업체조사': 'est', '사업체노동실태현황': 'moel', '경상북도 사업체조사': 'gbs', '광업·제조업조사': 'mmc'}
for s in json.load(open(D + 'screen.json', encoding='utf-8')):
    rid = s['id']
    R = F(rid)
    st = {x[0]: x for x in s['st']}
    ds = None
    if '종사자수' in st:
        lab = st['종사자수'][2]
        ds = next((v for k, v in DSN.items() if k in lab), None)
        y = int(re.match(r'(\d{4})', lab).group(1))
        chk('종사자수', rid, pnum(st['종사자수'][1]), val(rid, ds, '0', 1, y), 0)
        if '사업체수' in st:
            chk('사업체수', rid, pnum(st['사업체수'][1]), val(rid, ds, '0', 0, y), 0)
        m = re.search(r'(\d{2})~(\d{2})년 연평균 ([−+\-]?[\d.]+)%', lab)
        if m:
            y0, y1 = 2000 + int(m.group(1)), 2000 + int(m.group(2))
            a, b = val(rid, ds, '0', 1, y0), val(rid, ds, '0', 1, y1)
            chk('연평균', rid, pnum(m.group(3)), r1(((b / a) ** (1 / (y1 - y0)) - 1) * 100, 1), 0.051)
        if '제조업 비중' in st:
            c, t = val(rid, ds, 'C', 1, y), val(rid, ds, '0', 1, y)
            chk('제조업비중', rid, pnum(st['제조업 비중'][1]), r1(c / t * 100, 1), 0.051)
            m2 = re.search(r'입지계수 ([\d.]+)', st['제조업 비중'][2] or '')
            if m2:
                ref = '37' if ds == 'gbs' else '00'
                nc, nt = val(ref, ds, 'C', 1, y), val(ref, ds, '0', 1, y)
                chk('제조업LQ', rid, pnum(m2.group(1)), r1((c / t) / (nc / nt), 2), 0.0051)
    if '제조업 출하액' in st:
        lab = st['제조업 출하액'][2]
        y = int(re.match(r'(\d{4})', lab).group(1))
        sh = val(rid, 'mmc', 'C', 2, y)
        txt = st['제조업 출하액'][1]
        got = pnum(txt) * (1e6 if '조원' in txt else 100 if '억원' in txt else 1)
        chk('출하액', rid, got, round(sh / (1e6 if '조원' in txt else 100)) * 0 + (r1(sh / 1e6, 1) * 1e6 if '조원' in txt else round(sh / 100) * 100), 1)
        m = re.search(r'전국의 ([\d.]+)%', lab)
        if m:
            chk('출하액비중', rid, pnum(m.group(1)), r1(sh / val('00', 'mmc', 'C', 2, y) * 100, 1), 0.051)
    if '수출액' in st:
        lab = st['수출액'][2]
        y = int(re.match(r'(\d{4})', lab).group(1))
        tr = R['trade']['hs']
        yi = YEARS['trade'].index(y)
        x = sum((v[0][yi] or 0) for v in tr.values())
        nat = sum((v[0][yi] or 0) for v in F('00')['trade']['hs'].values())
        chk('수출액', rid, pnum(st['수출액'][1]), round(x / 1e5), 0)
        m = re.search(r'전국의 ([\d.]+)%', lab)
        if m:
            chk('수출비중', rid, pnum(m.group(1)), r1(x / nat * 100, 1), 0.051)
    if '국민연금 가입자' in st:
        chk('국민연금', rid, pnum(st['국민연금 가입자'][1]), sum(x['emp'] for x in R['nps']), 0)  # 2026년 7월 새 구(영종구·제물포구)는 옛 구에 나눠 붙인 합계
    if '등록공장' in st:
        chk('등록공장', rid, pnum(st['등록공장'][1]), R['factory']['n'], 0)
    # 분석지표 표
    tb = s.get('tb')
    if not tb or len(tb) < 2:
        continue
    head = tb[0]
    y0, y1 = int(re.search(r'\d{4}', head[1]).group(0)), int(re.search(r'\d{4}', head[2]).group(0))
    ref = '37' if ds == 'gbs' else '00'
    t0, t1, n0, n1 = val(rid, ds, '0', 1, y0), val(rid, ds, '0', 1, y1), val(ref, ds, '0', 1, y0), val(ref, ds, '0', 1, y1)
    G = n1 / n0 - 1
    for row in tb[1:]:
        m = re.search(r'\(([A-Z0-9]+)\)\s*$', row[0])
        if not m:
            continue
        c = m.group(1)
        e0, e1, ne0, ne1 = val(rid, ds, c, 1, y0), val(rid, ds, c, 1, y1), val(ref, ds, c, 1, y0), val(ref, ds, c, 1, y1)
        if None in (e0, e1, ne0, ne1):
            res['bad']['표_자료없음'] += 1
            continue
        lq0 = (e0 / t0) / (ne0 / n0) if t0 and ne0 else None
        lq1 = (e1 / t1) / (ne1 / n1)
        chk('표_LQ0', rid, pnum(row[1]), r1(lq0, 2) if lq0 is not None else None, 0.0051)
        chk('표_LQ1', rid, pnum(row[2]), r1(lq1, 2), 0.0051)
        chk('표_점유율', rid, pnum(row[3]), r1(e1 / ne1 * 100, 1), 0.051)
        n = y1 - y0
        if e0 > 0 and ne0 > 0:
            gr = ((e1 / e0) ** (1 / n) - 1) * 100
            gn = ((ne1 / ne0) ** (1 / n) - 1) * 100
            chk('표_지역증가율', rid, pnum(row[4]), r1(gr, 1), 0.051)
            chk('표_전국증가율', rid, pnum(row[5]), r1(gn, 1), 0.051)
            chk('표_격차', rid, pnum(row[6]), r1(gr - gn, 1), 0.051)
            g, rr = ne1 / ne0 - 1, e1 / e0 - 1
            chk('표_실제증감', rid, pnum(row[7]), e1 - e0, 0)
            chk('표_국가성장', rid, pnum(row[8]), e0 * G, 1.01)
            chk('표_산업구조', rid, pnum(row[9]), e0 * (g - G), 1.01)
            chk('표_지역할당', rid, pnum(row[10]), e0 * (rr - g), 1.01)

print('ok', dict(res['ok']))
print('bad', dict(res['bad']))
for k, v in res['ex'].items():
    print(' ', k, v[:5])
json.dump({'ok': dict(res['ok']), 'bad': dict(res['bad']), 'ex': res['ex']}, open(D + 'screen_check.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
