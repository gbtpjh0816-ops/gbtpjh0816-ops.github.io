# 보고서 서식 파일에 그림용 문단 모양 추가: 27 그림 제목, 28 그림, 29 주, 30 자료 (27~29는 다음 문단과 함께)
import re, zipfile, sys
src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
h = zin.read('Contents/header.xml').decode('utf-8')
base = re.search(r'<hh:paraPr id="26".*?</hh:paraPr>', h, re.S).group(0)
def mk(pid, align, pct, prev, nxt, keep, left=0):
    x = base.replace('id="26"', 'id="%d"' % pid)
    x = re.sub(r'<hh:align horizontal="\w+"', '<hh:align horizontal="%s"' % align, x)
    x = x.replace('keepWithNext="0"', 'keepWithNext="%d"' % keep)
    x = re.sub(r'<hh:lineSpacing type="PERCENT" value="\d+"', '<hh:lineSpacing type="PERCENT" value="%d"' % pct, x)
    x = re.sub(r'<hc:prev value="\d+"', '<hc:prev value="%d"' % prev, x)
    x = re.sub(r'<hc:next value="\d+"', '<hc:next value="%d"' % nxt, x)
    x = re.sub(r'<hc:left value="\d+"', '<hc:left value="%d"' % left, x)
    return x
add = mk(27, 'CENTER', 130, 700, 160, 1) + mk(28, 'CENTER', 100, 0, 120, 1) + mk(29, 'JUSTIFY', 135, 60, 0, 1) + mk(30, 'JUSTIFY', 135, 40, 500, 0)
assert '<hh:paraProperties itemCnt="27">' in h
h = h.replace('<hh:paraProperties itemCnt="27">', '<hh:paraProperties itemCnt="31">')
i = h.index('</hh:paraProperties>'); h = h[:i] + add + h[i:]
# 큰 제목(21)은 다음 문단과 함께
p21 = re.search(r'<hh:paraPr id="21".*?</hh:paraPr>', h, re.S).group(0)
h = h.replace(p21, p21.replace('keepWithNext="0"', 'keepWithNext="1"'))
zout = zipfile.ZipFile(dst, 'w')
for it in zin.infolist():
    data = zin.read(it.filename)
    if it.filename == 'Contents/header.xml': data = h.encode('utf-8')
    zout.writestr(it, data, compress_type=zipfile.ZIP_STORED if it.filename == 'mimetype' else zipfile.ZIP_DEFLATED)
zout.close()
print('ok', len(re.findall(r'<hh:paraPr id=', h)))
