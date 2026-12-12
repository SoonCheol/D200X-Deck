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

## 0.3.150 사용자 실기 합격 — 2026-12-11
프로그램 83da8f2cc25b3a6666438d74983039f66fa9fb76, Windows 48615230811 / POP Lab 48615230777 / Action Dispatch 48615230892 모두 success. 릴리스 EXE 게시 확인. 사용자 직접 검수 8/8 성공, 비고 없음: 일반 LCD 등록, 선택 노브 설정·저장, 실제 LCD 호출, 회전·확정, 종료 후 노브 복원, 두 번·길게 비활성 및 기존 위치, 다른 버튼/노브, 재실행 후 설정 유지. 4단계 합격. 독립 감독관 검수는 사용자 지시로 일시 보류(AGENTS.md 9df3dfc). 실제 명령 실행 및 자동 인식 미구현.

## 0.3.151 — 5단계 구현 후보
사용자 승인 범위는 8개 슬롯 액션/제목/아이콘 편집·저장·팝업 표시. 기존 orderedMultiDialog의 명령 속성 재사용, 단축키/파일 열기/폴더 열기/프로그램 열기/웹사이트/상용구/재생 제어 7종 우선 허용(나머지는 별도 단계). 기존 POP 0.3.150 데이터는 빈 8슬롯으로 읽음. 트레이 시험 샘플 및 독립 POP Lab 유지. 팝업에는 실행 설정 없이 제목·아이콘 표시 자료만 제공; 등록/빈 슬롯 선택 모두 기존 로그 후 닫기. 실제 명령 실행, 자동 인식, Fusion/HA/외부 플러그인/중첩 POP·복합 액션 제외. USB·Touch·와이드·마퀴·기존 버튼/노브·공통 속성 위치 변경 금지. 테스트 추가: 8슬롯 정규화/이전 데이터/중첩 차단/편집/표시. 빌드 및 실기 미확인.

## 0.3.152 POP 드래그 및 내장 속성창 수정 후보
0.3.151 Windows 48622115057 success, EXE 게시 확인. 사용자 화면에서 중앙 모달이 오른쪽 액션 패널을 덮고 드래그 입력도 차단한다고 보고. 사용자 요청에 따라 POP만 canvas 내부 비모달 속성창으로 전환. 기존 버튼 배열은 공간 유지한 채 숨기고 원래 위치에 복원; 하단 속성 및 프로필/설정은 편집 중 비활성, 오른쪽 액션 검색/목록 드래그 유지. 기존 액션 등록 클릭 경로를 POP 편집 중 차단, 슬롯 드래그 등록/교체/이동 및 삭제 유지. 페이지/프로필 변경 시 열린 POP 편집 취소, 대상 일치 확인 후 적용. 기존 하위 명령 속성창은 유지하며 다른 속성창 전체 공통화는 후속 별도. 실제 명령 실행 없음. CI 드래그 등록/이동/미지원 차단 추가, 실기 미검증.

## 0.3.153 — 사용자 지정 장치 영역 및 공통 아이콘 편집 후보
사용자가 표시한 LCD 첫 버튼부터 와이드·노브·페이지 표시까지 실제 경계 합집합만 비모달 POP 패널로 덮음. 기존 canvas/기본 창/하단 카드/오른쪽 목록의 크기·CSS 불변. POP 자체 헤더·테두리·여백·슬롯만 정리. 선택 슬롯 복사본을 기존 하단 제목/아이콘 카드의 대상으로 연결, 상단 중복 입력 제거; 확인 전 원본 POP와 프로필 미변경, 취소 시 폐기, 확인 후 기존 저장 절차. 누름 탭·하단 실행/저장/취소는 위치 유지하고 POP 편집 중 비활성. 슬롯의 공통 시각 설정 저장 및 실제 POP의 Key Up 이름/이미지 반영; 실제 POP는 아직 고정 글꼴·이미지 배치이며 실행 미구현. 자동 시험에 경계/하단 위치/복사본 격리/취소 및 시각 설정 정규화 추가. Windows 빌드·실기 미확인. 기존 보호 모듈 변경 금지.

