"""국민연금 가입 사업장 내역(자료생성 2026-10) → 지역·업종별 요약과 법인 사업장 목록(가입자 10명 이상).

입력: 공공데이터포털 CSV를 줄여 만든 nps_active.json(가입 중인 사업장만). 실행: python scripts/build_nps.py nps_active.json data/nps
매달 자동 갱신: .github/workflows/nps.yml 이 파일을 받아(scripts/fetch_place.py nps_closed, NPS_ACTIVE) 이 스크립트를 돌린다.
업종 보정: scripts/nps_fix.csv(가입자 1,000명 이상 사업장 확인 결과)의 사업장만 보정 업종으로 집계하고, 원자료 업종은 'fix'와
목록의 마지막 칸에 그대로 남긴다(scripts/nps_fix.py 설명 참고).
"""
import json, sys
from collections import defaultdict, Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import nps_fix
FIX = nps_fix.load()
src = Path(sys.argv[1]); out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
recs = json.load(open(src, encoding='utf-8'))
# 자동 갱신(scripts/fetch_place.py nps_closed, NPS_ACTIVE)이 만든 입력은 {'meta': {ym, released, file}, 'recs': [...]} 형식
IN_META = {}
if isinstance(recs, dict):
    IN_META, recs = recs.get('meta') or {}, recs['recs']
GJ = {'동구', '서구', '남구', '북구', '광산구'}
def region(sido, sgg):
    if sido == '전남광주통합특별시':
        return ('광주광역시' if sgg in GJ else '전라남도'), sgg
    return sido, sgg
agg = defaultdict(lambda: {'n': 0, 'emp': 0, 'corp': 0, 'new': 0, 'lost': 0, 'ind': Counter(), 'indn': Counter(), 'fix': []})
comp = defaultdict(list)
skipped = 0
fixed = []
for sido, sgg, name, kind, code, iname, emp, new, lost, since, c1, c2 in recs:
    sido, sgg = region(sido, sgg)
    if not sido or not sgg:
        skipped += 1; continue
    iname, raw = nps_fix.apply(FIX, name, code, iname)
    if raw: fixed.append([sido, sgg, name, raw, iname, emp])
    for key in (('전국', ''), (sido, ''), (sido, sgg)):
        a = agg[key]; a['n'] += 1; a['emp'] += emp; a['new'] += new; a['lost'] += lost
        a['corp'] += kind == '1'; a['ind'][iname] += emp; a['indn'][iname] += 1
        if raw: a['fix'].append([iname, name, raw, emp])
    if kind == '1' and emp >= 10:
        comp[sido].append([sgg, name, iname, emp, new, lost, since[:4]] + ([raw] if raw else []))
summary = {}
for (sido, sgg), a in agg.items():
    k = sido if not sgg else sido + '|' + sgg
    top = [[i, e, a['indn'][i]] for i, e in a['ind'].most_common(40)]
    summary[k] = {'n': a['n'], 'emp': a['emp'], 'corp': a['corp'], 'new': a['new'], 'lost': a['lost'], 'ind': top}
    shown = {t[0] for t in top}
    fx = sorted([f for f in a['fix'] if f[0] in shown], key=lambda f: -f[3])
    if fx: summary[k]['fix'] = fx
meta = {'source': '국민연금공단, 「국민연금 가입 사업장 내역」(공공데이터포털)', 'ym': IN_META.get('ym') or '2026-10', 'released': IN_META.get('released') or '2026-11-23',
        'scope': '가입자 3명 이상 법인사업장, 10명 이상 개인사업장. 목록은 가입자 10명 이상 법인만 표시',
        'note': '2026년 7월 출범한 전남광주통합특별시는 통계와 맞추기 위해 옛 광주광역시(5개 구)와 전라남도로 나누었습니다.',
        'fix_rule': '가입자 1,000명 이상 사업장을 모두 확인해 원자료 업종이 실제 주된 사업과 한국표준산업분류 소분류 이상 다른 곳만 보정(근거: 상장사는 전자공시 업종, 그 밖은 기관 설립 목적·회사 주된 사업)',
        'fixed': len(fixed), 'fixed_emp': sum(f[5] for f in fixed)}
json.dump({'meta': meta, 'regions': summary}, open(out / 'summary.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
CODE = {'서울특별시': '11', '부산광역시': '21', '대구광역시': '22', '인천광역시': '23', '광주광역시': '24', '대전광역시': '25',
        '울산광역시': '26', '세종특별자치시': '29', '경기도': '31', '강원특별자치도': '32', '충청북도': '33', '충청남도': '34',
        '전북특별자치도': '35', '전라남도': '36', '경상북도': '37', '경상남도': '38', '제주특별자치도': '39'}
index = {}
import shutil
cdir = out / 'companies'
if cdir.exists(): shutil.rmtree(cdir)
cdir.mkdir()
for sido, rows in comp.items():
    if sido not in CODE:  # 처음 보는 시도 이름: 목록 파일은 만들지 않고 알린다(tools/check/nps_compare.py 가 막음)
        print('목록 제외(모르는 시도 이름):', sido, len(rows)); continue
    rows.sort(key=lambda r: (-r[3], r[1]))
    by = defaultdict(list)
    for r in rows: by[r[0]].append(r[1:])
    for j, (sgg, lst) in enumerate(sorted(by.items())):
        fn = f"{CODE[sido]}-{j:02d}.json"
        json.dump(lst, open(cdir / fn, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        index[sido + '|' + sgg] = fn
json.dump(index, open(out / 'companies-index.json', 'w', encoding='utf-8'), ensure_ascii=False)
print('skipped', skipped, 'regions', len(summary), 'company files', len(comp), 'companies', sum(len(v) for v in comp.values()))
print('경북', summary['경상북도']['n'], summary['경상북도']['emp'], summary['경상북도']['ind'][:5])
print('전국', summary['전국']['n'], summary['전국']['emp'], '보정', len(fixed), '곳', sum(f[5] for f in fixed), '명')
