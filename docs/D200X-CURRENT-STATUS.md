# DeckForge II 현재 작업 상태
- 저장소 SoonCheol/D200X-Deck, deckforge-ii. 기존 I 2.0.183(0cae44b) 보존.
- 공식 Ulanzi SDK 원본 Node 라이브러리+로컬 WebSocket 이벤트/state 수신 사용. 실제 Studio 엔진·USB 전송·물리 입력·외부 Ulanzi/Elgato 플러그인 실행 미구현/미검증. Dice/Excel 실기 시험 미완료.
- 이전 버전의 상세 이력은 Git 및 이전 CURRENT-STATUS 버전에 보존.

- 0.3.13: 0.3.12 로그 HA GIF 623958/589268B(77프레임), KEY ZIP 98246/96448B. HA 토글에 첫 프레임 전체+불투명 변경 사각형·동일 팔레트/100ms, 기타 GIF 유지. 슬롯별 생성·전송 크기 로그 및 독립 디코더 픽셀/시간 비교 CI 추가. 사용자: HA 환풍기 정상 출력 확인. 원인 단정 보류.

- 0.3.14: Qt 강제종료 후 편집기 입력 복구, 이후 USB 끊김 사용자 보고. 메인 비활성화/교차 프로세스 owner 제거·Qt 최상단/현재 화면, USB 충돌 검사 DeckForgeColor.exe 정확히 제외·사유 로그. 라이브러리 3개 내보내기 버튼 제거, 메타 정렬. 공백 있는 연속 마퀴(100ms·HA 압축 유지). 회귀 CI 추가. 외부 플러그인 보류; CI/실기 미확인.

- #51 실패: Qt 직접 컴파일/확인/취소 성공, Electron 색상창 표시 검사 종료코드 3. 라이브러리/마퀴 간격 CI 통과. GUI 자식 windowsHide 해제, 명시적 native show, 단일 이벤트 루프, 최대 2초 표시 검증 및 세부 오류 기록. 0.3.14 유지, 재빌드 요청. 실제 표시 미검증.

- #52 실패: Qt 실제 표시/선택/프로세스 종료 복구/USB 충돌 이름 검사 통과, 이후 액션 속성 dialog 제거 대기 시간 초과. 새 show→hide 시험에 따른 숨김 렌더러 close 이벤트 지연 가능성. 실제 표시·강제종료 시험을 전체 기존 UI/USB 시험 마지막으로 이동, 재열기 검증 유지. 제품 기능 변경 없음. 0.3.14 재빌드 요청.

- #53(0.3.14) Windows CI 성공 및 설치본 게시. 0.3.15: 사용자 요청으로 아이콘 미리보기 좌측 배경색 체크박스, 우측 기존 팔레트 SVG 복원(Qt 선택창·색상 보존·선택 시 자동 활성화 유지). 기존 글꼴 색상 견본 및 USB/마퀴 변경 없음. 관련 CI 갱신, 실기 미확인.

- #54(0.3.15) Windows CI 성공. 0.3.16: 승인 시안대로 상태별 아이콘 미리보기 밖 하단에 배경색 체크박스·라벨·팔레트 배치. 기존 정사각형/5개 버튼 열·좌우 카드 유지, 일반·상태·누름·페이지 표시 카드 적용, 단독 미리보기 유지. Qt/USB/마퀴 변경 없음. 배치·색상 회귀 CI 추가. 실기 미확인.

