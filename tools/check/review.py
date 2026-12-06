"""스마트 분석 보고서 내용 검토(문장 품질·표현·해석 위험): sim2.js가 만든 runs2.jsonl을 읽어 규칙별로 걸린 보고서를 센다.
숫자 대조(verify.py)와 달리, 읽는 사람 입장에서 걸리는 곳을 찾는다.
실행: python3 tools/check/review.py  → sim_out/review.json, 화면에 요약
"""
import json, re, os
from collections import Counter, defaultdict

D = os.path.dirname(os.path.abspath(__file__)) + '/sim_out/'
runs = [json.loads(l) for l in open(D + 'runs2.jsonl', encoding='utf-8')]
IDX = json.load(open(os.path.join(D, '..', '..', '..', 'data', 'region', 'index.json'), encoding='utf-8'))
RN = {r['id']: r['name'] for r in IDX['regions']}
hit = defaultdict(list)
stat = Counter()


def add(rule, run, msg):
    stat[rule] += 1
    if len(hit[rule]) < 12:
        hit[rule].append({'id': run['id'], 'name': RN.get(run['id'], run['id']), 'code': run['code'], 'yq': run['yq'], 'msg': msg})


def jong(ch):
    c = ord(ch) - 0xAC00
    return None if c < 0 or c > 11171 else c % 28


def josa_ok(word, j):
    last = next((c for c in reversed(word) if '가' <= c <= '힣' or c.isdigit() or c.isalpha()), None)
    if last is None or not ('가' <= last <= '힣'):
        return True
    t = jong(last)
    pairs = {'은': True, '는': False, '이': True, '가': False, '을': True, '를': False, '과': True, '와': False}
    if j in pairs:
        return (t != 0) == pairs[j]
    if j == '으로':
        return t not in (0, 8)
    if j == '로':
        return t in (0, 8)
    return True


ok_runs = [r for r in runs if r.get('secs')]
stat['runs'] = len(runs); stat['with_report'] = len(ok_runs)
for r in runs:
    if r.get('err'):
        add('E0 계산 오류', r, r['err'][:160])
    elif not r.get('secs') and not (r.get('o') or {}).get('fail'):
        add('E1 보고서 없음(실패)', r, '결과 없음(화면은 「상위 업종 통계가 공표되지 않아 보고서를 만들 수 없습니다」 안내)')
    elif not r.get('secs'):
        add('E2 공표값 없음 안내(정상)', r, r['o']['fail'])
