# DeckForge II 현재 작업 상태 (2027-01-02)

- **0.3.222**: 정상 종료 직전 tasklist 실패로 USB 선행 해제 확인(01-02 16:04:58). 연결 중 검사 15초, 단발 오류 연결 유지·3연속 실패 시 안전 해제, 실제 충돌 즉시 해제. 집중 모의 시험 통과, Windows CI 대기·실기 미검증.
- **0.3.221**: `transport.cjs` 0.3.219 원본 복원, 연결 중 300초 절전/60초 갱신을 II 전용 `device-host.cjs`로 이동. 기존 절전·복귀/정상 해제 및 잠금 진단 보호; 펌웨어 동작 실기 미검증, PC 종료 즉시 소등 보류. Windows CI 대기.
- **0.3.220**: `e8124604`, [Windows #393](https://github.com/SoonCheol/D200X-Deck/actions/runs/53169559146) 실패(transport 원본 동일성 검사), 미배포.
- **0.3.219**: 일반 버튼의 196×196·300,000B 이하 원본 GIF를 별도 합성이 없는 경우 그대로 실기 전송. 제목/배경/배율/위치/동적 오버레이 및 기존 마퀴는 종전 경로 유지. 이전 단계 실기 미검증 상태로 사용자 다음 단계 승인. 구현 `2ddc129d`, [Windows #392](https://github.com/SoonCheol/D200X-Deck/actions/runs/53166328431) 성공(원본 GIF 바이트 일치·용량/제목/배경/배율/위치/크기별 PNG 대체 시험 및 Beta 게시); 실기 미검증.
- **0.3.218**: 외부 플러그인 GIF 원본·합성 결과 300,000B 초과 시 해당 슬롯만 정적 PNG 대체 및 진단 로그. 원본·SDK·마퀴·와이드 동작 불변. 집중 시험 3/3 성공, 구현 `93c65783`; [Windows #391](https://github.com/SoonCheol/D200X-Deck/actions/runs/53162027633) 성공(신규 GIF 시험 및 Beta 설치본 게시 포함), [호스트 #35](https://github.com/SoonCheol/D200X-Deck/actions/runs/53162027646) 취소. 실기 미검증.
- **0.3.217**: 길게 누르기 설정이 활성화된 폴더 안 와이드 짧은 클릭에서 UP 이벤트를 기존 `folderWideBackEvent()`에 전달하기 전 DOWN 형식으로 정규화. 수정 파일 `editor/editor.js` 1곳; 기존 폴더 이동 처리 경로 유지. `8c79c7f1`, Windows #390 성공, 사용자 실기 정상 확인.
- **0.3.216**: 와이드 버튼 폴더 뒤로 가기 처리에서 임의 직접 이동 코드를 제거하고, 이전 정상 기준 `70598194a559`의 `folderWideBackEvent()` 이벤트 전달 경로 복원. 복구 커밋 `d0d3163b`; 버전 갱신 및 빌드 검증 진행 중.
- **0.3.215**: 와이드 속성창 좌우 50:50 테두리 패널, 표시 전환·순서 복원 버튼 한 줄, 중복 안내 제거. 동작 로직 유지. 빌드·실기 미확인.
- **0.3.214**: 와이드 hold POP 실행 슬롯 13 허용, 노브 설정 draft 타입, global 범위 우선, hold 문맥 무효화 수정. 기준 `ab9d5ecb`, 수정 `78743e40`; [Windows #373](https://github.com/SoonCheol/D200X-Deck/actions/runs/51765435149) 성공. 실제 D200X 기기에서 와이드 버튼 길게 누르기 및 POP 메뉴 실행 테스트 완료(사용자 확인). [Windows #374](https://github.com/SoonCheol/D200X-Deck/actions/runs/51780190765) wide-hold.test.cjs 단계 성공(전체 빌드 진행 중).
- **0.3.213 (`fb3959c0`)**: Windows `#51753989111` 성공·Beta 게시(실기 미검증, 재발 시 관찰). `ha-host.cjs` `resume()` 후 `needsFreshState` 최신 `/api/states` 재조회, 일시 오프라인 1회 재시도, WS 백오프 `1.5s→3s→5s`. `ha-host-recovery.test.cjs` 3/3.
- **종료·절전·복귀 누적 (`0.3.182`~`0.3.213`, 실기 관찰 대기)**: `0.3.182`(`cb417e9c`, `#50452100224`) `session-end` `requestShutdown` 선전송·`suspend`→`sleep()`·`before-quit` 4초 타임아웃·`will-quit` 로그, `0.3.183`(`fe1ece1e`) `resume`→`wake()`, `0.3.211`(`7ff4d966`, `#51748030974`) USB 워커 제한형 자동 재연결, `0.3.212`(`fd4da13f`, `#51751151193`) 재연결 `schedule(0)`. 재발 시 `icon-lab.jsonl`에서 `windows-session-end`/`usb-detach-sleep`/`usb-conflict-check-error`/`windows-suspend`/`windows-resume`/`usb-worker-auto-reconnect-*`/`ha-resume` 및 `device-display.json`(현재 `detachSeconds:0`)·로그 크기(12-25 기준 74.5MB) 확인. 잔여 위험: 종료 직전 `tasklist.exe` 실패→`normal:false` 스킵, `session-end` 워커 선종료 가능성.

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
