"""스마트 분석 해석 문장 독립 검증
- runs.jsonl(사이트 코드가 만든 문장과 계산값)을 원자료(data/region/r/*.json)에서 따로 다시 계산한 값과 대조한다.
- 1) 계산값 대조  2) 문장 속 숫자 대조  3) 문장 판단(높다·낮다, 증가·감소, 유형)과 표시된 숫자의 일치  4) 반올림 때문에 생기는 모순
"""
import json, sys, re, math
from decimal import Decimal, ROUND_HALF_UP
from collections import defaultdict, Counter

import os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'region') + '/'
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sim_out') + '/'
IDX = json.load(open(ROOT + 'index.json'))
YEARS = IDX['years']
BY = {r['id']: r for r in IDX['regions']}
FILES = {}


def F(i):
    if i not in FILES:
        FILES[i] = json.load(open(ROOT + 'r/' + i + '.json'))
    return FILES[i]


def is_group(r):
    return r.get('group') is True


def parent_of(c):
    if c == '0':
        return None
    n = len(c)
    return '0' if n == 1 else c[0] if n == 3 else c[:-1]


BLK = {}


def block(i, ds):
    k = (i, ds)
    if k in BLK:
        return BLK[k]
    f = F(i)
    b = f.get(ds)
    if not b or not isinstance(b, dict):
        BLK[k] = None
        return None
    b = {c: v for c, v in b.items() if not c.startswith('_')}
    if '0' not in b and 'T' in b:  # 경상북도 사업체조사: T가 전체산업 총계(A~S 합과 같아야 함)
        T = b.pop('T')
        top = [c for c in b if len(c) == 1]
        for si in range(len(T)):
            for y in range(len(T[si])):
                vals = [b[c][si][y] for c in top]
                if T[si][y] is not None and None not in vals and sum(vals) != T[si][y]:
                    print('경고: T와 대분류 합이 다름', i, si, y)
        b['0'] = T
    if '0' not in b:  # 경상북도 사업체조사: 대분류 합
        top = [c for c in b if parent_of(c) == '0']
        n = len(b[top[0]]) if top else 0
        yl = len(b[top[0]][0]) if n else 0
        s = []
        for si in range(n):
            row = []
            for y in range(yl):
                vals = [b[c][si][y] for c in top]
                row.append(None if any(x is None for x in vals) else sum(vals))
            s.append(row)
        b['0'] = s
        b['__synthetic0'] = True
    BLK[k] = b
    return b


def v(b, c, si, yi):
    if not b or c not in b:
        return None
    r = b[c]
    if not isinstance(r, list) or si >= len(r) or not r[si]:
        return None
    return r[si][yi] if yi < len(r[si]) else None


def lq(b, rb, c, si, yi):
    a, at, n, nt = v(b, c, si, yi), v(b, '0', si, yi), v(rb, c, si, yi), v(rb, '0', si, yi)
    if a is None or not at or not n or not nt:
        return None
    return (a / at) / (n / nt)


def ref_id(ds):
    return '37' if ds == 'gbs' else '00'


# ── JS와 같은 숫자 표기(ICU: 이진값을 그대로 반올림, 0.5는 올림) ──
def fmt(x, d=0):
    q = Decimal(x).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
    s = '{:,.{}f}'.format(q, d)
    if s.startswith('-'):
        s = s  # JS toLocaleString 은 '-' 사용
    if re.fullmatch(r'-0(\.0+)?', s):
        s = s[1:]
    return s


def signed(n, d=0):
    return ('+' if n > 0 else '−' if n < 0 else '') + fmt(abs(n), d)


def pc(x):
    return fmt(x, 1) + '%'


def num(s):
    return float(s.replace(',', '').replace('−', '-').replace('+', ''))


def ds_pick(r, code):
    cand = (['moel', 'gbs', 'mmc'] if r.get('parent') == '37' else ['moel', 'mmc']) if r['level'] == 2 else ['est', 'mmc', 'moel']
    c = code
    while c is not None:
        if c == '0' and code != '0':
            return None
        for ds in cand:
            b = block(r['id'], ds)
            if b and c in b:
                return ds, c, c == code
        if c == '0':
            break
        c = parent_of(c)
    return None


def kids_of(b, c):
    return [k for k in b if not k.startswith('_') and parent_of(k) == c]


