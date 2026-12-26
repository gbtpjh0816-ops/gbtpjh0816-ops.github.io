# 관리용 도구

사이트 화면에는 쓰이지 않는, 매뉴얼을 다시 만들고 화면·보고서를 검증하는 스크립트입니다.
저장소 맨 위 폴더에서 `python3 -m http.server 8765`로 사이트를 띄운 뒤 실행합니다(Node.js와 Playwright, Python 필요).

## manual/ — 사용 매뉴얼 PDF

1. `node manual/shots.js` — 지금 화면을 찍어 `manual/shots/`에 저장(필요한 그림만 `manual/img/`로 옮겨 씀)
2. `python3 manual/build.py` — `manual/manual.html` 만들기(본문은 이 파일 안에 있음)
3. `node manual/render.js` — PDF 만들기(`manual/pdf/manual.pdf`, 문단 끝 한두 글자는 자간을 줄여 윗줄로)
4. `python3 manual/toc.py` 후 2~3을 한 번 더 — 차례에 쪽 번호 넣기
5. `python3 manual/fill.py` — 쪽마다 채움 비율 확인(덜 찬 쪽이 없게 그림 높이 `H`를 조정)
6. 완성본을 `manual/gbstatistics-manual.pdf`(사이트 폴더)로 복사하고, 매뉴얼 화면의 쪽수·크기·차례를 고침

## check/ — 검증

- `audit.js` — 모든 화면 × 여러 화면 폭에서 글자 겹침·잘림·가로 밀림을 잼(`ROUTES`, `WIDTHS`, `DARK=1` 환경변수)
- `zoom.js` — 겹친 곳 확대 사진(`node check/zoom.js 폭 경로 y x 이름`)
- `sim.js`, `verify.py` — 스마트 분석 보고서를 모든 지역·업종·기간 조합으로 만들어(약 9만 건) 문장 수치를 원자료와 대조
- `pagesim.py` — 한글 보고서(.hwpx)를 A4로 그려 쪽마다 채움 비율 확인
- `csp.js` — 보안 정책(Content-Security-Policy) 점검: 모든 화면을 열고 저장 단추(그림·CSV·한글·엑셀·원자료)를 눌러 막힌 것이 없는지, 바깥에서 끼워 넣은 스크립트는 막히는지 확인(`BASE` 환경변수로 실제 주소도 시험 가능)
- `mktpl.py` — 한글 보고서 서식 파일(`assets/report-template.hwpx`)의 글자·문단 모양 만들기

## preview/ — 시안 화면 자료

- `python3 tools/preview/build_preview.py 산업연관.json` — `preview/data.json` 만들기(경북 산업단지·산업단지공단 분기 통계·시군별 등록공장 수·한국은행 2020년 지역산업연관표 유발계수). 지도 위치는 화면에서 카카오 지도 검색으로 찾고 저장하지 않습니다.

## explorer/ — 데이터 탐색기(#explorer)

- `python3 explorer/catalog.py` — 사이트가 공개하는 자료 파일(data/ 아래)만 읽어 자료 목록 `data/explorer/catalog.json`을 만듦(이름·분류·제공기관·통계명·단위·주기·지역 단위·기간·묶는 방법·원 파일 경로와 읽는 방법). 자료 파일 구조가 바뀌거나 새 자료를 붙이면 다시 실행
- `exlib.py` — 화면과 따로 원 파일을 읽어 묶기·값 변환·그래프 읽기·CSV를 다시 만드는 검증용 계산
- `verify.py` — 무작위 조합(`N`, `SEED`)과 질문 카드(`PRESETS=1`)를 화면에서 열어 그린 값·그래프 읽기·CSV를 글자 그대로 대조하고, 한국은행·소비자물가 값은 받은 그대로의 원자료와도 대조(`BASE` 환경변수)
