// 집사(steward) 보기: steward 스킬과 명령이 있을 때만 전환 버튼에 나타나고, status JSON을 영역별로 그립니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("./harness/loader.mjs", import.meta.url);
const { byIdPrefix, walk } = await import("./harness/gpui.mjs");

function makeCx() {
  const cx = { notified: 0, tasks: [], timers: [] };
  cx.notify = () => { cx.notified++; };
  cx.spawn = fn => { const p = Promise.resolve().then(() => fn(cx)); cx.tasks.push(p); return p; };
  cx.timer = { every: (ms, fn) => cx.timers.push({ ms, fn }), after() {} };
  cx.stop_propagation = () => {};
  return cx;
}
const settle = async cx => { for (let i = 0; i < 5; i++) await Promise.all(cx.tasks); };
const text = node => { const out = []; walk(node, n => { for (const k of n.kids) if (typeof k === "string") out.push(k); }); return out.join("\n"); };

const SNAPSHOT = {
  version: 1, generatedAt: "2026-12-22T01:37:00Z", maxWorkers: 3, notesDir: "/home/test/.local/state/steward/notes",
  attention: [{ kind: "review", slug: "idor-review", message: "리뷰 대기: 결과를 확인하세요", next: "리뷰 결과 idor-review-review.md 확인 → 반영되면 steward worker update idor-review --status done" }],
  workers: [
    { slug: "idor-review", status: "review", cli: "codex", model: "gpt-6.1-sol", worktree: "/home/test/ebay_work/etc-api-wt/idor-review", elapsedSeconds: 3900, idleSeconds: 60, stale: false, notes: ["idor-review-review.md", "idor-review-spec.md"] },
    { slug: "fix", status: "running", cli: "claude", worktree: "/srv/wt/fix", elapsedSeconds: 600, idleSeconds: 9000, stale: true, pid: 42, alive: true },
  ],
  clis: [{ cli: "claude", model: "claude-opus-5-5", available: true }, { cli: "codex", model: "gpt-6.1-sol", available: false, remainingSeconds: 840 }],
  repo: { path: "/home/test/steward", inRepo: true, base: "main" },
  worktrees: [{ slug: "worker-start", branch: "steward/worker-start", path: "/home/test/steward-wt/worker-start", cleanable: false, action: "skip", reason: "main에 머지되지 않음" }],
  events: [{ at: "2026-12-22T01:26:38Z", type: "review_saved", slug: "worker-start", detail: "꼭 고칠 것 3 · 개선할 것 3" }],
  errors: [],
};

function herdrState({ skill = true, steward = true, view = "steward" } = {}) {
  const calls = [];
  globalThis.__herdr = {
    props: {}, shared: new Map([["board.cards.view", view]]), spaces: [], panes: [], agents: [], calls,
    readTextFile: async p => (skill && p === "/home/test/.claude/skills/cos/SKILL.md" ? "---\nname: cos\n---" : null),
    exec: async (cmd, args, opts) => {
      calls.push([cmd, ...args, opts]);
      if (!steward) throw new Error("not installed");
      if (args[0] === "version") return { code: 0, stdout: "steward 69f56f0\n", stderr: "" };
      return { code: 0, stdout: JSON.stringify(SNAPSHOT), stderr: "" };
    },
  };
  return calls;
}

async function board(opts) {
  const calls = herdrState(opts);
  const { default: Board } = await import("../mods/board/main.js");
  const view = new Board(), cx = makeCx();
  view.init({}, cx);
  await settle(cx);
  return { view, cx, calls };
}
const toggleKeys = root => byIdPrefix(root, "board-view-").filter(n => n.props.id !== "board-view-toggle").map(n => n.props.id.slice("board-view-".length));

