# DeckForge II 개발 계획

## 목표
Ulanzi D200X용 개인 편집기. 기존 DeckForge UI 및 속성 편집의 장점을 보존하면서 공식 Ulanzi SDK 규격을 기본 실행 계약으로 삼는다. Elgato 원본 규격도 지원한다. 제조사보다 불필요하게 제약적인 독자 플랫폼을 만들지 않는다. 기존 DeckForge 브랜치와 설치 및 데이터를 보존한다.

## 개발 순서 및 합격 기준
| 단계 | 작업 | 합격 기준 |
|---|---|---|
| 0 | 브랜치·제품·문서 분리 | 기존 브랜치 HEAD 불변, II 전용 규칙 |
| 1 | 앱 ID, 실행 파일, 설치·userData, 업데이트 및 CI 산출물 격리 | 기존 앱/데이터 무변경, 동시 장치 접근 방지, 별도 Windows 패키지 |
| 2 | 공식 Ulanzi SDK 및 시뮬레이터, Deck Open 호스트 소스 비교·재사용 | 원본 Node/HTML 패키지, PI, 이벤트, 설정·파일/URL/창/핫키 동작 검증; 출처/라이선스 기록 |
| 3 | 표시·전송 엔진 | 원본 GIF 데이터/경로·프레임 타이밍, 마퀴, 단일 키/전체 페이지 갱신 검증; 실제 D200X Dice가 Studio와 비교해 정상 동작, 의도치 않은 최소화 없음 |
| 4 | Elgato 원본 실행 | Excel 등 실제 플러그인 설치·속성·버튼 동작 검증; D200X 입력/출력만 변환 |
| 5 | 기존 기능 연결 | 기존 속성 UI, Fusion 관리자 드래그, HA, 다중 동작, 노브/측면/와이드, 프로필/템플릿 회귀 확인 |
| 6 | 독자 SDK 축소/제거 | 필요한 기능 이관 및 실제 검증 후 결정; 기존 브랜치/데이터에는 영향 없음 |

## 확정된 후속 구현 순서
기존 합격 기준은 유지하되 실제 작업 우선순위는 아래를 따른다.
1. 기본 액션 30개 코드 전수 검증: 등록, 기본값, 속성, 저장/복원, 실행, 오류 처리 및 자동 시험. 실기 시험은 사용자 버튼 등록 시 개별 진행.
2. 복합 동작, 프로필/덱폴더/페이지, 노브/측면/와이드 누락 및 회귀 검증.
3. HA, Fusion, GitHub를 외부 플러그인이 아닌 내장 특수 기능으로 순차 이관. 기존 승인 기능 재사용, 연결/오류/수명 분리, 공통 렌더링 및 단일 장치 전송 경로 사용. 기존 I 데이터는 명시적 복사만 허용. 미사용 모듈 자동 접속 금지.
4. Ulanzi Studio 실제 UI 및 설정 조사 후 특수 기능 메뉴 배치와 환경설정 구성안을 사용자 검토에 제출. 그 전 임의 메뉴 확정 금지.
5. 외부 Ulanzi/Elgato 원본 플러그인 호환성. 먼저 Ulanzi 공식 SDK 레퍼런스와 자체 독립 시험 플러그인을 순차 검증하고 공통 호스트를 구현한다. 공인 스토어 패키지는 원본 그대로 실행하며 플러그인별 호환 예외·소스 수정 금지.
6. 공식/커뮤니티/자체 NAS 통합 스토어. 자체 주소 deckstore.homedisk.net 계승. 플러그인/아이콘팩/프로필 원본 패키지 개인 백업 및 복원, 출처/제작자/버전 보존, 중복 방지, 선택적 이전 버전 보관 및 설치 시 자동 백업. 외부 API 및 다운로드 가능 여부 선행 검증.
7. 프로그램 업데이트 및 전체 안정성 검증.
실기 미검증은 코드/CI 합격과 구분한다. 위 항목은 완료 선언이 아니다.

## 안전 정책
신뢰한 플러그인은 일반 Node.js/HTML 실행 능력을 기본으로 한다. 기능별 승인·자원 제한을 기계적으로 복제하지 않는다. 설치 원본 보존, 경로 검증, 명시적 신뢰/철회, 실행 프로세스 수명 관리, 오류 격리, USB 단일 소유, 데이터 백업과 손실 방지는 유지한다. 제조사의 정확한 내부 보안 정책 및 이미지/USB 엔진은 미확보; 검증된 공개 계약과 실제 동작을 근거로 결정한다.

## 공개 참고 자료
- https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK
- https://github.com/UlanziTechnology/plugin-common-node
- https://github.com/edufalcao/ulanzi-deck-open (MIT; macOS/D200 중심, D200X/Windows 이식 및 GIF 실기 성능 별도 검증)
- https://github.com/elgatosf/streamdeck

