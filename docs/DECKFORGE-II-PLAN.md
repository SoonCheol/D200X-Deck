# DeckForge II 개발 계획

## 목표
Ulanzi D200X용 개인 편집기. 기존 DeckForge UI 및 속성 편집의 장점을 보존하면서 공식 Ulanzi SDK 규격을 기본 실행 계약으로 삼는다. Elgato 원본 규격도 지원한다. 제조사보다 불필요하게 제약적인 독자 플랫폼을 만들지 않는다. 기존 DeckForge 브랜치와 설치 및 데이터를 보존한다.

## 개발 순서 및 합격 기준
| 단계 | 작업 | 합격 기준 |
|---|---|---|
| 0 | 브랜치·제품·문서 분리 | 기존 브랜치 HEAD 불변, II 전용 규칙 |
| 1 | 앱 ID, 실행 파일, 설치·userData, 업데이트 및 CI 산출물 격리 | 기존 앱/데이터 무변경, 동시 장치 접근 방지, 별도 Windows 패키지 |
| 2 | 공식 Ulanzi SDK 및 시뮬레이터, Deck Open 호스트 소스 비교·재사용 | 원본 Node/HTML 패키지, PI, 이벤트, 설정·파일/URL/창/핫키 동작 검증; 출처/라이선스 기록 |
| 3 | 표시·전송 엔진 | 원본 GIF 데이터/경로·프레임 타이밍, 마퀴, 단일 키/전체 페이지 갱신 검증; 실제 D200X Dice가 Studio와 비교해 정상 동작, 의도치 않은 최소화 없음 |
| 4 | Elgato 원본 실행 | Excel 등 실제 플러그인 설치·속성·버튼 동작 검증; D200X 입력/출력만 변환 |
| 5 | 기존 기능 연결 | 기존 속성 UI, Fusion 관리자 드래그, HA, 다중 동작, 노브/측면/와이드, 프로필/템플릿 회귀 확인 |
| 6 | 독자 SDK 축소/제거 | 필요한 기능 이관 및 실제 검증 후 결정; 기존 브랜치/데이터에는 영향 없음 |

## 안전 정책
신뢰한 플러그인은 일반 Node.js/HTML 실행 능력을 기본으로 한다. 기능별 승인·자원 제한을 기계적으로 복제하지 않는다. 설치 원본 보존, 경로 검증, 명시적 신뢰/철회, 실행 프로세스 수명 관리, 오류 격리, USB 단일 소유, 데이터 백업과 손실 방지는 유지한다. 제조사의 정확한 내부 보안 정책 및 이미지/USB 엔진은 미확보; 검증된 공개 계약과 실제 동작을 근거로 결정한다.

## 공개 참고 자료
- https://github.com/UlanziTechnology/UlanziDeckPlugin-SDK
- https://github.com/UlanziTechnology/plugin-common-node
- https://github.com/edufalcao/ulanzi-deck-open (MIT; macOS/D200 중심, D200X/Windows 이식 및 GIF 실기 성능 별도 검증)
- https://github.com/elgatosf/streamdeck

이 계획은 구현 완료 선언이 아니다. SDK 규격 사용과 실제 Studio 엔진 재사용은 다르며 후자의 가능성은 별도 조사한다.
