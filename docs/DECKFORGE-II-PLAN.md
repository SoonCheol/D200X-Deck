# DeckForge II 개발 로드맵

## 목표와 적용 기준
Ulanzi D200X용 개인 Windows 편집기. 기존 승인 UI·데이터·기능을 유지하면서 Ulanzi/Elgato 원본 규격을 독립 호스트로 지원한다. 페이지·입력·출력은 공용 경로, 제조사 프로토콜은 분리한다. 기존 DeckForge I는 가역 봉인 상태로 보존한다.
- 개발 규칙·보호 계약: [AGENTS.md](../AGENTS.md)
- 최신 진행·빌드·실기 결과: [D200X-CURRENT-STATUS.md](D200X-CURRENT-STATUS.md) (상태 기록의 단일 기준)
- 출시 시험: [DECKFORGE-II-REAL-VERIFICATION.md](DECKFORGE-II-REAL-VERIFICATION.md)
- 작업은 한 번에 승인된 모듈 하나씩. 실패 시 해당 변경만 수정/복구. 기존 데이터·UI·보호 기능을 훼손하지 않는다. CI 합격과 사용자 실기 합격을 구분한다.

## 1.0.0 출시 전 개발·검증 순서
| 단계 | 범위 | 완료 조건 |
|---|---|---|
| 0 | 제품·문서·앱 ID·설치·userData·업데이트·CI 격리 | I 및 기존 데이터 불변, 동시 USB 제어 방지, 독립 EXE |
| 1 | 기본 액션·기존 기능 연결 | 기본 액션 등록/기본값/속성/저장/복원/실행/오류 및 자동 시험; 복합·프로필·덱폴더·노브/측면/와이드 회귀 |
| 2 | HA·Fusion·GitHub 내장 연결 | 기존 승인 기능·인증·수명·공용 렌더링, 실제 서버/명령/드래그 검증 |
| 3 | 제조사 원본 실행·설치·속성창 | 아래 외부 호스트 01~09 및 양사 혼합 페이지 검증 |
| 4 | 표시·장치 출력 | 원본 PNG/SVG/GIF/마퀴·제목·상태·노브 feedback, 편집기/D200X/Touch 일치, 단일 키·전체 페이지·실제 타이밍 |
| 5 | 최종 안정화·출시 | USB/절전/재연결·장시간·백업·복원·업데이트·보존, 실기 체크리스트 통과 후 1.0.0; 그 전 Beta |
| 6 | 독자 SDK 잔여 의존성 | 기능 이관 및 검증 후 축소/제거 여부 결정. 독자 API 신규 확대 금지; 전수 감사 및 사용자 승인 전 완전 독립화 선언 금지 |

과거 단계별 교체 승인(일반 파일 열기·Windows 리소스·EXE/LNK 실행 등)은 AGENTS 및 당시 Git 이력에 보존한다. 정식 출시 선행 조건은 그대로 유지하며, 이미 승인되어 구현된 POP은 보존·회귀 검증한다. 신규 POP 확장 및 통합 스토어는 정식 출시 이후 별도 승인.

## 외부 호스트의 공통 계약 (기존 01~09)
| ID | 작업 | 합격 기준 |
|---|---|---|
| 01 | 실행 호스트 | 원본 manifest·런타임·명시적 신뢰·독립 실행/종료·loopback 등록·컨텍스트/수명 |
| 02 | 설치/등록/삭제/관리 | 원본 바이트 보존·별도 II 데이터·장치 호환 필터·백업/복원·철회 |
| 03 | 원본 HTML 속성창(PI) | 개별/전역 설정 지속성·양방향 메시지·격리된 창 |
| 04 | 출력 | 기존 렌더/USB 공유 경로·상태/제목/이미지/GIF/마퀴/encoder feedback |
| 05 | 입력/페이지 | 실제 DOWN/UP/회전/hold·active/clear/복원·중복/늦은 이벤트 차단 |
| 06 | 시스템 API·추가 런타임 | 공식 hotkey/URL/파일/창/알림/로그, HTML/Python 등 실제 규격·지원 범위 명시 |
| 07 | 공통 Probe 실기 | 승인된 Probe 0.1.4(25개 액션) 그대로 공식 시뮬레이터→Studio+D200X→II+D200X; 신규 시험기 개발 금지 |
| 08 | Ulanzi 원본 | Dice 등 스토어 원본 무수정 설치·실행·PI·입출력 |
| 09 | Elgato 원본 | Weather·Excel 등 실제 원본 설치·설정·버튼/노브·출력; 양사 혼합 페이지 |