이 계획은 구현 완료 선언이 아니다. SDK 규격 사용과 실제 Studio 엔진 재사용은 다르며 후자의 가능성은 별도 조사한다.

## 내장 특수 기능 연결 정책 (B안)
- HA/Fusion/GitHub는 구현 후 기본 액션에 항상 표시, 별도 플러그인 설치 불필요. Fusion 애드인 자체 설치는 별도 관리.
- 공통 설정 메뉴에서 기능별 서버 주소/인증/연결 확인을 관리. 토큰은 기능별 암호화 저장, 프로필·액션에서 분리. 신규 미설정 기능은 임의 접속 금지.
- 미설정 액션 등록·속성 편집·실행에서 해당 설정을 자동 표시. 취소해도 등록 유지, 설정 성공 후 해당 속성으로 복귀. 설정 없는 실행은 차단하고 자동 재실행하지 않음.
- 카테고리의 연결 상태 및 바로가기 제공. Fusion/GitHub 실제 인증은 해당 기능 구현 시 같은 구조로 추가.

## 통합 설정 구성 (0.2.13)
- Ulanzi 공식 설정 참고: https://docs.ulanzistudio.com/studio/tutorials/auto-switch-presets.html 및 https://www.ulanzi.cn/software/ulanzi_studio/364.html . 일반·장치·프로필 분류와 D200X 노브 포커스 옵션을 확인. 모든 화면의 직접 실행 확인은 아님.
- II 통합 설정: 일반(누름 판정), 장치(USB/밝기/절전), 프로필(선택/기존 관리), 인증 관리(HA/Fusion/GitHub 상태·바로가기), 각 기능 설정, 프로그램 정보(버전/로그/데이터/빌드 링크). 기존 기어를 진입점으로 사용.
- 후속: 자동 시작·트레이, 앱별 자동 프로필, 노브 포커스·절전시간, 플러그인/스토어, 백업/복원, II 업데이트. 실제 실행 모듈 연결 시 노출하며 구현되지 않은 옵션은 작동한다고 표시하지 않는다.

## Fusion 자료 정책
- 기존 명령 카탈로그 및 메뉴 순서 기본 내장. 초기 연결은 연결 확인까지만, 데이터 수집은 명시적 수동 갱신. 원본 카탈로그 삭제 금지, 기본 노출만 선별.
- 원본 이미지 개인 ZIP(명령 ID·SHA256)만 로컬 설치. 공개 저장소에는 원본 이미지 추가 금지. 독립 재제작 기본 아이콘과 원본팩 두 모드 전체 전환; 원본 손상/누락 시 명령 ID별 기본 아이콘으로 대체. 명령 실행/프로필 데이터는 아이콘팩과 독립. 기본 아이콘 미제작 항목은 임의 생성하지 않으며 기존 일반 glyph/원본 없음 표시.

## 원본 Ulanzi 호환성 검증 (2026-12-01 사용자 확정)
- 공식 SDK(Node/HTML/Python) 및 공식 시뮬레이터, Analog Clock, API Request를 1차 규격 근거로 삼는다. 공개 참고: https://github.com/xwingyz/ulanzi-dx200-plugin-starter (MIT), https://github.com/zentala/ulanzi-deck-d200-plugin-example, https://github.com/edufalcao/ulanzi-deck-open (MIT). 라이선스는 재사용 전에 파일별 확인한다.
- 동일 원본 시험 패키지를 공식 시뮬레이터→Studio+D200X→II+D200X에서 검증. 개별 플러그인 전용 분기·특정 플러그인 역분석 기반 땜질 금지. 실패하면 공식 규격/공통 메시지의 누락으로 재현하고 일반 호스트 계약을 수정한다.
- 1차 시험: 카운터, 상태 표시, 동일 액션 여러 인스턴스, 활성/비활성, 삭제, 중복 이벤트. 이후 이미지 5종, GIF, 속성, 저장, 노브, 시스템 API를 독립적으로 추가. 자동 시험은 모의 호스트이며 실제 Studio/D200X 합격과 별개.

