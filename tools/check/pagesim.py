# 한글 보고서(.hwpx) 쪽 배치 점검: 같은 글자 크기·줄 간격·여백·그림 크기로 HTML을 만들어 크로미움으로 A4에 나눠 보고, 쪽마다 채움 비율을 잰다
import sys, zipfile, re, html, subprocess, os, glob
from PIL import Image
from playwright.sync_api import sync_playwright
U = 283.465  # HWPUNIT per mm
f = sys.argv[1]; out = os.path.splitext(f)[0] + '_sim'
z = zipfile.ZipFile(f); s = z.read('Contents/section0.xml').decode('utf-8'); h = z.read('Contents/header.xml').decode('utf-8')
cp = {m.group(1): int(m.group(2)) for m in re.finditer(r'<hh:charPr id="(\d+)" height="(\d+)"', h)}
pp = {}
for m in re.finditer(r'<hh:paraPr id="(\d+)".*?</hh:paraPr>', h, re.S):
    b = m.group(0); g = lambda k: int(re.search(r'<hc:%s value="(-?\d+)"' % k, b).group(1))
    pp[m.group(1)] = dict(al=re.search(r'horizontal="(\w+)"', b).group(1).lower(), ls=int(re.search(r'lineSpacing type="PERCENT" value="(\d+)"', b).group(1)),
        left=g('left'), ind=g('intent'), prev=g('prev'), next=g('next'), keep='keepWithNext="1"' in b)
body = []
paras = re.findall(r'<hp:p [^>]*paraPrIDRef="(\d+)"[^>]*>(.*?)</hp:p>(?=<hp:p |</hs:sec>)', s, re.S)
for pid, inner in paras:
    P = pp[pid]; al = {'justify': 'justify', 'center': 'center', 'left': 'left'}.get(P['al'], 'left')
    st = 'text-align:%s;line-height:%d%%;margin:%.2fmm 0 %.2fmm %.2fmm;text-indent:%.2fmm;' % (al, P['ls'], P['prev'] / U, P['next'] / U, P['left'] / U, P['ind'] / U)
    if P['keep']: st += 'break-after:avoid;'
    if '<hp:tbl' in inner:
        rows = re.findall(r'<hp:tr>(.*?)</hp:tr>', inner, re.S); t = '<table style="width:150mm;border-collapse:collapse;font-size:9.5pt;line-height:130%">'
        for r in rows:
            t += '<tr>' + ''.join('<td style="border:1px solid #999;padding:0.5mm 1.8mm;width:%.1fmm">%s</td>' % (int(re.search(r'cellSz width="(\d+)"', c).group(1)) / U, html.escape(html.unescape(''.join(re.findall(r'<hp:t>(.*?)</hp:t>', c, re.S))))) for c in re.findall(r'<hp:tc .*?</hp:tc>', r, re.S)) + '</tr>'
        body.append('<div style="%s">%s</div>' % (st, t + '</table>')); continue
    if '<hp:pic' in inner:
        w, hh = map(int, re.search(r'<hp:curSz width="(\d+)" height="(\d+)"', inner).groups())
        body.append('<div style="%s;line-height:0"><div style="display:inline-block;width:%.2fmm;height:%.2fmm;background:#888"></div></div>' % (st.replace('line-height:100%;', ''), w / U, hh / U)); continue
    runs = re.findall(r'<hp:run charPrIDRef="(\d+)">(.*?)</hp:run>', inner, re.S); txt = ''; fs = 10
    for c, r in runs:
        t = ''.join(re.findall(r'<hp:t>(.*?)</hp:t>', r, re.S))
        if t: txt += html.unescape(t); fs = cp.get(c, 1000) / 100
    body.append('<p style="%sfont-size:%.2fpt">%s</p>' % (st, fs, html.escape(txt) or '&nbsp;'))
# 그림 묶음(제목·그림·주·자료)은 한 쪽에: break-after:avoid 사슬로 이어진다
doc = '<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:35mm 30mm 30mm 30mm}body{margin:0;font-family:"Noto Sans CJK KR";color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}p{margin:0;orphans:1;widows:1}</style></head><body>' + ''.join(body) + '</body></html>'
open(out + '.html', 'w', encoding='utf-8').write(doc)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); pg.set_content(doc); pg.wait_for_timeout(500); pg.pdf(path=out + '.pdf', format='A4', prefer_css_page_size=True); b.close()
for x in glob.glob(out + '-*.png'): os.remove(x)
subprocess.run(['pdftoppm', '-r', '30', '-png', out + '.pdf', out], check=True)
res = []
for fp in sorted(glob.glob(out + '-*.png')):
    g = Image.open(fp).convert('L'); W, H = g.size; top = round(H * 35 / 297); bot = round(H * (297 - 30) / 297); last = top
    for y in range(top, bot):
        if min(g.getpixel((x, y)) for x in range(5, W - 5, 2)) < 230: last = y
    res.append(round((last - top) / (bot - top) * 100))
print(os.path.basename(f), '쪽수', len(res), '채움(%)', ' '.join('%d:%d' % (i + 1, v) for i, v in enumerate(res)))
