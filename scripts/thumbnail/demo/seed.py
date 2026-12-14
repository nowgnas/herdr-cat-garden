#!/usr/bin/env python3
"""썸네일 캡처용 데모 데이터를 임시 홈에 만든다. 실제 사용자 데이터는 읽지 않는다.

만드는 것
  - <root>/web-shop          작은 git 저장소(커밋 5개 + 커밋 안 된 변경). 변경 파일·파일 트리·최근 커밋 패널용
  - <root>/{api-server,design-system,infra,monorepo}   나머지 스페이스용 빈 폴더
  - <home>/.claude/projects, <home>/.codex/sessions    가짜 세션 기록(사용량·작업 이력 패널이 읽는 형식)
  - <app>/todo/...                                     오늘의 Todo 와 펫
  - <app>/shared.json, <app>/settings.json             언어(EN)·레이아웃·테마·미리보기 선택

사용법: seed.py --home H --app A --root R --theme dark|light
"""
import argparse, json, os, re, shutil, subprocess, sys, time
from datetime import datetime, timezone
from pathlib import Path

# 프로젝트 파일. 커밋되는 기본본(BASE)과, 그 위에 커밋하지 않고 얹는 변경본(CHANGES; None 이면 삭제)
BASE = {
    "package.json": '{\n  "name": "web-shop",\n  "version": "0.4.0",\n  "private": true,\n  "type": "module",\n  "scripts": { "test": "node --test" }\n}\n',
    ".gitignore": "node_modules/\ndist/\n",
    "README.md": "# web-shop\n\nDemo storefront used for Herdr gallery screenshots.\n\n## Scripts\n\n- `npm test` runs the unit tests.\n",
    "src/format.js": "export function formatPrice(cents) {\n  return `$${(cents / 100).toFixed(2)}`;\n}\n",
    "src/auth.js": (
        'const users = new Map([["ada@example.com", { password: "demo-password" }]]);\n\n'
        "export function isValidEmail(email) {\n  return /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email);\n}\n\n"
        "export function login(email, password) {\n  const user = users.get(email);\n"
        "  if (!user || user.password !== password) {\n    return { ok: false };\n  }\n"
        '  return { ok: true, token: "demo-token" };\n}\n'
    ),
    "src/cart.js": (
        "export function addItem(cart, item) {\n  return [...cart, item];\n}\n\n"
        "export function total(cart) {\n  return cart.reduce((sum, item) => sum + item.cents * item.qty, 0);\n}\n"
    ),
    "src/search.js": (
        "export function search(items, query) {\n  const q = query.trim().toLowerCase();\n"
        "  return items.filter(item => item.name.toLowerCase().includes(q));\n}\n"
    ),
    "test/auth.test.js": (
        'import test from "node:test";\nimport assert from "node:assert/strict";\nimport { login } from "../src/auth.js";\n\n'
        'test("login rejects a wrong password", () => {\n  assert.equal(login("ada@example.com", "nope").ok, false);\n});\n'
    ),
}
CHANGES = {
    "src/auth.js": BASE["src/auth.js"] + (
        '\nexport function requireEmail(email) {\n  if (!isValidEmail(email)) throw new Error("invalid_email");\n  return email.trim();\n}\n'
    ),
    "src/cart.js": BASE["src/cart.js"].replace(
        "export function total",
        "export function removeItem(cart, id) {\n  return cart.filter(item => item.id !== id);\n}\n\nexport function total",
    ),
    "README.md": BASE["README.md"] + "- `npm run lint` checks the code style.\n",
    "src/coupon.js": 'export function applyCoupon(cents, code) {\n  return code === "WELCOME10" ? Math.round(cents * 0.9) : cents;\n}\n',  # 새 파일(untracked)
    "src/search.js": None,  # 삭제
}
# (커밋 메시지, 며칠 전, 포함 파일). 마지막 것이 HEAD
COMMITS = [
    ("Initial storefront skeleton", 13, ["package.json", ".gitignore", "README.md"]),
    ("Add a currency formatter", 10, ["src/format.js"]),
    ("Add login helpers and a first test", 7, ["src/auth.js", "test/auth.test.js"]),
    ("Add cart helpers", 4, ["src/cart.js"]),
    ("Add product search", 1, ["src/search.js"]),
]
OTHER_SPACES = ["api-server", "design-system", "infra", "monorepo"]

