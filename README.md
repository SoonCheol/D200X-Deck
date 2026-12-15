# DeckForge II

Ulanzi D200X용 Windows x64 편집기입니다. 현재 개발·배포 버전은 Beta이며, 버전 번호는 `app/deckforge-ii-icon-lab/package.json`을 기준으로 합니다.

## 주요 기능

- D200X 13개 일반 LCD 버튼과 와이드 버튼 편집 및 장치 동기화
- 프로필, 페이지, 덱폴더와 버튼별 액션 관리
- Windows 프로그램·파일·폴더 실행, 웹사이트, 단축키, 미디어·오디오 및 복합 동작
- 한 번·두 번·길게 누르기와 Key Up/Key Down 상태별 아이콘·제목 설정
- 아이콘 크기·위치, 배경, 제목 스타일 및 GIF 마퀴
- Home Assistant, Fusion 명령 관리자, GitHub 연동
- Ulanzi 및 Elgato 플러그인 호환 실행·관리
- 아이콘팩 관리와 POP 메뉴

## 설치 및 실행

1. [GitHub Releases](https://github.com/SoonCheol/D200X-Deck/releases)에서 최신 `deckforge-ii-v*` Beta 릴리스를 엽니다.
2. `DeckForge-II-<version>-Setup-win-x64.exe`를 내려받아 실행합니다.
3. D200X를 USB로 연결하고 DeckForge II를 실행합니다.
4. 포터블 버전이 필요하면 GitHub Actions의 `DeckForge II icon lab Windows` 실행 결과에서 `DeckForge-II-<version>-Beta-Windows` 아티팩트를 내려받아 압축을 풀고 `DeckForge II.exe`를 실행합니다.

사용자 데이터는 `%APPDATA%\DeckForge-II-Icon-Lab`에 저장됩니다. 설치 프로그램은 제거 시 사용자 데이터를 삭제하지 않도록 설정되어 있습니다.

## 빌드 및 검증

- 작업 브랜치: `deckforge-ii`
- 주 소스: `app/deckforge-ii-icon-lab/`
- GitHub Actions: `DeckForge II icon lab Windows`
- 브랜치에 주 소스 변경을 push하거나 워크플로를 수동 실행하면 Windows x64 자체 시험, 포터블 패키징, 설치 프로그램 생성 및 패키지 자체 시험을 수행합니다.
- 성공한 Beta 빌드는 `deckforge-ii-v<version>` 사전 릴리스로 게시됩니다.

## 개발 기준 문서

- [개발 규칙](AGENTS.md)
- [감독관 기록](SUPERVISOR_LOG.md)
- [현재 작업 상태](docs/D200X-CURRENT-STATUS.md)
- [개발 계획](docs/DECKFORGE-II-PLAN.md)
- [덱폴더 합격 기록](docs/II-FOLDER-NAVIGATION-ACCEPTANCE-20261209.md)
- [드래그 합격 기록](docs/II-NATIVE-DROP-ACCEPTANCE-20261209.md)
- [POP 시험 및 설계 기록](docs/II-POP-ACCEPTANCE-20261211.md)
