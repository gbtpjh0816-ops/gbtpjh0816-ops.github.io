"""묶음 업종('@') 값 독립 계산 대조(gsim.js 결과 ↔ 이 파일의 계산).
규칙(사이트 설명과 같음): 그 해에 그 단계가 공표되면 공표값(목록에 없으면 0, 비공개면 빼고 적음),
공표되지 않은 단계·해는 보완 추정을 켠 경우 가장 가까운 상위 공표 업종 × 구성비(전국사업체조사, 시군구는 소속 시도, 가장 가까운 해).
광업·제조업조사는 추정하지 않고 하나라도 비공개면 그 해는 비공개. 모든 구성 업종이 비공개이거나 계산 불가 업종이 있으면 비공개.
"""
import json, os, math
from collections import Counter, defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sim_out') + '/'
IDX = json.load(open(os.path.join(ROOT, 'data/region/index.json'), encoding='utf-8'))
BY = {r['id']: r for r in IDX['regions']}
FILES = {}


def F(i):
    if i not in FILES:
        FILES[i] = json.load(open(os.path.join(ROOT, 'data/region/r', i + '.json'), encoding='utf-8'))
    return FILES[i]


def parent_of(c):
    if c == '0':
        return None
    n = len(c)
    return '0' if n == 1 else c[0] if n == 3 else c[:-1]


def jsround(x):
    return math.floor(x + 0.5)


def blk(i, ds):
    b = dict(F(i).get(ds) or {})
    if ds == 'gbs' and '0' not in b and 'T' in b:
        b.pop('T')  # 경북 사업체조사의 'T'는 전체 합계(업종 목록에서 뺌)
    return b


def group(i, ds, codes, est):
    b = blk(i, ds)
    if not b:
        return None
    ys = IDX['years'][ds]
    first = next((k for k in b if b[k] and b[k][0]), None)
    if not codes or not first:
        return None
    ns, yl = len(b[first]), len(b[first][0])
    strict = ds == 'mmc'
    R = BY[i]
    src = R['parent'] if R['level'] == 2 and R.get('group') is not True else i
    sb = F(src).get('est') if src in BY else None
    sys_ = IDX['years']['est']

    def lvpub(ln, yi):
        return any(len(c) == ln and b[c][1] and b[c][1][yi] is not None for c in b if len(b[c]) > 1)

    def share(c, a, si, y):
        if not sb or c not in sb or a not in sb or not sb[c][si]:
            return None
        best = None
        for k, yy in enumerate(sys_):
            x, t = sb[c][si][k], sb[a][si][k]
            if x is not None and t:
                d = abs(yy - y)
                if best is None or d < best[2] or (d == best[2] and yy > best[1]):
                    best = (x / t, yy, d)
        return best

    def val(c, si, yi):
        if lvpub(len(c), yi):
            return (b[c][si][yi] if c in b and b[c][si] else 0), False
        if strict or not est:
            return None, True
        a = parent_of(c)
        while a and a != '0':
            if lvpub(len(a), yi):
                if a not in b or not b[a][si]:
                    return 0, False
                if b[a][si][yi] is None:
                    a = parent_of(a)
                    continue
                sh = share(c, a, si, ys[yi])
                if not sh:
                    return None, False
                return b[a][si][yi] * sh[0], False
            a = parent_of(a)
        return None, True

    out, ok = [], False
    for si in range(ns):
        row = []
        for y in range(yl):
            t, nul, none = 0, 0, 0
            for c in codes:
                v, nn = val(c, si, y)
                if v is None:
                    nul += 1
                    none += nn
                else:
                    t += v
            bad = nul == len(codes) or (strict and nul) or none > 0
            row.append(None if bad else jsround(t))
            ok = ok or not bad
        out.append(row)
    return out if ok else None


res = Counter()
ex = defaultdict(list)
for r in json.load(open(D + 'gsim.json', encoding='utf-8')):
    mine = group(r['id'], r['ds'], r['codes'], r['est'])
    k = r['ds'] + ('_추정켬' if r['est'] else '_추정끔')
    res[k + '_checked'] += 1
    if mine != r['v']:
        res[k + '_bad'] += 1
        if len(ex[k]) < 6:
            ex[k].append([r['g'], r['id'], mine, r['v']])
print(dict(res))
for k, v in ex.items():
    print(k, json.dumps(v, ensure_ascii=False)[:900])