카운터/상태/복수 인스턴스·활성/비활성·삭제→이미지/GIF→설정/저장→노브/시스템 API 순으로 비교한다. Studio 입력 지연 자체를 재현하지 않는다. 공식 SDK·공개 구현·실제 메시지를 근거로 공통 계약 누락만 수정하며 특정 UUID/이름 전용 예외·원본 변환·보안 전체 해제·I 엔진 재사용 금지. 신뢰한 플러그인의 일반 Node/HTML 자원 접근을 불필요하게 제한하지 않고 설치 원본·경로 검증·수명·오류 격리·단일 USB 소유를 유지한다. 실제 제조사 내부 엔진은 미확보.

## 승인된 UI·설정 및 데이터 계약
- AGENTS의 공통 UI와 보호 규격 우선. 액션 패널 버튼/노브 탭 자동·수동 전환, 탭별 검색/정렬, manifest Controllers(Keypad/Encoder, 생략 Keypad), 양쪽 지원은 양쪽 표시. 출처별 그룹 분리 없이 이름 앞 심볼/툴팁으로 출처 표시, 기존 접기·드래그·공통 순서/색 유지.
- 속성창은 등록·미등록 모두 공통 헤더, 3개 누름 슬롯/취소·저장, 동일 카드·아이콘 영역(미지원 비활성); 원본 PI 내부 변환 금지. 공통 모달 헤더 재사용.
- HA/Fusion/GitHub 항상 내장 액션 노출, 별도 플러그인 설치 불필요(Fusion 애드인 별도). 기능별 서버/암호화 인증은 프로필·액션과 분리; 미설정 임의 접속 금지. 등록/편집/실행 시 설정 연결, 취소 시 등록 유지, 성공 시 속성 복귀, 설정 없는 실행 차단·자동 재실행 금지. 카테고리 상태·설정 바로가기.
- 통합 설정: 일반(누름), 장치(USB/밝기/절전), 프로필, 인증·기능 설정, 프로그램 정보(버전/로그/데이터/빌드). 후속 옵션은 실제 구현 후 노출: 자동 시작·트레이, 앱별 프로필, 노브 포커스·절전, 플러그인/스토어, 백업·업데이트.
- Fusion: 기본 명령 카탈로그·메뉴 순서·기존 관리자 보존. 초기 연결 확인, 수동 갱신만. 원본 이미지 개인 ZIP(ID/SHA256) 로컬 관리·공개 저장소 금지; 독립 기본 아이콘/원본팩 전체 전환, 누락은 ID별 기본 아이콘 또는 기존 glyph/원본 없음. 명령/프로필 독립, 미제작 아이콘 임의 생성 금지.

## 출시 후 보류
- 기존 POP 확장: 커서 중심 프리셋/마우스·노브·포커스 복원·Fusion/일반/외부 액션 드래그, 페이지/계층은 별도 승인.
- 통합 스토어: 공식/커뮤니티/NAS(deckstore.homedisk.net), 플러그인·아이콘팩·프로필 원본 백업/복원·출처/제작자/버전·중복 제거·선택 이전 버전·설치 전 자동 백업. 외부 API와 다운로드 가능성 선행 검증.

## 기존 공식·공개 참고 자료
- https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK · https://github.com/UlanziTechnology/plugin-common-node
- https://github.com/edufalcao/ulanzi-deck-open (MIT; macOS/D200 중심, D200X/Windows 별도 검증)
- https://github.com/elgatosf/streamdeck
- https://github.com/xwingyz/ulanzi-dx200-plugin-starter (MIT) · https://github.com/zentala/ulanzi-deck-d200-plugin-example
- 공식 시뮬레이터/Analog Clock/API Request 및 [자동 프로필](https://docs.ulanzistudio.com/studio/tutorials/auto-switch-presets.html), [Studio 설정](https://www.ulanzi.cn/software/ulanzi_studio/364.html). 라이선스는 재사용 전 파일별 확인.
