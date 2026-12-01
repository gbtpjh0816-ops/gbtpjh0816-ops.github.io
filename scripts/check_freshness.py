"""자료 갱신 자동 점검 → data/check/freshness.json

자동 갱신 작업(GitHub Actions)마다 마지막으로 '성공한' 실행 시각과 마지막 실행 결과를 GitHub API로 확인하고,
정해 둔 주기(MAX 일수)보다 오래 성공하지 못했으면 '늦어짐'으로 표시한다. 사이트는 이 파일을 읽어, 늦어진 자료를 쓰는 메뉴 맨 위에
「자동 갱신이 늦어지고 있습니다(마지막으로 받은 날 …)」 안내를 띄운다(assets/site.js GBQ 갱신 안내).
늦어진 작업이 있으면 이 스크립트는 파일을 쓴 뒤 종료 코드 1로 끝나, 점검 작업이 실패로 표시되고 관리자에게 메일 알림이 간다.
실행: GH_TOKEN 과 GITHUB_REPOSITORY 가 있으면 GitHub API, 없으면(내 컴퓨터) 자료 파일의 마지막 커밋 시각으로 대신 본다.
"""
import json
import os
import subprocess
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KST = timezone(timedelta(hours=9))
# 작업 파일 · 이름 · 늦어짐 기준(일) · 이 작업 자료를 쓰는 메뉴(사이트 화면 이름) · 자료 경로(마지막 커밋 시각)
JOBS = [
    ('rtms.yml', '부동산 실거래가', 3, ['realty', 'land'], 'data/rtms/manifest.json'),
    ('onbid.yml', '공매(온비드)', 3, ['realty', 'land'], 'data/rtms/auction.json'),
    ('bunyang.yml', '분양·임대 공고(청약홈·LH)', 3, ['realty', 'land'], 'data/rtms/bunyang.json'),
    ('ecos.yml', '한국은행 경제통계', 10, ['econ', 'explorer'], 'data/ecos/econ.json'),
    ('rmarket.yml', '부동산 경기지표', 15, ['rmarket', 'land'], 'data/rmarket'),
    ('update-data.yml', '산업 통계(국가통계포털·관세청)', 20, ['analysis', 'indicators', 'explorer'], 'data/region/index.json'),
    ('nps.yml', '국민연금 가입 사업장', 25, ['analysis'], 'data/nps'),
    ('monthly-place.yml', '인구·식품·산학연·지역 물가', 40, ['analysis', 'sanhak', 'econ'], 'data/pop/pop.json'),
    ('uni.yml', '대학알리미 산학협력', 40, ['sanhak'], 'data/sanhak/uni.json'),
    ('poi.yml', '생활 인프라 위치', 40, ['land'], 'data/poi'),
]


def gh(path):
    out = subprocess.run(['gh', 'api', path], capture_output=True, text=True, timeout=60)
    if out.returncode:
        raise RuntimeError(out.stderr.strip()[:200])
    return json.loads(out.stdout)


def last_commit(p):
    out = subprocess.run(['git', 'log', '-1', '--format=%cI', '--', p], cwd=ROOT, capture_output=True, text=True)
    s = out.stdout.strip()
    return datetime.fromisoformat(s) if s else None


def iso(t):
    return t.astimezone(KST).isoformat(timespec='minutes') if t else None


now = datetime.now(timezone.utc)
repo, token = os.environ.get('GITHUB_REPOSITORY'), os.environ.get('GH_TOKEN')
items, stale = [], []
for wf, name, max_d, menus, data in JOBS:
    o = {'wf': wf, 'name': name, 'max_days': max_d, 'menus': menus, 'data': data}
    o['data_at'] = iso(last_commit(data))
    ok_at = last_run = concl = None
    if repo and token:
        try:
            runs = gh('repos/%s/actions/workflows/%s/runs?per_page=30' % (repo, wf)).get('workflow_runs', [])
            done = [r for r in runs if r.get('status') == 'completed']
            if done:
                last_run, concl = datetime.fromisoformat(done[0]['updated_at'].replace('Z', '+00:00')), done[0].get('conclusion')
            good = [r for r in done if r.get('conclusion') == 'success']
            if good:
                ok_at = datetime.fromisoformat(good[0]['updated_at'].replace('Z', '+00:00'))
            elif len(runs) == 30:  # 최근 30번에 성공이 없으면 더 오래된 기록은 보지 않고 늦어짐
                ok_at = None
        except Exception as e:  # API가 안 되면 자료 커밋 시각으로
            o['api_error'] = str(e)
    lc = last_commit(data)  # 자료가 다른 작업(또는 손)으로 올라온 경우도 있어, 성공 실행과 자료 커밋 가운데 늦은 쪽을 마지막으로 받은 때로 본다
    if lc and (ok_at is None or lc > ok_at):
        ok_at = lc
    o['ok_at'], o['last_run'], o['last_conclusion'] = iso(ok_at), iso(last_run), concl
    late = ok_at is None or (now - ok_at) > timedelta(days=max_d)
    o['stale'] = bool(late)
    if late:
        stale.append(name)
    items.append(o)
out = {'checked_at': iso(now), 'stale': stale, 'items': items}
dst = ROOT / 'data/check/freshness.json'
dst.parent.mkdir(parents=True, exist_ok=True)
json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('점검', len(items), '늦어짐', stale or '없음')
sys.exit(1 if stale and os.environ.get('FAIL_ON_STALE', '1') == '1' else 0)