def siblings(r):
    if is_group(r):
        return 'kw', [x['id'] for x in IDX['regions'] if is_group(x)] + ['32', '35', '39']
    if r['level'] == 1:
        return '00', [x['id'] for x in IDX['regions'] if x['level'] == 1 and not is_group(x)]
    if r['level'] == 2:
        return r['parent'], [x['id'] for x in IDX['regions'] if x['level'] == 2 and x.get('parent') == r['parent']]
    return None, []


def recompute(run):
    r = BY[run['id']]
    code, yq = run['code'], run['yq']
    pk = ds_pick(r, code)
    if not pk:
        return None
    ds, node, exact = pk
    ref = ref_id(ds)
    ys = YEARS[ds]
    b, rb = block(r['id'], ds), block(ref, ds)
    n = len(ys); i1 = n - 1; rq0, rq1 = yq.get('y0'), yq.get('y1')
    if rq0 and rq1 and rq0 > rq1:
        return {'fail': 'reverse'}
    if (rq1 and rq1 < ys[0]) or (rq0 and rq0 > ys[-1]):
        return {'fail': 'out'}
    if rq1:
        for i in range(n - 1, -1, -1):
            if ys[i] <= rq1:
                i1 = i
                break
    want1 = i1
    while i1 > 0 and v(b, node, 1, i1) is None:
        i1 -= 1
    if v(b, node, 1, i1) is None or (rq0 and ys[i1] < rq0):
        return {'fail': 'nodata'}
    if yq.get('y0'):
        i0 = i1
        for i in range(0, i1 + 1):
            if ys[i] >= yq['y0']:
                i0 = i
                break
    else:
        i0 = max(0, i1 - (yq.get('span') or 5))
    want0 = i0
    while i0 < i1 and v(b, node, 1, i0) is None:
        i0 += 1
    o = dict(ds=ds, node=node, exact=exact, ref=ref, i0=i0, i1=i1, Y0=ys[i0], Y1=ys[i1], moved=ys[want0] if i0 > want0 else None, moved1=ys[want1] if i1 < want1 else None)
    o['e1'], o['e0'], o['n1'], o['t1'] = v(b, node, 1, i1), v(b, node, 1, i0), v(b, node, 0, i1), v(b, '0', 1, i1)
    o['nE1'], o['nE0'], o['nT1'], o['nT0'] = v(rb, node, 1, i1), v(rb, node, 1, i0), v(rb, '0', 1, i1), v(rb, '0', 1, i0)
    o['isRef'] = r['id'] == ref
    if o['e1'] is not None and o['nE1']:
        o['natSh'] = o['e1'] / o['nE1'] * 100
    if o['e1'] is not None and o['t1']:
        o['regSh'] = o['e1'] / o['t1'] * 100
    if o['nE1'] and o['nT1']:
        o['refSh'] = o['nE1'] / o['nT1'] * 100
    o['lq1'], o['lq0'] = lq(b, rb, node, 1, i1), lq(b, rb, node, 1, i0)
    yrs = o['Y1'] - o['Y0']
    def growth(a, b_, n):
        if a is None or b_ is None or not n > 0 or not a > 0 or b_ < 0: return None
        return -100.0 if b_ == 0 else ((b_ / a) ** (1 / n) - 1) * 100
    g1, g2 = growth(o['e0'], o['e1'], yrs), growth(o['nE0'], o['nE1'], yrs)
    if g1 is not None: o['cg'] = g1
    if g2 is not None: o['ncg'] = g2
    if yrs > 0 and (o['e0'] or 0) > 0 and (o['nE0'] or 0) > 0 and (o['nT0'] or 0) > 0 and node != '0' and not o['isRef']:
        G = o['nT1'] / o['nT0'] - 1
        g = o['nE1'] / o['nE0'] - 1
        rr = o['e1'] / o['e0'] - 1
        o['ss'] = dict(ns=o['e0'] * G, im=o['e0'] * (g - G), rs=o['e0'] * (rr - g), d=o['e1'] - o['e0'], r=rr, g=g)
    ks = [(k, v(b, k, 1, i1)) for k in kids_of(b, node)]
    o['kids'] = sorted([x for x in ks if x[1] is not None and x[1] > 0], key=lambda x: -x[1])
    # 순위(형제 지역 파일에서 직접)
    par, sibs = siblings(r)
    if par and not (ds == 'gbs' and r['level'] != 2):
        rows = []
        for sid in sibs:
            try:
                sb = block(sid, ds)
            except FileNotFoundError:
                continue
            if not sb:
                continue
            e = v(sb, node, 1, i1)
            if e is None:
                continue
            tot = v(sb, '0', 1, i1)
            rows.append((sid, e, e / tot if tot else None))
        mine = [x for x in rows if x[0] == r['id']]
        if mine:
            me = mine[0]
            k1 = 1 + sum(1 for x in rows if x[1] > me[1])
            ties1 = sum(1 for x in rows if x[1] == me[1]) - 1
            k2 = 1 + sum(1 for x in rows if x[2] is not None and me[2] is not None and x[2] > me[2])
            ties2 = sum(1 for x in rows if me[2] is not None and x[2] == me[2]) - 1
            cf = ROOT + 'c/' + ds + '-' + par + ('-x' if len(node) >= 4 else '') + '.json'
            try:
                allids = len(json.load(open(cf)))
            except Exception:
                allids = len(rows)
            o['rank'] = dict(n=len(rows), all=allids, e=k1, s=k2, ties=ties1, ties2=ties2, kind='시도' if par == '00' else '5극3특' if par == 'kw' else '시군구')
    return o


