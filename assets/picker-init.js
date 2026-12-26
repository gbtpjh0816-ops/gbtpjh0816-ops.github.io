/* 종목 고르기·빠른 찾기 연결(종목 정보·기술적 분석 화면 공통) — 인라인 스크립트를 파일로 옮김 */
StockPicker.mount("spk",{onPick:function(c){if(window.__pick)window.__pick(c);}});SmartFind.attach("q",{onPick:function(c){if(window.__pick)window.__pick(c);}});