test("집사: 스킬과 steward가 있으면 세 번째 보기로 나타나고 영역별로 그린다", async () => {
  const { view, cx } = await board();
  view.render(cx); // 첫 render가 status를 읽기 시작
  await settle(cx);
  const root = view.render(cx);
  assert.deepEqual(toggleKeys(root), ["garden", "kanban", "steward"]);
  assert.equal(byIdPrefix(root, "steward-view").length, 1);
  for (const id of ["attention", "workers", "clis", "worktrees", "events"]) assert.equal(byIdPrefix(root, `steward-section-${id}`).length, 1, id);
  const all = text(root);
  for (const want of [
    "집사", "→ 리뷰 결과 idor-review-review.md 확인 → 반영되면 steward worker update idor-review --status done",
    "~/ebay_work/etc-api-wt/idor-review", "/srv/wt/fix", "codex · gpt-6.1-sol", "1h05m", "10m · 유휴 2h30m", "PID 42 실행 중",
    "idor-review-spec.md", "쿨다운 14m", "~/steward-wt/worker-start", "main에 머지되지 않음", "review_saved", "워커 2/3",
  ]) assert.ok(all.includes(want), `화면에 ${want}가 없음:\n${all}`);
});

test("집사: 스킬이 없으면 전환 버튼에 없고, 저장된 집사 보기는 정원으로 돌아간다", async () => {
  const { view, cx, calls } = await board({ skill: false });
  const root = view.render(cx);
  assert.deepEqual(toggleKeys(root), ["garden", "kanban"]);
  assert.equal(byIdPrefix(root, "steward-view").length, 0);
  assert.ok(!calls.some(c => c[1] === "status"), "스킬이 없으면 steward를 실행하지 않음");
});

test("집사: 스킬은 있어도 steward 명령이 없으면 숨긴다", async () => {
  const { view, cx } = await board({ steward: false, view: "kanban" });
  assert.deepEqual(toggleKeys(view.render(cx)), ["garden", "kanban"]);
});

test("집사: 버튼을 누르면 집사 보기로 바뀌고, 갱신 타이머는 집사 보기일 때만 읽는다", async () => {
  const { view, cx, calls } = await board({ view: "garden" });
  byIdPrefix(view.render(cx), "board-view-steward")[0].handlers.on_click({}, cx);
  assert.equal(globalThis.__herdr.shared.get("board.cards.view"), "steward");
  view.render(cx);
  await settle(cx);
  const reads = () => calls.filter(c => c[1] === "status").length;
  assert.equal(reads(), 1);
  const timer = cx.timers.find(t => t.ms === 5000);
  timer.fn(cx); await settle(cx);
  assert.equal(reads(), 2, "집사 보기에서는 주기적으로 읽음");
  globalThis.__herdr.shared.set("board.cards.view", "kanban");
  timer.fn(cx); await settle(cx);
  assert.equal(reads(), 2, "다른 보기에서는 읽지 않음");
});

test("집사: status가 실패하면 오류를 글자로 보여 준다", async () => {
  const { view, cx } = await board();
  globalThis.__herdr.exec = async () => ({ code: 1, stdout: "", stderr: "설정 오류" });
  view.render(cx);
  await settle(cx);
  const root = view.render(cx);
  assert.ok(text(byIdPrefix(root, "steward-error")[0]).includes("설정 오류"));
});

test("집사: 항목은 고양이가 든 카드, 영역마다 따로 스크롤", async () => {
  const { view, cx } = await board();
  view.render(cx); await settle(cx);
  const root = view.render(cx);
  for (const id of ["attention", "workers", "clis", "worktrees", "events"]) {
    const scroll = byIdPrefix(root, `steward-scroll-${id}`)[0];
    assert.ok(scroll && "overflow_y_scrollbar" in scroll.props, `${id} 영역은 스스로 스크롤`);
    assert.equal(scroll.props.min_h, 0, `${id} 영역은 줄어들 수 있어야 스크롤이 생김`);
  }
  const images = node => { let n = 0; walk(node, x => { if (x.kind === "image") n++; }); return n; };
  for (const id of ["steward-worker-idor-review", "steward-worker-fix", "steward-attention-0"]) {
    const card = byIdPrefix(root, id)[0];
    assert.ok(card && images(card) >= 1, `${id} 카드에 고양이 도트`);
    assert.equal(card.props.border, 2, `${id}는 픽셀 외곽선 카드`);
  }
  for (const id of ["attention", "clis", "worktrees", "events"]) assert.ok(images(byIdPrefix(root, `steward-section-${id}`)[0]) >= 1, `${id} 헤더 도트`);
});

