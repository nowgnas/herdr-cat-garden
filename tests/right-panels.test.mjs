import { test } from "node:test";
import assert from "node:assert/strict";
import { panelCommands, RIGHT_PANELS } from "../mods/board/right-panels.js";
const tree = (visible = [], hidden = false) => ({ id: "root", children: [{ id: "board-files-column", hidden,
  children: RIGHT_PANELS.map(p => ({ id: p.id, hidden: !visible.includes(p.id) })) }] });
test("패널 하나를 열 때 다른 패널 상태를 바꾸지 않는다", () => {
  assert.deepEqual(panelCommands(tree(["board-files"]), "board-history"), [
    ["layout.show", { id: "board-history" }], ["layout.show", { id: "board-files-column" }],
  ]);
});
test("열린 패널만 닫고 마지막 패널이면 열도 닫는다", () => {
  assert.deepEqual(panelCommands(tree(["board-files", "board-history"]), "board-files"), [["layout.hide", { id: "board-files" }]]);
  assert.deepEqual(panelCommands(tree(["board-history"]), "board-history"), [
    ["layout.hide", { id: "board-history" }], ["layout.hide", { id: "board-files-column" }],
  ]);
});
test("전체 열이 접혀 있으면 해당 패널을 다시 연다", () => {
  assert.equal(panelCommands(tree(["board-files"], true), "board-files")[0][0], "layout.show");
  assert.deepEqual(panelCommands(tree(), "unknown"), []);
});

const { register } = await import("node:module");
register("./harness/loader.mjs", import.meta.url);
const { byIdPrefix } = await import("./harness/gpui.mjs");
const { default: Board } = await import("../mods/board/main.js");
test("레일은 다섯 버튼을 유지하며 각 버튼이 자기 패널을 연다", () => {
  globalThis.__herdr = { props: { role: "right-rail" }, layout: tree([], true), shared: new Map() };
  const view = new Board(), rendered = view.render({});
  const buttons = byIdPrefix(rendered, "rail-board-");
  assert.equal(buttons.length, 5);
  for (const panel of RIGHT_PANELS) {
    globalThis.__herdr.runs = [];
    byIdPrefix(rendered, `rail-${panel.id}`)[0].handlers.on_click();
    assert.deepEqual(globalThis.__herdr.runs[0], ["layout.show", { id: panel.id }]);
  }
});
test("Files 단축키는 전체 열 대신 Files 패널 명령을 보낸다", async () => {
  const { readFile } = await import("node:fs/promises");
  const keys = JSON.parse(await readFile(new URL("../keys.json", import.meta.url), "utf8"));
  globalThis.__herdr = { props: { role: "right-rail" }, layout: tree([], true), shared: new Map() };
  const actions = panelCommands(globalThis.__herdr.layout, `board-${keys["layout:board"]["cmd-shift-b"].split("panel-")[1]}`);
  assert.deepEqual(actions[0], ["layout.show", { id: "board-files" }]);
  assert.equal(keys.terminal["cmd-c"], "terminal.copy");
  assert.equal(keys.terminal["cmd-v"], "terminal.paste");
});