## 0.3.154 — 원형 편집 슬롯
0.3.153 Windows run 48636250139 실패: prepare.cjs UI integration anchor missing `button.disabled=!dirty;` (job 149473292747). Action Dispatch 48636250064 성공. 기존 Fusion 조건을 유지한 정확한 앵커로 수정. 사용자 승인 원형 8방향 배치(기존 POP Lab의 12시부터 시계방향 위치 동일), 클릭으로 공통 하단 편집 대상 선택, 더블클릭과 하단 속성편집은 동일 명령 속성 경로, 미등록은 열지 않음. 더블클릭 중 버튼 DOM 유지, 상단 중복 속성 버튼 제거. POP 편집 중에만 canvas 상대 좌표 기준 적용. 공통 CSS, 실제 POP 실행 및 표시, USB, Touch, 와이드, Fusion, 마퀴 불변. 자동 시험에 원형 위치, 양쪽 속성 진입 및 선택 버튼 동일성 추가. Windows 빌드·실기 미검증.

## 0.3.155 — 승인된 확대 POP 레이아웃
0.3.154 Windows run 48636758442 success. 사용자 0.3.154 실제 화면에서 원형 메뉴 축소/세로 스크롤을 보고, 더 넓은 사각 패널과 큰 원형 슬롯, 삭제·취소·확인 동일 하단 줄을 승인. 기존 장치 영역 세로 경계 유지, 편집 중에만 canvas 좌우 24px 여백으로 가로 확대. 헤더 노브 선택 통합, 중복 세로 행 제거, 본문 원형 메뉴 가용 높이 사용, 하단 상태+삭제/취소/확인. 작아진 창은 내부 스크롤 허용. 공통 UI CSS/하단 카드/액션 실행/실제 POP/다른 모듈 불변. CI 패널 경계, 헤더/하단 배치, 원형 크기 검사 추가. 빌드 및 실기 미확인.

## 0.3.156 — 사용자 실기 보고에 따른 POP 편집 수정
0.3.155 사용자 보고: 1 레이아웃 실패(하단 동작 삭제 및 스크롤), 2~6 성공(5 확인 후 저장 불편), 7 제목/아이콘 변경 성공이나 속성 적용 실패, 8 성공, 9~10 미실행, 11 성공, 12 실패(실제 명령 실행은 미구현), 13 성공. 7은 부분 실패로 판정. 기준 fe0bc78b82aec957490d528eb5833aa743763e8e. POP 편집 중에만 중복 삭제 영역과 여백 정리, 확인 시 기존 프로필 저장 경로 사용 및 실패 시 초안 보존, 취소 시 초안 폐기, 원형 슬롯에 기존 LCD 미리보기 렌더러 연결, 공통 속성 미리보기 갱신. 자동 시험에 글꼴 크기·배율·X 위치 및 중복 삭제 숨김 추가. 실제 명령 실행/노브 라우팅/POP 실행창 표시 방식/다른 보호 모듈 불변. Windows 빌드 및 사용자 실기 미검증. 공식 SDK 변경 불필요(편집기와 프로필 저장 범위).

## 0.3.157 — POP 편집/실제 표시 일치 및 원본 크기
사용자 0.3.156 화면: 편집기 글꼴·아이콘 배율/위치 반영, 하단 중복 삭제/스크롤 제거. 실제 POP는 원본 아이콘과 고정 제목만 표시하여 불일치, 원형 편집 지름도 더 작음. 사용자 승인: 확정 레이아웃 최대한 유지, POP 설정 크기 원본과 동일. 원본 360px 창과 2% inset(지름 345.6px) 기준, POP 편집 중에만 하단 실제 여유 및 canvas 상한 범위에서 필요한 높이를 확보. 작은 화면은 가용 공간 내에서 축소, 기존 일반 UI·하단 카드 크기/간격·노브 선택/삭제/취소/확인 유지. 기존 196px 정적 PNG 합성 경로를 편집기와 실제 POP에서 공통 사용(제목/아이콘/배율/위치/배경); 실제 POP의 노브/창/실행 계약, 일반 마퀴 및 장치 전송 불변. POP 정적 미리보기이며 애니메이션 실행 연결은 별도. Windows 빌드 및 실기 미검증. 기준 a82102a207f0fb3049b63d1e7a5d592e4f8626cd.