## 외부 호스트 우선 로드맵 (2026-12-01)
사용자 승인: 기존 Probe 0.1.4(25개 액션) 원본을 그대로 재사용한다. 시험기 추가 개발 중단. Studio 실기 기준 확보; 공식 시뮬레이터 실제 비교는 남아 있으며 단계 07 전에 수행. 동일 패키지/프로필 별 비교, 개별 UUID 예외 금지.
| 단계 | 작업 | 합격 기준 |
|---|---|---|
| 01 | Node 공통 실행 호스트 | 원본 manifest, 명시적 신뢰, 독립 실행/종료, loopback 등록, 컨텍스트/수명/입력/표시 메시지 |
| 02 | 설치/등록/삭제 및 액션 목록 | 원본 보존, 별도 II 데이터, 장치 호환 필터 |
| 03 | 원본 HTML 속성창/설정 | 개별·전역 지속성, 양방향 메시지, 격리된 창 |
| 04 | 출력 엔진 | 기존 렌더/USB 경로, 상태/제목/PNG/GIF/마퀴/encoder feedback |
| 05 | 입력 및 페이지 | 실제 DOWN/UP, 회전·hold, active/clear/복원, 중복 방지 |
| 06 | 시스템 API 및 추가 런타임 | 공식 hotkey/URL/파일/창/알림/로그, HTML/Python 등 실제 규격 검증 |
| 07 | 공식 시뮬레이터 및 II 실기 | 동일 Probe 0.1.4, Studio 기준 비교, 기존 기능 회귀 |
| 08 | Ulanzi 스토어 원본 | Dice 등 무수정 설치/실행 |
| 09 | Elgato 원본 | 별도 공식 규격, Excel 등 실제 시험 |
| 10 | 내장 POP | 커서 중심 독립 원형 프리셋/기능 팝업, 마우스/노브, 종료 후 노브/포커스 복원, Fusion·일반·외부 액션 드래그 등록; 중앙 좌우 페이지 검토, 계층형은 복잡도에 따라 생략 가능 |
| 11 | 통합 스토어 | 공식/커뮤니티/NAS, 원본·백업 보존 |
| 12 | 안정화 | 기존 UI/기능 회귀, 장시간 USB/프로세스/업데이트 검증 |
단계 01은 별도 모듈과 전용 CI로 시작하고 본체 자동 출시 워크플로 및 0.3.16 배포를 건드리지 않는다. 이후 승인된 UI와 기존 렌더 경로에 연결하면서 버전 올리고 Windows 설치본 검증.
Probe 0.1.4 사용자 로그: SDK DOWN→UP 12.264/8.983/9.393/8.961/9.475ms; hold-left 5회/hold-right 7회, 선행 DOWN 없음. SDK 수신 전 현상이며 Studio/펌웨어 중 원인 미확정. 물리 입력 기반 정확한 이벤트를 목표로 하고 Studio 지연을 재현하지 않는다. 01 legacy state/text 문제는 별도 비교.

## 액션 패널 컨트롤러 분류 (사용자 승인)
- 오른쪽 기존 두 탭을 버튼/노브로 구분. 실제 버튼·측면/노브 선택 변경 시 자동 전환, 수동 탭 선택 가능. 검색 입력 및 가나다순 목록도 현재 탭 범위로 제한. 카테고리 색상·접기·순서·툴팁·클릭/드래그 유지.
- 기본 노브 탭은 기존 회전 조정·페이지 이동 및 지원 누름/제스처 액션을 우선 표시. 기존 저장 바인딩과 속성 편집 유지. 신규 Fusion 오비트 등은 실제 실행 구현 후 추가.
- 외부 원본 액션은 manifest Controllers(Keypad/Encoder, 생략 기본 Keypad) 기준으로 같은 두 탭에 분류. 양쪽 지원 시 양쪽 표시. 외부 액션 UI 연결은 후속 작업. 사용자가 현재 실기 시험 불가: 자동 검증 우선, 실기 검증 보류 및 별도 기록.

- 사용자 승인: 출처별 그룹으로 나누지 않고 각 카테고리/플러그인 이름 앞에 작은 출처 심볼+툴팁만 표시. 내장·DeckForge·Ulanzi·Stream Deck 구분은 모양/색으로, 제목 배경/글자색/개별 액션 디자인 유지. 기존 공통 드래그 순서 저장을 외부 플러그인에도 적용하고 버튼·노브 탭이 동일한 순서를 공유. Stream Deck은 실제 런타임 연결 시 표시.

- 속성창 규격: 일반/두 번/길게 누름의 등록 및 미등록 상태 모두 아이콘+액션명+속성편집 공통 표시줄, 4칸 누름/저장 영역, 동일 아이콘 외곽 영역 순서 유지. 미등록은 미등록 액션 및 비활성 속성 버튼, 드래그 안내를 아이콘 영역 안에 표시. 모달은 공통 액션 아이콘·이름·닫기 헤더 재사용. 외부 플러그인 원본 HTML 속성창 내부는 임의 변환하지 않고 본체 헤더 기준을 적용할 예정.

## 편집기 공통 UI (2026-12-02)
- AGENTS.md 공통 UI 규격을 신규·기존 접이식 목록 및 팝업에 적용. 사용자 이미지 자동 보관/재사용, 아이콘팩 독립 핸들 순서 저장, 특수문자 위치 공통화. 외부 호스트 우선 로드맵의 순서와 실기 합격 기준은 유지.

