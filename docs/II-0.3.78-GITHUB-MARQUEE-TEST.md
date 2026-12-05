# GitHub 마퀴 실기 진단 (0.3.78 Beta)
빈 페이지에 'GitHub 마퀴 검증'의 01~09 액션을 순서대로 등록. 기본 OFF, 실기 버튼 한 번 누를 때마다 해당 시험만 ON/OFF. 한 개씩 먼저, 이후 여러 개 비교. 가상 데이터만 사용하며 인증/네트워크 호출 없음.

- 01 PNG 기준
- 02 기존 GIF · 진행 고정
- 03 마퀴만
- 04 경량 GIF · 64색
- 05 부분 프레임 GIF
- 06 동일 GIF 재전송
- 07 기존 GIF · 성공 고정
- 08 기존 GIF · 진행 갱신
- 09 부분 GIF · 진행 갱신

06은 첫 활성화에서 한 번 생성한 동일 바이트를 이후 OFF/ON에 재사용하며 외부에서 만든 독립 GIF는 아님. 08/09는 5초 간격 순환. 04는 팔레트만 축소, 속도/프레임 간격 유지. 운영 액션 인코딩 불변.

로그: icon-lab.jsonl (기존 로그 내보내기). marquee-gif, marquee-test-toggle, marquee-test-tick, marquee-test-image, marquee-test-pc-decode, usb-synced/usb-diagnostic 대조. 원본: %APPDATA%\DeckForge-II-Icon-Lab\diagnostics\github-marquee. PC 디코드는 첫/마지막 프레임 확인이며 실기 표시 확인을 대신하지 않음.
