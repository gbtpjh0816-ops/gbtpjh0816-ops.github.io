"""전국 정책 산업 자료 → data/theme/policy.json

- 5극3특 성장엔진 25개: 산업통상부 공고 제2026-690호(2026.11.6.) 붙임2 업종코드(사이트 themes.json의 ge 묶음과 같음을 확인)
- 업종코드 연결: 제11차 → 제10차(통계청 신구연계표). 관리자 정리본(growth_engine_ksic.json)을 쓰되, 제10차 번호·이름은 국가데이터처
  전국사업체조사 제10차 세세분류 목록(2018~2019)과 하나씩 대조해 모두 맞음을 확인했다.
- 지역특화(주력)산업 41개: 중소벤처기업진흥공단 「지역특화(주력) 산업」(2026.1.1. 기준, 공공데이터포털), 14개 시도(통합 전 광주·전남 따로)
- 비수도권 지역주력산업 65개(2026년 하반기 개편)는 jr65.json을 그대로 쓴다.
분야(바이오·헬스 등 8개)는 세 정책을 한 표에서 견주려고 관리자가 나눈 묶음이다(정부 분류가 아님).
실행: python3 tools/theme/policy.py [growth_engine_ksic.json]
"""
import csv, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'data/raw/theme/growth_engine_ksic.json'
U = json.load(open(SRC, encoding='utf-8'))
TH = json.load(open(ROOT / 'data/theme/themes.json', encoding='utf-8'))
GE = [f for f in TH['frames'] if f['id'] == 'ge'][0]['groups']
z = lambda s: re.sub(r'[\s·ㆍ,]', '', s or '')

FIELDS = [('bio', '바이오·헬스'), ('semi', '반도체·디지털'), ('energy', '이차전지·에너지'), ('mob', '모빌리티'), ('robot', '로봇·기계'),
          ('ship', '조선·항공·우주·방산'), ('mat', '첨단소재'), ('tour', '관광·콘텐츠')]
# 성장엔진 분야(관리자 분류)
GE_F = {
    '고부가 바이오의약·소재': 'bio', '차세대 디스플레이·반도체': 'semi', '첨단 배터리': 'energy', '미래 방산·수송 시스템': 'ship',
    '미래 전력시스템': 'energy', '첨단 반도체 혁신제조': 'semi', 'AI 자율주행': 'mob', '차세대 백신·정밀의료': 'bio',
    '반도체 첨단소재·부품': 'semi', '이차전지 핵심소재·자원순환': 'energy', '첨단 모빌리티 부품': 'mob', '첨단 AI 로봇': 'robot',
    '첨단 조선·해운': 'ship', '우주항공·방산': 'ship', '미래모빌리티 혁신제조': 'mob', '차세대 원전·에너지': 'energy',
    '그린수소 플랫폼': 'energy', '첨단로봇 파운드리': 'robot', '농·생명 바이오': 'bio',
    '스마트바이오·의료기기': 'bio', '특수 반도체·세라믹': 'semi', '청정 자원·관광': 'tour',
    '재생에너지 융복합시스템': 'energy', '소형위성시스템': 'ship', '청정바이오 웰니스': 'bio'}
# 지역특화(주력)산업 41개 분야(관리자 분류)
OLD_F = {
    '초정밀 소재부품': 'mat', '저온고압 에너지저장 공급시스템': 'energy', '실버케어테크': 'bio',
    '전기·자율 모빌리티부품': 'mob', '기계요소 소재부품': 'robot', '디지털의료기기': 'bio',
    '스마트홈 부품': 'semi', '모빌리티 의장·전장부품': 'mob', '생체의료 소재·부품': 'bio',
    '나노반도체': 'semi', '물류·국방 서비스 로봇': 'robot', '정밀의료 바이오헬스': 'bio',
    '전기 자동차부품': 'mob', '가스연료 선박기자재': 'ship', '기능성 화학소재': 'mat',
    '천연물 바이오소재': 'bio', '세라믹·원료소재': 'mat', '디지털 헬스케어': 'bio',
    '첨단반도체': 'semi', '융합바이오': 'bio', '친환경 모빌리티부품': 'mob',
    '디스플레이 부품·장비': 'semi', '탄소저감 자동차부품': 'mob', '고기능성 그린바이오': 'bio',
    '농생명 바이오': 'bio', '특수목적용 지능형 기계부품': 'robot', '탄소융복합소재': 'mat',
    '환경·에너지 소재부품': 'energy', '친환경에너지 설비·기자재': 'energy', '자연유래 헬스케어': 'bio',
    '첨단 디지털부품': 'semi', '신소재부품가공': 'mat', '라이프케어소재': 'bio',
    '첨단 정밀기계': 'robot', '첨단 항공부품': 'ship', '항노화메디컬': 'bio',
    '지능형 관광서비스': 'tour', '청정바이오': 'bio', '그린에너지 솔루션': 'energy',
    '지능형 모빌리티 부품': 'mob', '기능성 바이오 소재': 'bio'}