## 정식 버전 우선 게이트 (2026-12-02, 위 순서보다 우선)
1. Elgato 독립 호스트 합격 후 두 제조사 혼합 페이지/입력/설정/수명 검증. 단일 PageRouter와 출력 경로를 사용하고 설치·신뢰·설정 저장은 분리. 원본 런타임 버전 지원 확인.
2. II 본체에 원본 패키지 설치·관리·속성창·액션 목록·버튼/노브·동적 출력 통합. 실제 Dice/Excel 원본, 시뮬레이터, D200X 비교 및 기존 기능 회귀.
3. USB 장시간·절전·재연결, 업데이트·설치·백업 및 안정화. 실제 합격 근거 확보 후 1.0.0 정식 출시; 미검증은 미완료로 유지.
4. 정식 출시 이후 POP, 이어서 통합 스토어. 기존 지원되는 로컬 백업/복원 기능은 보존한다.

## 봉인 후 독립화 순서 (2026-12-03, 이전 재사용 전제보다 우선)
1. II 전용 Windows 실행부: 범용 파일 열기 → 프로그램 실행·종료·중복 실행 제어 → 폴더 창 제어. 확장자 목록/PowerShell 반복 실행 금지. 각각 자동 시험과 실제 Windows 검증.
2. II 전용 프로필/페이지/액션 모델 및 공통 UI를 승인 규격으로 독립 구현하고 모든 액션을 연결한다. 기존 사용자 데이터 형식을 보존한다.
3. 공개 Ulanzi SDK 및 라이선스 확인된 공개 구현을 기준으로 USB·표시 엔진 독립화. 단일 장치 소유 및 실제 입력·GIF·마퀴·재연결 검증.
4. Fusion 독립 연결 및 관리자, HA/GitHub, 양사 원본 플러그인 통합·회귀. 실제 Dice/Excel 검증.
5. 전체 봉인 검사·Windows 설치·업데이트·실기 검증 후 정식 출시. POP/통합 스토어는 이후. 과거 I 코드 및 삭제된 빌드 구조 복구 금지.

1단계 파일 열기: Electron 공식 shell.openPath 계약 기반 신규 모듈. 출처: https://www.electronjs.org/docs/latest/api/shell 및 https://learn.microsoft.com/en-us/windows/win32/shell/launch . 외부 소스 복사 없음. 모든 확장자/무확장자에 동일 Shell 호출; 잘못된 경로/누락/연결 실패는 오류. 폴더·프로그램 실행 인수는 별도 경로. 24개 모의 단위 시험 실행(Node 22.16.0 Linux), 실제 Windows 연결 프로그램 실행 및 본체 연결은 미확인.

1단계 프로그램 제어(일반 EXE 및 EXE 바로가기): II 신규 JS 요청 처리 및 x64 C# 헬퍼 소스. Microsoft ProcessStartInfo.UseShellExecute, QueryFullProcessImageName, GetWindowThreadProcessId, WM_CLOSE, SetForegroundWindow, TerminateProcess 공식 계약 기반. 동일 사용자 세션의 전체 실행 경로 일치, 동일 경로 요청 직렬화, 명시적 강제 종료 분리, 불명확한 프로세스 식별/창 활성화 시 실패 보고. 기존 소스 복사 없음. JS 모의시험 17/17 Linux Node 22.16.0(동일 blob 해시). Windows 헬퍼 컴파일/실제 실행·종료·동명 EXE 경로 격리 시험은 CI 추가, 아직 미확인. AppID/UWP/터미널·시작 시 창 활성화/경로 별칭 및 본체 연결은 후속. 출처: https://learn.microsoft.com/en-us/dotnet/fundamentals/runtime-libraries/system-diagnostics-processstartinfo-useshellexecute ; https://learn.microsoft.com/en-us/windows/win32/procthread/process-and-thread-functions ; https://learn.microsoft.com/en-us/windows/win32/winmsg/windows .

1단계 등록 앱/터미널: II 전용 AppID 요청/EXE 라우터 및 x64 C# 소스. Shell namespace PIDL/ShellExecuteEx, GetApplicationUserModelId, 창 AppUserModelID 속성, TokenElevation, WM_CLOSE/TerminateProcess 공식 Windows API 기반. 동일 세션과 식별자 일치, 강제 종료는 프로세스 AUMID가 확인된 경우만, 일반/관리자 터미널 구분 및 UAC, 안정판 Windows Terminal 패키지 실행 별칭 -w new 사용. Shell 실행 성공은 요청 수락이며 실제 창/프로세스 생성 보장 아님. 창/프로세스 식별 불가한 데스크톱 등록 앱의 중복 방지·종료, UWP 호스트/다중 창, 터미널 별칭 미설치/Preview/비패키지 및 실제 권한·포커스 검증 후속. Linux 모의 JS 단위시험 15/15 동일 blob 해시; 독립 단위만 실행, 전체 봉인 검사/Windows 컴파일/실동작/편집기 본체 연결 미확인. Windows CI 컴파일/무동작 구조/잘못된 ID 시험 추가. 기존 I 소스 복사 없음. 출처: https://learn.microsoft.com/en-us/windows/win32/api/shellapi/ns-shellapi-shellexecuteinfow ; https://learn.microsoft.com/en-us/windows/win32/api/appmodel/nf-appmodel-getapplicationusermodelid ; https://learn.microsoft.com/en-us/windows/win32/api/shellapi/nf-shellapi-shgetpropertystoreforwindow ; https://learn.microsoft.com/en-us/windows/terminal/command-line-arguments ; https://github.com/microsoft/terminal/blob/main/src/cascadia/CascadiaPackage/Package.appxmanifest .