def close(a, b, tol=1e-6):
    if a is None or b is None:
        return a is None and b is None
    return abs(a - b) <= tol * max(1, abs(a), abs(b))


ISS = defaultdict(list)


def flag(kind, run, msg):
    ISS[kind].append((run['id'], run['code'], json.dumps(run['yq'], ensure_ascii=False), msg))


def texts(run, key):
    out = []
    for s in run['secs'] or []:
        if s['key'] == key:
            for it in s['list']:
                out.append(it['g'])
                for sub in it.get('sub') or []:
                    out.append(sub[0])
    return out


def ptexts(run, key):
    out = []
    for s in run['secs'] or []:
        if s['key'] == key:
            for it in s['list']:
                out.append(it['p'])
                for sub in it.get('sub') or []:
                    out.append(sub[1])
    return out


def won_v(t):
    # '1억 9,900만 원' → 199(백만 원), '8,500만 원' → 85, '−3백만 원' → −3
    t = t.strip()
    m = re.fullmatch(r'([−-]?[\d,]+)백만 원', t)
    if m:
        return num(m.group(1).replace('−', '-'))
    m = re.fullmatch(r'(?:([\d,]+)억)? ?(?:([\d,]+)만)? 원', t)
    if not m or not (m.group(1) or m.group(2)):
        return None
    return (num(m.group(1)) * 100 if m.group(1) else 0) + (num(m.group(2)) / 100 if m.group(2) else 0)


def lq_word(x):
    return '특화' if x >= 1.25 else '다소 높은' if x >= 1 else '다소 낮은' if x >= 0.75 else '크게 낮은'


