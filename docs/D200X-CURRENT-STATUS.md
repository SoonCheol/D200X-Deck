# DeckForge II 현재 작업 상태 (2026-12-25)

- **0.3.212 후보 (`7ff4d966` 기준)**: `device-sync-ii.js` 재연결(`online && !wasOnline`) 시 기본 250ms 디바운스(`schedule()`)를 즉시 동기화(`schedule(0)`)로 변경해 복귀 직후 입력 차단 구간 단축. 보호 계약(`observePageEntry`·`iconLabCancelPhysical`·`physicalDownTokens`) 무변경. `node --check` 통과, CI·실기 대기.
- **0.3.211 (`7ff4d966`)**: Windows `#51748030974` 성공·Beta 게시(실기 미검증). `main.cjs` 격리 USB 워커 제한형 자동 재연결 추가(`2s→5s→10s→30s`, 최대 4회, `resume` 후 500ms·백오프 리셋, 수동 해제/충돌/절전 중/종료 시 차단·취소). `device-host-proxy-ii.cjs` 불변.

## 기준선
- II 0.3.204 / Touch 0.1.15, 코드 커밋 `075d97c`. [Windows #347](https://github.com/SoonCheol/D200X-Deck/actions/runs/51360834785)·[Touch #22](https://github.com/SoonCheol/D200X-Deck/actions/runs/51360834647) 성공. 최신 설치 버전의 직접 조회는 하지 않았다.
- 사용자 확인: Weather 이미지 D200X 실기·Touch·편집기 모두 정상 표시. 이 표시 문제는 합격/종료; 4개 액션의 전체 동작·PI 저장/복원·노브·장시간 동작은 별도 미검증.
- 변경 근거: `9860857`의 버전 롤백으로 #346/#21 게시 충돌. `075d97c`에서 편집기 SVG Blob/Touch 원본 데이터 전달 복원, 원본 일치·Blob·실제 naturalWidth CI 검사, Touch 정상 코드 동일 복원 및 버전 갱신. 구문 검사 및 두 Windows 빌드 성공. D200X 출력 경로 불변.

## 로드맵 대비 현황
| 범위 | 상태 | 남은 확인 |
|---|---|---|
| 제품 격리·별도 설치 | 구현/Windows 빌드 성공 | 최종 I 데이터·업데이트/복구 R01/R09 |
| 기존 기본 액션·폴더/페이지·노브 | 부분 실기 합격, 보호 계약 유지 | R05 전체 회귀, 12번 감독 최종 판정 보류 |
| HA/Fusion/GitHub | 내장 연결·기존 기능 구현 | R06 종합 실기 및 보호 계약 |
| Ulanzi/Elgato 원본 호스트 | 설치·원본 PI·입출력 공통 경로 구현/자동 시험 | R02~R04 원본 실기, 시스템 API 및 혼합 페이지 전수 합격 미확정 |
| Weather (Elgato 1.4.1.9) | 원본 설치·세 화면 이미지 표시 실기 합격 | R10 PI 설정/저장·4개 액션·페이지 재진입 실기 |
| Touch 독립 앱 | 별도 빌드/Weather 표시 실기 합격 | 기타 버튼·업데이트/장시간 회귀 별도 |
| USB·절전·마퀴·장시간 | 일부 실기 확인; 종합 미완료 | R07/R08 실사용 관찰 |
| DeckForge I 가역 봉인 | 유지 | 전체 의존성 감사·완전 독립화 미완료 |
| POP | 기존 구현·자동 시험 통과 | 기존 승인 범위 회귀; 신규 확장 보류 |
| 통합 스토어 및 1.0.0 | 보류 | 출시 게이트 통과 후 별도 승인 |

## 다음 권고 순서 (착수는 사용자 승인 후)
1. Weather 남은 액션/설정 확인 → 다른 Stream Deck 원본 한 개로 공통 설치·출력·입력 검증.
2. 기존 Probe 비교, Ulanzi Dice 및 양사 Excel 원본 각각 확보·실기 검증. 기존 기능·혼합 페이지 회귀.
3. USB/절전·재연결/장시간/백업·업데이트 검증 후 출시 판정. 별도 보류된 작업은 임의 재개하지 않는다.

## 보존/주의
- 기존 폴더 진입·미저장 경고, 12번 드래그, Fusion, 터미널 종료 정책 등 AGENTS 보호 계약 유지.
- Elgato Windows EXE 실행 경로(0.3.195), 실험용 보호 manifest 호환(0.3.196, 설치된 Stream Deck.exe 버전/패턴 의존; 불일치 거부), SVG/PI 경로 처리(0.3.197~204). 원본 보존, 다른 보호 manifest 버전 호환과 전체 플러그인 호환은 미검증.
- 종료/절전 내장 화면·즉시 소등 명령은 근거 미확보로 보류; 기존 정상 복귀 유지.
- 기존 POP 공유 설정/시작 메뉴 드래그 및 아이콘 배율은 유지. 0.3.191 Windows #330·dispatch #116, 0.3.187 #313, 0.3.186 #312 성공 기록; 전체 실제 환경 회귀와 구분.
- 과거 상세 기록은 [정리 전 기준 커밋](https://github.com/SoonCheol/D200X-Deck/blob/075d97c43d063373723fcf4e455da176ae290443/docs/D200X-CURRENT-STATUS.md)의 Git 이력에 보존. 별도 진행 로그를 만들지 않는다.
