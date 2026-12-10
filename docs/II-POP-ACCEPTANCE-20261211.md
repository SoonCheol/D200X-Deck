# DeckForge II — POP 독립 모듈 본체 시험 합격 및 후속 설계 검토

- 2026-12-11 KST, 0.3.149 Beta, 기준 프로그램 SHA `f41be7ab8bd15b04206b3819a90b93f234b52940`.
- [Windows 빌드 48604172001](https://github.com/SoonCheol/D200X-Deck/actions/runs/48604172001) completed/success, [릴리스 EXE](https://github.com/SoonCheol/D200X-Deck/releases/tag/deckforge-ii-v0.3.149) 게시 확인. 설치 파일 자체 다운로드/해시 재검증은 미실시.
- 사용자 별도 승인 범위: 본체 트레이 POP 시험. 실제 명령 실행/메뉴 편집/자동 앱 인식은 미구현·별도 승인 대상. 12번 감독 게이트 및 정식 출시 우선순위는 변경하지 않는다.

## 0.3.149 사용자 실기 시험 1차

| 시험 방법 | 결과 | 비고 |
|---|---|---|
| 설치 후 D200X 정상 연결 | 성공 | 없음 |
| 트레이 POP 노브 1 선택 및 실행 | 성공 | 없음 |
| 설정창 연결 해제 후 재연결 | 성공 | 없음 |
| 재연결 후 트레이 POP 노브 선택 | 성공 | 없음 |
| 트레이 연결 해제 후 재연결 | 성공 | 없음 |
| 재연결 후 일반 버튼 및 노브 작동 | 성공 | 없음 |
| Touch 정상 작동 | 성공 | 없음 |

## 0.3.149 사용자 실기 시험 2차

| 시험 방법 | 결과 | 비고 |
|---|---|---|
| POP 실행 중 프로필 변경 → 자동 닫힘 | 성공 | 없음 |
| 다른 일반 버튼 누르기 → 기존 액션 실행 | 성공 | 없음 |
| 선택하지 않은 노브 → 기존 기능 실행 | 성공 | 없음 |
| 설정창 연결 해제 → POP 자동 닫힘 | 성공 | 없음 |
| 재연결 후 POP 선택 및 확정 | 성공 | 없음 |
| 종료 후 해당 노브 기존 기능 복원 | 성공 | 없음 |
| 열기·닫기 10회 반복 | 성공 | 없음 |

판정: 두 시험표 14/14 성공, 실패·미실시 0. **트레이 시험 범위 사용자 실기 합격**. 0.3.148에서 재연결 후 POP 메뉴 비활성화였으나 0.3.149에서 정상 보고. 모의 시험/빌드와 사용자 실기 판정을 구분한다. 독립 감독 최종 검수 및 전체 제품 안정성은 별도.

## 미해결 장치 통신 문제

0.3.148 시험 로그에서 2026-12-11 02:20:13.660 KST 연결 성공 및 inputSuspended=true, 02:20:13.768 worker unexpected-exit(code=4294930435), 이어 process-gone/crashed(code=-36861). 설정창은 직전 연결 상태를 유지했으나 트레이는 미연결 표시. USB 케이블을 유지한 소프트웨어 연결 해제/재연결 시험이다. 후속 동일 시험은 연결 성공, 입력 중단 해제 및 0.3.149 실기 정상 보고. 간헐적 충돌 원인과 설정창의 비동기 상태 갱신 누락은 미해결; USB worker 수명 변경을 하지 않았다. 트레이 수정과 충돌 해결을 동일시하지 않는다.

## 실제 POP 액션 등록 사전 검토 (구현 없음)

기존 [POP 목표 문서](DECKFORGE-CONTEXT-POP-FEASIBILITY.md)는 일반 LCD 버튼에서 팝업 호출, 지정 노브/마우스로 선택, 활성 앱별 메뉴를 후속 목표로 정의한다. 노브 자체에 POP를 등록해야 한다는 확정 요구는 없다. 와이드 버튼은 제외한다.

확인한 현재 프로그램 경로:
- [action-lab.js](https://github.com/SoonCheol/D200X-Deck/blob/f41be7ab8bd15b04206b3819a90b93f234b52940/app/deckforge-ii-icon-lab/action-lab.js) L8 지원 ID 검증, L41–71 일반 버튼 등록·저장·미저장 경고, L75 노브 지원 목록, L611 이후 iconLabRunAction: 현재 페이지/액션/누름 슬롯 확인, 실행 중복·취소 보호, labRun 및 기존 디스패치. POP 실행 ID는 현재 지원 목록에 명시되지 않는다. 실제 등록 시 catalogue/스키마/실행 게이트 추가 검토 필요. 기존 실행 함수에 임의 가상 슬롯을 넣지 않는다.
- [main.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f41be7ab8bd15b04206b3819a90b93f234b52940/app/deckforge-ii-icon-lab/main.cjs) L77 트레이 선택, L469–471 장치 상태/오류 및 선택 노브 우선 소비, L522 페이지 토큰, L673–674 guard/무효화 IPC. 현재 연결은 시험용이다.
- [preload.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f41be7ab8bd15b04206b3819a90b93f234b52940/app/deckforge-ii-icon-lab/preload.cjs) L11 시험 무효화 통로.
- [host.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f41be7ab8bd15b04206b3819a90b93f234b52940/app/deckforge-ii-pop-lab/host-candidate/host.cjs) createPopTest/open/authorized/choose: 현재 0~7 선택값 기록 후 닫기이며 실제 명령 실행 없음. 창/페이지/입력 상태 검증 및 sender 확인을 유지한다.
- [knob-router.cjs](https://github.com/SoonCheol/D200X-Deck/blob/f41be7ab8bd15b04206b3819a90b93f234b52940/app/deckforge-ii-pop-lab/host-candidate/knob-router.cjs) begin/input/cancel/reset: 실기 노브 17~19, 한 노브만 점유, 확정 이후 release drain, 타 입력은 원래 경로. 현재 합격 동작 보호.

### 후속 제안 (승인 전 구현 금지)
1. 일반 LCD 버튼 전용 POP 액션, 사용자 지정 선택 노브 1~3. 기존 공통 속성 구조를 사용. 8개 슬롯 및 비어 있는 슬롯의 무실행 정책. 노브/와이드 등록은 이번 제안에서 제외. 구형 프로필 변경 없이 선택적 데이터로 저장하는 방안을 검토.
2. 우선 일반 버튼 호출과 팝업 열기/닫기만 분리 검증. 다음 단계에 제한된 기존 내장 액션(예: 단축키/파일 열기) 실행 연결. 기존 실행 검증과 권한을 우회하지 않으며 POP 창에서 임의 코드나 명령 문자열 실행 금지. 페이지·프로필·미저장 상태 및 선택 세션 유효성을 재확인한다. 전경 대상 창의 포커스 보존과 실행 대상 확인은 실제 명령 연결 전 별도 검증.
3. 활성 앱별 자동 선택, Fusion/HA/외부 플러그인 및 복합 액션은 별도 후속 범위. Touch, USB/HID, 와이드, 마퀴, 덱폴더 보호 경로는 변경하지 않는다.
4. 변경 후보 파일의 정확한 스키마/카탈로그 및 실행 검증 경로는 구현 전 추가 추적. 이 단계는 구조 검토이며 공식 SDK 원문 신규 대조, 감독관 승인, 새 소스/CI/실기 시험은 수행하지 않았다.
5. 검증: 저장/재실행/구형 프로필, 일반 버튼 호출, 3개 노브 선택 및 기존 기능 복원, 취소/빈 슬롯/중복 확정 방지, 페이지·프로필·연결 해제/미저장 보호, 기존 버튼·노브/Touch/덱폴더/와이드/외부 플러그인 회귀. 실제 실행 단계는 전경 창 대상과 단일 실행을 별도 시험한다.

AGENTS.md의 정식 출시 전 신규 POP 개발 제한과 12번 감독 판정 보류는 유지한다. 기존 사용자 예외 승인은 트레이 시험에 한정된다. 새로운 실제 액션 등록 구현은 별도 범위 승인 및 사전 검수 후에만 가능하다.

## 2026-12-11 — 4단계 일반 LCD 버튼 호출 사용자 승인 및 사전 검수 대상

사용자가 위 단계별 계획(4: 일반 LCD POP 등록/호출, 5: 명령 편집, 6: 실제 실행, 7: 자동 인식)을 제시받은 뒤 “진행해”라고 지시했다. 4단계에 한정한 구현 승인으로 기록한다. 감독관 사전 검수 완료 또는 전체 12번 게이트 해제는 보고되지 않았다. 최신 기준 HEAD 4e2fabcfcfa0875b4df9b83adbad69b4876c6fe8, 프로그램 f41be7ab8bd15b04206b3819a90b93f234b52940.

### 공식 기준 재확인
- Ulanzi Studio 3.4.4 [공식 릴리스 노트](https://docs.ulanzistudio.com/ko/UlanziStudio-3-4-4.html): 키에 할당하는 시스템 POP 기능 추가.
- [공식 POP 설명서](https://docs.ulanzistudio.com/dialmini/en/software/pop-plugin.html) 본문 L107–129, L138–169: 한 키/8개 기능, 커서 원형 메뉴, 노브 회전/누름, 종료 후 기존 기능 복원, 빈 슬롯 무실행, 한 번에 메뉴 하나, Multi 내부 중첩 금지. 공식 POP 설명서가 기존 합격 시험용 창 코드와 동일하다는 뜻은 아니다. 공개 SDK에 POP 호출 API가 있는지 및 공식 원본 패키지 확보 여부는 아직 확정하지 못했다. 이 단계는 이미 합격한 II 시험 창에 자체 LCD 호출을 연결하는 제한된 제안이며 제조사 플러그인 수정/이식이 아니다.

### 구체적 변경 후보와 검증 경계 (아직 코드 수정 없음)
- `editor/action-panel-icons.js` groups(L5–12), paths 및 theme groups: 일반 버튼 카탈로그에 독립 POP ID 후보 `pop-menu`와 아이콘 추가. 기존 그룹의 다른 항목/테마 유지.
- `editor/deck-core.js` validId(L312), DEFAULTS(L290–297 인근), cleanAction(L555–594): ID/설정 저장 및 복원. 노브 값은 1~3 명시 선택, 미선택 시 열지 않음. 기존 일반 설정에 영향 없이 POP만 정규화. 일반 버튼 호출 전용, PRESS_ACTION_TYPES에 추가하거나 Multi 하위 액션 허용하지 않음. 임의 기존 데이터 마이그레이션 금지.
- `editor/editor.js` newAction(L725), controlDrop(L847), PRESS_MAIN_EXCLUDED(L2958), `action-lab.js` supported(L8), iconLabAssignAction(L41–71), iconLabSpecialFields(L395), iconLabRunAction(L611~), iconLabPhysicalInput(L726–753): 등록/속성 저장 및 한 번 호출. POP에 대해서만 노브/측면/와이드 및 중첩 등록 차단. 다른 종류의 액션 누름·물리 입력 처리 변경 금지. 기존 보호된 folder 전용 분기 그대로 유지. 두 번/길게 영역의 위치/크기는 기존 규격 유지, 지원되지 않는 슬롯 비활성화. 실제 명령 실행은 이번 단계에서 없음.
- `prepare.cjs` L55/105/116/419–421/438 등 원본 II 파일 스테이징과 치환을 확인했다. 새 원본 등록이 실제 생성본에서 제거/충돌되지 않는지 확인. I 파일 접근/재이식 금지. 
- `preload.cjs` 및 `main.cjs` checked/handler(L105–106), 기존 popTest guard/무효화(L673–674): 제한적 호출 IPC 후보. 실제 기본 프레임 발신 검증, 인덱스 0~12 및 노브 1~3, 현재 페이지/등록/미저장 상태 확인, 이전 페이지 및 중복 열기 차단. 현재 트레이 시험 경로와 합격 host/knob-router 계약은 유지. 기존 handler가 sender만 검사한다는 사실과 새 IPC에서 senderFrame 확인 필요를 구분. 기존 SDK labPress 경로 유지; labRun의 ID 검증 및 실행 경로는 추가 추적 후 연결 방식을 확정할 것. 가상 슬롯 또는 임의 명령 실행 통로 금지.
- `host-candidate/host.cjs`/knob-router.cjs: 이미 합격한 시험 창을 사용. 사용자 선택값이 실제 실행으로 연결되지 않도록 기존 로그/닫기 경로 유지. 두 POP 간 전환 및 누른 채 회전 공식 동작과 시험 구현 차이는 후속 별도 검토; 현재 합격 라우터를 이 단계에서 임의 변경하지 않는다.
- CI 후보: 등록/저장/복원, 노브 값 검증, 일반 LCD 0~12 한정, 잘못된 페이지/dirty/입력 정지/미연결 차단, POP 중첩/중복 방지, 기존 14개 실기 항목 회귀. 실제 명령 실행·앱 인식·8슬롯 편집은 미착수. 향후 EXE 빌드와 사용자 실기 별도.

### 감독 사전 검수
AGENTS.md의 독립 감독관 직접 검수 요구에 따라 위 범위, 공식 SDK API 근거의 미확정 부분, 보호 기능 영향, 실제 저장 및 SDK 실행 검증 경로를 확인해야 한다. 현재 세션에 독립 Gemini 검수 도구가 제공되지 않아 사전 검수 완료를 주장하지 않는다. 사용자의 범위 승인은 이미 기록하였으므로 같은 승인 요청을 반복하지 않는다. 이 문서 변경만 수행하고 프로그램 0.3.149 유지, 새 빌드 없음.