# 작업 이력/사용량용 가짜 세션: (스킬, forge 사용 여부, 규모, [(요청, 결과)])
SESSIONS = [
    (["test-writer"], False, 1.0, [("Write unit tests for the cart total", "Added tests for `total` covering empty carts and mixed quantities. All 6 tests pass.")]),
    (["code-review"], True, 1.4, [("Review the login helpers for edge cases", "Found one gap: `login` accepted padded emails. Suggested `requireEmail` and added a test."),
                                  ("Apply the review suggestions", "Applied the suggestions in `src/auth.js`; the diff is ready to review.")]),
    ([], False, 0.6, [("Why is formatPrice rounding $1.005 down?", "Floating point: 100.5 cents rounds half-even in `toFixed`. Switch to integer cents end to end.")]),
    (["test-writer", "code-review"], True, 1.8, [("Add removeItem to the cart and cover it", "Added `removeItem` plus two tests; `npm test` is green.")]),
    (["refactor-helper"], False, 0.9, [("Split search into its own module", "Moved matching into `src/search.js` and updated the imports. No behavior change.")]),
    (["test-writer"], False, 1.2, [("Add a WELCOME10 coupon helper", "Added `applyCoupon` in `src/coupon.js`; rounding is covered by a test.")]),
]
# 다른 경로의 세션(계정 전체 비용만 올린다)
OTHER_CLAUDE = [("api-server", 3.2), ("monorepo", 4.5), ("design-system", 2.1)]
CODEX = [("web-shop", ["test-writer"], 1.0), ("web-shop", [], 0.8), ("api-server", ["code-review"], 2.6)]


def iso(ts):
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def month_start():
    t = time.localtime()
    return time.mktime((t.tm_year, t.tm_mon, 1, 0, 0, 0, 0, 0, -1))


def git(repo, *args, when=None):
    env = dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_NOSYSTEM="1",
               GIT_AUTHOR_NAME="Ada Example", GIT_AUTHOR_EMAIL="ada@example.com",
               GIT_COMMITTER_NAME="Ada Example", GIT_COMMITTER_EMAIL="ada@example.com")
    if when:
        env["GIT_AUTHOR_DATE"] = env["GIT_COMMITTER_DATE"] = when
    subprocess.run(["git", *args], cwd=repo, env=env, check=True, stdout=subprocess.DEVNULL)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def make_project(root):
    repo = root / "web-shop"
    git(root, "init", "-q", "-b", "main", str(repo))
    now = time.time()
    for message, days, files in COMMITS:
        for name in files:
            write(repo / name, BASE[name])
        git(repo, "add", "--", *files)
        git(repo, "commit", "-q", "-m", message, when=iso(now - days * 86400))
    for name, text in CHANGES.items():
        if text is None:
            (repo / name).unlink()
        else:
            write(repo / name, text)
    for name in OTHER_SPACES:
        write(root / name / "README.md", f"# {name}\n\nDemo folder for Herdr gallery screenshots.\n")
    return repo


def usage_line(msg_id, scale, base_ts, cwd, content, stop=None):
    # 비용 = 토큰 × 공개 단가(usage.py 와 같은 계산). scale 로 세션마다 규모를 달리한다.
    usage = {"input_tokens": int(150_000 * scale), "output_tokens": int(30_000 * scale),
             "cache_read_input_tokens": int(1_800_000 * scale), "cache_creation_input_tokens": int(250_000 * scale)}
    message = {"id": msg_id, "role": "assistant", "model": "claude-sonnet-5-5", "content": content, "usage": usage}
    if stop:
        message["stop_reason"] = stop
    return {"type": "assistant", "cwd": cwd, "timestamp": iso(base_ts), "uuid": msg_id, "message": message}


def make_claude_session(home, cwd, sid, tasks, skills, forge, scale, started):
    folder = home / ".claude" / "projects" / re.sub(r"[^a-zA-Z0-9]", "-", cwd)
    lines, ts = [], started
    for t, (request, result) in enumerate(tasks):
        ts += 60
        lines.append({"type": "user", "cwd": cwd, "timestamp": iso(ts), "uuid": f"{sid}-u{t}",
                      "message": {"role": "user", "content": request}})
        tools = []
        if t == 0:
            tools += [{"type": "tool_use", "id": f"{sid}-skill{i}", "name": "Skill", "input": {"skill": s}} for i, s in enumerate(skills)]
            if forge:
                tools.append({"type": "tool_use", "id": f"{sid}-forge", "name": "Bash", "input": {"command": "forge task start demo"}})
        if tools:
            ts += 30
            lines.append(usage_line(f"{sid}-m{t}a", scale / 2, ts, cwd, tools))
        ts += 90
        lines.append(usage_line(f"{sid}-m{t}b", scale, ts, cwd, [{"type": "text", "text": result}], stop="end_turn"))
    write(folder / f"{sid}.jsonl", "".join(json.dumps(x) + "\n" for x in lines))


