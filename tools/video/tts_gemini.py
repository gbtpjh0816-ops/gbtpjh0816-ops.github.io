"""안내영상 해설 음성(Gemini 음성 합성) — GitHub 작업(.github/workflows/tts.yml)에서만 돌린다(키는 비밀값 GEMINI_API_KEY).
장면마다 한 번 요청해 out/<목소리>/s<장면>.wav(24kHz 모노)를 만들고, 받아쓰기(faster-whisper)로 원고와 비교한 결과를 out/<목소리>/report.json에 남긴다.
실행: python tools/video/tts_gemini.py --voice Aoede --scenes 1,2 [--model gemini-2.5-pro-preview-tts]"""
import argparse, base64, json, os, re, time, wave
import urllib.request, urllib.error

ap = argparse.ArgumentParser()
ap.add_argument("--voice", default="Aoede")
ap.add_argument("--scenes", default="1")
ap.add_argument("--model", default="gemini-2.5-flash-preview-tts")
ap.add_argument("--style", default="")
a = ap.parse_args()
KEY = os.environ["GEMINI_API_KEY"]
S = json.load(open(os.path.join(os.path.dirname(__file__), "script.json"), encoding="utf-8"))
want = None if a.scenes == "all" else {int(x) for x in a.scenes.split(",") if x.strip()}
STYLE = a.style or ("차분하고 신뢰감 있는 방송 아나운서가 사이트를 안내하듯, 또렷한 표준어로 보통보다 아주 조금 느린 빠르기로 읽어 주세요. "
                    "문장 사이에는 짧게 쉬어 주세요. 읽을 글:")
OUT = os.path.join("out", a.voice)
os.makedirs(OUT, exist_ok=True)


def tts(text):
    body = {"contents": [{"parts": [{"text": STYLE + "\n" + text}]}],
            "generationConfig": {"responseModalities": ["AUDIO"],
                                 "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": a.voice}}}}}
    url = "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent" % a.model
    for k in range(6):
        rq = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": KEY})
        try:
            j = json.load(urllib.request.urlopen(rq, timeout=240))
            return base64.b64decode(j["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
        except urllib.error.HTTPError as e:
            msg = e.read()[:300].decode("utf-8", "replace")
            print("  HTTP", e.code, msg.replace("\n", " ")[:200], flush=True)
            if e.code in (429, 500, 503):
                time.sleep(35 * (k + 1))
                continue
            raise
        except Exception as e:  # noqa: BLE001
            print("  오류", e, flush=True)
            time.sleep(15)
    raise SystemExit("음성 합성 실패")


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


rep = []
for s in S:
    if want and s["id"] not in want:
        continue
    text = " ".join(l["tts"] for l in s["lines"])
    print("장면", s["id"], len(text), "글자", flush=True)
    pcm = tts(text)
    p = os.path.join(OUT, "s%02d.wav" % s["id"])
    with wave.open(p, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
    rep.append({"id": s["id"], "sec": round(len(pcm) / 48000, 2), "syl": len(re.findall(r"[가-힣]", text)), "text": text})
    time.sleep(22)  # 무료 등급 분당 요청 한도
try:
    from faster_whisper import WhisperModel
    m = WhisperModel("medium", device="cpu", compute_type="int8")
    for r in rep:
        segs, _ = m.transcribe(os.path.join(OUT, "s%02d.wav" % r["id"]), language="ko", beam_size=5, word_timestamps=True)
        segs = list(segs)
        r["heard"] = " ".join(x.text.strip() for x in segs)
        r["cer"] = round(cer(r["text"], r["heard"]), 3)
        r["words"] = [[round(w.start, 2), round(w.end, 2), w.word] for x in segs for w in (x.words or [])]
        r["sps"] = round(r["syl"] / r["sec"], 2)
        print("장면", r["id"], "길이", r["sec"], "초 · 초당", r["sps"], "음절 · 받아쓰기 오차", r["cer"], flush=True)
except Exception as e:  # noqa: BLE001
    print("받아쓰기 건너뜀:", e)
json.dump({"voice": a.voice, "model": a.model, "scenes": rep}, open(os.path.join(OUT, "report.json"), "w"), ensure_ascii=False, indent=1)
