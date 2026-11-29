# DeckForge II 현재 작업 상태
- 2026-11-29: 기존 DeckForge 2.0.183 (0cae44b) 보존, deckforge-ii 분리.
- D200X 대상 화면 버튼 4개와 DeckForge I 아이콘 창 재사용. 드래그/실제 액션/USB 제외.
- 시험 앱 0.0.1 Windows 자동 GUI 및 포터블 빌드 #1 통과 (707071ea; run 46249472778). 공식 Ulanzi Node SDK 원본, GIF 원본 표시, 기존 독자 SDK/PNG 합성기 미실행.
- 사용자 화면 성공: 상중하, 글꼴 선택, 프리셋 저장/삭제, 글꼴 크기/굵게/색상/팔레트/마퀴/글꼴 초기화, 아이콘팩 라이브러리 및 Elgato 형식/폴더 가져오기, 특수문자, 대표 이미지, 미리보기 상태 전환, GIF+마퀴.
- 0.0.1 실패/미구현: 기울임, 밑줄, 외곽선, 제목 배경/불투명도, 클립보드(readImage 삭제). 두 번/길게 누르기는 실기 이관.
- 0.0.2: 실패 항목만 화면 보완. 기울임/밑줄/외곽선/제목 배경은 Ulanzi 공개 일반 버튼 규격 미확인; 별도 Chromium 글자 레이어, SDK 및 GIF 바이트 그대로. 클립보드는 Electron 44+ ClipboardItem API로 수정. GUI 자동 검사 및 Windows 패키징 #2 성공 (run 46253975118). 사용자: 기울임/밑줄/외곽선/제목 배경/불투명도/클립보드 모두 정상.
- 조사: Ulanzi 공식 manifest.md (노브 피드백 배경/opacity, 일반 버튼 기능으로 단정 금지), plugin-common-node (state text), D200X doitian/ulanzi-studio-niri, Tyaaa-aa/ Ulanzi-Deck-Linux 글자 외곽선, Electron 공식 breaking-changes (44).
- 실제 Studio 엔진 미확보, D200X 실기 미완료. 기존 성공 기능/설치/데이터/브랜치 변경 금지.

- 0.0.3: 사용자 요청으로 색상 팔레트 하단을 호출 아이콘 상단 6px 위에 배치. 화면 내 높이/좌우 보정, 상단 여유 극소 시 아래로 전환. 기존 제목 속성/라이브러리 위치 및 성공 기능 유지. 5개 팔레트 위치 자동 검사 추가; 빌드 결과 별도 확인.
