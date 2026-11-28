import json, subprocess, os
D = os.path.dirname(os.path.abspath(__file__)) + '/'
ch = json.load(open(D + 'chapters.json'))
n = int([l for l in subprocess.run(['pdfinfo', D + 'pdf/manual.pdf'], capture_output=True, text=True).stdout.splitlines() if l.startswith('Pages')][0].split()[-1])
pages = [subprocess.run(['pdftotext', '-f', str(i), '-l', str(i), D + 'pdf/manual.pdf', '-'], capture_output=True, text=True).stdout for i in range(1, n + 1)]
toc = {}
for no, t in ch:
    for i in range(3, n + 1):
        lines = [l.strip() for l in pages[i - 1].splitlines()]
        if t in lines and f'{no:02d}' in lines:
            toc[str(no)] = i; break
print(toc, len(toc), '/', len(ch))
json.dump(toc, open(D + 'toc.json', 'w'))
