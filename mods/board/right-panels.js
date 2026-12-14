// The rail remains visible when every panel is closed.
export const RIGHT_PANELS = [
  { id: "board-changes", ko: "변경 파일", en: "Changes", mark: "≠" },
  { id: "board-files", ko: "Files", en: "Files", mark: "▤" },
  { id: "board-timeline", ko: "최근 커밋", en: "Commits", mark: "⑂" },
  { id: "board-todo", ko: "Todo", en: "Todo", mark: "✓" },
  { id: "board-history", ko: "작업 이력", en: "History", mark: "◷" },
];
function find(root, id) {
  if (root?.id === id) return root;
  for (const child of root?.children ?? []) { const n = find(child, id); if (n) return n; }
  return null;
}
export function panelOpen(root, id) {
  const column = find(root, "board-files-column"), node = find(column, id);
  return Boolean(column && !column.hidden && node && !node.hidden);
}
export function panelCommands(root, id) {
  if (!RIGHT_PANELS.some(p => p.id === id) || !find(root, id)) return [];
  if (!panelOpen(root, id)) return [["layout.show", { id }], ["layout.show", { id: "board-files-column" }]];
  const commands = [["layout.hide", { id }]];
  if (!RIGHT_PANELS.some(p => p.id !== id && panelOpen(root, p.id))) commands.push(["layout.hide", { id: "board-files-column" }]);
  return commands;
}