## 0.3.158 — POP 우클릭 삭제 및 적용
0.3.157 Windows run 48666824429 재실행 success 확인. 사용자 승인: 삭제를 등록 슬롯 우클릭 메뉴로 이동, 같은 하단 위치/크기에 취소·적용·확인. 적용은 실제 프로필 저장 후 동일 창 유지, 확인은 저장 후 닫기, 취소는 마지막 적용 이후 초안만 폐기. 저장된 설정과 편집 초안 분리, 적용 후 inspector session 갱신, 저장 실패 시 초안 유지. CI에서 우클릭 삭제, 실제 저장 파일, 반복 적용, 취소/확인 검증 추가. 72px 논리 기준의 기존 글꼴 계산식 유지; 원형 및 카드 크기, 렌더링, 노브 및 실제 명령 실행 미구현 상태, 보호 모듈 불변. 기준 288481107280de47b6a881e135c93e362159b2c0. 0.3.158 빌드/실기 미확인.

## 0.3.158 사용자 실기 판정 — 2026-12-11
기준 7ad74f36332d92924011b799022f6e3dd6b7c906, Windows 48678627507 success 및 설치 EXE artifact 16471621136 게시 확인, Action Dispatch 48678627454 success. 사용자가 시험표 8항목을 일단 모두 성공으로 처리하고 다음 단계 진행하라고 지시함. 시험 방법/결과/비고: 우클릭 삭제/성공/사용자 일괄 판정; 적용/성공/동일; 반복 적용/성공/동일; 취소/성공/동일; 재진입/성공/동일; 확인/성공/동일; 실제 POP 호출/성공/동일; 노브 동작/성공/동일. 개별 실측 로그는 제공되지 않았으므로 독립적으로 재검증한 결과로 표시하지 않음. 5단계 사용자 합격. 일반 LCD 버튼 드래그 이동·교환은 별도 후속 작업으로 보류.

## 0.3.159 — 6단계 실제 실행 1차 후보
사용자 다음 단계 진행 승인. 기존 등록 7종 유지, 첫 실행 범위는 파일/폴더/프로그램/웹사이트/미디어 제어 5종. 단축키/상용구는 전경 대상 HWND 확인·보호 미검증으로 실행 보류, 편집 데이터 유지. POP 창은 표시 자료와 선택 인덱스만 사용; 선택 승인 후 창 닫기 및 노브 복원, 메인/편집기 페이지·등록·dirty·장치·세대·일회용 선택 검증, 기존 SDK labRun과 executeMultiStep 사용. 가상 슬롯 없음; 기존 UI·일반 디스패치·USB/HID·마퀴·Fusion·Touch·외부 플러그인 불변. 빈 슬롯·트레이 시험·취소는 명령 실행 없음. 기존 CI host 창 시험에 등록/빈 슬롯/페이지 취소 검증 추가, 모의 HID→POP→선택→기존 SDK→루프백 GET 1회 시험 추가. Windows 빌드·실기 및 5종 개별 실행 검증 미확인.

## 0.3.159 사용자 실기 결과 및 CI
Windows 48756015501 success, SHA 180a34fce9ae060f87a80e59ec89d02978bbccbb, EXE artifact 16507169134 확인. 외부 PI 중복 창 정리 및 프런트엔드 스테이징 앵커 수정 후 빌드 성공. 실기 방법/결과/비고: 파일·폴더·프로그램·웹사이트·재생 제어/성공/각 명령 실행; 마우스 선택·중복 방지·빈 슬롯·노브 복원·기존 회귀/성공/없음; ESC/실패/닫히지 않음; 전면 표시/실패/편집기 뒤로 이동 및 반복 드래그 후 전면 복귀; 외부 PI/미실행/설치 플러그인 없음. 10 성공, 2 실패, 1 미실행. 조건부, 6단계 최종 합격 아님.

