"""매뉴얼 PDF를 사이트에 올린다: manual/gbstatistics-manual.pdf·cover.webp 갱신, 사이트 '매뉴얼' 화면의 차례·쪽수·크기·판 맞추기.
실행: python3 tools/manual/site_sync.py 제3판
"""
import json, os, re, shutil, subprocess, sys
from PIL import Image

D = os.path.dirname(os.path.abspath(__file__)) + '/'
ROOT = os.path.abspath(D + '../..') + '/'
ED = sys.argv[1] if len(sys.argv) > 1 else '제3판'
pdf = D + 'pdf/manual.pdf'
shutil.copyfile(pdf, ROOT + 'manual/gbstatistics-manual.pdf')
pages = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout).group(1))
mb = os.path.getsize(pdf) / 1024 / 1024
subprocess.run(['pdftoppm', '-r', '110', '-png', '-f', '1', '-l', '1', '-singlefile', pdf, D + 'pdf/cover'], check=True)
im = Image.open(D + 'pdf/cover.png').convert('RGB').resize((600, 850), Image.LANCZOS)
im.save(ROOT + 'manual/cover.webp', quality=86)
ch = json.load(open(D + 'chapters.json', encoding='utf-8'))
toc = json.load(open(D + 'toc.json'))
s = open(ROOT + 'index.html', encoding='utf-8').read()
items = '\n'.join(f'            <li><span class="n">{n:02d}</span><span class="t">{t}</span><span class="p">{toc.get(str(n), "")}쪽</span></li>' for n, t in ch)
s = re.sub(r'(<nav class="man-toc" aria-label="매뉴얼 차례">\s*<h3>차례</h3>\s*<ol>\n)(.*?)(\n\s*</ol>)', lambda m: m.group(1) + items + m.group(3), s, flags=re.S)
s = re.sub(r'<dd id="man-pages">[^<]*</dd>', f'<dd id="man-pages">{pages}쪽</dd>', s)
s = re.sub(r'<dd id="man-size">[^<]*</dd>', f'<dd id="man-size">{mb:.1f}MB</dd>', s)
s = re.sub(r'(<dt>판</dt><dd>)[^<]*(</dd>)', lambda m: m.group(1) + ED + ' · 2026년 12월' + m.group(2), s)
s = re.sub(r'manual/cover\.webp\?v=\d+', lambda m: 'manual/cover.webp?v=' + str(int(re.search(r'\d+$', m.group(0)).group(0)) + 1), s)
open(ROOT + 'index.html', 'w', encoding='utf-8').write(s)
print('pages', pages, 'size', round(mb, 1), 'MB', 'chapters', len(ch))