SID = {'부산광역시': '21', '대구광역시': '22', '광주광역시': '24', '대전광역시': '25', '울산광역시': '26', '세종특별자치시': '29',
       '강원특별자치도': '32', '충청북도': '33', '충청남도': '34', '전북특별자치도': '35', '전라남도': '36', '경상북도': '37',
       '경상남도': '38', '제주특별자치도': '39'}
REG = {  # 권역 → 통계 시도(통합 전 광주 24·전남 36 따로)
    '중부권': ('jungbu', ['25', '29', '33', '34']), '서남권': ('seonam', ['24', '36']), '대경권': ('daegyeong', ['22', '37']),
    '동남권': ('dongnam', ['21', '26', '38']), '전북': ('35', ['35']), '강원': ('32', ['32']), '제주': ('39', ['39'])}
U_REG = {'중부권': '중부권', '서남권': '서남권', '대경권': '대경권', '동남권': '동남권', '전북특별자치도': '전북', '강원특별자치도': '강원', '제주특별자치도': '제주'}

# 1. 성장엔진: 사이트 묶음과 업종코드가 같은지 확인
by = {z(g['name']): g for g in GE}
engines = []
for e in U['engines']:
    g = by[z(e['name'])]
    assert set(g['codes']) == set(e['ksic11_codes']), e['name']
    assert g['region'] == U_REG[e['region']], (g['region'], e['region'])
    engines.append({'id': g['id'], 'n': g['name'], 'r': g['region'], 'f': GE_F[g['name']], 'codes': g['codes']})
assert len(engines) == 25 and sum(len(e['codes']) for e in engines) == 436

# 2. 업종코드: 제11차 이름·중분류, 제10차 연결, 연결 유형, 같은 번호 다른 업종 여부, 들어 있는 엔진
gid = {z(e['name']): by[z(e['name'])]['id'] for e in U['engines']}
codes = {}
for c in U['engine_codes']:
    k = c['ksic11_code']
    o = codes.setdefault(k, {'n': c['ksic11_name'], 'd': c['ksic11_division']['code'], 'dn': c['ksic11_division']['name'],
                             'l': c['link_type'], 'k10': [[x['code'], x['name']] for x in c['ksic10']],
                             'sn': bool(c['same_number_diff_industry']), 'e': []})
    i = gid[z(c['engine'])]
    if i not in o['e']:
        o['e'].append(i)
assert len(codes) == 200

# 3. 지역특화(주력)산업 41개
old = []
for x in U['regional_key_industries']:
    old.append({'s': SID[x['sido_source']], 'sn': x['sido_source'], 'cur': x['sido_current'], 'n': x['name'], 'o': x['seq'], 'f': OLD_F[x['name']]})
assert len(old) == 41 and len({x['n'] for x in old}) == 41

regions = [{'id': REG[k][0], 'name': k, 'sido': REG[k][1], 'engines': [e['id'] for e in engines if e['r'] == k]} for k in REG]
D = {
    'meta': {
        'built': U['meta']['version'],
        'src_ge': '산업통상부 「5극3특 권역별 성장엔진」 산업 공고(공고 제2026-690호, 2026.11.6.) 붙임2 성장엔진 산업별 KSIC 코드',
        'src_link': '통계청 한국표준산업분류 제11차 개정(2024.7.1. 시행) 제11차-제10차 신구연계표',
        'src_old': '중소벤처기업진흥공단 「지역특화(주력) 산업」(2026.1.1. 기준, 공공데이터포털)',
        'field_note': '분야는 세 정책(지역주력산업·지역특화(주력)산업·성장엔진)을 한 표에서 견주려고 관리자가 나눈 묶음입니다(정부 분류가 아님).',
        'link_note': '연결 유형: 동일(번호·이름 같음), 명칭변경, 코드변경, 분할(제10차 한 업종이 제11차 여러 업종으로 나뉨), 통합, 분할·통합. ‘같은 번호 다른 업종’은 제10차와 제11차에서 번호는 같지만 업종이 다른 경우로, 제10차 자료(국민연금 등)는 연결 번호로 찾아야 합니다.',
    },
    'fields': FIELDS, 'regions': regions, 'engines': engines, 'codes': codes, 'old': old,
}
out = ROOT / 'data/theme/policy.json'
json.dump(D, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('policy.json', len(engines), 'engines', len(codes), 'codes', len(old), 'old', out.stat().st_size, 'bytes')