## 0.3.160 — 사용자 승인 범위
전면 표시/ESC 및 단축키만. POP 비활성 창 유지, Electron showInactive/setAlwaysOnTop(pop-up-menu)/moveTop, 이동·편집기 포커스/항상 위 변경 시 전면 재확인; 팝업이 열린 동안만 Escape globalShortcut 소유 및 해제. 등록 충돌 시 로그 및 기존 마우스 닫기 유지. 단축키는 기존 공식 SDK labRun 및 기존 II 입력 플래너/상주 네이티브 SendInput 사용. 호출 당시 전경 HWND/PID/TID 저장, 일회성 선택 및 페이지/장치 검사, 입력 직전 같은 전경 티켓 확인(불일치·자체 창·미확인 시 전송 금지), 강제 활성화 없음. 다른 단축키·상용구·일반 UI/USB/Fusion/Touch/마퀴 변경 없음. 전경 검사와 SendInput 사이 OS 스케줄링 경합 및 실제 ESC 등록/표시 순서는 실기 확인 필요. CI 비활성 창 Escape 소유/정리 및 native validation-mode 대상 일치/불일치 검증 추가. 상용구와 자동 인식 보류. 빌드 및 실기 미확인. 공식 API: https://www.electronjs.org/docs/latest/api/browser-window/ ; https://www.electronjs.org/docs/latest/api/global-shortcut ; https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getforegroundwindow ; https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getwindowthreadprocessid .

추가 자동 시험: 모의 HID의 실제 저장 POP→선택→SDK→단축키 전송 요청 1회 검증; CI에서는 전경 조회와 OS 입력만 대역으로 치환하며 실제 키 주입은 하지 않는다.

## 0.3.160 사용자 실기 합격
기준 f0849f9df6ebaf30655b4d0c3afb1243479b7025, Windows 48762692579 / POP Lab 48762692568 / Action Dispatch 48762692577 모두 success, EXE artifact 16511753892 확인. 사용자 시험 방법/결과/비고: 전면 표시/성공/없음; 드래그/성공/없음; ESC/성공/없음; Ctrl+A/성공/없음; Ctrl+C/성공/없음; Ctrl+V/성공/없음; 마우스 선택/성공/없음; 전경 변경/성공/입력 안 됨; 노브 복원/성공/없음; 기존 실행/성공/없음. 10/10 합격. 외부 PI 실기 미검증 유지.

## 0.3.161 — 6-4 상용구 입력 사용자 승인
기존 상용구의 직접 입력, 클립보드에 추가(붙여넣기), Enter 추가, 최대 2048 UTF-16 코드 단위 유지. POP 저장 액션의 기존 SDK labRun 및 일회성 검증 후 기존 입력 계획 사용. 호출 전경 티켓과 동일한 HWND/PID/TID에서만 네이티브 전송; 클립보드 방식은 같은 FIFO 항목에서 사전 전경 확인→취소 검사→기존 Electron 클립보드 쓰기→네이티브 재확인·붙여넣기. 사전 검사 이후 아주 짧은 창 변경 시 붙여넣기는 차단되나 클립보드 내용은 변경될 수 있음. 일반 액션 입력·native C#·UI·POP 창/노브·단축키·USB·기타 보호 모듈은 변경하지 않음. 자동 검증 후보: FIFO 선점/대상 불일치/취소 시 클립보드 미변경, Unicode/Enter 및 두 모드 SDK 경로. 실제 Windows 입력은 사용자 실기 별도. 자동 앱 인식 제외. 빌드 미확인.

## 0.3.161 사용자 실기 합격
기준 a364b2dc413529a5c9bebf0d156b5c950b04c211, Windows 48767627128 / Action Dispatch 48767627222 completed/success. 사용자 '작동잘됨' 보고로 6-4 합격. 개별 항목 실측 및 외부 PI 실기는 미확인.

