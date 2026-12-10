# DeckForge II POP Lab 0.1.2
독립 UI 기술 시험판. DeckForge II 0.3.146 본체, 프로필, USB, 노브, 실행 엔진과 연결하지 않는다. I 소스 재사용 없음.
Windows 빌드의 단일 DeckForge-II-POP-Lab-0.1.2-Setup-win-x64.exe를 다운로드하여 실행한다. 별도 압축 해제 없이 사용자별 독립 경로에 설치하고 시작 메뉴·바탕화면 바로가기로 실행한다. 중앙에 실제 패키지 버전이 표시된다. 커서 위치 기준 원형 메뉴(360 DIP, 작업영역이 작으면 축소)가 열린다. 8개 예시 메뉴는 실제 Fusion 명령이 아니며 선택 로그만 남기고 닫힌다. 중앙 닫기 버튼도 실행 없이 종료한다. 버튼 사이 배경을 마우스로 끌면 창이 이동한다. 모든 메뉴 및 중앙 버튼은 드래그 제외 영역이다. 비활성 창이므로 ESC는 포커스를 받는 경우에만 동작하며 전역 키 후크는 없다. 반복 실행은 기존 창 하나만 표시한다.
시험: node --test geometry.test.cjs; Electron --self-test는 창 표시·비활성 설정·8항목 배치·IPC 검증·중복 선택 차단·취소를 확인한다. Electron 창 이동 허용 설정, CSS drag/no-drag 영역, 패키지와 화면 버전 일치도 검사한다. 설치용 패키지의 실행 파일도 self-test한다. 실제 Windows 드래그, 전경 포커스, 마우스 클릭, 멀티모니터 및 DPI는 사용자 실기 검증 대상. 노브·D200X 연동·실제 액션·활성 앱 인식·메뉴 편집기는 미구현. 본체 통합은 보호 모듈 검수 및 별도 승인 후.
공식 API: https://www.electronjs.org/docs/latest/api/browser-window/ 및 https://www.electronjs.org/docs/latest/api/screen 및 https://www.electronjs.org/docs/latest/tutorial/security/

드래그 공식 규격: https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions (네이티브 드래그 영역은 직사각형 단위이므로 투명 모서리 hit-test는 실기 확인 대상).
