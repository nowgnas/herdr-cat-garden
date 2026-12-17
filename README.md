# 고양이 정원 (Cat Garden)

A custom **"board"** layout and companion mods for [Herdr](https://herdr.dev) — an overview of every agent terminal (Claude Code, Codex, ...) across all your spaces, paired with live workspace tabs and day-to-day review panels for changed files, diffs, commits, search, usage/cost, and today's todo.

![preview](mods/board/preview.svg)

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Installing](#installing)
- [Usage](#usage)
- [Layout and mods](#layout-and-mods)
- [Notes](#notes)

## Features

> **Highlight — 워크트리 만들고 바로 IDE로 열기 (Create a worktree, then open it in your IDE)**: creating a new git worktree (`board-worktree`, from **세션 추가** or the context menu) opens a new space on that worktree's folder. With that space active, the header's **IDE로 열기 (Open in IDE)** button opens a popup where you pick IntelliJ IDEA, Rider, Cursor, or VS Code, and it opens the space's current working folder (its first live terminal's folder, else the folder the space was made in). Remote spaces are not supported.

**Agent area**
- **Cat garden (`고양이 정원`)** — default view of the agent area: a pixel-art garden with one plot per Herdr space and one cat per terminal whose pose reflects its reported status (`idle`, `working`, `done`, `blocked`). Click a cat to focus its terminal, or toggle to **칸반**.
- **Kanban (`칸반`)** — every agent grouped into `Needs you` / `Working` / `Done` / `Idle` columns with a filter bar (free-text search, status toggles, and worktree-branch toggles).

**Code review panels**
- **변경된 파일 (Changed files)** — flat list of every uncommitted change in the focused repo; click a row to open its diff.
- **Diff & file preview** — `git diff HEAD` with colored `+/-` rows, old/new line numbers, and lightweight per-language syntax highlighting, plus a **전체 파일 보기 / Diff 보기** toggle (full Markdown files render formatted).
- **Files (파일 탐색기)** — lazy file tree with `M`/`A`/`D`/`U` git status marks on files and changed-file counts on collapsed folders; clicking `.html`/`.htm` opens in your default browser (with a `</>` source-view button).
- **최근 커밋 (Recent commits)** — last 30 commits in the focused repo (highlighting commits matching `git config user.email`); expand a commit to list its changed files and click to preview the current working-tree version.
- **경로 내 검색 (Find in Path)** — repo-wide plain-text search (`rg`, falling back to `git ls-files` + `grep`) with a split context preview and jump to full preview.
- **파일로 이동 (Go to File)** — fuzzy path-fragment filter across tracked/unignored repo files to open a file in preview.

**Usage & cost**
- **스킬 · 하네스 (Skills · harness)** — this month's Claude Code and Codex CLI Skill/Forge call ratios, top skills by count, and estimated dollar cost for the current path and account-wide.

**Session & workspace tools**
- **Path tabs** — tabs in the same working folder across spaces on the current machine, with `⌘1`–`⌘9` quick-jump.
- **Picker (`Go to…`)** — `⌘P` overlay to jump to spaces, tabs (with agent status), or resume recent Claude/Codex sessions.
- **세션 추가 (New session / worktree)** — open a new terminal tab in the current folder or create a new git worktree.
- **IDE로 열기 (Open in IDE)** — header menu opening the current space's folder in IntelliJ IDEA, Rider, Cursor, or VS Code.
- **Context menu** — right-click a space or tab to rename, open/close tabs, or create/open/remove git worktrees.

**Todo, localization, theming & worktrees**
- **Todo** — today's markdown checklist (`YYYY/MM/YYYY-MM-DD.md`) under Recent commits, with an optional pixel pet companion (`.pet.json`) that grows as items are checked off.
- **KO / EN** — header toggle switches board UI labels between Korean (`ko`, default) and English (`en`).
- **Theme (System / Dark / Light)** — header toggle updates `appearance` in `settings.json` (`dark`, `light`, or unset for System so Herdr follows the OS appearance), switching `board` between `board-readable-dark` and `board-readable-light`.
- **Worktree-aware** — git worktree spaces get a deterministic per-branch color dot shared across the sidebar, path tabs, kanban cards, and filter bar.

## Screenshots

### Board layout

![The board layout: spaces and usage/cost on the left, kanban cards, path tabs, live terminal and src/auth.js diff in the center, and changed files, file tree, recent commits, and today's todo on the right](docs/screenshots/board.png)

Spaces and skill/cost sit on the left; the header, agent area (`고양이 정원` or `칸반`), path tabs, live terminal, and optional diff/file preview take the center; changed files, the file tree, recent commits, and today's todo sit on the right (each panel starts closed and opens independently from the fixed button rail at the far right). Screenshots use a demo workspace (`demo-app` / `docs-site`).

```
┌─ Left sidebar ────┬──────────────────── Center workspace ────────────────────┬─ Files column ──┐
│ Spaces & tabs     │ Header: space / Agent board · IDE · Theme · KO   │ Changed files   │
│                   ├──────────────────────────────────────────────────────────┤                 │
│ Skills · harness  │ Cat garden (default) / Kanban + filter bar               │ File tree       │
│ usage + cost      ├──────────────────────────────────────────────────────────┤                 │
│                   │ Live workspace · path tabs (⌘1-9)                        │ Recent commits  │
│                   │ Live terminal            │ Diff / file preview           │                 │
│                   │                          │ (toggleable)                  │ Today's todo    │
└───────────────────┴──────────────────────────┴───────────────────────────────┴─────────────────┘
```

### Cat garden (`고양이 정원`)

![The cat garden with demo agents across multiple spaces: sleeping, walking, and '! 승인 대기' alert cats in green space plots, plus an empty plot and a crowded plot using mini slots](docs/screenshots/cat-garden.png)

Each Herdr space with agents gets one garden plot (with its name and cat count chip) and each terminal gets one cat with a coat derived from its address. Spaces without agents are hidden; when no agents are running, an empty-garden prompt is shown. Each plot has a resting side on the left (`idle`, `done`) and a lawn on the right (`working`, `blocked`, etc.), and cats walk across the plot using native GPUI `transition()` (~700 ms, latest status wins, no per-frame redraw timer) using only signals Herdr actually reports:

| Status | Side | Cat pose & indicator |
| --- | --- | --- |
| `idle` | rest (left) | curled up asleep on a cushion with floating `z Z` |
| `done` | rest (left) | sitting happily with a small flag and full progress bar |
| `working` | lawn (right) | walking (`작업 중 · 단계 미지정`, no guessed phase) with shimmering bar |
| `blocked` | lawn (right) | alert with a `! 승인 대기` bubble (`! Needs approval` / `! Approval` in EN) |
| `error` | lawn (right) | alert with red error badge and border (only on a real `status === "error"`; none reported today) |
| other | lawn (right) | sitting (`상태 모름`) |

Crowded spaces step down through `full` (80×78), `compact` (56×58), and `mini` (46×46) cat slots (moving status/name into the tooltip while keeping the approval bubble visible) and widen or wrap onto extra rows. Up to 40 agents fit at the default panel size; if the panel is too narrow/short (`< 420` px wide or too short for a full-size row), exceeds 40 agents, or cannot fit all plots, it falls back to a static clickable list (first 100 rows). Decorative wandering cats stay on the ground strip below the plots and never cover agent cats. **움직임 켬/끔** disables all transitions, loops, drifting clouds, and wanderers, and motion also pauses while the window is hidden. All art is original to this repo; see [ASSETS.md](mods/board/ASSETS.md) and [NOTES-garden.md](mods/board/NOTES-garden.md).

![Empty cat garden with no spaces: pixel sky, sun, clouds, fence, ground strip props, and an empty-state note](docs/screenshots/cat-garden-empty.png)

![Kanban view after toggling from the cat garden: Needs you, Working, Done, and Idle columns](docs/screenshots/cat-garden-kanban.png)

### Picker, search, and new session

![The Go to… picker overlay listing spaces, tabs with status, and recent Claude/Codex sessions](docs/screenshots/picker.png)
*`⌘P` picker (`board-picker`): jump to a space, tab, or recent Claude/Codex session.*

![Find in Path popup showing matches for isValidEmail on the left and file context on the right](docs/screenshots/find-in-path.png)
*`⌘⇧F` Find in Path (`board-find-in-path`): repo search with live line-context preview.*

![Go to File popup filtering auth.js and auth.test.js for query auth](docs/screenshots/goto-file.png)
*`⌘⇧O` Go to File (`board-goto-file`): fuzzy path filter opening directly in `board-preview`.*

![New session dialog offering current folder or a new git worktree](docs/screenshots/new-session.png)
*New session dialog (`board-session`): open a tab in the current folder or create a new git worktree.*

## Installing

Copy the layout, themes, and `board*` mods into your Herdr home (`~/.config/herdr-app` by default, or `$HERDR_APP_HOME`):

```sh
git clone https://github.com/nowgnas/herdr-cat-garden.git /tmp/herdr-cat-garden
cp -R /tmp/herdr-cat-garden/layouts/board.json ~/.config/herdr-app/layouts/
cp -R /tmp/herdr-cat-garden/themes/board-readable-*.json ~/.config/herdr-app/themes/
cp -R /tmp/herdr-cat-garden/mods/board*/ ~/.config/herdr-app/mods/
herdr-app do layout.switch --name board
```

Add these bindings to your own `keys.json` under `"layout:board"` (not tracked here, since `keys.json` is a shared user file):

```json
{
  "layout:board": {
    "cmd-p": "mod.open:board-picker",
    "cmd-shift-f": "mod.open:board-find-in-path",
    "cmd-shift-o": "mod.open:board-goto-file",
    "cmd-d": "board.grid-split",
    "cmd-shift-b": "layout.toggle:board-files-column",
    "cmd-1": "board.path-tab-1",
    "cmd-2": "board.path-tab-2",
    "cmd-3": "board.path-tab-3",
    "cmd-4": "board.path-tab-4",
    "cmd-5": "board.path-tab-5",
    "cmd-6": "board.path-tab-6",
    "cmd-7": "board.path-tab-7",
    "cmd-8": "board.path-tab-8",
    "cmd-9": "board.path-tab-9"
  }
}
```

## Usage

- **Cat garden**: click any cat to focus its terminal; use **고양이 정원 / 칸반** in the toolbar to switch views, and **움직임 켬/끔** on the right to turn animation on or off.
- **Kanban & filters**: search by tab/space/program/address or toggle status and branch chips; click a card to focus its terminal.
- **Keyboard shortcuts**: `⌘P` opens the space/tab/session picker (`↑`/`↓`, `Enter`, `ctrl+d` to close a tab); `⌘⇧F` opens Find in Path; `⌘⇧O` opens Go to File; `⌘D` grid-splits panes in the active tab; `⌘⇧B` toggles the Files panel; `⌘1`–`⌘9` switch matching path tabs.
- **Workspace & review**: click a row in **변경된 파일**, **Files**, or an expanded **최근 커밋** item to open `board-preview` (`전체 파일 보기` / `Diff 보기`, `Shift`+wheel to scroll wide diffs sideways). Use header **IDE로 열기**, the theme toggle (**시스템 / 다크 / 라이트**, **Auto / Dark / Light** in English), and **KO | EN**, sidebar `+` to add a space or session/worktree, right-click spaces/tabs for context actions, and Todo's `📁` button to choose a markdown folder.

## Layout and mods

| File | Role |
| --- | --- |
| `layouts/board.json` | Window layout: sidebar, header, agent area, terminal/preview split, files column |
| `themes/board-readable-dark.json` | Dark theme used by the `board` layout |
| `themes/board-readable-light.json` | Light theme used by the `board` layout |

| Mod | Role |
| --- | --- |
| `mods/board` | Cat garden, kanban grid, sidebar, header, path tabs, pane header, filter bar |
| `mods/board-changes` | Flat list of uncommitted changes in the focused repo |
| `mods/board-common` | Shared source for limits, virtual scroll, panel state, i18n, and `git status` (synced to each mod's `_common/` via `node scripts/sync-common.mjs`, not a mod itself) |
| `mods/board-files` | Lazy file tree with git status marks and browser open for `.html`/`.htm` |
| `mods/board-find-in-path` | Repo-wide text search popup with split line-context preview |
| `mods/board-goto-file` | Fuzzy file finder popup opening files in `board-preview` |
| `mods/board-ide-menu` | "IDE로 열기" popup (IntelliJ IDEA, Rider, Cursor, VS Code) |
| `mods/board-menu` | Right-click context menu for spaces, tabs, and panes |
| `mods/board-picker` | `⌘P` space, tab, and recent Claude/Codex session picker |
| `mods/board-preview` | Diff viewer and full-file / Markdown preview shared by file panels and search |
| `mods/board-session` | New-session / new-worktree choice dialog |
| `mods/board-timeline` | Recent 30 commits with expandable per-commit file lists |
| `mods/board-todo` | Today's markdown checklist and companion pet under Recent commits |
| `mods/board-usage` | Monthly Claude/Codex Skill & Forge usage and estimated dollar cost |
| `mods/board-worktree` | Git worktree creation/open/remove dialog |

Only this layout, theme, and `mods/board*` are tracked here — Herdr's own shipped layouts and mods are rewritten by Herdr on startup and excluded via `.gitignore`.

## Notes

- **Cost estimates**: `board-usage` computes dollar costs from published per-model Claude token rates and one flat approximate Codex rate — they are estimates, not actual billing.
- **External commands**: `board-usage` and `board-picker` shell out to `python3` (`usage.py`, `sessions.py`); git panels shell out to `git`; `board-find-in-path` uses `rg` (or `git ls-files` + `grep`); `board-files` uses `sh`/`powershell` for directory listing; IDE and HTML launchers call `open`/`xdg-open`/`cmd` or the IDE CLI.
- **Limits, caches, and polling**:
  - **Shared limits (`mods/board-common/limits.js`)**: `board-changes` and `board-files` marks cap at 5,000 entries (`STATUS_LIMIT`; `board-changes` shows 200 initially with `+N개 더` in steps of 1,000). `board-files` caps at 500 entries per folder (`FILES_PER_FOLDER`), 5,000 total (`FILES_TOTAL`), and 20 saved folder states (`FILES_SAVED_LIMIT`). `board-preview` caps reads at 400,000 chars (`DIFF_MAX_CHARS`, via `head -c` where `sh` is used) and 5,000 lines (`DIFF_MAX_LINES`, expandable via `+N줄 더`), using virtual scroll above 100 rows (`VIRTUAL_MIN_ROWS`) and above 40 kanban cards (`BOARD_VIRTUAL_MIN_CARDS`). `board-picker` loads the 200 most recent sessions (`PICKER_SESSION_LIMIT`) with `세션 더 보기` for 200 more.
  - **Shared `git status`**: `board-changes` and `board-files` share one `git rev-parse`/`git status --untracked-files=all` per repo (5 s `STATUS_TTL`, in-memory request deduplication, updating `board.git.status` only when the signature changes).
  - **Usage cache**: `board-usage` caches per-session aggregates (cost, skill names, used flags, hashed path/ancestor keys) in `~/.cache/herdr-agent-board/usage-v4.json` (overridable via `XDG_CACHE_HOME` or `HERDR_AGENT_BOARD_CACHE`), skipping unchanged files (same mtime and size) and resetting monthly.
  - **Visibility-aware polling**: `board-changes` (10 s), `board-files` (10 s fallback / 30 s git), `board-timeline` (60 s), `board-todo` (15 s), and `board-usage` (120 s) pause polling when collapsed or hidden and refresh immediately when reopened.
- **Development & tests**:
  - `herdr-app check mods/<name>` validates a mod.
  - `node scripts/sync-common.mjs` syncs `mods/board-common/` to every `mods/<mod>/_common/`.
  - `node scripts/build-cat-sheet.mjs` regenerates `mods/board/cats.svg` and `mods/board/garden.svg`.
  - Tests use only Node built-ins and Python's standard library: `node --test tests/*.test.mjs` and `python3 -m unittest discover -s tests`.
- **Art & credits**: All pixel art (`mods/board/cats.svg`, `mods/board/garden.svg`, `mods/board/preview.svg`) was drawn originally for this repo with no third-party assets; see [mods/board/ASSETS.md](mods/board/ASSETS.md).

### Right panel buttons and task history

The fixed rail on the far right has **변경 파일 / Files / 최근 커밋 / Todo / 작업 이력** buttons. Each button opens or closes only its own panel. Multiple panels can stay open; closing the last panel returns the width to the terminal and leaves the rail visible. Panel widths and chosen panels are remembered by Herdr.

**작업 이력** reads saved local Claude/Codex conversation logs for the selected terminal's exact working path. Expand a request to see its recorded final answer and resume its session. “최종 답변 있음” means a final response was saved, not that the work was verified successful. Recent records are bounded (20 sessions per agent, up to 200 requests per session, up to 50 displayed requests); older messages can be viewed by resuming a session. Remote history is not supported. Hidden history panels stop polling; open panels refresh every 30 seconds or via **새로고침**.

The tracked key file includes Herdr's standard macOS app, clipboard, and terminal navigation bindings alongside the board shortcuts. Cmd+Z and text selection inside a CLI prompt still depend on the terminal program's editing support.

Task history keeps recent snapshots for up to eight paths so reopening does not wait for a new process. Fresh snapshots are reused for 30 seconds; **새로고침** forces a refresh. Parsed session caches live in `~/.cache/herdr-agent-board/history-v1/` and invalidate on log identity, size, or modification time changes. Cache errors fall back to reading the source logs. The panel initially renders 12 requests, with **작업 더 보기** for the next 12.

The cat garden has an 80px Japanese street strip above the cats, with small machiya houses, shops, pagodas, office towers, apartments, Tokyo Tower, Tokyo Skytree, Kaminarimon, Osaka Castle, and Mount Fuji. Opaque pale green plots keep the cats easy to see. The default panel is 330px tall, preserving the cats’ available space. Artwork is original pixel SVG generated from `garden-sprites.js`.

The garden uses Seoul weather from Open-Meteo (weather code, temperature, sunrise and sunset). It refreshes every 30 minutes while visible and updates the sky every minute. The latest result is cached for offline use; without a cached result it uses a clear sky and approximate 06:00–18:00 daylight. Weather data: [Open-Meteo](https://open-meteo.com/), CC BY 4.0.

When an agent finishes working or needs approval, the board sends a distinct system notification using terminal-notifier on macOS or notify-send on Linux. On macOS a separate notifier app uses a cat icon once its notification permission is granted; the authorized terminal-notifier is used as a fallback. Clicking the notification opens the matching session. The message uses the terminal-reported title, falling back to the tab name. If sending fails, Herdr shows its own toast. The Herdr window must be running.
