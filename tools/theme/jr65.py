"""비수도권 지역주력산업(2026년 하반기 개편, 13개 시도 65개) → data/theme/jr65.json

▲ 성장엔진 연계 산업 49개, ● 지역자율 산업 16개. 산업 이름과 구분은 중소벤처기업부 개편 결과 그림을 그대로 옮겼다.
분야(바이오·헬스 등 8개)는 시도 사이 겹침·협력을 보기 위한 관리자 분류다.
경상북도 5개 산업은 업종코드 범위(경북 작성본)가 있어 '경북 주력산업' 통계 화면과 잇는다.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
G, A = 'ge', 'auto'
# (권역 id, 권역 이름, [(시도 id, 표시 이름, [(산업, 구분, 분야), ...]), ...])
DATA = [
    ('jungbu', '중부권', [
        ('33', '충북', [('첨단융합바이오', G, 'bio'), ('반도체첨단패키징·테스트', G, 'semi'), ('차세대이차전지소재부품', G, 'energy'), ('미래차전장·모듈부품', G, 'mob'), ('청정수소생산', A, 'energy')]),
        ('29', '세종', [('디지털헬스바이오', G, 'bio'), ('첨단반도체실증', G, 'semi'), ('지능형모빌리티·로봇시스템', G, 'mob')]),
        ('34', '충남', [('기능성메디바이오·헬스케어기기', G, 'bio'), ('차세대반도체후공정소재·부품·장비', G, 'semi'), ('미래차SW·동력소재·부품·장비', G, 'mob'), ('차세대디스플레이', G, 'semi'), ('첨단이차전지셀·시스템', G, 'energy')]),
        ('25', '대전', [('첨단바이오메디컬', G, 'bio'), ('차세대통합반도체', G, 'semi'), ('첨단국방로봇', G, 'robot'), ('에너지첨단융복합소재', G, 'mat'), ('첨단지능형통신', A, 'semi')]),
    ]),
    ('seonam', '서남권', [
        ('36', '전남·광주', [('전주기에너지시스템', G, 'energy'), ('첨단반도체혁신제조', G, 'semi'), ('천연바이오·메디테크', G, 'bio'), ('미래모빌리티부품·모듈', G, 'mob'), ('고기능성스마트소재부품', A, 'mat'), ('첨단 조선해양기자재', A, 'ship'), ('첨단우주항공', A, 'ship')]),
    ]),
    ('daegyeong', '대경권', [
        ('22', '대구', [('전기자율모빌리티부품', G, 'mob'), ('자율제조로봇', G, 'robot'), ('지능형센서반도체', G, 'semi'), ('디지털의료헬스케어', A, 'bio'), ('스마트부품가공', A, 'robot')]),
        ('37', '경북', [('미래차첨단소재부품', G, 'mob'), ('이차전지모듈시스템', G, 'energy'), ('첨단로봇시스템', G, 'robot'), ('지능형디지털부품', A, 'semi'), ('차세대융합바이오', A, 'bio')]),
    ]),
    ('dongnam', '동남권', [
        ('26', '울산', [('친환경스마트선박기자재산업', G, 'ship'), ('친환경자동차부품산업', G, 'mob'), ('첨단화학소재산업', G, 'mat'), ('저탄소수소생산산업', G, 'energy'), ('초격차이차전지소재·부품산업', G, 'energy')]),
        ('21', '부산', [('극한용선박부품', G, 'ship'), ('첨단기계부품', G, 'robot'), ('친환경에너지기자재', G, 'energy'), ('지능형물류로봇', G, 'robot'), ('에이지케어', A, 'bio')]),
        ('38', '경남', [('지능형자율제조', G, 'robot'), ('첨단항공', G, 'ship'), ('차세대원전', G, 'energy'), ('첨단방위', G, 'ship'), ('항노화바이오', A, 'bio')]),
    ]),
    ('32', '강원', [
        ('32', '강원', [('바이오메디활성소재', G, 'bio'), ('데이터융합헬스케어', G, 'bio'), ('지능형첨단소재부품', G, 'mat'), ('청정수소에너지', G, 'energy'), ('경소형미래모빌리티', A, 'mob')]),
    ]),
    ('35', '전북', [
        ('35', '전북', [('특수목적용모빌리티부품', G, 'mob'), ('그린에너지발전시스템', G, 'energy'), ('기능성바이오헬스소재', G, 'bio'), ('첨단케미컬소재', A, 'mat'), ('첨단방산소재부품', A, 'ship')]),
    ]),
    ('39', '제주', [
        ('39', '제주', [('분산에너지활용시스템', G, 'energy'), ('맞춤형푸드뷰티', G, 'bio'), ('위성정보솔루션', G, 'ship'), ('융합관광콘텐츠', A, 'tour'), ('지능형모빌리티서비스', A, 'mob')]),
    ]),
]
FIELDS = [('bio', '바이오·헬스'), ('semi', '반도체·디지털'), ('energy', '이차전지·에너지'), ('mob', '모빌리티'), ('robot', '로봇·자율제조'),
          ('ship', '조선·항공·우주·방산'), ('mat', '첨단소재'), ('tour', '관광·콘텐츠')]
JR = {'미래차첨단소재부품': 'jr-mobility', '이차전지모듈시스템': 'jr-battery', '첨단로봇시스템': 'jr-robot', '지능형디지털부품': 'jr-digital', '차세대융합바이오': 'jr-bio'}
GE_REGION = {'jungbu': '중부권', 'seonam': '서남권', 'daegyeong': '대경권', 'dongnam': '동남권', '32': '강원', '35': '전북', '39': '제주'}

items, regions = [], []
for rid, rname, sidos in DATA:
    regions.append({'id': rid, 'name': rname, 'ge': GE_REGION[rid], 'sido': [s for s, _, _ in sidos]})
    for sid, sname, lst in sidos:
        for i, (n, k, f) in enumerate(lst):
            it = {'n': n, 's': sid, 'sn': sname, 'r': rid, 'k': k, 'f': f, 'o': i}
            if sid == '37' and n in JR:
                it['jr'] = JR[n]
            items.append(it)
assert len(items) == 65 and sum(1 for x in items if x['k'] == G) == 49 and sum(1 for x in items if x['k'] == A) == 16, len(items)
assert len({x['n'] for x in items}) == 65
D = {
    'meta': {
        'title': '비수도권 지역주력산업',
        'src': '중소벤처기업부 지역주력산업 개편 결과(2026년 하반기, 비수도권 13개 시도 65개: 성장엔진 연계 산업 49개, 지역자율 산업 16개)',
        'use': '2027년부터 지역혁신선도기업육성(R&D)은 성장엔진 연계 산업을, 지역 자율형 권역단위 핵심기업 육성(R&D)은 지역자율 산업을 지원합니다.',
        'field_note': '분야는 시도 사이 겹침과 협력 가능성을 보려고 관리자가 나눈 묶음입니다(정부 분류가 아님).',
        'alias': {'24': '36'},
    },
    'regions': regions, 'fields': FIELDS, 'items': items,
}
out = ROOT / 'data/theme/jr65.json'
json.dump(D, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('jr65.json', len(items), 'items', out.stat().st_size, 'bytes')