test("집사: 경계를 끌면 영역 크기가 바뀌고 놓으면 저장, 한계 밖으로는 안 감", async () => {
  const { view, cx } = await board();
  view.render(cx); await settle(cx);
  let root = view.render(cx);
  const press = (kind, x, y) => byIdPrefix(root, `steward-split-${kind}`)[0].handlers.on_mouse_down({ position: { x, y } }, cx);
  const move = (x, y, held = "left") => byIdPrefix(root, "steward-view")[0].handlers.on_window_mouse_move({ position: { x, y }, pressed_button: held }, cx);
  const release = () => byIdPrefix(root, "steward-view")[0].handlers.on_window_mouse_up({}, cx);
  const heightOf = id => byIdPrefix(root, `steward-section-${id}`)[0].props.h;

  assert.equal(heightOf("attention"), 110);
  press("attention", 100, 200); move(100, 260); root = view.render(cx);
  assert.equal(heightOf("attention"), 170, "아래로 60px 끌면 60px 커짐");
  move(100, -5000); root = view.render(cx);
  assert.equal(heightOf("attention"), 56, "최소 높이에서 멈춤");
  move(100, 230); release(); root = view.render(cx);
  assert.equal(heightOf("attention"), 140);
  assert.deepEqual(globalThis.__herdr.shared.get("board.steward.sizes").attention, 140, "놓으면 저장");

  press("workers", 100, 400); move(100, 440); release(); root = view.render(cx);
  assert.equal(heightOf("workers"), 260, "워커 경계를 아래로 끌면 워커 영역이 높아짐");
  press("side", 800, 50); move(760, 50); release(); root = view.render(cx);
  assert.equal(view.steward.sizes.side, 360, "이벤트 칸 경계를 왼쪽으로 끌면 이벤트 칸이 넓어짐");
  assert.equal(byIdPrefix(root, "steward-section-events")[0].props.w, 360, "오른쪽 칸은 최근 이벤트");
  press("cliWidth", 300, 500); move(350, 500); move(420, 500, null); root = view.render(cx);
  assert.equal(byIdPrefix(root, "steward-section-clis")[0].props.w, 280, "버튼을 놓은 움직임에서는 끌기를 끝냄");
  assert.equal(view.steward.drag, null);
});

test("집사: 확인 필요가 비면 고정 높이 없이 내용만큼만, 경계도 숨긴다", async () => {
  const saved = SNAPSHOT.attention;
  SNAPSHOT.attention = [];
  try {
    const { view, cx } = await board();
    view.render(cx); await settle(cx);
    const root = view.render(cx);
    assert.equal(byIdPrefix(root, "steward-section-attention")[0].props.h, undefined);
    assert.equal(byIdPrefix(root, "steward-split-attention").length, 0);
    assert.equal(byIdPrefix(root, "steward-split-workers").length, 1);
  } finally {
    SNAPSHOT.attention = saved;
  }
});

test("집사: 리뷰 대기 카드나 메모를 누르면 그 파일을 미리보기 패널에 연다", async () => {
  const { view, cx } = await board();
  view.render(cx); await settle(cx);
  globalThis.__herdr.runs = [];
  const root = view.render(cx);
  const card = byIdPrefix(root, "steward-attention-0")[0];
  assert.ok(card.props.tooltip.includes("idor-review-review.md"));
  card.handlers.on_click({}, cx);
  assert.deepEqual(globalThis.__herdr.shared.get("board.preview"),
    { root: "/home/test/.local/state/steward/notes", path: "idor-review-review.md", on: null, diffable: false });
  assert.deepEqual(globalThis.__herdr.runs.at(-1), ["layout.show", { id: "board-preview" }]);

  byIdPrefix(root, "steward-note-idor-review-1")[0].handlers.on_click({}, cx);
  assert.equal(globalThis.__herdr.shared.get("board.preview").path, "idor-review-spec.md", "워커 카드의 메모 칩");
});

test("집사: 리뷰 결과 메모가 없는 리뷰 대기 카드는 누를 수 없다", async () => {
  const { view, cx } = await board();
  view.render(cx); await settle(cx);
  view.steward.data = { ...view.steward.data, workers: view.steward.data.workers.map(w => ({ ...w, notes: ["idor-review-spec.md"] })) };
  const card = byIdPrefix(view.render(cx), "steward-attention-0")[0];
  assert.equal(card.handlers.on_click, undefined);
  assert.equal(byIdPrefix(card, "steward-attention-note-").length, 0);
});
