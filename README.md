# 고양이 정원

[Herdr](https://herdr.dev)에서 여러 작업 공간의 에이전트와 터미널을 한눈에 볼 수 있는 레이아웃입니다.

![고양이 정원과 왼쪽 작업 이력, 오른쪽 파일 패널](docs/screenshots/board-current.png)

## 주요 기능

- **고양이 정원**: 에이전트마다 고양이 한 마리가 나타납니다. 작업 중에는 걷고, 대기 중에는 상자에서 쉽니다. 고양이를 누르면 해당 세션으로 이동합니다.
- **칸반**: 에이전트를 작업 중, 승인 필요, 완료, 대기 상태로 모아 봅니다.
- **집사**: [steward](https://github.com/nowgnas/steward) 스킬(`~/.claude/skills/cos` 또는 `steward`)과 `steward` 명령이 있을 때만 보기 전환에 나타납니다. 확인 필요(다음 할 일 포함)·워커·CLI 쿨다운·현재 스페이스 저장소의 steward worktree를 왼쪽 큰 칸에, 최근 이벤트를 오른쪽 칸에 보여 주고 5초마다 갱신합니다.
- **작업 이력**: 왼쪽 아래에서 현재 작업 경로의 Claude·Codex 요청과 저장된 최종 답변을 확인하고 세션을 다시 열 수 있습니다. 원격 경로는 지원하지 않습니다.
- **변경 파일과 Files**: 변경 사항과 파일 내용을 확인합니다. 오른쪽 버튼으로 패널을 각각 열고 닫을 수 있습니다.
- **최근 커밋과 Todo**: 커밋에 포함된 파일과 오늘의 할 일을 확인합니다.
- **세션과 워크트리**: 새 세션이나 Git 워크트리를 만들고, 현재 폴더를 IDE로 엽니다.
- **검색과 단축키**: 파일과 내용을 검색하고, 자주 쓰는 화면을 키보드로 엽니다.
- **알림**: 작업 완료와 승인 필요를 구분해 시스템 알림으로 표시합니다. 알림을 누르면 해당 세션으로 이동합니다.
- **날씨와 테마**: 서울의 날씨와 일출·일몰에 따라 정원 배경이 바뀝니다. 라이트·다크 테마와 한국어·영어를 선택할 수 있습니다.

## 설치

Herdr 홈에 레이아웃, 테마와 모드를 복사합니다.

```sh
git clone https://github.com/nowgnas/herdr-cat-garden.git /tmp/herdr-cat-garden
cp -R /tmp/herdr-cat-garden/layouts/board.json ~/.config/herdr-app/layouts/
cp -R /tmp/herdr-cat-garden/themes/board-readable-*.json ~/.config/herdr-app/themes/
cp -R /tmp/herdr-cat-garden/mods/board*/ ~/.config/herdr-app/mods/
herdr-app do layout.switch --name board
```

저장소의 `keys.json`에서 필요한 단축키를 기존 설정에 추가할 수 있습니다.

## IDE로 열기

1. 왼쪽에서 열고 싶은 스페이스를 선택합니다.
2. 상단의 **IDE로 열기**를 누르고 IntelliJ IDEA, Rider, Cursor, VS Code 중 하나를 선택합니다.

선택한 스페이스의 첫 번째 터미널 작업 폴더가 열립니다. 터미널이 없으면 스페이스를 만든 폴더가 열립니다. IDE가 설치되어 있어야 하며, 원격 폴더는 지원하지 않습니다. Windows와 Linux에서는 해당 IDE의 명령줄 실행 파일이 `PATH`에 있어야 합니다.

## 주요 단축키

아래 단축키는 macOS에서 `board` 레이아웃을 사용할 때의 기본 설정입니다.

| 단축키 | 기능 |
| --- | --- |
| `⌘P` | 스페이스·탭·최근 세션 찾기 |
| `⌘⇧F` | 현재 경로에서 내용 검색 |
| `⌘⇧O` | 파일 찾기 |
| `⌘D` | 현재 탭의 터미널을 격자로 분할 |
| `⌘⇧B` | Files 패널 열기·닫기 |
| `⌘1`–`⌘9` | 현재 작업 경로와 같은 탭으로 순서대로 이동 |
| `⌘C` / `⌘V` | 터미널에서 복사 / 붙여넣기 |
| `⌘T` / `⌘W` | 새 탭 열기 / 현재 탭 닫기 |
| `⌘⇧P` | 명령 팔레트 열기 |

단축키가 동작하지 않으면 `~/.config/herdr-app/keys.json`에 저장소의 `keys.json` 설정을 합쳐 주세요. 기존 개인 설정은 유지하면서 `terminal`, `layout:board`, `global`에서 필요한 항목을 추가하면 됩니다. 터미널 안의 텍스트 선택과 실행 취소는 실행 중인 프로그램의 지원 여부에 따라 달라집니다.

## 참고

- 작업 이력은 로컬에 저장된 요청과 최종 답변을 보여줍니다. 오래된 기록은 세션을 다시 열어 확인할 수 있습니다.
- 날씨 정보는 [Open-Meteo](https://open-meteo.com/)에서 가져옵니다. 연결이 끊기면 마지막으로 받은 정보를 사용합니다.
- macOS 시스템 알림은 `terminal-notifier`가 필요합니다. 고양이 아이콘 알림 앱의 권한을 허용하면 해당 아이콘을 사용합니다. Herdr 창이 실행 중이어야 알림을 받을 수 있습니다.
- 화면 캡처는 데모 데이터로 만들었습니다. 정원 그림에 관한 내용은 [ASSETS.md](mods/board/ASSETS.md)에서 볼 수 있습니다.
