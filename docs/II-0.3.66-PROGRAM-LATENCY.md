# 0.3.66 프로그램 종료 지연 원인·수정 기록 (2026-12-05 KST)
기준 0.3.65 #143 / 7abf981e80c12bae0996fb14bad22c0417eb6a61. 사용자 실기 로그(2026-12-04 UTC, KST +9).
| 시각 UTC | open request→result | close request→result | open result→close result |
|---|---:|---:|---:|
| 16:22:16.125 | 20010ms | 18534ms | 50ms |
| 16:38:10.788 | 20022ms | 17728ms | 53ms |
| 16:42:13.697 | 20017ms | 14922ms | 51ms |
- 대상 C:\Windows\notepad.exe, force=false. 16:38:12.819 물리 down→12.822 SDK→13.132 hold→13.133 close 요청→19.723 up→30.809 open result→30.862 close result. 16:42:06.840 close(앞선 실행 없음)→06.890 NOT_FOUND(50ms). 16:42:18.843 close 요청→33.765 close result→35.583 up. 종료 요청은 손을 떼기 전 발생. 실제 사용자 설정값은 확인하지 못했으며 600ms 기본값을 강제하지 않는다.
- 0.3.64→0.3.65 EXE 모듈/누름 엔진 동일. EXE와 AppID 분기상 이번 대상은 3번 windows-program, 4번 등록 앱 모듈 아님. 동일 canonical path open/close FIFO, execFile timeout 20000ms. 지연 대부분 앞선 open 응답 대기. 일반 종료는 WM_CLOSE 요청 확인이지 실제 프로세스 종료 시각을 의미하지 않음.
- 20초 응답 지연의 구체 원인(실제 helper 정체 vs 자손 프로세스 상속 stdio)은 기존 로그에 helper exit 기록이 없어 미확정. Node 공식 https://nodejs.org/api/child_process.html#event-close 및 #event-exit : exit와 공유 stdio close는 별개. 새 구현은 nonce 프레임 결과 + helper 자체 exit로 완료하며 EOF 대기 제거, 타임아웃/비정상 exit/결과 없음은 성공 아님. 시작/전달/응답/exit/취소/결과 ms 기록 추가. 실행 전달 확인 후만 해당 helper 전면 활성화를 중단해 close 진행, 대상 앱은 기존 정상/강제 종료 경로로만 처리. 실행 전에는 순서 보존. 재실행/강제 종료 자동 폴백 없음.
- UI 원인: 복제 draft는 root와 다르고 기존 복합 모달에서 hold 제거. II 빌드 연결에서 기본 root 모달만 명시적으로 복원, 별도 hold 액션 활성 시 비활성, 기존 선택/저장 유지. 세 옵션 한 줄, 기본 폭·폰트 유지, 소형 화면은 행 스크롤. 터미널은 두 옵션.
- 신규 시험: 상속 stdout/err 자손 유지 시 helper exit 완료, 프레임 없는 결과 차단, 실행 전달 전 취소 금지/전달 뒤 종료 직렬 처리, 실제 EXE 실행 응답 10초 미만, 모달 행 렌더/선택 저장. Windows CI 및 D200X 실기 아직 미확인.
- 재시험: 메모장 EXE 단일→즉시 길게(손 떼지 않음), 일반/강제 각각, 이미 열린 앱 전면/최소화/중복 ON/OFF, 등록 앱과 일반·관리자 터미널 회귀, 옵션 저장 후 재시작 및 hold 우선순위. 로그 ii-program-helper와 action-request/result, 물리 down/up·press-gesture 비교. 3/4 합격 전 5번 금지.
- 신규 I SDK/호스트/실행 엔진 복사·추출·호출 없음. 기존 빌드 의존성 및 I 브랜치·PR 불변. 실제 빌드/실기 결과는 검증 후 별도 기록.
