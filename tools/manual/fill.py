import glob, subprocess, os
from PIL import Image
os.chdir(os.path.dirname(os.path.abspath(__file__)) + '/pdf')
for f in glob.glob('pg-*.png'): os.remove(f)
subprocess.run(['pdftoppm', '-r', '40', '-png', 'manual.pdf', 'pg'], check=True)
fs = sorted(glob.glob('pg-*.png')); out = []
for i, f in enumerate(fs):
    g = Image.open(f).convert('L'); W, H = g.size; top = int(H * 0.075); foot = int(H * 0.925); last = 0
    for y in range(top, foot):
        if min(g.getpixel((x, y)) for x in range(20, W - 20, 3)) < 235: last = y
    out.append(round((last - top) / (foot - top) * 100))
print('쪽수', len(fs), '채움(%)', ' '.join(f'{i+1}:{v}' for i, v in enumerate(out)))
