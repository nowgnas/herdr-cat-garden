import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("./harness/loader.mjs", import.meta.url);
const { byIdPrefix, findAll } = await import("./harness/gpui.mjs");
const { default: History } = await import("../mods/board-history/main.js");
const texts = tree => findAll(tree, () => true).flatMap(n => n.kids.filter(k => typeof k === "string"));
const tick = () => new Promise(resolve => setImmediate(resolve));
function env(hidden = false, machine = null) {
  const storage = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) } });
  const panel = { id: "board-history", hidden };
  globalThis.__herdr = { spaces: [{ active: true, folder: "/repo", machine }], props: {}, shared: new Map(),
    layout: { id: "root", children: [{ id: "board-files-column", children: [panel] }] },
    exec: async () => ({ code: 0, stdout: JSON.stringify({ tasks: [] }) }), runs: [] };
  const cx = { spawn: fn => fn(cx), notify() {}, timer: { every: () => ({ cancel() {} }) } };
  return { cx, panel };
}
test("이력은 요청과 최종 답변을 펼쳐 보고 해당 세션 재개", async () => {
  const { cx } = env();
  globalThis.__herdr.exec = async () => ({ code: 0, stdout: JSON.stringify({ tasks: [
    { id: "task1", request: "fix clipboard", result: "copy and paste restored", kind: "Codex", session: "s1", updated: 10 },
  ] }) });
  const view = new History(); view.init({}, cx); await tick();
  let tree = view.render(cx);
  assert.equal(byIdPrefix(tree, "history-task-").length, 1);
  byIdPrefix(tree, "history-toggle-")[0].handlers.on_click({}, cx);
  tree = view.render(cx);
  assert.ok(texts(tree).includes("copy and paste restored"));
  byIdPrefix(tree, "history-resume-")[0].handlers.on_click({}, cx);
  assert.deepEqual(globalThis.__herdr.runs.at(-1), ["space.new", { folder: "/repo", machine: "", argv: ["codex", "resume", "s1"] }]);
});
test("숨긴 패널과 원격 경로에서는 로컬 이력을 읽지 않는다", async () => {
  for (const [hidden, machine] of [[true, null], [false, "remote"]]) {
    const { cx } = env(hidden, machine); let calls = 0;
    globalThis.__herdr.exec = async () => { calls++; return { code: 0, stdout: '{}' }; };
    const view = new History(); view.init({}, cx); view.render(cx); await tick();
    assert.equal(calls, 0);
  }
});
test("경로 변경 후 이전 비동기 결과를 버린다", async () => {
  const { cx } = env(), resolvers = [];
  globalThis.__herdr.exec = () => new Promise(resolve => resolvers.push(resolve));
  const view = new History(); view.init({}, cx);
  globalThis.__herdr.spaces[0].folder = "/other"; view.render(cx);
  resolvers[1]({ code: 0, stdout: JSON.stringify({ tasks: [{ id: "new", request: "new" }] }) }); await tick();
  resolvers[0]({ code: 0, stdout: JSON.stringify({ tasks: [{ id: "old", request: "old" }] }) }); await tick();
  assert.deepEqual(view.tasks.map(t => t.id), ["new"]);
});
test("같은 경로의 패널을 다시 열면 최근 결과를 유지하고 재조회하지 않는다", async () => {
  const { cx, panel } = env(); let calls = 0;
  globalThis.__herdr.exec = async () => { calls++; return { code: 0, stdout: JSON.stringify({ tasks: [{ id: "recent", request: "recent task" }] }) }; };
  const view = new History(); view.init({}, cx); await tick(); view.render(cx);
  panel.hidden = true; view.render(cx);
  panel.hidden = false; const tree = view.render(cx); await tick();
  assert.equal(calls, 1);
  assert.equal(byIdPrefix(tree, "history-task-").length, 1);
});
test("첫 화면은 12개만 그리고 더 보기로 늘린다", async () => {
  const { cx } = env();
  globalThis.__herdr.exec = async () => ({ code: 0, stdout: JSON.stringify({ tasks: Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, request: `task ${i}` })) }) });
  const view = new History(); view.init({}, cx); await tick();
  let tree = view.render(cx);
  assert.equal(byIdPrefix(tree, "history-task-").length, 12);
  byIdPrefix(tree, "history-more")[0].handlers.on_click({}, cx);
  assert.equal(byIdPrefix(view.render(cx), "history-task-").length, 24);
});

test("패널 인스턴스가 다시 만들어져도 저장된 최근 목록을 바로 표시", async () => {
  const { cx } = env(); let calls = 0;
  globalThis.__herdr.exec = async () => { calls++; return { code: 0, stdout: JSON.stringify({ tasks: [{ id: "saved", request: "saved task" }] }) }; };
  const first = new History(); first.init({}, cx); await tick(); first.destroy();
  const second = new History(); second.init({}, cx);
  assert.equal(byIdPrefix(second.render(cx), "history-task-").length, 1);
  assert.equal(calls, 1);
  byIdPrefix(second.render(cx), "history-refresh")[0].handlers.on_click({}, cx); await tick();
  assert.equal(calls, 2, "수동 새로고침은 캐시 유효시간을 건너뜀");
});
test("카드 클릭은 만료된 render 컨텍스트 대신 클릭 이벤트 컨텍스트로 바로 갱신", async () => {
  const { cx } = env();
  globalThis.__herdr.exec = async () => ({ code: 0, stdout: JSON.stringify({ tasks: [{ id: "instant", request: "open instantly", result: "done" }] }) });
  const view = new History(); view.init({}, cx); await tick();
  const renderCx = { ...cx, notify() { throw new Error('stale render context'); }, spawn() { throw new Error('stale render context'); } };
  const tree = view.render(renderCx);
  let notified = 0;
  const eventCx = { ...cx, notify() { notified++; } };
  byIdPrefix(tree, "history-toggle-instant")[0].handlers.on_click({}, eventCx);
  assert.equal(notified, 1);
  assert.ok(texts(view.render(cx)).includes("done"));
  byIdPrefix(tree, "history-refresh")[0].handlers.on_click({}, eventCx);
  await tick();
});

test("더 보기 클릭도 해당 이벤트 컨텍스트로 즉시 갱신", async () => {
  const { cx } = env();
  globalThis.__herdr.exec = async () => ({ code: 0, stdout: JSON.stringify({ tasks: Array.from({ length: 20 }, (_, i) => ({ id: `more${i}`, request: "task" })) }) });
  const view = new History(); view.init({}, cx); await tick();
  const tree = view.render({ ...cx, notify() { throw new Error('stale render context'); } });
  let notified = 0;
  byIdPrefix(tree, "history-more")[0].handlers.on_click({}, { ...cx, notify() { notified++; } });
  assert.equal(notified, 1);
  assert.equal(byIdPrefix(view.render(cx), "history-task-").length, 20);
});