## 0.3.162 — 7-1 활성 프로그램 인식 기반
사용자 다음 단계 진행 승인. 기존 II 네이티브 상주 입력 작업자에 읽기 전용 I|ticket 요청 추가. POP 호출 시 표시 렌더 전 전경 HWND/PID/TID를 조회하고 일치 시 PROCESS_QUERY_LIMITED_INFORMATION(0x1000) 및 QueryFullProcessImageNameW(Win32 경로, Unicode)로 전체 이미지 경로 획득, 조회 후 동일 티켓 재확인 및 핸들 해제. 권한/전경 변경/실패/자체 프로세스는 미인식으로 처리하고 고정 메뉴 유지. UTF-16LE Base64 FIFO 응답; 잘못된 경로 거부. 로그 pop-app-context에는 실행 파일명/인식 여부만 기록하며 전체 경로를 저장하지 않는다. 기존 G 입력 보호, SDK 호출, UI, 데이터 스키마, 노브 복원, Smart Profile, USB/HID, Fusion/Touch/와이드/마퀴 유지. 자동 메뉴 매칭·등록은 후속 7-2. 공식 API: https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-queryfullprocessimagenamew ; https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-openprocess ; https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getwindowthreadprocessid . 자동 시험 후보: Unicode 이미지, 실패/상대 경로/불일치, FIFO, 모의 HID 성공 및 미인식 고정 메뉴·입력 회귀. 실제 전경 프로그램·패키지 앱·관리자 권한 식별은 실기 별도. 빌드·실기 미확인.

## 0.3.162 빌드 및 사용자 다음 단계 승인
Windows 48776381534 / Action Dispatch 48776381536 completed/success, 기준 2005e50424bca123274288db4462e4ed97bb0704. 사용자가 현재 실기 시험 불가로 다음 단계 진행을 명시 승인함. 실기 미검증 상태 유지.

## 0.3.163 — 7-2 프로그램별 POP 메뉴 등록·자동 선택
기존 공통 popSlots 유지, 선택적 popMode(fixed/foreground)와 popApps(EXE 절대경로/독립 8슬롯) 추가. 기존 프로필 fixed, 새 프로그램 등록 시 자동 인식 활성화, 사용자가 체크 해제하면 고정 메뉴. 동일 경로 중복 제거, Windows 경로 대소문자/슬래시 정규화, basename 추측 없음. 등록/삭제/편집 대상 선택만 POP 헤더에 추가, 기존 원형 및 공통 하단 속성/적용·확인·취소 경로 유지. 메인에서 인식한 경로로 표시/실행 동일 스냅샷, 미등록·인식 실패 공통, 열린 메뉴 실시간 변경 없음. 매칭 메뉴 선택 전 전경 티켓 재확인, 기존 단축키·텍스트 native guard 유지. 앱별 데이터 저장은 기존 프로필 경로. 새 Fusion 실행·외부 플러그인·Smart Profile 변경 없음. 자동 시험 후보: 구형 데이터, 중복/상대 경로, nested 거부, 매칭/다른 경로 fallback/fixed, mock HID와 app-specific hotkey. Windows 빌드·실기 미확인. EXE 파일 직접 등록만 지원하며 패키지 앱 ID·경로 alias 해석은 별도.

## 0.3.163 빌드 및 다음 단계 승인
Windows 48892170671 / Action Dispatch 48892170732 completed/success, 기준 ceb0a32238e18e2cf85319da8564245251b00942. 0.3.162~163 실기 미검증. 사용자 다음 단계 진행 승인.

## 0.3.164 — POP Fusion 명령 연결
기존 Fusion 명령 검색 필드(IIFusion.fields), 기존 카탈로그, 아이콘 공급자, 원래 Fusion 실행 호스트를 POP에 연결한다. 일반 Fusion 매니저/드래그/애드인/설정/카탈로그 원본 및 일반 Fusion 실행 경로 미변경. POP 슬롯 허용 목록에 fusion-command, 저장 commandId/name/tooltip, 아이콘 조회 및 기존 사용자 지정 그림/제목 유지. 기존 SDK labRun 후 선택된 commandId 동일성 확인. 메인에서 기존 readDiscovery의 PID와 호출 당시 전경 PID 일치, fusion.query의 정확 ID 및 registered, 실행 직전 전경 티켓/발견 PID·포트/선택 유효성 확인 후 기존 fusion.run 호출. 기존 호스트의 내부 health/command 요청 사이 경쟁 조건은 남으므로 실기 확인 필요. 불일치/오프라인/미등록은 실행 금지, 자동 설정/실행 없음. 등록은 기존 검색 필드를 사용하는 POP 하위 속성창; 기존 외부 매니저 직접 드래그 연결은 별도. CI mock HID→저장 앱별 POP→SDK→기존 Fusion 호스트 성공 및 PID 불일치 차단; 실제 Fusion/Windows/D200X 실기와 빌드는 미확인.