def check(run):
    o = run['o']
    if run.get('err'):
        flag('실행 오류', run, run['err'][:200])
        return
    q = recompute(run)
    if q is None and o is None:
        return
    if q is not None and q.get('fail'):
        if not (o and o.get('fail')):
            flag('기간 검사 누락(계산하면 안 되는 기간을 계산)', run, 'verify=%s site=%s' % (q['fail'], 'computed'))
        return
    if o is not None and o.get('fail'):
        flag('기간 검사 과잉(계산해야 할 기간을 거부)', run, o['fail'][:80])
        return
    if (q is None) != (o is None):
        flag('계산 대상 불일치', run, 'site=%s verify=%s' % (o is not None, q is not None))
        return
    # 1) 계산값 대조
    for k in ['ds', 'node', 'Y0', 'Y1', 'moved', 'moved1', 'exact']:
        if o.get(k) != q.get(k):
            flag('기준(자료·업종·기간) 불일치', run, '%s site=%s verify=%s' % (k, o.get(k), q.get(k)))
    for k in ['e1', 'e0', 'n1', 't1', 'nE1', 'nE0', 'nT1', 'nT0', 'natSh', 'regSh', 'refSh', 'lq1', 'lq0', 'cg', 'ncg']:
        if not close(o.get(k), q.get(k)):
            flag('계산값 불일치', run, '%s site=%s verify=%s' % (k, o.get(k), q.get(k)))
    if (o.get('ss') is None) != (q.get('ss') is None):
        flag('계산값 불일치', run, 'ss 유무 site=%s verify=%s' % (o.get('ss') is not None, q.get('ss') is not None))
    elif q.get('ss'):
        for k in ['ns', 'im', 'rs', 'd']:
            if not close(o['ss'][k], q['ss'][k]):
                flag('계산값 불일치', run, 'ss.%s site=%s verify=%s' % (k, o['ss'][k], q['ss'][k]))
    if [x[0] for x in o.get('kids', [])[:3]] != [k for k, _ in q['kids'][:3]]:
        flag('계산값 불일치', run, 'kids top3 site=%s verify=%s' % ([x[0] for x in o.get('kids', [])[:3]], [k for k, _ in q['kids'][:3]]))
    rk_o, rk_q = o.get('rank'), q.get('rank')
    if rk_o and rk_q:
        if rk_o['n'] != rk_q['n'] or rk_o['e'] != rk_q['e'] or (q['node'] != '0' and rk_o['s'] != rk_q['s']) or rk_o.get('all') != rk_q['all']:
            flag('순위 불일치', run, 'site=%s verify=%s' % ({k: rk_o.get(k) for k in ['n', 'all', 'e', 's']}, {k: rk_q[k] for k in ['n', 'all', 'e', 's']}))
    elif bool(rk_o) != bool(rk_q):
        flag('순위 유무 불일치', run, 'site=%s verify=%s' % (bool(rk_o), bool(rk_q)))

    allg = ' '.join(t for s in run['secs'] or [] for it in s['list'] for t in [it['g'], it['p']] + [x for sub in it.get('sub') or [] for x in sub])
    evs = ' '.join(' '.join(r_) for r_ in (run['ev'] or []))
    if q['ref'] != '00' and '국가성장효과' in allg + evs:
        flag('F05 기준지역이 경상북도인데 국가성장효과로 표기', run, allg[:60])
    if re.search(r'고유 요인이 (긍정|부정)적으로 작용', allg):
        flag('F06 지역할당효과를 원인으로 단정', run, re.search(r'.{0,30}고유 요인이.{0,20}', allg).group(0))
    for s_ in run['secs'] or []:
        m_ = re.search(r'(\d{4})년', s_['h'])
        yrs_ = [int(x) for x in re.findall(r'(\d{4})년', s_['h'])]
        for y_ in yrs_:
            if y_ < q['Y0'] or y_ > q['Y1']:
                flag('F04 분석 기간 밖 연도 사용', run, '%s (기간 %d~%d)' % (s_['h'], q['Y0'], q['Y1']))
    for g_ in texts(run, 'dist') + texts(run, 'trade'):
        if g_.startswith('- 참고(분석 기간 뒤 최신 자료): '):  # 기간 밖임을 밝힌 참고 줄
            continue
        for y_ in [int(x) for x in re.findall(r'(20\d{2})(?:년|~)', g_)]:
            if y_ < q['Y0'] or y_ > q['Y1']:
                flag('F04 분석 기간 밖 연도 사용', run, '%s (기간 %d~%d)' % (g_[:60], q['Y0'], q['Y1']))
                break
    if q['ds'] == 'gbs' and run['o'].get('t1') is not None and q['t1'] is not None and run['o']['t1'] != q['t1']:
        flag('F01 경상북도 사업체조사 총계 불일치', run, 'site=%s T=%s' % (run['o']['t1'], q['t1']))
    R = run['title'].split(' 통계 해석')[0] if run.get('title') else ''
    # 2) 표기 이상: 0에 부호(−0.0, +0.0, −0명, +0명)
    for m in re.finditer(r'[−+]0(?:\.0+)?(?:%p|%|명)', allg):
        flag('표기: 0에 부호', run, allg[max(0, m.start() - 30):m.end() + 5])
    if '%%' in allg or '미만%' in allg:
        flag('표기: % 중복', run, allg[:80])
    # 기준 지역 자신과 비교하는 문장
    if q['isRef'] and re.search(r'(전국|경상북도) 평균\(', allg):
        flag('판단 오류: 기준 지역이 자기 자신과 비교', run, re.search(r'.{0,40}(전국|경상북도) 평균\(.{0,20}', allg).group(0))
    def shown(x, d):
        return float(fmt(x, d).replace(',', ''))
    # 규모: 지역 비중 대 기준 평균
    for g in texts(run, 'size'):
        m = re.search(r'비중은 ([\d.,]+)%로 (.+?) 평균\(([\d.,]+)%\)(?:보다 (높음|낮음)|과 같음)', g)
        if m:
            a_, b_ = num(m.group(1)), num(m.group(3)); w = m.group(4) or '같음'
            exp = '높음' if a_ > b_ else '낮음' if a_ < b_ else '같음'
            if exp != w:
                flag('판단 불일치: 지역 비중 높음/낮음(표시값 기준)', run, m.group(0))
            if not close(a_, round(q['regSh'], len(m.group(1).split('.')[-1])), 1e-9) and abs(a_ - q['regSh']) > 0.051:
                flag('수치 불일치: 지역 비중', run, '%s (계산 %.3f)' % (m.group(0), q['regSh']))
    # 추이: 증감·증가율·격차
    for g in texts(run, 'trend'):
        m2 = re.search(r'([\d,]+)명에서 (\d{4})년 ([\d,]+)명으로 ([\d,]+)명(?:\(([^)]*)\))? (증가|감소)', g)
        if m2:
            e0, e1, dd = num(m2.group(1)), num(m2.group(3)), num(m2.group(4))
            if e1 - e0 != (dd if m2.group(6) == '증가' else -dd):
                flag('판단 불일치: 증감', run, m2.group(0))
            if e0 != q['e0'] or e1 != q['e1']:
                flag('수치 불일치: 종사자', run, m2.group(0))
        m0 = re.search(r'연평균 증가율 ([+−]?[\d.,]+)%', g)
        if m0 and q.get('cg') is not None:
            disp = num(m0.group(1)); d = len(m0.group(1).split('.')[-1])
            if abs(disp - shown(q['cg'], d)) > 1e-9:
                flag('수치 불일치: 연평균 증가율', run, '%s (계산 %.4f)' % (m0.group(0), q['cg']))
        m = re.search(r'연평균 증가율은 ([+−]?[\d.,]+)%(?:\(.+? ([+−]?[\d.,]+)%\))?로, .+?(같음|([\d.,]+)%p (높음|낮음))', g)
        if m and q.get('cg') is not None:
            nc = num(m.group(1))
            cgd = num(m.group(2)) if m.group(2) else None
            if cgd is None:  # 지역 값은 첫 문장에 보인 값
                for g0 in texts(run, 'trend'):
                    mm = re.search(r'연평균 증가율 ([+−]?[\d.,]+)%', g0)
                    if mm: cgd = num(mm.group(1))
            if abs(nc - shown(q['ncg'], len(m.group(1).split('.')[-1]))) > 1e-9:
                flag('수치 불일치: 기준 지역 연평균 증가율', run, '%s (계산 %.4f)' % (m.group(0)[:60], q['ncg']))
            diff = round(cgd - nc, 4)
            if m.group(3) == '같음':
                if diff != 0: flag('판단 불일치: 증가율 같음', run, m.group(0))
            else:
                gapd = num(m.group(4)); gk = len(m.group(4).split('.')[-1]) if '.' in m.group(4) else 0
                raw = q['cg'] - q['ncg']  # 3차 수정: 격차는 반올림 전 값으로 계산
                if abs(shown(abs(raw), gk) - gapd) > 1e-9:
                    flag('수치 불일치: 증가율 격차(반올림 전 값 기준)', run, '%s / 계산 %.4f' % (m.group(0)[:90], raw))
                if (raw > 0) != (m.group(5) == '높음') or (diff > 0) != (m.group(5) == '높음'):
                    flag('판단 불일치: 증가율 높음/낮음', run, m.group(0))
    # 입지계수
    for g in texts(run, 'lq'):
        m = re.search(r'입지계수\(LQ\)는 ([\d.,]+)(?:으로|로) .+? 평균\(1\.00\)(보다 높아 특화 업종에 해당|보다 다소 높은 수준|과 비슷한 수준|보다 다소 낮은 수준|보다 크게 낮은 수준)', g)
        if m:
            disp = num(m.group(1))
            if abs(disp - shown(q['lq1'], 2)) > 1e-9:
                flag('수치 불일치: 입지계수', run, '%s (계산 %.4f)' % (m.group(0)[:60], q['lq1']))
            exp = '보다 높아 특화 업종에 해당' if disp >= 1.25 else '보다 다소 높은 수준' if disp >= 1.05 else '과 비슷한 수준' if disp >= 0.95 else '보다 다소 낮은 수준' if disp >= 0.8 else '보다 크게 낮은 수준'
            if exp != m.group(2):
                flag('판단 불일치: 입지계수 수준(표시값 기준)', run, m.group(0)[:100])
        if '특화·' in g:
            flag('용어 불일치: 업종 유형에 “특화” 사용', run, g[:80])
        mq = re.search(r'‘집적 평균·(성장 우위|성장 열위)’ 업종', g)
        if mq and q.get('lq1') is not None and not (0.95 <= shown(q['lq1'], 2) < 1.05):
            flag('판단 불일치: 집적 평균인데 입지계수가 0.95~1.05 밖', run, '%s (표시 %s)' % (mq.group(0), fmt(q['lq1'], 2)))
        m = re.search(r'‘(집적 우위|집적 열위)·(성장 우위|성장 열위)’ 업종: 입지계수(?:가|는) 1\.00 (이상|미만)', g)
        if m and q.get('lq1') is not None and 0.95 <= shown(q['lq1'], 2) < 1.05:
            flag('판단 불일치: 입지계수 0.95~1.05인데 집적 우위/열위로 단정', run, '%s (표시 %s)' % (m.group(0), fmt(q['lq1'], 2)))
        if m and q.get('lq1') is not None:
            lqd = shown(q['lq1'], 2)
            if (lqd >= 1) != (m.group(1) == '집적 우위') or (lqd >= 1) != (m.group(3) == '이상'):
                flag('판단 불일치: 업종 유형과 표시된 입지계수', run, '%s (표시 %s)' % (m.group(0), fmt(q['lq1'], 2)))
            mh = re.search(r'\(연평균 .+? ([+−]?[\d.,]+)%, (?:전국|경상북도) ([+−]?[\d.,]+)%', g)
            if mh:
                a_, b_ = num(mh.group(1)), num(mh.group(2))
                if a_ == b_ or (a_ > b_) != (m.group(2) == '성장 우위'):
                    flag('판단 불일치: 성장 우위/열위와 표시된 증가율', run, '%s %s' % (m.group(0), mh.group(0)))
        m = re.search(r'(\d{4})년 ([\d.]+)에서 (\d{4})년 ([\d.]+)(?:으로|로) (상승|하락)', g)
        if m:
            a0, a1 = num(m.group(2)), num(m.group(4))
            if a0 == a1 or (a1 > a0) != (m.group(5) == '상승'):
                flag('판단 불일치: 입지계수 상승/하락', run, m.group(0))
    # 변이할당
    for g in texts(run, 'ss'):
        m = re.search(r'종사자 증감\(([+−]?[\d,]+)명\)은 국가성장효과 ([+−]?[\d,]+)명, 산업구조효과 ([+−]?[\d,]+)명, 지역할당효과 ([+−]?[\d,]+)명', g)
        if m:
            d, a_, b_, c_ = (num(m.group(i)) for i in range(1, 5))
            if a_ + b_ + c_ != d:
                flag('반올림 모순: 변이할당 세 효과의 합 ≠ 실제 증감', run, '%s (합 %s)' % (m.group(0), fmt(a_ + b_ + c_)))
            for k_, v_ in [('ns', a_), ('im', b_), ('rs', c_)]:
                if abs(v_ - q['ss'][k_]) >= 1.0:
                    flag('수치 불일치: 변이할당 %s' % k_, run, '%s (계산 %.2f)' % (m.group(0)[:60], q['ss'][k_]))
            sub = [x for x in texts(run, 'ss') if '지역할당효과가' in x]
            if sub:
                t = sub[0]
                if (c_ > 0 and '양(+)' not in t) or (c_ < 0 and '음(−)' not in t) or (c_ == 0 and '0인 것은' not in t and '0이라는 것은' not in t):
                    flag('판단 불일치: 지역할당효과 부호 설명', run, t[:80])
                # 증감률 대소 표현: 지역(앞)·기준(뒤) 표시값으로 높았·낮았·같았 판단, 0명인데 값이 다르면 '1명에 못 미치' 설명이 있어야 함
                mc = re.search(r'증감률\(.+? ([+−]?[\d.,]+)%\)이 .+?\(([+−]?[\d.,]+)%\)(보다 높았|보다 낮았|[과와] 같았)', t)
                if mc:
                    ra, rb, w = num(mc.group(1)), num(mc.group(2)), mc.group(3)
                    exp = '보다 높았' if ra > rb else '보다 낮았' if ra < rb else '같았'
                    if not w.endswith(exp):
                        flag('판단 불일치: 지역할당 증감률 대소', run, mc.group(0))
                    if c_ > 0 and ra <= rb or c_ < 0 and ra >= rb:
                        flag('판단 불일치: 지역할당 부호와 증감률 대소', run, mc.group(0))
                    if c_ == 0 and ra != rb and '1명에 못 미치' not in t:
                        flag('판단 불일치: 0명인데 증감률 다름(설명 없음)', run, t[:80])
                mg = re.search(r'에서 ([+−]?[\d.,]+)% 변할 때 .+? ([+−]?[\d.,]+)% 변해 (더 빠르게 늘었고|.+? 달리 늘었고|덜 줄었고|더 많이 줄었고|덜 늘었고|.+? 달리 줄었고|같은 비율로)', t)
                if mg:
                    gg, rr = num(mg.group(1)), num(mg.group(2)); w = mg.group(3)
                    ok = (c_ > 0 and rr > gg) or (c_ < 0 and rr < gg) or (c_ == 0)
                    if not ok:
                        flag('판단 불일치: 지역할당 설명의 증가율 대소', run, mg.group(0))
                    if ('늘었고' in w and rr < 0) or ('줄었고' in w and rr > 0):
                        flag('판단 불일치: 늘었다/줄었다와 증가율 부호', run, mg.group(0))
    # 생산성
    for g in texts(run, 'prod'):
        m = re.search(r'부가가치율\(부가가치 ÷ 출하액\)은 ([\d.,]+)%로 전국\(([\d.,]+)%\)(보다 높음|보다 낮음|과 같음)', g)
        if m:
            a_, b_ = num(m.group(1)), num(m.group(2))
            exp = '보다 높음' if a_ > b_ else '보다 낮음' if a_ < b_ else '과 같음'
            if exp != m.group(3): flag('판단 불일치: 부가가치율', run, m.group(0))
        W = r'((?:[\d,]+억)? ?(?:[\d,]+만)? 원|[−-]?[\d,]+백만 원)'
        m = re.search(r'1인당 부가가치는 ' + W + r'으로 전국\(' + W + r'\)의 ([\d,]+)% 수준', g)
        if m:
            a_, b_, p_ = won_v(m.group(1)), won_v(m.group(2)), num(m.group(3))
            if a_ is None or b_ is None:
                flag('표기: 1인당 부가가치 금액 형식', run, m.group(0))
                continue
            if b_ and fmt(a_ / b_ * 100, 0).replace(',', '') != m.group(3).replace(',', ''):
                flag('반올림 모순: 1인당 부가가치 비율', run, '%s (표시값으로 계산 %.1f%%)' % (m.group(0), a_ / b_ * 100))
    # 수출
    for t in ptexts(run, 'trade'):
        m = re.search(r'([+−]?[\d.,]+)%로 전국\(([+−]?[\d.,]+)%\)(보다 높다|보다 낮다|과 같다)', t)
        if m:
            a_, b_ = num(m.group(1)), num(m.group(2))
            exp = '보다 높다' if a_ > b_ else '보다 낮다' if a_ < b_ else '과 같다'
            if exp != m.group(3): flag('판단 불일치: 수출 증가율', run, m.group(0))
    # 핵심 요약: 본문과 같은 값인지
    for g in texts(run, 'sum'):
        m = re.search(r'규모: (\d{4})년 종사자 ([\d,]+)명', g)
        if m and (int(m.group(1)) != q['Y1'] or num(m.group(2)) != q['e1']):
            flag('요약 불일치: 종사자', run, m.group(0))
        m = re.search(r'특화도: 입지계수 ([\d.]+)\(([^)]+)\)', g)
        if m and q.get('lq1') is not None:
            d_ = num(m.group(1))
            if abs(d_ - shown(q['lq1'], 2)) > 1e-9:
                flag('요약 불일치: 입지계수', run, m.group(0))
            ew = '특화' if d_ >= 1.25 else '평균보다 다소 높음' if d_ >= 1.05 else '평균 수준' if d_ >= 0.95 else '평균보다 다소 낮음' if d_ >= 0.8 else '평균보다 크게 낮음'
            if ew != m.group(2):
                flag('요약 불일치: 입지계수 수준', run, m.group(0))
        m = re.search(r'추세: .+? 연평균 ([+−]?[\d.,]+)%', g)
        if m and q.get('cg') is not None and abs(num(m.group(1)) - shown(q['cg'], len(m.group(1).split('.')[-1]) if '.' in m.group(1) else 0)) > 1e-9:
            flag('요약 불일치: 연평균 증가율', run, m.group(0))
    body = ' '.join(t for s in run['secs'] or [] if s['key'] != 'sum' for it in s['list'] for t in [it['g']])
    for g in texts(run, 'sum'):
        for qn in re.findall(r'‘([^’]+)’ 유형', g):
            if '‘' + qn + '’' not in body:
                flag('요약 불일치: 업종 유형이 본문에 없음', run, qn)
    # 세부 업종·지역 분포 비중 합
    # 3차 수정: 비중은 반올림 전 값으로 계산해 반올림(합을 맞추려고 끝자리를 바꾸지 않음)
    for g in texts(run, 'kids'):
        ps = [num(x) for x in re.findall(r'\(([\d.,]+)%\)', g)]
        exp = [shown(x[1] / q['e1'] * 100, 1) for x in (q.get('kids') or [])[:len(ps)]] if q.get('e1') else []
        if ps and exp and any(abs(a - b) > 1e-9 for a, b in zip(ps, exp)):
            flag('수치 불일치: 세부 업종 비중', run, '%s / 계산 %s' % (g[:100], exp))
    dq = o.get('dist') or {}
    for g in texts(run, 'dist'):
        if '순으로' in g and dq.get('top') and dq.get('sum'):
            ps = [num(x) for x in re.findall(r'\(([\d.,]+)%\)', g)]
            exp = [shown(x[1] / dq['sum'] * 100, 1) for x in dq['top'][:len(ps)]]
            if any(abs(a - b) > 1e-9 for a, b in zip(ps, exp)):
                flag('수치 불일치: 지역 분포 비중', run, '%s / 계산 %s' % (g[:100], exp))
        m = re.search(r'상위 3곳이 ([\d.,]+)%를 차지', g)
        if m and dq.get('top') and dq.get('sum'):
            exp = shown(sum(x[1] for x in dq['top'][:3]) / dq['sum'] * 100, 1)
            if abs(exp - num(m.group(1))) > 1e-9:
                flag('수치 불일치: 상위 3곳 합(반올림 전 값 기준)', run, '%s / 계산 %s' % (m.group(0), exp))
    # 순위 문장
    if rk_q:
        def rtxt(k, tie):
            some = rk_q['n'] < rk_q['all']
            unit = ('5극3특 ' + ('가운데 공표된 ' if some else '') + '%d곳' % rk_q['n']) if rk_q['kind'] == '5극3특' else (('공표된 ' if some else '') + '%d개 %s' % (rk_q['n'], rk_q['kind']))
            return unit + ' 중 ' + ('공동 ' if tie else '') + '%d위' % k
        for g in texts(run, 'size'):
            if '위)' in g:
                mm = re.search(r'\(([^()]*위)\)', g)
                if mm and mm.group(1) != rtxt(rk_q['e'], rk_q['ties'] > 0):
                    flag('순위 문장 불일치(종사자)', run, '문장: %s / 독립 계산: %s' % (mm.group(1), rtxt(rk_q['e'], rk_q['ties'] > 0)))
        for g in texts(run, 'lq'):
            if '입지계수(LQ)는' in g and '위)' in g:
                mm = re.search(r'\(([^()]*위)\)', g)
                if mm and mm.group(1) != rtxt(rk_q['s'], rk_q['ties2'] > 0):
                    flag('순위 문장 불일치(입지계수)', run, '문장: %s / 독립 계산: %s' % (mm.group(1), rtxt(rk_q['s'], rk_q['ties2'] > 0)))
    return q


def main():
    n = 0
    import sys
    for line in open(D + (sys.argv[1] if len(sys.argv) > 1 else 'runs.jsonl'), encoding='utf-8'):
        run = json.loads(line)
        n += 1
        check(run)
    print('검증한 보고서', n)
    order = sorted(ISS.items(), key=lambda kv: (kv[0].startswith('['), -len(kv[1])))
    rep = {}
    for k, L in order:
        print('\n■ %s: %d건' % (k, len(L)))
        for x in L[:6]:
            print('   ', x)
        rep[k] = L
    json.dump(rep, open(D + 'issues.json', 'w'), ensure_ascii=False)


main()