1단계 폴더 제어: II 전용 폴더 요청 모듈/파일·폴더 자동 분기/x64 C# 소스 신규 작성. Microsoft IShellWindows/IWebBrowser2(CLSID_ShellBrowserWindow), FolderItem.Path, SetForegroundWindow 기반. 기존 동일 폴더 재사용, 새 창의 HWND·폴더 경로 확인, 전역 요청 직렬화, 실패 시 재실행 금지. 창 활성화 미확인·같은 HWND의 모호한 탭은 성공 처리하지 않음. 실제 Windows 11 탭 열거·새 창·UNC·경로 별칭·비활성 신규 창 포커스는 검증 필요(새 창을 만들 때 OS의 포커스 동작 보장 안 됨). Linux Node 22.16.0 격리 모의 단위시험 18/18, 동일 blob 해시 확인. 전체 봉인 검사, Windows 컴파일·실동작·본체 연결 미확인. Windows 컴파일 및 비실행 입력/구조 검증 CI 추가. 출처: https://learn.microsoft.com/en-us/windows/win32/shell/developing-with-windows-explorer ; https://learn.microsoft.com/en-us/windows/win32/shell/folderitem-path ; https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setforegroundwindow .

2단계 기본 실행 요청 통합: II 신규 windows-dispatch/hotkeys-ii 소스. 입력 9종, 프로그램 3종, 파일/폴더 1종, 웹 1종 총 IPC 요청 14종을 단일 경로로 연결. main.cjs 및 원본 Ulanzi 시스템 브리지 시험의 기존 핫키 의존을 신규 모듈로 변경. Microsoft Win32 Virtual-Key Codes, Electron shell.openExternal, Node child_process.spawn/fetch 계약 기반. 웹 GET 실제 loopback HTTP 200/404, 기본/지정 브라우저 모의 요청, 요청 오류·종료·핫키 시험 포함 Node 22.16.0 Linux 격리 실행 24 pass/0 fail/1 TODO(동일 blob 해시). #114 실제 로그: 봉인 검사 6 pass, 전체 검사에서 기존 경로 참조 시험 3개 차단; 두 핫키 참조 변경 및 기존 편집기 실행 소스 추출 시험을 신규 요청 시험으로 교체(기존 시험 이력 보존, 동일 수준 회귀 아님). 기존 저장 모드/핫키 표기 호환, 프로그램 아이콘/메타데이터, 오디오, 복합·타이머·페이지·물리 입력 및 본체의 나머지 editor 의존 재구축 미완료. 파일 연결 방식에는 실행 인수를 추가하지 않음. 신규 Windows CI 및 전체 봉인 검사 미확인, 패키징 차단 유지. 출처 https://learn.microsoft.com/en-us/windows/win32/inputdev/virtual-key-codes ; https://www.electronjs.org/docs/latest/api/shell ; https://nodejs.org/docs/latest-v22.x/api/child_process.html .

CI 후속: #115 실제 EXE probe 시간 초과(첫 시작/cwd/인수 조건). 원인 세분화를 위해 초기 marker와 창 marker 분리 및 경로 정규화, 명시 working directory의 직접 Process.Start(UseShellExecute=false) 사용, ERROR_ELEVATION_REQUIRED 740에 한하여 UAC Shell 요청. #28 독립 Electron 시험 런타임 설치와 독립 HTML 검증 순서 정비. 공식 문서 https://learn.microsoft.com/en-us/dotnet/api/system.diagnostics.processstartinfo.workingdirectory?view=netframework-4.8.1 및 https://github.com/electron/electron/releases/tag/v45.2.1 . 새 CI 확인 전 성공 판정 금지.

