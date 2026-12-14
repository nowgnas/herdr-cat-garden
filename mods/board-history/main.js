import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, panes, focused, layout, exec, appHome, checking, theme, run, window } from "herdr";
import { panelState } from "./_common/panel.js";
import { tr } from "./_common/i18n.js";

const REFRESH_MS = 30000, PAGE_SIZE = 12, CACHE_PATHS = 8;

function location() {
  const space = spaces().find(s => s.active), focus = focused();
  const pane = panes().find(p => p.pane === focus?.pane);
  return { cwd: pane?.cwd || focus?.cwd || space?.folder || "", machine: space?.machine ?? null };
}
export default class History extends View {
  init(_props, cx) {
    this.tasks = []; this.errors = []; this.expanded = new Set(); this.generation = 0;
    this.visibleLimit = PAGE_SIZE; this.cache = new Map(); this.dates = new Map();
    try {
      const saved = JSON.parse(localStorage.getItem("board.history.snapshots.v1") ?? "[]");
      if (Array.isArray(saved)) for (const [key, value] of saved.slice(-CACHE_PATHS)) {
        if (typeof key === "string" && value && Number.isFinite(value.at) && Array.isArray(value.tasks)
          && value.tasks.length <= 50 && value.tasks.every(t => typeof t.id === "string" && typeof t.request === "string")) this.cache.set(key, value);
      }
    } catch {}
    this.refresh(cx);
    this.timer = cx.timer.every(REFRESH_MS, tcx => { if (this.active()) this.refresh(tcx); });
  }
  active() { return window()?.visible !== false && panelState(layout(), "board-history").active; }
  refresh(cx, force = false) {
    const loc = location(), key = JSON.stringify(loc);
    if (key !== this.key) {
      this.key = key; this.expanded.clear(); this.visibleLimit = PAGE_SIZE; this.dates.clear();
      const saved = this.cache.get(key);
      this.tasks = saved?.tasks ?? []; this.errors = []; this.loaded = Boolean(saved); this.more = Boolean(saved?.more); this.loadedAt = saved?.at ?? 0;
    }
    if (!this.active() || !loc.cwd || loc.machine || checking() || this.loadingKey === key) return;
    const age = Date.now() - this.loadedAt;
    if (!force && this.loaded && age >= 0 && age < REFRESH_MS) return;
    const generation = ++this.generation;
    this.loadingKey = key;
    cx.spawn(async tcx => {
      try {
        const r = await exec("python3", [`${appHome()}/mods/board-history/history.py`, "--cwd", loc.cwd]);
        if (r.code !== 0) throw new Error(r.stderr || "Could not read task history");
        const data = JSON.parse(r.stdout);
        if (generation !== this.generation || this.key !== key) return;
        this.tasks = data.tasks ?? []; this.errors = data.errors ?? []; this.more = Boolean(data.more);
        this.dates.clear();
        const saved = { tasks: this.tasks, more: this.more, at: Date.now() };
        this.cache.delete(key); this.cache.set(key, saved);
        while (this.cache.size > CACHE_PATHS) this.cache.delete(this.cache.keys().next().value);
        try { localStorage.setItem("board.history.snapshots.v1", JSON.stringify([...this.cache])); } catch {}
        const ids = new Set(this.tasks.map(t => t.id));
        for (const id of this.expanded) if (!ids.has(id)) this.expanded.delete(id);
      } catch (e) { if (this.key === key && generation === this.generation) this.errors = [String(e)]; }
      finally { if (generation === this.generation) { this.loadingKey = null; this.loaded = true; this.loadedAt = Date.now(); } tcx.notify(); }
    });
  }
  destroy() { this.timer?.cancel?.(); this.generation++; }
  render(cx) {
    const loc = location(), active = this.active();
    if (JSON.stringify(loc) !== this.key || (active && (!this.wasActive || !this.loaded))) this.refresh(cx);
    this.wasActive = active;
    const t = theme(), busy = this.loadingKey === this.key;
    const button = (id, text, click) => div().id(id).px(5).py(3).rounded(3).cursor_pointer().hover(s => s.bg(t.hover)).on_click(click).child(text);
    return v_flex().size_full().min_h(0).bg(t.canvas).text_color(t.foreground)
      .child(h_flex().flex_none().h(30).px(8).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().font_semibold().text_size(11).child(tr("작업 이력", "Task history")))
        .child(button("history-refresh", tr("새로고침", "Refresh"), (_e, eventCx) => this.refresh(eventCx, true)).text_size(9)))
      .child(div().flex_none().px(8).py(4).text_size(9).text_color(t.muted).truncate().tooltip(loc.cwd).child(loc.cwd))
      .child(v_flex().id("history-list").flex_1().min_h(0).overflow_y_scrollbar().px(8).pb(8).gap(6)
        .when(Boolean(loc.machine), el => el.child(div().text_size(10).child(tr("원격 경로의 작업 이력은 아직 지원하지 않습니다.", "History for remote paths is not available yet."))))
        .when(!loc.machine && busy && !this.tasks.length, el => el.child(div().text_size(10).child(tr("이력 불러오는 중…", "Loading history…"))))
        .when(!loc.machine && !busy && !this.tasks.length && !this.errors.length, el => el.child(div().text_size(10).child(tr("이 경로에 저장된 작업 이력이 없습니다.", "No saved task history for this path."))))
        .children(this.errors.map(error => div().text_size(9).text_color(t.blocked).whitespace_normal().child(error)))
        .children(this.tasks.slice(0, this.visibleLimit).map(task => {
          const expanded = this.expanded.has(task.id);
          if (!this.dates.has(task.id)) this.dates.set(task.id, task.updated ? new Date(task.updated * 1000).toLocaleString() : "");
          const when = this.dates.get(task.id);
          return v_flex().id(`history-task-${task.id}`).flex_none().rounded(5).border(1).border_color(t.border).overflow_hidden()
            .child(v_flex().id(`history-toggle-${task.id}`).p(7).gap(4).cursor_pointer().hover(s => s.bg(t.hover))
              .on_click((_e, eventCx) => {
                if (this.expanded.has(task.id)) this.expanded.delete(task.id); else this.expanded.add(task.id);
                eventCx.notify();
              })
              .child(div().text_size(11).truncate().tooltip(task.request).child(`${expanded ? "▾" : "▸"} ${task.request.split("\n")[0]}`))
              .child(div().text_size(9).text_color(t.muted).child(`${task.kind} · ${when}`))
              .child(div().text_size(9).text_color(task.result ? t.ansi2 : t.muted).child(task.result ? tr("최종 답변 있음", "Final response recorded") : tr("최종 답변 기록 없음", "No final response recorded"))))
            .when(expanded, el => el.child(v_flex().px(8).pb(8).gap(6)
              .child(div().text_size(10).font_semibold().child(tr("요청", "Request")))
              .child(div().text_size(10).whitespace_normal().child(task.request))
              .child(div().text_size(10).font_semibold().child(tr("에이전트 결과", "Agent response")))
              .child(div().text_size(10).whitespace_normal().child(task.result || tr("저장된 최종 답변이 없습니다.", "No saved final response.")))
              .child(button(`history-resume-${task.id}`, tr("세션 이어서 열기", "Resume session"), () => run("space.new", {
                folder: loc.cwd, machine: "", argv: task.kind === "Codex" ? ["codex", "resume", task.session] : ["claude", "--resume", task.session],
              })).text_size(10).text_color(t.accent))));
        }))
        .when(this.tasks.length > this.visibleLimit, el => el.child(button("history-more", tr("작업 더 보기", "Show more tasks"), (_e, eventCx) => {
          this.visibleLimit += PAGE_SIZE; eventCx.notify();
        }).text_size(10).text_color(t.accent)))
        .when(this.more, el => el.child(div().text_size(9).text_color(t.muted).whitespace_normal()
          .child(tr("최근 기록을 표시합니다. 이전 대화는 세션을 이어서 열어 확인하세요.", "Showing recent records. Resume a session to see earlier messages.")))));
  }
}
