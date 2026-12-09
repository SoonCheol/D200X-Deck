# DeckForge II — 덱폴더 진입·복귀 및 미저장 경고 합격 기록
- 일자: 2026-12-09 (KST)
- 정상 기준: 0.3.128 Beta, 337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b
- [Windows #209](https://github.com/SoonCheol/D200X-Deck/actions/runs/48294639600): success. Prepare isolated editor copy, Publish II beta installer 단계 success 확인.
- [설치 파일](https://github.com/SoonCheol/D200X-Deck/releases/download/deckforge-ii-v0.3.128/DeckForge-II-0.3.128-Setup-win-x64.exe): 릴리스 자산 179924784 bytes, target 337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b 확인.
- 판정: 사용자 실기 합격 및 보호 확정. 사용자 발언: “드디어 한번에 들어감”, “다 정상임 잘 기록해 둘것 다음에 이거 건드리는 일 없도록”.

## 실기 시험
| 시험 방법 | 결과 | 비고 |
|---|---|---|
| 일반 덱폴더 첫 누름 진입 | 성공 | 0.3.128 사용자 보고 |
| 복귀 후 반복 진입 | 성공 | 후속 시험 항목에 사용자 전체 정상 응답. 횟수 개별 기록 없음 |
| 스마트싱스 덱폴더 진입·복귀, 프로그램 종료 재발 여부 | 성공 | 후속 시험 항목에 사용자 전체 정상 응답. 과거 종료 자체의 네이티브 원인 확정 아님 |
| 편집기 덱폴더 진입·복귀 시 변경 없는 저장 경고 | 성공 | 0.3.127 해소 보고, 0.3.128 전체 정상 보고 |
| 실제 속성 변경의 미저장 경고 및 이전 페이지 release 차단 | 자동 검증 경로 유지 | 개별 실기 로그 미확보; 빌드 단계 성공과 사용자 전체 정상 응답을 구분 |
| 공식 Studio 대비 정량 지연 및 전체 SDK 계약 독립 교차검증 | 미검증 | Gemini 최종 직접 검수 및 별도 비교 결과 미확보 |

## 장애 원인 및 수정 근거
0.3.126은 첫 누름 실패 로그에도 USB/SDK keydown·keyup이 존재했다(기존 [진단](../docs/diagnostics/20261209/HID-126-A-repro.jsonl)). 0.3.127에서 사용자는 업데이트 후 프로그램 재실행 직후 첫 진입은 성공하지만 이후 재진입은 두 번 누름이 필요하다고 명확히 했다. USB 재연결 자체가 원인이라는 가설은 보류했다.
사용자 제공 0.3.127 로그(UTC, 2026-12-09):
- 11:34:53.748 slot 1 sdk-press → 11:34:53.755 single-dispatch
- 11:34:58.693 slot 1 duplicate-down → 11:35:01.305 sdk-press → 11:35:01.310 single-dispatch
- 11:35:04.429 slot 2 sdk-press → 11:35:04.436 single-dispatch
- 11:35:07.735 slot 2 duplicate-down → 11:35:10.889 sdk-press → 11:35:10.893 single-dispatch
- 이후 slot 1/2 duplicate-down 반복. SDK 왕복과 실행 전달은 정상 누름에서 수 ms; 이 수치는 전체 화면 전환 지연이 아니다.

기존 0.3.127의 persist()는 scheduleDeckSync()를 호출하여 render()보다 먼저 observePageEntry()로 페이지 토큰을 갱신했다. render()의 D200XObservePageEntry()는 이미 관찰된 scope라 false를 받아 iconLabCancelPhysical()을 누락했다. 이로 인해 physicalFolderDown이 남아 다음 down을 중복으로 차단했다. 0.3.128은 실제 scope가 바뀌는 observePageEntry() 안으로 취소를 이동한다. 이전 페이지 physicalDownTokens 보호는 그대로 유지하며 새 페이지의 같은 scope 갱신에는 추가 취소가 없다.

## 변경 증거
- 0.3.126 기준: 952ec5396c69f805bfda64d868735042aa0de436.
- [0.3.127 기능 수정 전체 diff](https://github.com/SoonCheol/D200X-Deck/commit/89d468f08ce3a0ed61282b9d4ef6668b45d7b78d), [버전 커밋](https://github.com/SoonCheol/D200X-Deck/commit/ef583ec75f743274cce4cc016ff33f363b2d50a2), [0.3.128 전체 diff](https://github.com/SoonCheol/D200X-Deck/commit/337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b).
- 변경 후 전체 파일: [device-sync-ii.js](https://github.com/SoonCheol/D200X-Deck/blob/337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b/app/deckforge-ii-icon-lab/device-sync-ii.js), [action-lab.js](https://github.com/SoonCheol/D200X-Deck/blob/337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b/app/deckforge-ii-icon-lab/action-lab.js), [prepare.cjs](https://github.com/SoonCheol/D200X-Deck/blob/337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b/app/deckforge-ii-icon-lab/prepare.cjs), [folder-navigation-ii.test.cjs](https://github.com/SoonCheol/D200X-Deck/blob/337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b/app/deckforge-ii-icon-lab/folder-navigation-ii.test.cjs), [package.json](https://github.com/SoonCheol/D200X-Deck/blob/337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b/app/deckforge-ii-icon-lab/package.json).
- 0.3.128 변경 파일 3개: device-sync-ii.js(초기화 위치), folder-navigation-ii.test.cjs(실제 schedule-before-render 경로, 누락 up, 중복 down, 동일 scope 시험), package.json(버전). 삭제/이름 변경 없음. 0.3.127의 편집기 스테이징·단일 누름·진단 유지.
- 공식 Node SDK 0.1.0의 [ulanziApi.js 원본](https://github.com/UlanziTechnology/plugin-common-node/blob/9e478b2586a4ebdadbd590fc8f80519df18a8d32/libs/ulanziApi.js) onKeyDown/onKeyUp/onRun과 기존 labPress/labRun 경로 유지. 이번 변경은 II 페이지 전환 상태 초기화이며 SDK 자체 변경·새 SDK API 도입이 아니다. 공식 SDK 전체 계약 최종 독립 검수는 미확인.

## 보호 규칙
0.3.128 실기 합격 상태를 유지한다. 사용자가 별도로 승인하지 않는 한 덱폴더 진입/복귀, 물리 입력 초기화, 미저장 경고 비교/저장, 기존 공식 SDK 호출·토큰·중복·늦은 release 안전장치 및 관련 시험을 임의 수정·교체·삭제·우회하지 않는다. 새 모듈 변경 시 이 계약에 영향이 있는지 먼저 검토하고 기존 회귀 시험을 유지한다. 기존 UI, 와이드, 마퀴, 고정, Touch, 프로필 구조를 건드리지 않는다. 보호 규칙의 강제 기술 잠금은 추가하지 않는다. 별도 보류 항목과 감독관 최종 검수는 실기 합격과 구분하여 보존한다.