- #55(0.3.16) Windows CI 및 설치본 게시 성공; 사용자 추후 색상창/연속 마퀴/USB 실기 확인. 외부 플러그인: 공식 SDK 레퍼런스 우선, 공인 스토어 원본 무수정 실행 목표, 개별 예외·Dice 전용 수정 금지. 독립 시험 카운터 패키지 및 모의 호스트 시험 추가(본체 변경 없음). Studio/실기/II 호스트 미검증.
- 사용자 실기 0.3.16: Qt 색상창·편집기 잠김 해소·연속 마퀴 속도/간격·HA GIF 통과. USB 장시간 안정성 미검증. Probe 0.1.0 Studio: 등록/실행/색상 교대 통과, 숫자 미표시(새 버튼도 동일), 인스턴스 독립 미검증. Probe 0.1.1: 기존 유지, setTitle 카운터/한영숫자(Studio 3.3.0+), PNG/GIF path·Base64, GIF 마퀴 독립 액션 및 모의 메시지 시험 추가. CI/실기 미확인. 본체 변경 없음.
- Probe 0.1.1 #2 CI 성공. 사용자 Studio+D200X: 02~08·06~08 동시·복수 카운터 독립 통과; 01 체크/서술 상충(0.1.0과 동일) 재확인. GIF/마퀴 사용 가능하나 부드러움 개선 여지. 0.1.2: 기존 8개 유지, 시계/10초 타이머/공식 HTML SDK 속성·저장/Down·Up·700ms 길게 누름 6개 추가; 모의 시험 추가. CI 및 실제 속성 저장/실기 미검증. 본체 변경 없음.
- Probe 0.1.2 #3 CI 성공. 사용자 Studio+D200X 12/12 통과(시계·타이머·속성창·재시작 저장 복원·Down/Up·짧게/길게). 0.1.3 기존 14개 유지, Encoder 회전/누름/hold/feedback, Windows 음량/음소거/계산기, 루프백 HTTP, 전역 설정, 페이지 수명, 공식 hotkey/openurl 추가. CI 및 실기 미확인; 본체/기존 SDK 변경 없음.
- Probe 0.1.3 #4 CI 성공. 사용자 Studio+D200X 17/18 통과: 노브 누름만 실패(유지 중 UP, 뗄 때 DOWN→UP 순식간 표시), 나머지 정상. 원인 미확정. 0.1.4: 25개 액션 및 15번 표시 유지, WebSocket 수신/SDK 콜백/feedback 요청/Down-Up 간격/hold 회전 JSONL 진단, 모의 시간 차이 시험 추가. CI/실기 미확인, 본체 및 SDK 미변경.
- Probe 0.1.4 #5 시험 코드 변수 중복 실패, 수정 #6 성공. 사용자 로그: DOWN→UP 8.961~12.264ms 5회, hold-left 5/hold-right 7, 선행 DOWN 없음; Studio/펌웨어 구분 미확정. 추가 시험기 개발 중단, 동일 0.1.4 원본 재사용 승인. 공식 시뮬레이터 실제 비교 미완료.
- 외부 호스트 01: 공식 SDK/시뮬레이터 및 Deck Open MIT 소스 비교, 별도 Node 원본 실행/등록/컨텍스트/이벤트/표시 라우팅/종료 모듈과 Windows CI 추가. 본체 연결·설치/속성·저장·USB·실기 미구현, CI 미확인. POP 후속 목표 문서화. 0.3.16 본체 불변.
- 외부 호스트 01 Windows CI #1 성공: 동일 Probe 0.1.4 실제 프로세스/SDK 등록·이벤트·독립 컨텍스트·종료/재시작 시험 통과. 02: II userData 전용 원본 폴더 복사·SHA256 검증·중복 방지·manifest 목록/장치·컨트롤러 필터·신뢰 저장/철회·종료 후 복구용 이동 구현 및 자동 시험 추가. ZIP 설치·UI·실기 미구현, 본체 0.3.16 및 Probe/SDK 불변. 02 CI 미확인.
- 외부 호스트 02 Windows CI #2 성공: 원본 복사/필터/신뢰/실제 설치 실행/삭제 백업 시험 통과. 03: 개별·전역 설정 원자 저장, 안정 actionid 복원, 공식 PI 메시지·전달, loopback 원본 HTML 제공 및 격리 Electron 창 어댑터 구현. Node 통신/실제 Electron 원본 PI 저장·재시작 CI 추가. 본체 UI 연결·ZIP·실기 미구현, CI 미확인. 0.3.16/Probe/SDK 불변. 사용자 기존 로드맵 범위 내 별도 승인 없이 진행 허용.
- 외부 호스트 03 Windows CI #3 성공: 원본 Node SDK/HTML Electron 속성창 저장 및 재시작 복원 통과. 04a: 기존 sdk-state 파서 재사용 출력 모델, manifest 상태/제목/PNG·GIF path/Base64 및 원본 마퀴 바이트, encoder layout/feedback, 문서의 setImage path/Base64/clear, active/clear·중복 표시 제어. 공식 README 기준 setSettings 양쪽 전달/비활성 저장 방지 및 전역 알림 보완. 원본 Probe CI 추가. 실제 편집기/USB 연결, setImage source=state 및 기타 규격 확인 미완료. CI 미확인. 본체 0.3.16 불변.
- 외부 호스트 04a Windows CI #4 성공(원본 Probe 표시, 설정/PI 회귀). 04b: 96px 등 원본 GIF를 196px 전체 프레임 변환, 원래 GIF delay/loop 및 frame count 유지 검증, 196px 무제목 원본 그대로, 정적 PNG 캔버스, 기존 II device-host/page/transport를 변경 없이 복사한 CI에서 PAGE/KEY ZIP·중복 갱신 검증 추가. 변환 시 팔레트 양자화, 제목 스타일 임시 raster callback; 편집기 본체 compositor/페이지 바인딩·노브 화면·실기 연결 미완료. 04b CI 미확인, 0.3.16/Probe 불변.
- 외부 호스트 04b Windows CI #5 성공: 원본 GIF/마퀴 크기 변환 및 delay/loop/frame count 보존, 원본 크기 통과, 기존 PAGE/KEY ZIP·중복 회귀 통과. 05a: II HID 인덱스/gesture 및 공식 시뮬레이터 keydown→run→keyup 순서를 근거로 페이지 라우터 구현(등록/비활성·복원/삭제, 중복 DOWN 및 늦은 UP 차단, 노브 직접 전달, 신뢰 철회). 실제 Probe SDK Windows CI 추가. 노브/측면 key 문자열은 II 내부 임시 규칙(Studio 원본 미확인); 본체 IPC/UI/실기 미연결. 0.3.16·Probe 원본 불변. 05a CI 미확인.
- 05a Windows CI #6: 입력/페이지 라우터 및 이전 Node/PI 시험 성공, 전체 실패(ImageDecoder is not defined in about:blank raster). 06a: 로컬 고정 HTML secure context 및 WebCodecs 기능 검사로 출력 시험 재시도; 공식 Node hotkey/openurl/toast/logMessage 공통 요청 라우팅 및 검증된 기존 단축키 파서 재사용, 실제 Probe 24/25 → 주입 콜백 시험 추가. 로컬 URL은 패키지 상대 리소스 우선, 실제 OS 실행·창/파일선택·HTML 메인·본체 연결 미완료. 0.3.16/Probe 불변. CI 미확인.
