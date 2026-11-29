"""산업통상부 공고 제2026-690호 붙임1·2(hwpx에서 뽑은 글자) → 성장엔진별 정의·핵심 품목·KSIC 코드.
실행: python3 tools/theme/parse_ge.py  (data/raw/place/ge_notice/file2.txt, file3.txt 를 읽어 JSON을 표준출력으로)"""
import json, re, sys
from pathlib import Path
D = Path(__file__).resolve().parents[2] / 'data/raw/place/ge_notice'
REG = {'중부권', '서남권', '대경권', '동남권', '강원', '전북', '제주'}


def lines(p):
    return [re.sub(r'\s*\|\s*$', '', s).strip() for s in open(p, encoding='utf-8').read().split('\n') if re.sub(r'\s*\|\s*$', '', s).strip() not in ('', '|')]


def ksic():
    out, reg, eng, buf, prev_code = [], None, None, [], None
    L = lines(D / 'file3.txt')
    i = 0
    while i < len(L):
        s = L[i]
        m = re.match(r'^(\d)\.\s*(\S+)', s)
        if m and m.group(2).replace('특별자치도', '') in REG or (m and m.group(2) in REG):
            reg = m.group(2).replace('특별자치도', ''); eng = None; buf = []; i += 1; continue
        if s in ('성장엔진', '코드', '코드명', '붙임 2', '성장엔진 산업별 KSIC 코드'):
            i += 1; continue
        if re.fullmatch(r'\d{5}', s):
            if buf:
                eng = {'region': reg, 'name': ''.join(buf) if all(len(b) < 12 for b in buf) and len(buf) > 1 and not any(' ' in b for b in buf) else ' '.join(buf), 'codes': []}
                eng['name'] = re.sub(r'\s+', ' ', eng['name']).strip()
                out.append(eng); buf = []
            nm = L[i + 1] if i + 1 < len(L) else ''
            eng['codes'].append([s, nm]); i += 2; continue
        buf.append(s); i += 1
    return out


def defs():
    out, reg, cur = {}, None, None
    for s in lines(D / 'file2.txt'):
        m = re.match(r'^(\d)\.\s*(\S+)', s)
        if m and m.group(2).replace('특별자치도', '') in REG:
            reg = m.group(2).replace('특별자치도', ''); continue
        if s.startswith('□'):
            cur = {'region': reg, 'name': s[1:].strip(), 'def': '', 'items': []}; out[(reg, cur['name'])] = cur; continue
        if cur is None:
            continue
        if s.startswith('ㅇ 정의'):
            cur['def'] = re.sub(r'^ㅇ\s*정의\s*[:：]\s*', '', s); continue
        if s.startswith('-'):
            t = s[1:].strip(); k, _, v = t.partition(':')
            cur['items'].append([k.strip(), v.strip()]); continue
        if s.startswith('ㅇ'):
            continue
        if cur['items'] and not s.startswith('※'):
            cur['items'][-1][1] = (cur['items'][-1][1] + ' ' + s).strip()
        elif not cur['items'] and cur['def']:
            cur['def'] += ' ' + s
    return out


if __name__ == '__main__':
    K = ksic(); F = defs()
    json.dump({'ksic': K, 'defs': [v for v in F.values()]}, sys.stdout, ensure_ascii=False, indent=1)
