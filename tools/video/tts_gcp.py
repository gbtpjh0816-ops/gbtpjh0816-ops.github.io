"""Google Cloud Text-to-Speech 음성 만들기.

--survey : 한국어(ko-KR) 음성 목록을 받아 시험 문장 하나를 음성마다 만든다.
--voice V --scenes all|1,2 : script.json 장면 음성을 문장 단위로 만든다.
키는 환경변수 GOOGLE_TTS_KEY(비밀값)로만 받는다.
"""
import argparse, base64, json, os, sys, urllib.request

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
    sc = json.load(open(os.path.join(HERE, "script.json"), encoding="utf-8"))
    want = None if a.scenes == "all" else {int(x) for x in a.scenes.split(",")}
    od = f"out/{a.voice}"
    os.makedirs(od, exist_ok=True)
    for i, s in enumerate(sc["scenes"] if isinstance(sc, dict) else sc, 1):
        if want and i not in want:
            continue
        for k, ln in enumerate(s["lines"], 1):
            synth(ln["tts"], a.voice, f"{od}/s{i:02d}_{k:02d}.wav", a.rate)
        print("장면", i, "완료", len(s["lines"]), "문장")


if __name__ == "__main__":
    main()
