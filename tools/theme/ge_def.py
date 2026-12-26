"""5극3특 성장엔진 해설 자료 → data/theme/ge_def.json

원문: 산업통상부 공고 제2026-690호(2026.11.6.) 「5극3특 권역별 성장엔진 산업 선정 결과 공고」
  - data/raw/place/ge_notice/file1.txt  공고문 본문(선정 결과 표: 권역별 성장엔진 이름)
  - data/raw/place/ge_notice/file2.txt  붙임1 권역별 성장엔진 산업 정의 및 핵심 품목
  - data/theme/policy.json              붙임2 KSIC 코드(엔진별 코드 목록, 같은 엔진 안 중복 1건 제외)
권역 구호(첨단 전략산업 글로벌 허브 등)는 산업통상부·국무조정실 보도참고자료
「“지방 주도 성장으로 국토대전환” 본격 시동」(2026.8.26.) 본문 그대로.
엔진 이름은 공고 본문 표 기준(name), 붙임1 제목 표기가 다르면 n1 에 남긴다.
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'data/raw/place/ge_notice'

# 2026.8.26. 보도참고자료(산업통상부 지역경제총괄과 등) 권역별 문장 끝 구호
SLOGAN = {
    '중부권': '첨단 전략 산업 글로벌 허브',
    '서남권': '재생에너지 기반의 반도체‧AI 클러스터',
    '대경권': '첨단 소재부품과 AI로봇의 중심지',
    '동남권': '초격차 제조AI 거점벨트',
    '전북': '차세대 생명‧피지컬AI 제조산업의 플랫폼',
    '강원': 'AI‧청정산업 혁신거점',
    '제주': '미래산업 프런티어 실증지',
}
KIND = {'중부권': '초광역권', '서남권': '초광역권', '대경권': '초광역권', '동남권': '초광역권', '전북': '특별자치도', '강원': '특별자치도', '제주': '특별자치도'}


def norm(s):
    return re.sub(r'\s+', '', s).replace('‧', '·')


# 1) 공고 본문 선정 결과 표: '권역 |' 다음 줄들에 ▲엔진
t1 = (RAW / 'file1.txt').read_text(encoding='utf-8')
body = t1.split('3. ｢5극3특 권역별 성장엔진｣ 선정 결과', 1)[1].split('4. 성장엔진 산업의 정의', 1)[0]
names = {}
cur = None
for line in body.split('\n'):
    s = line.strip().rstrip('|').strip()
    if s in KIND:
        cur = s; names[cur] = []; continue
    if cur and '▲' in s:
        names[cur] += [x.strip().rstrip(',').strip() for x in s.split('▲')[1:]]
assert sum(len(v) for v in names.values()) == 25, names

# 2) 붙임1: 권역 → □ 엔진 → 정의, 핵심품목(- 분야 : 예시)
t2 = html.unescape((RAW / 'file2.txt').read_text(encoding='utf-8'))
defs = {}
reg = None
eng = None
mode = None
for line in t2.split('\n'):
    s = line.strip()
    m = re.match(r'^\d\. (\S+)$', s)
    if m and m.group(1) in KIND:
        reg = m.group(1); defs[reg] = []; continue
    if s.startswith('□'):
        eng = {'n1': s[1:].strip(), 'def': '', 'items': []}; defs[reg].append(eng); mode = None; continue
    if s.startswith('ㅇ 정의:'):
        eng['def'] = s.split(':', 1)[1].strip(); mode = 'def'; continue
    if s.startswith('ㅇ 핵심품목'):
        mode = 'items'; continue
    if mode == 'items' and s.startswith('- '):
        g, ex = s[2:].split(' : ', 1) if ' : ' in s else s[2:].split(':', 1)
        eng['items'].append([g.strip(), ex.strip()])
        continue
assert sum(len(v) for v in defs.values()) == 25

# 3) KSIC 코드 수: policy.json(붙임2, 같은 엔진 안 중복 제외)
pol = json.loads((ROOT / 'data/theme/policy.json').read_text(encoding='utf-8'))
pe = {(e['r'], norm(e['n'])): e for e in pol['engines']}
psido = {g['name']: g['sido'] for g in pol['regions']}

regions = []
for r, lst in names.items():
    d1 = defs[r]
    assert len(d1) == len(lst), r
    engines = []
    for n, d in zip(lst, d1):
        e = pe[(r, norm(n))]
        # 붙임1 제목이 공고 본문 이름과 같은 엔진인지(띄어쓰기·가운뎃점 차이, 일부 표기 차이) 확인
        a, b = norm(n), norm(d['n1'])
        assert a == b or a[:3] == b[:3], (n, d['n1'])
        o = {'id': e['id'], 'n': n, 'def': d['def'], 'items': d['items'], 'k': len(e['codes'])}
        if a != b:
            o['n1'] = d['n1']
        engines.append(o)
    regions.append({'name': r, 'kind': KIND[r], 'slogan': SLOGAN[r], 'sido': psido[r], 'engines': engines})

# 업종코드 집계: 원문 행 수(붙임2 원문의 5자리 코드 줄), 엔진-코드 쌍(중복 제외), 고유 코드, 제조업(10~34)·비제조업
raw_rows = sum(1 for l in (RAW / 'file3.txt').read_text(encoding='utf-8').split('\n') if re.fullmatch(r'\d{5} \|', l.strip()))
allc = [c for e in pol['engines'] for c in e['codes']]
uniq = set(allc)
mfg = sum(1 for c in uniq if 10 <= int(c[:2]) <= 34)
for r in regions:
    r['uniq'] = len({c for e in r['engines'] for c in pe[(r['name'], norm(e['n']))]['codes']})
assert raw_rows == 437 and len(allc) == 436 and len(uniq) == 200, (raw_rows, len(allc), len(uniq))

D = {
    'meta': {
        'ksic': {'raw_rows': raw_rows, 'pairs': len(allc), 'unique': len(uniq), 'mfg': mfg, 'other': len(uniq) - mfg},
        'notice': '산업통상부 공고 제2026-690호 「5극3특 권역별 성장엔진 산업 선정 결과 공고」(2026.11.6.)',
        'notice_url': 'https://www.motir.go.kr/kor/article/ATCLc01b2801b/71410/view',
        'def_src': '공고 붙임1 「권역별 성장엔진 산업 정의 및 핵심 품목」',
        'ksic_src': '공고 붙임2 「성장엔진 산업별 KSIC 코드」(원문 437행, 같은 엔진 안 중복 1건 제외 436개, 고유 200개)',
        'slogan_src': '산업통상부·국무조정실 보도참고자료 「“지방 주도 성장으로 국토대전환” 본격 시동」(2026.8.26.)',
        'slogan_url': 'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/172132/view',
        'name_note': '엔진 이름은 공고 본문 선정 결과 표 기준이며, 붙임1 제목 표기가 다른 엔진은 n1에 적었다.',
    },
    'regions': regions,
}
out = ROOT / 'data/theme/ge_def.json'
out.write_text(json.dumps(D, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('ge_def.json', sum(len(r['engines']) for r in regions), 'engines',
      sum(len(e['items']) for r in regions for e in r['engines']), 'item groups', out.stat().st_size, 'bytes')
for r in regions:
    for e in r['engines']:
        if 'n1' in e:
            print('표기 차이:', r['name'], e['n'], '/ 붙임1:', e['n1'])