## 0.3.164 빌드 및 다음 단계 승인
Windows 48897313393 / Action Dispatch 48897313388 completed/success, 기준 246f9f5327065cc2c1ba86c21c805ce816f4af28. 0.3.162~164 실기 미검증 유지, 사용자 다음 단계 진행 승인.

## 0.3.165 — POP Fusion 매니저 직접 등록
기존 II Fusion 내장 매니저/드래그 payload/명령 카드 클릭 경로를 그대로 사용. POP 헤더 Fusion 버튼으로 동일 패널 열기/닫기. POP 전용 소유권을 현재 편집 초안·페이지·세션으로 제한, 기존 비모달 POP만 패널 숨김 예외이며 기타 모달/아이콘 창은 기존 차단. 카드 클릭은 선택 슬롯, 드래그는 놓은 슬롯에 ID/이름 등록. 기존 아이콘 ID 조회, 중복 동일 명령 유지, 교체 확인, 공통/앱별 초안 및 적용/취소 유지. POP 종료 시 패널 닫기·폭 복원, 늦은 클릭/대상 변경 거부. 일반 Fusion 매니저/호스트/애드인/카탈로그/드래그 원본은 수정하지 않고 II POP 연결과 패널 라우팅만 변경. 자동 시험 후보: 실제 매니저 카드 클릭, 합성 cross-view 드래그 payload, 저장 전 격리/취소/늦은 클릭 차단. 실제 Windows cross-view 마우스 드래그 및 화면 크기 실기 별도. Windows 빌드·실기 미확인.

## 0.3.165 빌드 결과 및 0.3.166 — Fusion 등록 UI 통일
0.3.165 1a18c0cdfb9e0e69730cacb9b7047ca0a34e8e66 Windows 48899585144 / Action Dispatch 48899585164 completed/success. 사용자 캡처에서 POP Fusion 슬롯 별도 검색 모달 확인. 사용자 지시: 새 메뉴를 만들지 않고 기존 Fusion 명령 매니저 활용. POP 슬롯 더블클릭·하단 속성편집·상단 Fusion 버튼은 같은 기존 패널 사용. POP 전용 검색 모달 스테이징 분기 제거(일반 Fusion 검색 및 매니저 원본 유지). 속성 편집은 열린 패널을 닫지 않으며 같은 Fusion 슬롯의 명령 변경 시 기존 시각 설정/사용자 지정 제목 유지, 자동 제목만 갱신. 기존 교체 확인/초안/적용/취소 유지. POP 실행창 360×360, 원형 지름 345.6, 편집기 fit 및 CSS 무변경. 기존 CI 매니저 등록 시험에 더블클릭/하단 속성편집/별도 모달 부재 검증 추가. 0.3.162~166 통합 실기 및 실제 패널 표시 크기 미검증. 0.3.166 빌드 미확인.

## 0.3.167 — POP 페이지 (사용자 승인)
0.3.166 Windows 48931774072 / Dispatch 48931774021 success. 사용자 승인한 원형 시안: 실제 360px 창/345.6px 원형/8개 21% 슬롯 유지, 중앙 허브 32%(약 111px), 안쪽 원 45%(약 50px), 굵은 수직선과 중앙 테두리. 실행 중앙 클릭 닫기, 좌우 클릭 페이지 이동(끝에서 정지). 등록 중앙 클릭/우클릭으로 페이지 추가·삭제(확인, 최소 1페이지), 좌우 이동. 기존 popSlots/앱 slots를 첫 페이지로 유지하고 추가 페이지는 popPages/앱 pages로 별도 보존. 공통/EXE별 최대 16페이지(자원 상한 임시 결정), 매번 첫 페이지에서 시작, 실행은 캡처한 메뉴의 평탄화 인덱스로 기존 일회성 검증·실행 경로 사용. 기존 노브 회전/누름 및 드래그 영역 계약 유지, 누른 채 회전 및 마우스 휠 모드 개선은 별도 검토. CI 후보: 구형 데이터, 메뉴별 페이지 정규화, 실제 두 번째 페이지 표시/선택 인덱스, 기존 회귀. 빌드 및 실기 미확인. 공식 SDK 장치 경로 불변(UI 및 프로필 범위).

