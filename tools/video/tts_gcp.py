"""Google Cloud Text-to-Speech 음성 만들기.

--survey : 한국어(ko-KR) 음성 목록을 받아 시험 문장 하나를 음성마다 만든다.
--voice V --scenes all|1,2 : script.json 장면 음성을 문장 단위로 만든다.
키는 환경변수 GOOGLE_TTS_KEY(비밀값)로만 받는다.
"""
import argparse, base64, json, os, re, sys, urllib.request, wave

KEY = os.environ.get("GOOGLE_TTS_KEY", "")
API = "https://texttospeech.googleapis.com/v1/"
HERE = os.path.dirname(os.path.abspath(__file__))


def call(path, body=None):
    url = API + path + ("&" if "?" in path else "?") + "key=" + KEY
    data = json.dumps(body).encode() if body is not None else None
    rq = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(rq, timeout=120))
    except urllib.error.HTTPError as e:
        msg = e.read()[:300].decode("utf-8", "replace")
        raise SystemExit(f"요청 실패 {e.code}: {msg}")


def synth(text, voice, out, rate=1.0):
    body = {"input": {"text": text},
            "voice": {"languageCode": "ko-KR", "name": voice},
            "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": 24000, "speakingRate": rate}}
    j = call("text:synthesize", body)
    with open(out, "wb") as f:
        f.write(base64.b64decode(j["audioContent"]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--survey", action="store_true")
    ap.add_argument("--text", default="안녕하세요. 「박종혁의 지역산업·공간정보 스마트 분석」을 소개합니다.")
    ap.add_argument("--voice", default="")
    ap.add_argument("--scenes", default="1")
    ap.add_argument("--rate", type=float, default=1.0)
    ap.add_argument("--takes", type=int, default=0, help="--text 한 문장을 빠르기별로 여러 번 만든다(고쳐 넣을 문장 후보)")
    ap.add_argument("--rates", default="")
    a = ap.parse_args()
    if not KEY:
        sys.exit("GOOGLE_TTS_KEY 비밀값이 없습니다")
    if a.survey:
        os.makedirs("out/survey", exist_ok=True)
        vs = call("voices?languageCode=ko-KR").get("voices", [])
        rows = []
        for v in vs:
            n = v["name"]
            try:
                synth(a.text, n, f"out/survey/{n}.wav", a.rate)
                rows.append({"name": n, "gender": v.get("ssmlGender")})
                print("완료", n, v.get("ssmlGender"))
            except SystemExit as e:
                print("건너뜀", n, e)
        json.dump(rows, open("out/survey/voices.json", "w"), ensure_ascii=False, indent=1)
        print("음성 수", len(rows))
        return
    if a.takes:
        os.makedirs("out/takes", exist_ok=True)
        rates = [float(x) for x in a.rates.split(",")] if a.rates else [a.rate]
        for r in rates:
            for k in range(1, a.takes + 1):
                synth(a.text, a.voice, f"out/takes/r{r:.2f}_{k:02d}.wav", r)
        json.dump({"voice": a.voice, "text": a.text, "rates": rates, "takes": a.takes}, open("out/takes/info.json", "w"), ensure_ascii=False, indent=1)
        print("후보", len(rates) * a.takes, "개 완료")
        return
    sc = json.load(open(os.path.join(HERE, "script.json"), encoding="utf-8"))
    want = None if a.scenes == "all" else {int(x) for x in a.scenes.split(",")}
    od = f"out/{a.voice}"
    os.makedirs(od, exist_ok=True)
    rep = []
    for s in sc:
        if want and s["id"] not in want:
            continue
        for k, ln in enumerate(s["lines"], 1):
            f = f"{od}/s{s['id']:02d}_{k:02d}.wav"
            synth(ln["tts"], a.voice, f, a.rate)
            rep.append({"scene": s["id"], "line": k, "file": os.path.basename(f), "text": ln["tts"]})
        print("장면", s["id"], "완료", len(s["lines"]), "문장", flush=True)
    check(od, rep)
    json.dump({"voice": a.voice, "rate": a.rate, "lines": rep}, open(f"{od}/report.json", "w"), ensure_ascii=False, indent=1)


def norm(t):
    return re.sub(r"[^가-힣a-zA-Z0-9]", "", t)


def cer(ref, hyp):
    r, h = norm(ref), norm(hyp)
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        p, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (r[i - 1] != h[j - 1]))
    return d[len(h)] / max(1, len(r))


def check(od, rep):
    """받아쓰기(faster-whisper)로 문장마다 원고와 비교한다."""
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("받아쓰기 건너뜀(faster-whisper 없음)")
        return
    m = WhisperModel("medium", device="cpu", compute_type="int8")
    for r in rep:
        path = f"{od}/{r['file']}"
        with wave.open(path) as w:
            r["sec"] = round(w.getnframes() / w.getframerate(), 3)
        segs, _ = m.transcribe(path, language="ko", beam_size=5, word_timestamps=True)
        segs = list(segs)
        r["heard"] = " ".join(x.text.strip() for x in segs)
        r["cer"] = round(cer(r["text"], r["heard"]), 3)
        r["words"] = [[round(w.start, 2), round(w.end, 2), w.word] for x in segs for w in (x.words or [])]
        print(f"{r['file']} {r['sec']}초 오차 {r['cer']}", flush=True)

if __name__ == "__main__":
    main()
