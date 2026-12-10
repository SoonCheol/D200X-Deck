# DeckForge II — 12번 드래그 독립화 및 등록 앱 중복 방지 실기 합격 기록

- 일자: 2026-12-09 (KST)
- 판정: 사용자 실기 합격 유지. Gemini 기존 조건부 최종 판정은 증거 부족으로 보류(2026-12-10). 아래 증거 정정 및 재검수 조건 참조.
- 기준: 0.3.128 프로그램 337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b / 문서 fdb7e7141d32896856b3dfe4b39b2d605dd48c04.
- 0.3.129 첫 구현: f24eccea41ee6fefdd7ea1c0fe73f7d33ed6249f, [Windows #210](https://github.com/SoonCheol/D200X-Deck/actions/runs/48302155416) 실패. 호스트 시험 3/3 성공, 컴파일 성공, Shell item extraction 자체 시험 실패. 로그에서 RUNNER~1 경로 확인. 원인 후보는 짧은/긴 경로 표기 차이; 실제 비교값은 초기 로그에 없음.
- 0.3.129 수정: 47cd92c36f6564fb8a22a0a60d4fb0673b646598, [Windows #211](https://github.com/SoonCheol/D200X-Deck/actions/runs/48302863097) success, job 148299483224. GetLongPathNameW를 자체 시험 경로 비교에만 적용. 새 호스트/네이티브 시험, 기존 편집기 시험, 설치본 게시 단계 성공.
- 0.3.130: f04ca6a84a97141d8e19213365be0c30614f7ecb, [Windows #212](https://github.com/SoonCheol/D200X-Deck/actions/runs/48309959513) success, job 148324189094. 준비, 등록 앱 헬퍼 검증, 드래그 호스트 및 네이티브 헬퍼 검증, SDK/편집기 시험, 설치본 게시 모두 success 확인.
- [0.3.130 설치 파일](https://github.com/SoonCheol/D200X-Deck/releases/download/deckforge-ii-v0.3.130/DeckForge-II-0.3.130-Setup-win-x64.exe): 릴리스 API target f04ca6a84a97141d8e19213365be0c30614f7ecb, 179917307 bytes, 게시 SHA-256 161a77b7953c1bcf021d223c0693c0520b72afb45c7d68da4ef12f7341cfa005. 바이너리 직접 다운로드/재해시는 미실시.

## 사용자 실기
0.3.129 사용자 보고: “1-7 대부분 성공 시작메뉴에서 끌고온 메모장 실행안됨 나머지는 정상 프로그램 열기 액션과 시작메뉴 드래그는 아이콘도 다름”, “11번까지 다 성공”. 05번은 후속 분리 시험 결과로 기록한다. 0.3.130 수정 후 사용자 “잘되”.

| 시험 방법 | 결과 | 비고 |
|---|---|---|
| 01 일반 파일 드래그 및 실행 | 성공 | 0.3.129 |
| 02 EXE 드래그 및 실행 | 성공 | 0.3.129 |
| 03 바로가기 드래그 및 실행 | 성공 | 0.3.129 |
| 04 폴더 드래그 및 열기 | 성공 | 0.3.129 |
| 05 시작 메뉴 앱 드래그 | 성공 | 0.3.129 등록 정상; 메모장 중복 방지 실행 실패, 0.3.130 수정 후 정상 보고 |
| 06 Windows 스토어 앱 드래그 | 성공 | 0.3.129 |
| 07 한글 경로 드래그 | 성공 | 0.3.129 |
| 08 내부 액션 드래그 | 성공 | 0.3.129 |
| 09 Fusion 명령 드래그 | 성공 | 0.3.129 |
| 10 취소 및 반복 | 성공 | 0.3.129 |
| 11 덱폴더 회귀 | 성공 | 0.3.129 |
| 12 메모장 중복 방지 실행 재시험 | 성공 | 0.3.130 사용자 정상 보고 |

0.3.129의 11개 항목은 사용자 일괄 보고를 근거로 하며 개별 횟수·지연 측정은 미확인. 0.3.130에서 11개 전체를 다시 실시했다는 보고는 없음. 0.3.130의 회귀 자동 시험은 성공. 다른 패키지 앱 전수, 최소화·가상 데스크톱·창 생성 경쟁 상태의 추가 실기는 미검증.

## 구현 및 원인
- 0.3.129: II 전용 native-drop-ii.cs, native-drop-host-ii.cjs, native-drop-verify-ii.cjs, native-drop-ii.test.cjs 신설. prepare.cjs의 기존 I 드래그 파일 복사·치환 블록 제거. NativeDropProbe.cs 공동 컴파일 제거; 기존 패키징 EXE 이름 및 IPC 계약 유지. 기존 편집기 UI/드래그 연결부 등 잔존 의존성은 별도이며 전체 I 봉인 완료 아님.
- 메모장: 사용자 속성창 및 분리 시험으로 일반 EXE와 shell:AppsFolder 등록 앱 경로를 구분. 두 옵션 OFF 실행 성공, 창 맨 앞으로만 ON 성공, 중복 실행 방지만 ON 실패. 아이콘 차이는 다른 등록 경로에 따른 것으로 보며 동일 아이콘 강제하지 않음.
- 등록 앱 실행부 windows-registered-native.cs 기존 Control은 창이 없더라도 일치 프로세스가 있으면 PRESENT/FocusExisting으로 분기. 0.3.130은 패키지 AppID의 중복 방지 요청에서만 실제 창 존재 재검사 및 100ms 재열거 후 Launch 선택. 보이는/최소화된 일치 창 및 검증된 호스트 프레임의 존재 판정과 포커스 자격을 구분. 일반 EXE/터미널/종료/읽기 전용 probe 기존 분기 유지. 실제 당시 프로세스·HWND 원본 로그는 미확보; 원인 확정이 아니라 소스 및 실기 결과에 부합하는 설명.
- 보호: 드래그 4개 II 전용 파일과 연결·CI 계약, 등록 앱 수정 및 회귀 시험을 정상 기준으로 보존. 별도 재현 및 승인 없이 임의 변경하지 않음. 0.3.128 덱폴더 보호 유지.

## 공식 API 근거 및 감독관 확인 항목
Ulanzi 공식 SDK는 Windows 편집기의 외부 OLE/Shell 드래그·창 제어 영역이 아님. 사전 Gemini 보고서가 확인한 원본: [plugin-common-node 0.1.0](https://github.com/UlanziTechnology/plugin-common-node/tree/9e478b2586a4ebdadbd590fc8f80519df18a8d32), [UlanziDeckPlugin-SDK](https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK/tree/550ab80c69285ecf259bd494a7fff767c14f0c0f). 이번 전체 diff에 SDK 파일 변경 없음. 관련 공식 SDK/API 적용 근거의 독립 대조가 필요하다.
- [Microsoft OLE/Shell drag-drop](https://learn.microsoft.com/en-us/windows/win32/shell/dragdrop): RegisterDragDrop/IDropTarget. native-drop-ii.cs의 Win, DropTarget, DropWindow.
- [SHCreateShellItemArrayFromDataObject](https://learn.microsoft.com/en-us/windows/desktop/api/shobjidl_core/nf-shobjidl_core-shcreateshellitemarrayfromdataobject), [DragQueryFileW](https://learn.microsoft.com/en-us/windows/win32/api/shellapi/nf-shellapi-dragqueryfilew): ShellRead.Read/FileDrop, 경로/AppID 판별 및 COM 자원 해제.
- [Win32 window functions](https://learn.microsoft.com/en-us/windows/win32/winmsg/window-functions): windows-registered-native.cs의 PackagedWindowPresence, Eligible, Fresh, Windows, NeedsPackagedWindowCheck, Control. IsWindowVisible/IsIconic는 표시/최소화 속성이지 실제 사용자 시야나 앱 창의 완전한 증명은 아님. 가상 데스크톱 및 보조 창/경쟁 상태의 잔여 위험 감독 검토 필요.

## 전체 변경 증거
- [0.3.128 문서 기준 → 0.3.129 첫 구현 전체 diff](https://github.com/SoonCheol/D200X-Deck/compare/fdb7e7141d32896856b3dfe4b39b2d605dd48c04...f24eccea41ee6fefdd7ea1c0fe73f7d33ed6249f)
- [0.3.129 자체 시험 수정 전체 diff](https://github.com/SoonCheol/D200X-Deck/compare/f24eccea41ee6fefdd7ea1c0fe73f7d33ed6249f...47cd92c36f6564fb8a22a0a60d4fb0673b646598)
- [0.3.129 → 0.3.130 전체 diff](https://github.com/SoonCheol/D200X-Deck/compare/47cd92c36f6564fb8a22a0a60d4fb0673b646598...f04ca6a84a97141d8e19213365be0c30614f7ecb)
- [통합 전체 diff](https://github.com/SoonCheol/D200X-Deck/compare/fdb7e7141d32896856b3dfe4b39b2d605dd48c04...f04ca6a84a97141d8e19213365be0c30614f7ecb)
- 변경 파일 9개(신규 4, 수정 5, 삭제/이름 변경 0). 아래는 변경 후 전문 고정 SHA 링크.
- [.github/workflows/deckforge-ii-icon-lab.yml](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/.github/workflows/deckforge-ii-icon-lab.yml)
- [app/deckforge-ii-icon-lab/main.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/main.cjs)
- [app/deckforge-ii-icon-lab/native-drop-host-ii.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/native-drop-host-ii.cjs)
- [app/deckforge-ii-icon-lab/native-drop-ii.cs](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/native-drop-ii.cs)
- [app/deckforge-ii-icon-lab/native-drop-ii.test.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/native-drop-ii.test.cjs)
- [app/deckforge-ii-icon-lab/native-drop-verify-ii.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/native-drop-verify-ii.cjs)
- [app/deckforge-ii-icon-lab/package.json](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/package.json)
- [app/deckforge-ii-icon-lab/prepare.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/prepare.cjs)
- [app/deckforge-ii-icon-lab/windows-registered-native.cs](https://github.com/SoonCheol/D200X-Deck/blob/f04ca6a84a97141d8e19213365be0c30614f7ecb/app/deckforge-ii-icon-lab/windows-registered-native.cs)

## 12번 최종 감독 검수 항목
- DeckForge I 드래그 원본/Probe 신규 이식·공동 컴파일 재유입 여부.
- 공식 Ulanzi SDK 관련성 및 Windows OLE/Shell API 적용 타당성, COM 수명·해제.
- IPC·DPI·물리 슬롯·취소·가상 앱 처리 계약 및 실제 창 존재와 포커스 판정 분리.
- 0.3.128 보호 계약과 기존 정상 기능·다른 모듈에 대한 영향.
- Windows #211/#212 실제 시험 근거 및 미검증 경계.
- 사전 설계 승인, 사용자 실기 합격, 빌드 성공, 감독관 최종 판정을 구분한다. 현재 감독관 최종 합격 보류. 공통 검수 절차는 [AGENTS.md](../AGENTS.md)를 따른다.

## 2026-12-10 감독관 최종 교차검수 결과
사용자가 열어 둔 Gemini 최종 보고서 전문을 확인했다. 감독관 보고 판정: **조건부 최종 합격(12번 드래그 독립화 완료 인정 / 후속 경계 추적 조건)**. 10개 항목 중 9개 합격, 7번 등록 앱 중복 방지 부분 합격. 기존 I 복사/치환 및 Probe 공동 컴파일 제거, 공식 API, COM 수명, IPC/DPI/취소, 일반 EXE/터미널 정책, 덱폴더 보호 및 승인 범위는 합격 보고. Gemini는 해당 SHA의 직접 대조를 보고했으며, 이 문서에서는 감독관 보고와 독립 실기 증거를 구분한다.
- 추가 확인: 패키지 AppID에서 foreground=true + preventDuplicate=true + 최소화(특히 일반 포커스 자격을 충족하지 못하는 숨김/cloak 창) 조합의 FOCUS_DENIED 가능성. 실제 재현 없음. 일반적인 보이는 최소화 창까지 모두 실패한다는 근거는 없음. 다른 가상 데스크톱·100ms 경쟁 상태·전체 앱 실기 및 0.3.130 전수/정량 재시험은 미검증. 별도 재현 및 승인 전 수정하지 않음.
- 후속 개발 가능 판정. 감독관은 2-A/3-A 중 사용자 지정 모듈을 예시로 제시했으나 사용자는 해당 항목을 보류한 상태에서 4-A 잔존 의존성 조사 진행을 승인. 4-A는 조사/후보 선정까지만; 개별 모듈 구현 사전 검수 필요.

## 2026-12-10 증거 추가 제출 이후 판정 정정
Gemini의 자체 보고에서 30초 턴은 신규 조회 3회와 이전 결과 재사용으로 설명됨. 실제 플랫폼 Action history 원본은 독립 확인되지 않았다. native-drop-ii.cs L1–18 미열람, windows-registered-native.cs 등 변경 파일 일부 미열람, prepare/main/workflow/package 전문 미열람, SUPERVISOR_LOG.md 미열람, diff 잘림, Microsoft Learn 원문과 Windows #211/#212 스텝 실행 로그 미열람을 인정함. 위 과거 조건부 판정 기록은 이력이며 현재 유효한 감독 합격으로 사용하지 않는다. 사용자 실기 결과, 게시 빌드 성공 및 보호 규칙은 그대로 유지. 최신 AGENTS.md에 따라 미검증 및 증거 부족 항목의 재검수를 완료한 뒤 판정 확정. 소스 수정·빌드 금지.
