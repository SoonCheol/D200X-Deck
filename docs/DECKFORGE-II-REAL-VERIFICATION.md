# DeckForge II 1.0.0 실기 검증 게이트

2026-12-03 KST. AGENTS.md 및 DECKFORGE-II-PLAN.md의 기존 합격 기준을 구체화한 시험 계획이다. 실기 성공 기록이 아니며 1.0.0 선언이나 추가 기능 승인을 뜻하지 않는다. I의 검증 문서는 변경하지 않는다.

## 확인된 자동 시험
- 0.3.51 Windows #104 및 Ulanzi #26: 설치본 배포, 가상 USB 절전/재연결 12회.
- Elgato #19: 양사 원본 프로세스 자동 복구, 저장 설정, 재시작 제한 및 철회/페이지 변경 취소.
- 0.3.52 소스 Action Dispatch #2: 40/40, 모의 IPC와 실제 실행 진입점 분기.
- Elgato #20 (272569f): 40회 페이지 반복, 120회 정상 입력, 8회 일시정지/재연결, 임시 설정/컨텍스트 정리 및 프로세스 유지. 다시간 soak·물리 USB 검증이 아니다.
- Windows #105: 마지막 조회 시 in_progress; 미완료.
- CI 링크: https://github.com/SoonCheol/D200X-Deck/actions/runs/46916260080 , https://github.com/SoonCheol/D200X-Deck/actions/runs/46915593959 .

## 원본 확보
- 이전 대화에서 보고된 Dice 후보: Ulanzi, 1.0.3, com.ulanzi.dice.ulanziPlugin. 이전 Excel 첨부 분석 기록: Microsoft Excel, Ulanzi, 1.0.5, PrivateAPI=true. 현재 원본 바이트를 확보하지 못했으므로 재확인 필요. 별도의 Stream Deck Excel 대상과 혼동 금지. 이름만 같은 아이콘팩/프로필은 실행 플러그인 증거가 아니다.
- 공식 Ulanzi 릴리스 기록: https://docs.ulanzistudio.com/zh/UlanziStudio-3-3-6.html (Microsoft Excel V1.0.5). 직접 원본 다운로드는 미확보.
- Ulanzi 설치 위치 참고: https://bbs.ulanzistudio.com/forum.php?mod=viewthread&tid=64 . 현재 PC의 경로는 실제 확인해야 한다. 공식 Elgato CLI가 이미 설치되어 있다면 `streamdeck list --all`로 설치 플러그인과 경로 확인 가능: https://docs.elgato.com/streamdeck/cli/commands/list/ . CLI 설치는 이 작업의 필수 조건이 아니다.
- 아래 명령은 Ulanzi 공식 안내 위치에서 최상위 manifest만 읽고 메타데이터를 표시한다. 파일 변경/삭제, 설치, 프로세스 실행, 업로드 없음. 경로 미존재 시 별도 확인. 아직 사용자 PC에서 실행하지 않았다.

```powershell
$root = Join-Path $env:APPDATA 'Ulanzi\UlanziDeck\Plugins'
if (Test-Path -LiteralPath $root -PathType Container) {
    Get-ChildItem -LiteralPath $root -Directory |
        ForEach-Object {
            $manifest = Join-Path $_.FullName 'manifest.json'
            if (Test-Path -LiteralPath $manifest -PathType Leaf) {
                try {
                    $m = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
                    [pscustomobject]@{
                        Folder = $_.Name
                        Name = $m.Name
                        Author = $m.Author
                        Version = $m.Version
                        UUID = $m.UUID
                        PrivateAPI = $m.PrivateAPI
                    }
                } catch { Write-Warning "manifest read failed: $($_.Exception.Message)" }
            }
        } | Format-Table -AutoSize
} else { Write-Output "Plugin directory not found: $root" }
```

- 동일 패키지 확보 시 manifest, 상대 파일 목록 및 SHA256을 기록. 복사본으로 시험하되 원본 실행 코드/언어/SDK 수정, 배포 원본의 임의 변환 및 공개 저장소 업로드 금지. 원본 라이선스·비공개 API 요구 확인. 필요한 경우 사용자가 직접 파일 제공. 설치된 폴더와 스토어 배포 ZIP은 동일 바이트라고 단정하지 않는다.

## 실기 진행 순서
준비: II 설치 버전/커밋/Windows 버전/펌웨어/USB 연결 방식/원본 버전 기록. 정상 프로필 및 I 데이터 보존; 별도 시험 프로필 사용. Studio와 II를 동시에 USB에 연결하지 않는다. 실제 기존 데이터·인증 토큰·원본 업무 파일을 시험에 사용하지 않는다.

| ID | 작업 | 통과 조건 | 상태 |
|---|---|---|---|
| R01 | 업데이트/재설치 및 복구 | 다운로드·설치·자동 재실행, 기존 프로필 유지, 이전 설치본 보관 및 되돌리기; I 데이터 불변 | 미검증 |
| R02 | Probe 0.1.4 비교 | 동일 원본 공식 시뮬레이터→Studio→II, 상태/PNG/GIF/설정/누름·회전 비교, 원본 파일 불변 | 미검증 |
| R03 | Dice 원본 | 설치/실행/원본 PI/저장·복원, 실제 버튼 애니메이션과 최종 눈 유지, Studio 대비 반응·마퀴 비교 | 원본 미확보 |
| R04 | Excel 원본 | Ulanzi Excel과 Stream Deck Excel 별도 식별/시험, 실제 Excel 설치·시험 문서에서 필요한 원본 기능과 PI 검증, 오류/종료 처리 | 원본 미확보 |
| R05 | 내장 액션 | 버튼 1/2/길게, 복합/타이머, 폴더·프로필·페이지, 3개 노브/측면/와이드, 실제 Windows 결과; 위험한 액션은 시험용 대상만 | 미검증 |
| R06 | 특수 기능 | HA 시험용 스위치·센서, Fusion 시험 모델에서 관리자 드래그·실기 명령·노브·ESC, GitHub 시험 저장소 표시 및 연결 복귀 | 미검증 |
| R07 | USB/절전/마퀴 | USB 분리·복귀, OS 절전/깨우기, 누름/뗌 및 오래된 페이지 차단, 단일 키/전체 PAGE 전송 성능, 실제 GIF/마퀴 표시 | 미검증 |
| R08 | 장시간 | 실제 연속 사용 중 페이지·플러그인·USB 반복, 메모리/프로세스/오류 로그 추이, 정상 종료 및 재실행 | 미검증 |
| R09 | 보존 | 설치·업데이트·백업/복원·삭제/철회, 원본 해시 및 시험 전후 프로필 보존 확인 | 미검증 |

R08 초기 관찰 기준(제안, 사용자 확정값 아님): 2시간 이상의 연속 시험 및 시작/중간/종료 시각과 작업 집합·프로세스 수·오류 로그 기록. 숫자만으로 누수 여부를 단정하지 않고 안정화 추세 및 재현을 비교한다. 실제 사용 환경에서 추가 연장 여부 결정.

결과 양식: ID / 설치 버전 및 SHA / 원본 UUID·버전 / 환경 / 실행 절차 / 예상·실제 결과 / 재현 횟수 / 통과·실패·미검증 / 증거(토큰·개인정보 제거). 실패 시 해당 공통 경로만 수정·재시험. 모든 필수 게이트의 실제 증거 전 Beta 유지; POP/통합 스토어는 정식 출시 후.
