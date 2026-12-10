# POP 노브 연동 사전 검증 후보 (본체 미연결)
기준: 5aa32477f0af94379852a8a52b281e8ab1912b74, POP Lab 0.1.3 사용자 마우스 시험 정상 보고. 기존 AGENTS.md 감독 게이트 유지.
- II editor/deck-core.js 1842–1870: 실제 인덱스 17~19, 상태 0 up/1 down/2 left/3 right/4 hold-left/5 hold-right. II device-host.cjs 91–108: transport 및 절전·잠금 진단 게이트 통과 후 key 전달.
- II main.cjs 445–451: sendUSB에서 외부 플러그인 우선 라우팅 후 editor에 전달. 후보 연결점은 보호된 HID transport 변경 없이 이 앞단의 명시적 시험 분기. 기존 frontend-api는 LCD 입력/페이지 전용이고 실제 노브 입력 구독은 제공하지 않음. Touch API 및 USB 소유자는 변경하지 않음.
- 제안: 사용자가 트레이의 시험 메뉴에서 노브 1/2/3을 직접 선택(임의 기본 노브 없음). 연결 상태, 입력 정지, 이미 누른 노브, 미저장 상태/페이지 토큰을 검사한 뒤 팝업을 표시. 한 노브만 선택에 점유. 회전은 ±1, 누름은 1회 확정, 확정 후 release까지 소비. 기타 입력은 기존 경로. 마우스 닫기/취소, 페이지·프로필 전환, 연결 끊김·입력 정지·렌더러 오류·앱 종료 시 해제. 실제 액션 실행 없음.
- 이 폴더는 순수 라우터 검증 후보이며 설치본, main.cjs, preload, transport, external runtime, profile 및 POP Lab 0.1.3에 연결하지 않는다. 감독관 사전 검토 및 본체 통합 게이트가 남아 있음. 테스트의 입력은 정규화된 이벤트 모의값으로 실제 USB 검증이 아니다.
- 검증: node --test app/deckforge-ii-pop-lab/host-candidate/knob-router.test.cjs. 본체 연결 이후 별도 Windows 빌드/실기: 3개 노브 각각 회전·확정·해제, 마우스 취소, 누른 채 회전·늦은 release, 다른 노브/버튼·외부 플러그인 기존 동작, 페이지·프로필 변경, 연결 해제·입력 정지. 기존 덱폴더/절전/Touch/Fusion 경로 및 설정 비변경 확인.