## 0.3.168 — POP 마우스 휠 회전 선택 비활성
0.3.167 2151f3d9f7a60a5ae894fb9948e70a1d6bafaf4c Windows 48961961578 / POP Lab 48961961606 / Dispatch 48961961597 completed/success. 사용자 혼동 보고에 따라 패키지 II POP에서 마우스 휠 회전으로 슬롯을 선택하는 동작만 차단. 독립 Lab 시험판의 기존 휠 시험, D200X 노브 회전·확정, 마우스 직접 클릭, 기존 휠 버튼 클릭 확정, 페이지 이동, 창 드래그, UI·저장 구조는 변경하지 않는다. CI에 슬롯·중앙·원형 배경의 양방향 합성 WheelEvent 선택 불변 확인 추가, 기존 노브 시험 유지. 실제 물리 마우스 및 실기 미검증. SDK 변경 없음. 새 빌드 미확인.

## 0.3.169 — 동일 POP 호출 버튼으로 닫기
사용자 실기 보고: Fusion 전용 메뉴 호출 성공(명령 실행까지 합격으로 판정하지 않음), 같은 LCD 버튼을 다시 눌러도 POP가 닫히지 않음. 0.3.168 기준 host.open은 current 존재 시 false 반환. 수정: 호스트 세션의 소유 LCD 슬롯/노브/페이지 토큰 일치 시 기존 cancel로 닫고 'closed' 반환, 새 전경/메뉴 스냅샷 생성 이전에 처리. 다른 버튼 호출은 열린 POP와 스냅샷을 유지하며 기존 거부 정책 유지. 동일 LCD 두 번째 누름 종료·명령 미실행·세 번째 누름 재호출 및 이후 기존 실행 모의 HID 회귀 시험 추가. 열리는 도중 반복 입력은 기존 pending 정책 유지. UI, 페이지, Fusion 연동, 공식 SDK, 노브 정책 변경 없음. 빌드 및 실제 장치 재시험 미확인.

## 0.3.170 — Fusion 기본 메뉴, 프로그램 경로 입력, 중앙 표시
사용자 승인: Fusion 360 기본 메뉴(빈 8슬롯, 기존 등록 데이터 보존), 자동 EXE 탐색, +에서 프로그램 열기와 같은 경로 입력/찾아보기. 새 POP 자동 선택 ON, 기존 명시 fixed/foreground 유지. 별도 popFusion 필드, 단일 기존 Fusion360.exe 등록은 비어 있는 기본 메뉴로 이관(슬롯/페이지 보존), 복수/충돌 유지. 근거: Autodesk 배포 문서 https://help.autodesk.com/view/fusion360/ENU/?caas=caas%2Fsfdcarticles%2Fsfdcarticles%2FHow-to-deploy-Fusion-360.html 및 https://forums.autodesk.com/t5/fusion-support-forum/constant-fusion360-exe-location/td-p/10530007 . LOCALAPPDATA/ProgramFiles Autodesk/webdeploy/production 하위 버전별 Fusion360.exe 실제 파일 후보가 하나면 등록, 다수면 추측 금지. 실제 전경 EXE 전체 경로가 같은 설치 규격을 만족하면 업데이트 이후에도 Fusion 메뉴 선택. 일반 EXE 정확 경로 우선. Fusion 항목 더블클릭 수동 경로 편집, 삭제 비활성. + 모달 붙여넣기·찾아보기·확인·취소, 실제 EXE 존재 확인, 기존 적용/확인 시 저장. 실행 중앙은 평소 페이지 번호만, hover 시 번호 숨기고 닫기 표시. 기존 클릭/크기/노브/SDK/명령 매니저 유지. PC의 실제 설치 경로 및 UI/빌드/실기 미확인. 0.3.169 POP Lab 48965504577 및 Dispatch 48965504599 성공, Windows 48965504604 진행 중 조회.

