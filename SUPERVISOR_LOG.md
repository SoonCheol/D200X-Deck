# SUPERVISOR_LOG — DeckForge II 감독관 인수인계

## 0. 2026-12-16 — 0.3.180 Beta 배포 단계 충돌 및 버전 분리
- 대상 브랜치 최신 HEAD: `ed3bc4d41b0d9d42ef7a370cfc05bf8e3282ea35` (HA 기기 새로고침 피드백 변경).
- Windows Actions #49752709208 및 #49752701576: 검증, 패키징, 설치 EXE 생성 및 Actions artifact 업로드까지 성공. 마지막 `Publish II beta installer`에서 실패.
- 원인: 기존 Beta `deckforge-ii-v0.3.180`이 이전 커밋 `b99230f94031fbce4ac9819948daeb6fb9bf3ae9`에 이미 게시되어 있고, 현재 빌드 SHA와 Release 대상 SHA가 달라 워크플로의 안전 검사가 배포를 차단했다. 기존 Release와 설치 파일은 덮어쓰지 않는다.
- 조치: 기존 게시 버전을 보존하고 II 패키지 버전을 `0.3.181`로 올려 새 Beta 태그를 사용한다. 기능 소스와 워크플로는 변경하지 않는다.
- 새 버전 Windows Actions: 커밋 후 자동 실행 대기. 빌드·설치 파일 게시 결과와 D200X 실기 확인은 별도로 기록한다.

## 0. 2026-12-15 — 독립 HA 온습도 속성창 UI
- 커밋 `b32438a8dc9cccc16c7b2972fda54fc7973fbfa5`, 버전 `0.3.177`, Windows Actions #281 성공, Beta `deckforge-ii-v0.3.177` 게시.
- 변경: 18px 원형 체크박스를 이름 앞에 배치, 온도·습도 한 줄 정렬, 메인 Inspector의 HA 기기/엔티티 바인딩 연결. 일반 HA 센서 액션 유지.
- 시험 방법 / 결과 / 비고:
  1. HA UI 회귀 시험 — 성공 — 원형·순서·가로 배치·Inspector 바인딩.
  2. HA 통합 시험 — 성공 — 기기/엔티티 자동 연결, Key Up/Down 이름, 독립 표시 및 렌더링.
  3. Windows #281 패키지 실행·Beta 설치파일 게시 — 성공 — SHA256 `2925ea96fe52aa687dba8c25a3e9dac4ea3298428ec3fd376ddf918f2d7e7745`.
  4. D200X 실기 UI — 미실시 — 실제 화면의 체크 크기·간격·한 줄 배치 확인 필요.
기준일: 2026-12-15 | 저장소: SoonCheol/D200X-Deck | 브랜치: deckforge-ii

## 1. 최초 개발 원칙 6개항
주의: 최초 지시의 정확한 6개항 원문은 확보하지 못했다. 아래는 최초 GitHub 규칙·계획과 이후 사용자 확정 규칙을 대조해 복원한 6개항 전문이며, 최초 발언의 직접 인용이나 원문 확보 완료를 뜻하지 않는다. 원문은 확보 시 대체한다.
1. 울란지 공식 SDK와 공식 시뮬레이터를 최우선 사용한다. 공식 기능·원본 SDK를 가능한 그대로 유지하고, 제조사 SDK 및 펌웨어 업데이트를 쉽게 수용할 수 있도록 한다. Elgato 원본 규격도 별도 지원한다.
2. 공식 SDK가 지원하는 기능을 독자 SDK나 자체 규격으로 대체하지 않는다. 공식 방식부터 적용·검증하고, 미지원 또는 비교 시험으로 확인된 성능 부족에 한하여 공개 GitHub 구현 및 OS 공식 API를 검토한다. 그래도 해결되지 않는 부분만 사용자 승인 후 독립 구현한다.
3. 공인 원본 플러그인은 수정·변환 없이 실행한다. 개별 플러그인 전용 예외, 역분석에 맞춘 땜질, 불필요한 임의 제한을 금지한다. 동일 원본 패키지로 공식 시뮬레이터→Studio+D200X→II+D200X를 비교하고 라이선스·출처를 보존한다.
4. DeckForge I의 독자 SDK·호스트·실행 엔진을 신규 이식하지 않는다. 기존 승인 UI·속성창·프로필·정상 기능을 보존한다. 2026-12-03 재승인에 따라 기존 빌드 의존성은 단계별 교체 완료 전까지 유지할 수 있으나, 잔존 의존성을 숨기거나 독립화 완료로 선언하지 않는다.
5. 승인된 모듈 하나만 수정한다. 새 저장소·브랜치·클론, 무단 초기화·전체 교체·UI 변경을 금지한다. 원격 deckforge-ii만 작업하고 backup-deckforge-ii-wip는 접근·변경하지 않는다. 실패 시 해당 변경만 수정하거나 승인된 직전 정상 상태로 복구한다.
6. 빌드·실기·원칙 준수 검증을 분리한다. 공식 SDK 근거, 전체 변경 diff, 변경 파일 전문, 실제 커밋을 제출하고 Gemini가 직접 교차검증한다. 미검증·불합격을 완료로 표시하지 않으며 실기와 사용자 승인 전 다음 모듈로 진행하지 않는다.

