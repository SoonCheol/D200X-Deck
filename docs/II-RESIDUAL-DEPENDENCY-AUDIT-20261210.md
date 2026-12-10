# 4-A — 잔존 의존성 1차 조사 및 단계별 독립화 후보 (2026-12-10 KST)

기준: [문서 HEAD 02eee843a7c1967b5e68554a05ac67e5509f3ab8](https://github.com/SoonCheol/D200X-Deck/commit/02eee843a7c1967b5e68554a05ac67e5509f3ab8), 프로그램 0.3.130 f04ca6a84a97141d8e19213365be0c30614f7ecb. 12번 Gemini 당시 조건부 최종 합격 보고서(이후 증거 부족으로 판정 보류) 및 사용자 4-A 조사 승인. 이번 작업은 원격 소스 읽기 및 문서 기록만 수행한다. 코드 변경, 빌드, 신규 브랜치/클론, 백업 접근 없음.

## 실제 조사 범위와 제한
Git tree recursive 응답 truncated=false. prepare.cjs 445행 전체, prepare-actions.cjs 18행 전체, 직접 스테이징되는 device/Fusion 핵심 모듈, editor index.html, II device-host, wire adapter/codec, page-ii, fusion-host/fusion-ui 및 관련 import/호출부를 대조했다. 다음은 확인된 빌드 진입점 중심의 목록이며 모든 하위 JS/HTML 실행 경로 또는 미사용 코드의 전수 증명은 아니다. 분리 전에 해당 후보의 전체 호출부와 시험을 재검토한다.
- [prepare.cjs](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-ii-icon-lab/prepare.cjs): L23,41,45–54,56–85,89–445. replace(가 포함된 행 224개(치환 호출 수와 동일하지 않으며 UI·보호 패치·Fusion 포함).
- [prepare-actions.cjs](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-ii-icon-lab/prepare-actions.cjs): II 전용 실행부 3개 파일만 스테이징하고 legacy windows-args 유입 검사. 잔존 I 실행부로 분류하지 않음.

## 잔존 직접 스테이징 목록
| 출처 | 파일/디렉터리 | 현재 역할 | 위험/처리 |
|---|---|---|---|
| app/lib | deck.js | node-hid 장치 세션, INFO/입력 이벤트, 와이드/밝기/절전 | 높음. 8번/2-A 보류와 겹침. 기존 II wire bridge는 이미 적용 |
| app/lib | page.js | 전송 ZIP 및 일부 key update 패킹 | 높음. II page-ii와 계약·캐시 차이 비교 후에만 검토 |
| app/lib | protocol.js | PROTO/CMD, clockPayload 등. framing 일부는 II wire로 대체 | 높음. device-host/transport/deck과 연동 |
| app/deckforge-editor | transport.cjs | D200XTransport 전송/캐시/연결 | 높음. 절전·마퀴·입력·덱폴더 영향 |
| app/deckforge-editor | index.html, style.css, deck-core.js, editor.js | 승인 UI, 프로필/폴더 상태, 편집기 | 매우 높음. 대규모 교체 금지 |
| app/deckforge-editor | fusion-batch.js, fusion-drag.cjs, fusion-press.js | Fusion UI/드래그/누름 보조 | 별도 후보. 12번 회귀 및 기존 승인 UI 필수 보존 |
| app/deckforge-editor | action-panel-icons.js, deckforge-dialog.js | 액션 아이콘·공통 대화상자 | UI 보호 |
| app/deckforge-editor | fusion-state-client.cjs | II fusion-host에서 readDiscovery 사용 | 낮음 후보. 읽기 전용 파일 검증, 소규모 독립화 가능성 |
| app/deckforge-editor | bundled-integration.cjs | Fusion add-in 설치 등(II는 installFusionAddin 호출) | 중간. 실제 설치/원본 보존 검증 필요 |
| app/deckforge-editor | ai/ | 17개 파일 재귀 복사. Fusion commands/desktop MCP/setup, edit-plan/advanced-plan 등 | 실제 사용/미사용 분류 필요. 제거 선행 금지 |
| app/deckforge-editor | fonts/ (2), assets/ (3), bundled/ (4) | 승인된 글꼴/이미지/번들 데이터 | 자산을 실행 엔진과 구분. 라이선스·해시 보존, 임의 교체 금지 |
| tools/fusion-manager | main.cjs, preload.cjs, index.html, renderer.js, menu-tree.cjs, command-curation.cjs, fusion-language-catalog.cjs, HELP.md, fusion-command-english-names-v1.json | Fusion 관리자 스테이징·일부 II 치환 | 공용 도구/승인 UI. I 잔재로 일괄 단정하지 않음 |
| tools/fusion-mcp | fusion-command-catalog-final.json, fusion-menu-catalog.json, fusion-ui-inventory.py | Fusion 카탈로그/인벤토리 | 공용 데이터/도구. 호출부 검증 후 판단 |

직접 근거: prepare L23,41,45–54. fusion-drag.cjs는 editor와 manager 두 곳에 복사. ai/ 17개는 advanced-plan.js, attachments.cjs, auth.cjs, edit-plan.js, evidence.cjs, fusion-commands.cjs, fusion-desktop-mcp.cjs, fusion-setup.js, markdown.js, panel.css, panel.html, panel.js, preload.cjs, read-tools.cjs, responses.cjs, selection.js, window.cjs. ai-launch.js 스크립트 참조는 prepare L94에서 제거되나 ai 폴더 전체가 미사용이라는 근거는 아님.

## 장치 통신 경계
[device-host.cjs](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-ii-icon-lab/device-host.cjs) L6,87–88: II page-ii와 기존 D200XTransport/Deck 연결. [transport.cjs](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-editor/transport.cjs) L6–8,46–47,269,303,327: legacy deck/page/protocol import, 주입 가능한 buildPage/buildKeyUpdate, 서로 다른 key update 호출 계약. [page-ii.cjs](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-ii-icon-lab/page-ii.cjs) L3–14: PNG/GIF, nonce 파일명, wide mode; 기존 page.js는 SHA1 파일명과 별도 slot 인수. 단순 파일명 교체는 호환을 보장하지 않음. [deck.js](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/lib/deck.js) L147–259: PROTO/CMD와 clockPayload 잔존. [wire adapter](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-ii-icon-lab/d200x-wire-adapter-ii.cjs) L4–20: II codec 사용, 기존 세션 이벤트/수명 유지. 보류된 2-A/2-B/3-A와 겹치는 영역은 이번 우선 후보에서 제외.

## 2026-12-10 사용자 후속 지시
아래 제안은 당시 후보 기록이다. Fusion(4-A-1/2 포함)은 핵심 보호 대상으로 별도 승인 전 보류한다. 정상 UI·일반 자산·빌드 도구의 내용 불변 경로 이전과 실제 실행 엔진 독립화는 구분한다. 내장 아이콘팩은 기본 아이콘 구성 재검토 전 변경 금지. 12번 감독관 최종 판정 보류 및 신규 모듈 구현 차단 유지.

## 제안 순서 (아직 개별 구현 승인 아님)
1. 4-A-1: Fusion 상태 발견(readDiscovery) 독립화. [fusion-host.cjs](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-ii-icon-lab/fusion-host.cjs) L3,11의 의존성과 [fusion-state-client.cjs](https://github.com/SoonCheol/D200X-Deck/blob/02eee843a7c1967b5e68554a05ac67e5509f3ab8/app/deckforge-editor/fusion-state-client.cjs) 49행의 공개 파일 규격 대조. II는 readDiscovery만 import하며 기본 discover 주입점이 있음. 동일 running/port/pid 및 8192-byte 제한/오류 처리, 비정상/누락/재시작 상태 계약 유지. 다른 사용처 확인 후 II 소유 최소 모듈과 시험 제안. 기존 설치·실행·Fusion 상태 연동 기능 유지, I 코드 신규 복사 금지. 공식 Ulanzi SDK와 무관한 Fusion 로컬 발견 파일; Fusion 공식/공개 연동 근거는 사전 검수에서 직접 확인.
2. 4-A-2: Fusion 명령 데이터/드래그/연결 모듈 중 나머지 작은 후보를 개별 검토. 설치와 UI·12번 보호는 별개.
3. 4-A-3: AI 디렉터리 실제 실행 의존성 분류, 미사용 파일은 검증 후 별도 승인 하에 스테이징 제외. 삭제/선봉인 금지.
4. 4-A-4: 편집기 UI/프로필 의존성은 보호 계약과 기존 화면 유지 조건 아래 장기 검토.
5. 장치 deck/page/protocol/transport는 8번 및 2-A/2-B 보류 해제 후 별도 승인·실기 기준으로 순서 재결정.

## 차단 및 검증
0.3.128 덱폴더 및 0.3.130 드래그/등록 앱 보호 규칙 유지. Gemini 12번 조건부 최종 합격의 잔여 경계(패키지 앱 최소화 + foreground + duplicate, 다른 가상 데스크톱/경쟁 상태, 전수·정량 재시험) 별도 추적; 재현 전 소스 변경 금지. 각 후보의 개발·감독 협의 및 승인·검수 절차는 [AGENTS.md](../AGENTS.md)를 따른다. 이번 조사로 구현·완료·성능 개선을 주장하지 않는다.

## 2026-12-10 후속 게이트 정정
기존 12번 감독관 판정은 증거 부족으로 보류되었다. 사용자 실기 합격은 유지한다. 4-A-1 사전 검수 및 구현 착수는 12번 재검수 합격 확인 이후 진행한다. 이 조사서는 후보 목록이며 전수 전문 열람 또는 최종 감사 증거가 아니다. 후속 검수 절차는 최신 AGENTS.md를 따른다.