## 0.3.171 — POP 커서 대상 및 이전 빌드 오류 수정
0.3.170 Windows 48966202301 job 150606446481 실패: II_RENDERER_ERROR popTriggerPending is not defined (IIFE 내부 변수). POP Lab/Dispatch 성공. IIPopTriggerIdle()로 CI 참조 수정. 사용자 승인 커서 창 기준: 기존 상주 x64 Windows 입력 도우미 GetCursorPos/WindowFromPoint/GetAncestor(GA_ROOT) 및 HWND/PID/TID 티켓, 읽기 전용 QueryFullProcessImageNameW, 원래 전경 별도 저장. 선택 시만 SetForegroundWindow, 원래 전경 변경/대상 소멸/활성화 거부 시 중단, 기존 SendInput 직전 전경 검증 유지. 창 미확인/자체 창은 전경 대체 금지, 공통 메뉴의 비대상 액션은 유지. Smart Profile로 페이지 토큰 바뀌면 기존 취소 규칙 유지. 공식 Microsoft https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-windowfrompoint 및 https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-setforegroundwindow . CI 모의 비활성 창 활성화와 네이티브 validate 프로토콜 추가. Fusion 기존 명령 명시 종료는 Autodesk terminateActiveCommand API 확인, 배포 원본 bc153b8cddedba91614f932f4210f1ecb451c2a8 fusion_actions.py는 execute만 호출, 기존 설치본 호환 및 업데이트 필요하여 아직 변경하지 않음. 0.3.171 빌드/실기 미확인.

## 0.3.172 — 독립 POP 프로필 저장 모델 1차
사용자 승인: 공통/Fusion/기타 POP는 일반 덱 프로필과 같은 생성·이름 변경·복제·삭제·가져오기·내보내기·다중 페이지 관리, 버튼은 전체 프로필 ID 연결 및 개별 노브 지정, 버튼 삭제와 프로필 삭제 분리, 기존 메뉴 유실 금지. 0.3.171 Windows 48967425819 / Dispatch 48967425854 success. Fusion 전환 사용자 성공으로 애드인 무변경, 커서 위치 방식 실사용 중. 1차: II deck-core에 별도 catalog/ID/프로필 관리/검증/명시적 트랜잭션 이전/참조 해석 함수 추가. 활성·비활성·고정·폴더·템플릿 메뉴 이전 후보, 기존 버튼별 내용을 병합하지 않음. 연결 중 프로필 삭제 차단. 모드·노브·시각 설정 보존. 별도 자동 시험 4개를 prepare에서 실행. 기존 UI/기존 저장 방식/런타임 변경 없음. 실제 사용자 상태 전환, 일반 프로필 메뉴에서 독립 편집, 버튼 연결 UI, 백업·복원 호환 및 실행 연결은 후속 필수. 0.3.172 빌드 미확인.

## 0.3.173 — POP 프로필 시험 실행 순서 수정
0.3.172 Windows run 48974061554 / job 150631270173 / Prepare isolated editor copy 실패: 시험 1·2·4 Unsupported built-in action: fusion-command, 시험 3 성공. Dispatch 48974061557 success. 원인: prepare.cjs 첫머리에서 스테이징 전 원본 deck-core를 require하여 II Fusion 액션 등록 치환이 적용되지 않음. 기존 스테이징 및 공식 명령 실행부 변경 없이 생성된 deck-core 문법 검증 뒤 DF_II_POP_PROFILE_STAGE를 지정하여 실제 패키지용 모듈 대상으로 기존 4개 시험 모두 실행. 시험 완화 없음. 빌드 결과 미확인. UI/실제 데이터 이전 미적용.