독립화 6차 리소스: Electron 공식 app.getFileIcon(size:large; Windows 32×32), shell.readShortcutLink, Node pathToFileURL({windows:true})로 구현. inspect-app-file의 입력 문자열 보존, 신규 응답 계약 {filePath,targetPath,displayName,iconDataUrl}; displayName은 파일명이며 기존 UI 응답 호환/제품명/고해상도/등록 앱 아이콘 검증 별도. audio-file-url은 기존 {filePath} 입력, 유효 파일의 URL 반환; 한글·공백·#·%·UNC 인코딩 및 확장자별 제한 없음. 실제 오디오 엔진, 코덱, 출력 장치·페이드 및 renderer 연결은 미완료. Linux Node 22.16.0 격리 리소스 단위 10/10, 동일 Git blob SHA 확인. 새 통합 IPC 시험은 CI 등록만, 실제 Windows/Electron 미확인. 외부 소스 복사 없음. 출처 https://www.electronjs.org/docs/latest/api/app#appgetfileiconpath-options 및 https://nodejs.org/docs/latest-v22.x/api/url.html#urlpathtofileurlpath-options .

독립 편집기 복구: II 현재 action-lab/indicator 시험의 실제 pages/profileId/pinned 구조 기준 신규 profile-pages-ii, profile-workspace-ii. 공개 MIT arturs03/ulanzi-d200x@3f386ddb035f030f3b3f515cb4dd2ab8a0032c6c ProfileEditing.cs의 검증된 복사본 편집 설계 참고(코드 복사 없음). 기존 II 상태의 미지 필드 보존, 일반 LCD 슬롯, 루트 페이지 탐색 및 제한적 추가/삽입/복제/삭제, 고정 키 빈 슬롯 상속, 외부 액션 ID 분리, 새 페이지 10개 상한(기존 초과 보존). 별도 시험용 파일 ii-rebuild-workspace.json, 리비전 확인·백업·손상 시 저장 거부. 폴더/페이지별 노브·부가 메타데이터는 매핑 전 편집 거부, 프로덕션 저장 및 UI 연결 아직 하지 않음. Windows CI 12개 신규 시험 추가, 실행 결과 확인 전 성공 표시 금지. 기존 I 복사/봉인 검사 변경 없음. #117 기존 단위/실제 EXE 시험 통과, 마지막 prepare 봉인 중단, 설치본 없음.

독립 D200X 패킷 처리부: II 신규 d200x-wire-ii.cjs. MIT arturs03/ulanzi-d200x@3f386ddb035f030f3b3f515cb4dd2ab8a0032c6c Protocol.cs 및 docs/hardware-validation.md, MIT doitian/ulanzi-studio-niri@174c90b89c9556e86cadfd94933aafa4f4d4fe6e src/ulanzi_niri/protocol/ulanzi_d200x.py의 공개 규격으로 신규 구현(원본 코드 직접 복사 없음). VID/PID 2207:0019, usage 12/1, 1024-byte packet/Windows report ID 0, input-enable, PAGE/KEY, ASCII 밝기, 14 LCD/2 측면/3 노브 및 held rotation 상태 4/5. 잘못된 입력·전송 경계·중복 장치 식별 거부. 64KiB 단일 업데이트는 참조 구현의 범위(장치 확정 한계 아님), 후속 전체 페이지 전송 정책 필요. 11개 신규 CI 시험, 실제 장치/HID 소유·sleep·wide·스케줄러·본체 연결 미검증. #118 페이지·작업 파일 12/12 및 봉인 통과, 설치 패키징 의도적 차단 유지.