for r in ok_runs:
    o = r['o'] or {}
    paras = [it for s in r['secs'] for it in s['list']]
    P = [it['p'] for it in paras if it.get('p')] + [x for it in paras for x in (it.get('sub') or []) if isinstance(x, str)]
    G = [it['g'] for it in paras if it.get('g')]
    allt = ' '.join(P + G + [r.get('title') or ''] + [' '.join(map(str, e)) for e in (r.get('ev') or [])])
    # 1) 표기 이상
    for pat, nm in [(r'NaN|undefined|null|Infinity', '값 없음 표기'), (r'[−-]0(\.0+)?(%|명|개|%p)(?!\d)', '−0 표기'), (r'\+0(\.0+)?(%|명|개|%p)(?!\d)', '+0 표기'),
                    (r'\(\s*\)', '빈 괄호'), (r'  +', '겹친 빈칸'), (r' [,.]', '빈칸 뒤 문장부호'), (r'\.\.', '마침표 둘')]:
        m = re.search(pat, allt)
        if m:
            add('F ' + nm, r, allt[max(0, m.start() - 40): m.end() + 40])
    # 2) 문장 길이(서술형 120자, 개조식 95자 넘으면 읽기 어려움)
    for t in P:
        for sent in re.split(r'(?<=다\.)\s', t):
            if len(sent) > 120:
                add('L 긴 문장(서술형 120자 초과)', r, sent)
    for t in G:
        if len(t) > 95:
            add('L 긴 항목(개조식 95자 초과)', r, t)
    # 3) 같은 문장 반복
    cnt = Counter(P)
    for t, n in cnt.items():
        if n > 1:
            add('R 같은 문장 반복', r, t)
    # 4) 문장 끝 단조로움: 서술형 문장 끝이 모두 '~이다.'
    ends = [re.findall(r'(\S{1,3}다\.)', t)[-1] if re.findall(r'(\S{1,3}다\.)', t) else '' for t in P]
    if len(ends) >= 5 and sum(1 for e in ends if e.endswith('이다.')) / len(ends) >= 0.7:
        add('S 문장 끝 단조(~이다. 70% 이상)', r, ' / '.join(ends[:8]))
    # 5) 조사: 지역·업종 이름 바로 뒤
    names = set([RN.get(r['id'], ''), o.get('name') or '', o.get('refName') or ''])
    for nm in [n for n in names if n and len(n) >= 2]:
        for m in re.finditer(re.escape(nm) + r'(은|는|이|가|을|를|과|와|으로|로)(?=[\s,.])', allt):
            if not josa_ok(nm, m.group(1)):
                add('J 조사 어긋남', r, allt[max(0, m.start() - 10): m.end() + 10])
    # 6) 작은 규모에서 큰 증감률 단정
    e0, e1 = o.get('e0'), o.get('e1')
    if e0 is not None and e1 is not None and e0 > 0:
        g = (e1 / e0 - 1) * 100
        if min(e0, e1) < 50 and abs(g) >= 30:
            warned = any('작' in w or '규모' in w or '주의' in w for w in (r.get('warn') or []))
            add('Q 작은 규모 큰 증감(' + ('경고 있음' if warned else '경고 없음') + ')', r, f'{e0}→{e1}명 {g:+.1f}%')
    # 7) 입지계수 경계값(0.95~1.05)을 '특화'·'낮음'으로 단정
    lq1 = o.get('lq1')
    if lq1 is not None and 0.95 <= lq1 < 1.05:
        for t in P:
            if '입지계수' in t and re.search(r'특화|높|낮', t) and not re.search(r'비슷|평균 수준|차이가 크지', t):
                add('Q 입지계수 1 근처 단정', r, f'LQ {lq1:.3f}: ' + t[:120])
                break
    # 8) 기간을 바꿨는데 설명이 없는 경우
    yq = r.get('yq') or {}
    if (yq.get('y0') and o.get('Y0') and yq['y0'] != o['Y0']) or (yq.get('y1') and o.get('Y1') and yq['y1'] != o['Y1']):
        if not any('년' in w and ('바꿨' in w or '없어' in w or '대신' in w or '공표' in w or '부터라' in w or '까지라' in w) for w in (r.get('warn') or [])):
            add('T 요청 기간 변경 설명 없음', r, f"요청 {yq} → {o.get('Y0')}~{o.get('Y1')}, warn={r.get('warn')}")
    # 9) 옛 기관명
    if re.search(r'(?<!옛 )통계청', allt):
        add('N 옛 기관명(통계청) 단독 사용', r, allt[max(0, allt.find('통계청') - 30): allt.find('통계청') + 20])
    # 10) 구성: 단락 수
    keys = [s['key'] for s in r['secs']]
    stat['sec:' + ','.join(keys)] += 1
    if len(keys) <= 2:
        add('C 단락 2개 이하(빈약한 보고서)', r, keys)
    if not any(k in ('sum', 'summary', 'impl', 'eval') for k in keys):
        stat['no_summary_section'] += 1

out = {'stat': dict(stat), 'hits': hit}
json.dump(out, open(D + 'review.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('runs', stat['runs'], 'with report', stat['with_report'], 'no summary section', stat['no_summary_section'])
for k, v in sorted(stat.items()):
    if k[:2] in ('E0', 'E1') or k[1] == ' ':
        print(f'{v:6d}  {k}')
secs = sorted([(v, k) for k, v in stat.items() if k.startswith('sec:')], reverse=True)[:8]
print('구성 상위:'); [print(f'{v:6d}  {k[4:]}') for v, k in secs]