근거: [최초 AGENTS.md](https://github.com/SoonCheol/D200X-Deck/blob/0955754b5437235950868db118c961f324442d1d/AGENTS.md), [최초 개발 계획](https://github.com/SoonCheol/D200X-Deck/blob/0955754b5437235950868db118c961f324442d1d/docs/DECKFORGE-II-PLAN.md), [현재 AGENTS.md](https://github.com/SoonCheol/D200X-Deck/blob/e3ea3c20a62d60483e1c3bd1b69f93669c83a197/AGENTS.md). 후속 승인과 충돌 시 현재 규칙 및 최신 사용자 지시가 우선한다.

## 2. 현재 원격 상태
### 2026-12-10 — 사용자 승인 가역 봉인
- 0.3.139 (`7209bbc81de1d6b8545f5b0380b72bec7695801d`) Windows #221 및 dispatch #67 성공. prepare.cjs와 prepare-actions.cjs의 I 직접 소스 참조 제거 확인. I 원본/이력 보존 및 II 전용 개발 정책 적용. 기술적 잠금이나 최종 독립화 합격은 아님. 전수 감사·사용자 실기·12번 감독 판정 미완료. 복구/개봉 규칙은 최신 [AGENTS.md](AGENTS.md) 참조. 문서 변경만 수행.

### 2026-12-10 — 경로 정리 및 Fusion 보호
- 사용자 승인: 정상 비-Fusion UI·일반 자산·빌드 도구 경로 정리만 수행. 0.3.131 후보는 원본 blob/설치본 경로 유지; 기존 I 기준 파일은 보존. 실제 빌드·실기·감독 판정 미확인. Fusion 4-A-1/2 및 내장 아이콘팩 재구성 보류, 0.3.130 정상 기준과 12번 재검수 게이트 유지.

### 2026-12-10 — 개발·감독 협의 절차 개정
- ChatGPT 개발 책임, Gemini 독립 감독 및 사용자 결정 권한을 명문화하고 중복 조회·보고를 줄이는 절차로 개정. 세부 규칙은 AGENTS.md 참조. 아래 과거 검수 규칙은 이력이며 현행 절차는 최신 AGENTS.md 우선.
- 12번 감독관 합격 보류와 0.3.130 사용자 실기 합격·보호 유지. 실제 증거가 부족했던 기존 판정을 재사용하지 않는다. 4-A-1은 재검수 합격과 개별 승인 전 구현 금지. 이번 개정은 문서만 수정하며 프로그램 소스·빌드는 변경하지 않는다.

### 2026-12-10 — 감독관 증거 부족 정정 및 재검수 게이트
- 사용자 요구로 3개 검수 규칙(잘림 복구, 파일별 원문 증거, 최종 턴 새 fetch)을 AGENTS.md에 추가. ChatGPT/Gemini 공통 적용.
- Gemini 증거 추가 제출에서 native-drop-ii.cs L1–18, 등록 앱/prepare/main/workflow/package 일부 및 SUPERVISOR_LOG.md 미열람, diff 잘림, Microsoft Learn 원문 및 #211/#212 실제 실행 로그 미열람을 스스로 인정. 도구 내역 자체 보고이며 원본 시스템 로그 독립 확인은 불가. 기존 조건부 최종 합격 판정은 증거 부족으로 보류. 0.3.130 사용자 실기 합격과 보호는 유지.
- 12번 최종 교차검수를 새 HEAD/고정 SHA로 재실시한 뒤 증거 확인·합격 확정 전 4-A-1 구현 금지. 이전 4-A 조사 기록은 후보 선정 자료로만 유지. 프로그램 수정/빌드 없음.

### 2026-12-10 — 12번 최종 검수 및 4-A 조사
- Gemini 보고서 조건부 최종 합격(9/10 합격, 등록 앱 경계 부분 합격). 최소화+전면화+중복방지 조합의 잠재 문제, 가상 데스크톱/전수 및 정량 실기 미검증으로 별도 추적. 재현 전 수정 금지. [최종 검수 기록](docs/II-NATIVE-DROP-ACCEPTANCE-20261209.md).
- 사용자 4-A 조사 승인. [잔존 의존성 조사 및 후보](docs/II-RESIDUAL-DEPENDENCY-AUDIT-20261210.md). 2-A/2-B/3-A 보류 유지. 다음 후보 4-A-1 Fusion 상태 발견 독립화는 사전 검수·개별 구현 승인 필요. 소스/빌드 변경 없음.

### 2026-12-09 갱신 — 12번 드래그 / 0.3.130 실기 합격
- 0.3.129 #211 성공, II 전용 OLE/Shell 드래그 4파일 독립화. 기존 I 드래그 파일 복사/치환 및 Probe 공동 컴파일 제거. 11개 시험 중 시작 메뉴 메모장 중복 방지 실행만 오류; 나머지 정상. 0.3.130 #212 성공, 등록 앱 창 존재 판정 수정 후 사용자 정상 보고. [실기 기록 및 최종 교차검수 자료](docs/II-NATIVE-DROP-ACCEPTANCE-20261209.md).
- 최신 프로그램 f04ca6a84a97141d8e19213365be0c30614f7ecb. 사용자 실기 합격, 감독관 최종 직접 검수 미완료. 드래그와 수정된 등록 앱 계약 보호. 2-A HID 자동 복구, 2-B Electron 격리 CI, 3-A 절전·복귀 사용자 보류. 아래 기존 12번 중단 표는 과거 기록이다. 다음 모듈 승인 없음.

### 2026-12-09 갱신 — 0.3.128 실기 합격 및 보호 확정
- 최신 합격 프로그램: [337e7ae](https://github.com/SoonCheol/D200X-Deck/commit/337e7ae5eafe9f22adf6bb0219d2cfc7b84dd36b), [Windows #209](https://github.com/SoonCheol/D200X-Deck/actions/runs/48294639600) success, [0.3.128 Beta](https://github.com/SoonCheol/D200X-Deck/releases/tag/deckforge-ii-v0.3.128) 설치 EXE 등록 확인.
- 사용자: 0.3.127에서 허위 저장 경고 해소, 덱폴더 첫 누름 반복 실패. 0.3.128에서 첫 누름 진입 정상 및 후속 시험 전체 정상 보고. 사용자가 이 모듈의 재수정 금지를 지시함. AGENTS.md 보호 규칙을 우선 적용한다.
- 원인 근거: 0.3.127 로그의 반복 duplicate-down, persist()가 render() 전에 scheduleDeckSync()로 새 페이지를 먼저 관찰하여 iconLabCancelPhysical()이 누락되는 호출 순서. 0.3.128은 실제 관찰 함수 내부로 취소를 옮김. 실기 합격은 이 수정의 효력을 뒷받침한다. 과거 SmartThings 종료 자체의 네이티브 원인은 별도 확정하지 않음.
- 덱폴더 관련 기능 재수정·교체 금지. 공식 SDK 원본·기존 안전장치 유지, 회귀 시험 유지. 다른 모듈의 조사/개발 자동 승인 없음. 세부 근거 및 시험표: [합격 기록](docs/II-FOLDER-NAVIGATION-ACCEPTANCE-20261209.md). Gemini 최종 직접 교차검증 및 Studio 정량 비교는 별도 미확인이며 실기 합격과 구분한다.

아래 기존 기록은 0.3.125 시점의 이력이며 위 갱신을 우선한다.

- 인수인계 작성 직전 HEAD: e3ea3c20a62d60483e1c3bd1b69f93669c83a197 (감독 검수 규칙 추가). 본 문서 자체의 커밋 SHA는 자기 참조가 불가능하므로 실제 GitHub HEAD/파일 이력으로 확인한다.
- 최신 프로그램 변경: 350f9c10e7719625604096c190855db5a32a7855, 0.3.125 Beta. [Windows #206](https://github.com/SoonCheol/D200X-Deck/actions/runs/48141056805) 원격 조회 결과 success. 해당 버전 D200X 실기는 미확인이다.
- 0.3.125: 일반 GIF 300,000B 유지, 와이드 600,000B, 덱폴더 경로 글꼴 1pt 증가. 기존 실기 출력 196×196/392×196 유지. 신규 아이콘 제작 표준과 제조사 GIF 답변은 docs/II-ICON-PRODUCTION-STANDARD.md 및 docs/II-ULANZI-D200X-GIF-SDK-REFERENCE-20261207.md 참조.
- docs/D200X-CURRENT-STATUS.md 기록상 9번·10번·11-1~11-3 완료, 11-3 실기 4/4 성공. 기존 완료 판정은 공식 SDK 우선 원칙의 전수 합격을 의미하지 않는다. 8번 절전 미합격, 12번 드래그 독립화 중단. 관리자 터미널 복원, 탐색기 탭 지연, WebDAV, 미저장 경고 등 보류 유지.
- 사용자 보고: 페이지 1의 '덱폴더'와 '스마트싱스' 중 덱폴더 버튼은 첫 누름에 진입하지 않는 경우가 많고, 스마트싱스 덱폴더 진입 시 프로그램 종료 사례도 있었다. 실제 실패 로그·재현·원인 확정은 미완료. 사용자 설치 버전은 별도 확인이 필요하다.
- 상태 근거: [CURRENT-STATUS](https://github.com/SoonCheol/D200X-Deck/blob/e3ea3c20a62d60483e1c3bd1b69f93669c83a197/docs/D200X-CURRENT-STATUS.md). 전체 개발 재개·초기화·기존 기능 제거는 승인되지 않았다.

## 3. 공식 SDK 및 잔존 의존성 검수 대상
### 확인된 공식 SDK 원본
공식 UlanziTechnology/plugin-common-node 커밋 9e478b2586a4ebdadbd590fc8f80519df18a8d32와 II의 app/deckforge-ii-icon-lab/vendor/ulanzi를 Git 트리에서 대조했다. libs/ulanziApi.js, libs/constants.js, libs/utils.js, package.json, LICENSE의 Git blob SHA가 모두 일치한다. SDK package.json 버전은 0.1.0이다. ulanziApi.js blob SHA: 36530eb77ba42ff9729fc89b8513ea1e9030554d.
공식 원본: https://github.com/UlanziTechnology/plugin-common-node/blob/9e478b2586a4ebdadbd590fc8f80519df18a8d32/libs/ulanziApi.js
확인 API: connect(23행), setState(416행), setImage(428행), setTitle(440행), setGifDataIcon(549행), onRun(687행), onKeyDown(801행), onKeyUp(813행). 공개 Node SDK의 메서드 목록에서 하위 페이지 이동 API는 확인되지 않았다. Studio 본체 내부 구현 및 다른 공식 API의 지원 여부는 미확정이다. 이전에 다른 SDK 예제 파일과 비교해 원본 변경을 의심한 판단은 철회한다.

### 실제 코드에서 확인한 검수 후보
아래 행 번호는 작성 직전 HEAD 기준이다. 자체 호스트 구현이 존재한다는 사실과 공식 SDK로 대체 가능한지, 신규 I 이식 위반인지 여부는 별개다. 표는 전수 감사 결과가 아니다.

| 파일 | 확인 근거 및 검수 이유 |
|---|---|
| app/deckforge-ii-icon-lab/main.cjs | 99~101, 146~159, 213~235행: 원본 SDK import와 자체 WebSocket 호스트, run/key 요청 응답 대기(각 5초). 공식 계약에 불필요한 우회 여부 검수. |
| app/deckforge-ii-icon-lab/action-lab.js | 635~665, 697~735행: 전체 폴더 객체 JSON 비교, 물리 입력 큐와 SDK 왕복, 자체 폴더 진입. 간헐적 입력 누락의 후보. |
| app/deckforge-ii-icon-lab/device-sync-ii.js | 97~153, 911~1033행: 페이지 토큰·미저장·일시정지 입력 차단과 이미지 동기화. 안전장치 필요성 및 지연 검수. |
| app/deckforge-editor/deck-core.js, editor.js | deck-core 1537~1548행: 자체 folderPath 진입/복귀. prepare.cjs 74~76행에서 기존 편집기 소스 복사. 승인 UI와 실행부 의존성을 구분. |
| app/deckforge-ii-icon-lab/prepare.cjs, device-host.cjs | prepare 23~44행, device-host 3~4행: 기존 app/lib/deck.js, page.js, protocol.js 및 app/deckforge-editor/transport.cjs를 실제 스테이징하고 호출. 기존 wire 연결 일부를 II 어댑터로 치환. 12월 3일 승인된 임시 유지 여부 검수. |
| app/deckforge-editor/native-drop-host.cjs, native-drop-helper.cs, build-native-drop-helper.cjs | prepare.cjs 44~73행에서 복사 및 스테이징 치환. 12번 잔존 의존성. 이번에 교체하지 않는다. |
| app/deckforge-editor/fusion-drag.cjs, fusion-state-client.cjs, bundled-integration.cjs, ai/fusion-setup.js | prepare.cjs 74~85행에서 복사·기존 연결 절차 활용. 승인된 UI/연결 재사용과 실행 엔진 재사용 구분 필요. |
| app/deckforge-ii-plugin-host/host.cjs | 19~50, 53~63, 154~156, 209~250행: 자체 manifest/호스트·메시지 라우팅. 공식 SDK 계약 대조 필요. Studio 호스트 전체가 공개되어 있다는 근거 없음. |
| app/deckforge-ii-icon-lab/marquee-gif.cjs, gif-budget-ii.js | 자체 GIF 인코더와 용량 정책. 공식 SDK의 GIF 전달 API와 GIF 생성·HID 전송 역할 구분 필요. 현행 마퀴를 임의 제거하지 않는다. |

반대 근거: prepare-actions.cjs 1~16행은 II 소유 Windows 실행 어댑터를 스테이징하며 기존 windows-args.cjs 유입을 검사한다. 모든 모듈이 I 잔재라는 주장은 근거 부족이다. 전체 소스의 공식 기능별 대조, 신규 이식 이력 및 SDK 대체 가능성은 Gemini 직접 검수 전 미검증이다.

## 4. 기존 최우선 검수 모듈 — 실기 합격·보호 확정
**현재 판정: 0.3.128 사용자 실기 합격, 재수정 금지.** 아래는 최초 검수 계획의 이력이다. 이 모듈을 다시 교체하거나 수정하라는 지시가 아니다.
**덱폴더(하위 페이지) 진입 및 복귀 모듈.** 현재 사용자 증상과 공식 SDK 우선 원칙을 동시에 검증할 대상으로 선정한다. 교체 승인이 아니라 검수 우선순위다.
- 공식 Studio의 Subpage 동작과 공식 SDK/시뮬레이터에서 지원되는 이동 API부터 확인한다. 공식 API가 존재하면 우선 적용 가능성을 검토하고 동일 동작으로 성능·안정성을 비교한다. 확인되지 않은 API를 창작하지 않는다.
- 현재 경로: device-sync-ii.js 입력 게이트 → action-lab.js 물리 큐/labPress/누름 판정/labRun → DeckCore.enterFolder → persist/render → 이미지 전송. 두 SDK 왕복 및 전체 객체 비교, 입력 토큰을 실제 로그와 대조한다.
- 공식 대체 수단이 없거나 성능 부족이 실증된 경우에만 공개 구현(ulanzi-deck-open 등)을 검토한다. 안전한 입력/페이지 구분, 프로필·UI·외부 플러그인 호환 유지. 원인 및 대체 필요성이 확정되기 전 소스 수정·빌드·독자 구현 금지.
- 합격 기준: 동일 폴더 구성과 동일 버튼 입력에서 첫 누름 진입·상위 복귀·연속 이동, 잘못된 페이지 실행 방지, 프로그램 종료 여부, Studio 대비 지연을 측정하고 결과를 제시한다. 사용자 실기 및 승인 필수.

## 5. Gemini 감독 및 보고 절차
공통 개발·감독·검수 절차는 최신 [AGENTS.md](AGENTS.md)를 따른다. 이 문서는 인수인계·검수 근거 및 현재 상태 기록이며 별도 검수 의무를 추가하지 않는다. 과거 보고 전수 대조는 미완료이며 이전 기록은 최신 소스 확인을 대신하지 않는다.