독립 USB 연결/전송 모듈: d200x-hid-ii/d200x-transport-ii 신규. node-hid 3.4.0 비동기 API(https://github.com/node-hid/node-hid/tree/v3.4.0), D200X wire-ii 및 공개 MIT ulanzi-deck-open@985199264bab829ec94394a0956f472781c23134 app/lib/deck.js·protocol.js의 절전/와이드 payload 계약 참조(코드 복사 없음). 인터페이스 정확 식별, 입력 활성/장치정보, 단일 HID 쓰기 큐, 부분 쓰기·오류 시 폐쇄, 늦은 연결 취소, 최신 프레임 병합, 동일 해시 중복 억제, PAGE/KEY 분리, 64KiB 초과 KEY는 전체 페이지, 전환/오류/절전 중 입력 보류, 밝기 절대값 설정 후 상대 조정. 가상 HID/스케줄러 13개 신규 CI 시험 등록, 실행 전 성공 표시 금지. 생산 device-host와 ZIP 빌더, 실제 통계 공급자/시계 유지/장치 재연결·절전·마퀴/실기 미연결·미검증; 임의 통계 표시 금지. #119 패킷 11/11 및 봉인 통과, 최종 패키징 차단. I 브랜치 불변.

II page-ii 독립 ZIP 빌더: 삭제된 공용 상수 의존 제거, 기존 II 14슬롯/이미지 이름/manifest 유지. 공개 D200X Direct Protocol.cs 및 ulanzi-deck-open 공개 wire font/slot 필드 참고, 새 코드. 정적 PNG/GIF bytes 보존, 고유 파일명, clock/stats wide bitmap 제외, 전송 경계 1024개 오프셋 탐색 실패 시 전송 거부. 기존 JSZip 3.10.1 사용, CI에서 별도 임시 의존성 설치 후 실제 ZIP 검사 5개 추가. 큰 GIF는 절단하지 않고 scheduler 전체 페이지 fallback용 ZIP 반환. 실제 장치 적용/대용량 성능/와이드 모드 미확인, 장치 호스트 연결 및 본체 패키징 미완료. #120 신규 HID 시험 진행 중.

II device-host 생산 진입점에서 삭제된 transport/deck 참조를 d200x-transport-ii/d200x-hid-ii로 변경, 기존 page-ii ZIP 연결. node-hid v3.4.0 README 비동기/배타 open/write 계약 확인. 연결 취소·정상 종료 절전 쓰기 완료 대기·재연결 대기, 예기치 않은 종료 시 추가 절전 없음, 비동기 정책 IPC, 중지/페이지 전환 중 held input 차단, 절전 중 화면 갱신 보류 및 재전송. #121 실제 ZIP 5/5, 봉인 통과, 패키징 차단. 신규 생산 호스트 모의 HID+실제 ZIP 시험 6개 등록. 실제 USB/시계 유지/통계·밝기 초기값 및 전체 앱 종료 경합/패키징 미검증; 실기·기존 데이터 미변경. I 코드 복구 및 검사 완화 없음.

#122 로그: 생산 device-host 6/6 + 실제 ZIP 5/5 통과, HID 스케줄러 12/13. 실패한 절전 시험은 기존 마지막 sleep 2개 위치 비교가 새 복귀 PAGE 전송과 불일치. 새 시험은 sleep 1→0→wide/page/wide 전체 순서, wake-only 누름/해제 억제와 이후 정상 입력 재개를 요구. 단순 삭제/완화 아님. main before-quit은 외부 런타임 존재와 무관하게 USB 해제 및 플러그인 종료 Promise 정착 후 app.quit; 트레이·실패 경로 async rejection 처리. 실제 앱 종료/USB 장치 미검증, 새 CI 결과 대기.

II icon-pack-ii 신규: main의 삭제된 아이콘팩 모듈 참조 교체. Elgato 공식 https://docs.elgato.com/stream-deck/icons/api/ 의 manifest.json/icons.json/icons 구조, II encodeStandardPack·packs.json 호출 규격 참고. 표준 ZIP/이미지 ZIP/폴더, PNG/JPEG/GIF/WebP 원본 보존, 이름·태그·제작자·버전, 신규 PNG/JPEG Electron 196px 비율 축소 옵션, 중복 ID 저장·백업·원본 ZIP 내보내기. 경로 이동·링크·중복·손상 거부, 전체 512MiB/개별32MiB/5만 항목 임시 안전 기준(실측 후 조정), 기존 미확인 저장 형식 덮어쓰기 금지. SVG 안전 변환은 미연결이라 명시 오류, 정식 지원 미완료; 실제 기존 packs.json 형식/라이선스 파일 보존/원본 export 호환 및 Electron 디코딩은 별도 확인. CI 9개 모의·실제 ZIP/파일 시험 추가. I 코드 사용 없음. 남은 본체 직접 의존: Fusion 모듈, HTML/JS/CSS·코어·리소스, Ulanzi/Elgato 스테이징, 패키징. #122 절전 시험 실패 수정 커밋 c7c365c 이후 검증 대기.

#124 실패 로그: icon-pack 1/9 통과, 8/9 실패 원인은 JSZip 3.10.1 nodeStream 반환 객체가 async iterable을 제공하지 않음. 공식 internalStream data/error/end/resume/pause (https://stuk.github.io/jszip/documentation/api_zipobject/internal_stream.html) 사용으로 수정, 크기 제한 유지·초과 시 즉시 중단 시험 추가. 신규 CI 결과 확인 전 성공 표시 금지.

Fusion II 독립 연결: fusion-core-ii 신규, fusion-host의 삭제된 7개 의존성 제거. 공식 Autodesk Application.fireCustomEvent/CommandDefinition.execute/UserInterface.commandDefinitions 및 AddIns 설치 문서 기반 별도 DeckForgeIIBridge Python 애드인·manifest 작성. II 별도 discovery 경로, 무작위 Bearer 인증, 루프백만, UI 스레드 이벤트, 명령 목록·툴팁·명령 시작 요청·PNG resourceFolder 제한 조회. 호스트 검색/캐시·원본 보존, 확인된 AddIns 폴더에 동일 파일만 기존 설치 인정, 변경된 애드인 덮어쓰기 금지. 기존 I cache 자동 참조 제거. 최초 실행은 Fusion 내 애드인 실행 필요, 자동 MCP 시작/설치 후 즉시 연결/언어 전체 카탈로그·메뉴 관리자·SVG/원본 아이콘 수집은 미완료. 사용자 PC에 설치 안 함. Node 6개 CI 시험 등록(실제 loopback HTTP 포함), Python 및 실제 Fusion 미검증. 출처 https://help.autodesk.com/cloudhelp/ENU/Fusion-360-API/files/core_Application_fireCustomEvent.htm ; https://help.autodesk.com/cloudhelp/ENU/Fusion-360-API/files/core_CommandDefinition.htm ; https://help.autodesk.com/cloudhelp/ENU/Fusion-360-API/files/WritingDebugging_UM.htm . #124 JSZip 실패 수정 5af8b4d 후 CI 대기.

#126 실제 CI Fusion host/loopback 6/6, ZIP/host/icon 21/21, 봉인 통과. II 전용 스테이징 stage-ii.cjs: 현재 트리에 추적된 명시 allowlist 3개 II 소스 폴더, 봉인 검사 선행 및 개별 blob 검사·동일 바이트 복사, 별도 runtime/output 폴더에 패키지 생성, 기존 소스 복구 금지. main과 plugin-package의 외부/Elgato 경로를 실제 II 형제 폴더 구조로 변경. Ulanzi 장치 출력 스테이징 복원 및 기존 공식 예제·원본 GIF/통합 회귀 시험 재개(기존 자동 재연결 회귀 포함; 현재 오류 후 수동 attach 정책과 충돌할 수 있으므로 실패 확인 필요). Windows 런타임 스테이징 시험 및 구체적 패키징 누락 목록. 편집기 HTML·코어·기본 아이콘/폰트·Fusion 메뉴 관리자·네이티브 헬퍼·Elgato Node 스테이징 및 실제 EXE 빌드는 미완료. 패키징 차단·기존 I 봉인 유지. 신규 CI 미확인.

패키징 준비: stage-native-ii는 봉인 선행, 기존 II C# 4개를 실제 빌드 폴더에 x64 컴파일, input/folder/registered non-action self-test 및 PE x64 확인. 기존 II 공식 Node 20/24 SHA256 검증 스테이징과 npm 런타임 의존성 설치, 실제 Electron 45.2.1에서 node-hid 모듈·양사 호스트·Fusion·실행 엔진·Node 런타임 로딩 검증(USB 연결/입력 없음). installer.json 아이콘 경로 새 폴더 구조에 맞춤, Qt 색상 모듈 누락도 명시. 신규 Windows CI 미확인, 승인 UI 본체/기본 리소스/Fusion 관리자/Qt 배치 및 설치 격리 검증 남아 패키징 차단 유지. 기존 사용자 데이터·I 코드 변경 없음.

#128 actual Electron smoke success: staged 4 Windows helpers, node-hid module load without USB open, official Node20/24 SHA, both plugin hosts/Fusion imports. 12 required packaging files missing. Browser-compatible II profile-core-ii.js 신규, surviving action-lab/settings/device-sync callers + approved data contract 기준. 루트/폴더 8단계/페이지 10개(기존 초과 보존), 프로필 생성/전환/복제와 외부 인스턴스 ID, 고정 키 상속/해제, 런타임 스코프. 미확인 폴더/controls/페이지 부가 필드 변환 금지. II 독립 작성, 기존 I 소스 없음. 신규 Node/VM 시험 11개, runtime 스테이징 포함. 현재 DeckCore 전체 API/기존 실제 폴더 직렬화/노브 매핑/고정 복제 정리 회귀 및 UI 연결 미완료. 실사용 데이터 변경 없음. #129 검증 전 합격 표시 금지.

#129 전체 봉인/런타임 스모크 및 프로필 코어 신규 11/11 통과, 패키징 12개 누락. II composite-core-ii.js 신규 브라우저/Node 실행 계획: 현재 action-lab.js의 children, sequences, slots, rowDelays, multiBeforeMs/multiTrailingMs, nextActionMs 호출·데이터 계약으로 순차/2상태/무작위/Key Logic, 명시 대기행→행별 대기 변환, 정지 시 남은 실행시간 보존, 재개/취소/실패 중단. action-lab의 5개 호출부 실제 변경, 완료시 gate 정리, runtime allowlist 포함. 단위/VM/가상시계 시험 11개, UI/실제 하위 Windows 액션 통합은 미검증. 명시 대기행과 rowDelays 혼합 시 합산, 스위치 간격은 액션 사이만 적용(과거 저장 실데이터 검증 필요). 새 UI/데이터 임의 변경 없음. Windows CI에서 봉인 전체 검사→검사 자체 시험 순서로 수정. 출처: 현재 II 코드와 UI·데이터 계약, 신규 작성, I 코드 사용 금지 유지.