def make_codex_session(home, cwd, sid, skills, scale, ts):
    folder = home / ".codex" / "sessions" / time.strftime("%Y/%m/%d", time.localtime(ts))
    lines = [{"timestamp": iso(ts), "type": "session_meta", "payload": {"cwd": cwd, "id": sid}}]
    for s in skills:
        lines.append({"timestamp": iso(ts + 20), "type": "response_item",
                      "payload": {"type": "custom_tool_call", "name": "exec", "input": f"cat ~/.codex/skills/{s}/SKILL.md"}})
    usage = {"input_tokens": int(900_000 * scale), "cached_input_tokens": int(700_000 * scale), "output_tokens": int(120_000 * scale)}
    lines.append({"timestamp": iso(ts + 60), "type": "event_msg", "payload": {"type": "token_usage_record", "usage": usage}})
    write(folder / f"rollout-{sid}.jsonl", "".join(json.dumps(x) + "\n" for x in lines))


def make_sessions(home, root):
    # 월 경계에서 지난달로 넘어가 집계에서 빠지지 않도록, 시각은 이번 달 1일 0시 이후로 맞춘다.
    floor, now = month_start() + 60, time.time()
    clamp = lambda ts: max(ts, floor)
    web = str((root / "web-shop").resolve())
    for i, (skills, forge, scale, tasks) in enumerate(SESSIONS):
        make_claude_session(home, web, f"demo-web-{i}", tasks, skills, forge, scale, clamp(now - (len(SESSIONS) - i) * 5400))
    for i, (name, scale) in enumerate(OTHER_CLAUDE):
        make_claude_session(home, str((root / name).resolve()), f"demo-other-{i}", [("Demo task", "Done.")], [], False, scale, clamp(now - 3600 * (i + 1)))
    for i, (name, skills, scale) in enumerate(CODEX):
        make_codex_session(home, str((root / name).resolve()), f"demo-codex-{i}", skills, scale, clamp(now - 1800 * (i + 1)))


def make_todo(app):
    folder = app / "todo"
    day = time.strftime("%Y/%m/%Y-%m-%d.md")
    write(folder / day, (
        "# Todo\n\n- [x] Review PR #42: cart totals\n- [x] Reply to design-system feedback\n"
        "- [ ] Add email validation to signup\n- [ ] Write tests for coupon codes\n\n## Later\n- [ ] Move search to the new index\n"
    ))
    write(folder / ".pet.json", json.dumps({"species": "volti", "total": 9}))
    return folder


def make_settings(app, root, repo, todo, theme):
    write(app / "settings.json", json.dumps({
        "appearance": theme, "telemetry": False, "updates": "off", "sounds": {"enabled": False},
    }, indent=2) + "\n")
    # 언어는 모드들이 shared("board.lang") 로 읽는다. 레이아웃·Todo 폴더·미리보기 대상도 여기서 고정한다.
    # frame.welcomed 는 첫 실행 환영 화면을 건너뛰는 표식이다.
    write(app / "shared.json", json.dumps({
        "layout": "board", "board.lang": "en", "board.todo.folder": str(todo), "frame.welcomed": "skipped",
        "board.preview": {"root": str(repo), "path": "src/auth.js", "on": None, "diffable": True},
    }))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--home", required=True)
    ap.add_argument("--app", required=True)
    ap.add_argument("--root", required=True)
    ap.add_argument("--theme", choices=["dark", "light"], default="dark")
    a = ap.parse_args()
    home, app, root = Path(a.home), Path(a.app), Path(a.root)
    if root.exists():
        shutil.rmtree(root)  # 멱등: 항상 처음부터 다시 만든다
    root.mkdir(parents=True)
    repo = make_project(root)
    make_sessions(home, root)
    todo = make_todo(app)
    make_settings(app, root, repo, todo, a.theme)
    print(repo)


if __name__ == "__main__":
    sys.exit(main())
