// 집사 화면(board-cards 블록의 세 번째 보기): steward 상태(`steward status --json`)를 정원 텃밭 같은 영역과
// 고양이 카드로 그립니다. 왼쪽 큰 칸에 확인 필요·워커·(CLI | worktree)를 쌓고, 오른쪽 칸에 최근 이벤트를 둡니다.
// 영역 사이 경계를 끌어 크기를 바꾸고(shared에 저장), 영역마다 따로 스크롤합니다.
// 장면 색은 정원처럼 테마와 상관없이 밝게 둡니다.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, window, checking, exec, home, spaces, focused, panes, shared, setShared, run } from "herdr";
import { tr } from "./_common/i18n.js";
import { sprite, prop, SCENE_COLORS } from "./garden-view.js";
import { FRAME, AGENT_COATS } from "./cat-sprites.js";

export { stewardAvailable, detectSteward, DETECT_MS, SKILL_PATHS } from "./steward-detect.js";
export const REFRESH_MS = 5000, EVENTS = 10;
export const SIZES_KEY = "board.steward.sizes";
// attention·workers는 높이, side는 오른쪽 이벤트 칸 너비, cliWidth는 아래 줄 CLI 칸 너비
export const DEFAULT_SIZES = { attention: 110, workers: 220, side: 320, cliWidth: 230 };
const LIMITS = { attention: [56, 900], workers: [80, 1200], side: [200, 900], cliWidth: [140, 800] };

const C = SCENE_COLORS;
const INK = C.ink, PAPER = C.chip;
// 상태 색: 정원 막대·말풍선과 같은 계열
const TONE = {
  working: ["#2f7d4a", "#d7f0d3"], review: ["#a76a00", "#ffeab0"], blocked: ["#c62d25", "#ffd9d4"],
  muted: ["#5f6670", "#e7e3da"], ok: ["#2f7d4a", "#d7f0d3"],
};
const STATUS = {
  running: ["진행", "Running", "working", "walk"], review: ["리뷰", "Review", "review", "sit"],
  blocked: ["막힘", "Blocked", "blocked", "alert"], waiting: ["대기", "Waiting", "muted", "sleep"],
  done: ["완료", "Done", "muted", "happy"],
};
const ATTENTION = {
  state_error: ["상태 오류", "State error", "blocked", "alert"], blocked: ["막힘", "Blocked", "blocked", "alert"],
  review_gate: ["리뷰 게이트", "Review gate", "blocked", "alert"], process_gone: ["프로세스 없음", "Process gone", "blocked", "alert"],
  stale: ["유휴 초과", "Idle too long", "review", "sleep"], review: ["리뷰 대기", "Awaiting review", "review", "sit"],
};

export function shortDuration(sec) {
  const s = Math.max(0, Math.floor(sec ?? 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`;
}
export function homePath(p, h = home()) {
  if (!p) return "-";
  if (h && (p === h || p.startsWith(`${h}/`))) return `~${p.slice(h.length)}`;
  return p;
}
const clock = iso => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
// slug마다 같은 털색
export function coatRow(slug) {
  let h = 0;
  for (const ch of String(slug)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % AGENT_COATS.length;
}
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(v)));
export function loadSizes() {
  const saved = shared(SIZES_KEY) ?? {};
  const out = { ...DEFAULT_SIZES };
  for (const k of Object.keys(DEFAULT_SIZES)) if (Number.isFinite(saved[k])) out[k] = clamp(saved[k], LIMITS[k]);
  return out;
}

// 고양이 한 마리(자세: walk·sit·alert·sleep·happy)
function cat(slug, pose, size) {
  const row = coatRow(slug);
  if (pose === "walk") {
    return div().flex_none().size(size).relative()
      .child(sprite(row, FRAME.bodyR, size).absolute().left(0).top(0))
      .child(sprite(row, FRAME.legs1R, size).absolute().left(0).top(0));
  }
  return sprite(row, FRAME[pose] ?? FRAME.sit, size);
}
// 픽셀 외곽선 상자: 2px 잉크 테두리 + 아래 4px로 바닥 그림자
const pixelBox = (bg, el = v_flex()) => el.bg(bg).border(2).border_b(4).border_color(INK);
function chip(text, tone) {
  const [fg, bg] = TONE[tone] ?? TONE.muted;
  return div().flex_none().px(5).py(1).bg(bg).border(1).border_color(fg).text_size(9.5).font_semibold().text_color(fg).child(text);
}

// 현재 스페이스의 로컬 폴더: 그 저장소의 steward/ worktree를 보여 주려고 status를 거기서 실행합니다.
function localFolder() {
  const space = spaces().find(s => s.active), focus = focused();
  if (space?.machine) return null;
  const pane = panes().find(p => p.pane === focus?.pane);
  return pane?.cwd || focus?.cwd || space?.folder || null;
}

// 메모(notes/)를 보드 미리보기 패널에 엽니다(.md는 마크다운으로 렌더).
export function openNote(notesDir, name) {
  if (!notesDir || !name) return;
  setShared("board.preview", { root: notesDir, path: name, on: null, diffable: false });
  run("layout.show", { id: "board-preview" });
}
// 확인 필요 항목에 맞는 메모: 리뷰 대기면 리뷰 결과, 아니면 그 slug의 첫 메모
export function noteForAttention(d, a) {
  const notes = (d.workers ?? []).find(w => w.slug === a.slug)?.notes ?? [];
  const review = `${a.slug}-review.md`;
  if (notes.includes(review)) return review;
  return a.kind === "review" ? null : notes[0] ?? null;
}
const TONE_LINK = "#2f5fb3";
const noteChip = (id, name, onOpen) => div().id(id).flex_none().px(5).py(1).bg("#eef4ff").border(1).border_color(TONE_LINK)
  .text_size(9.5).font_semibold().text_color(TONE_LINK).cursor_pointer().hover(s => s.bg("#dbe7ff"))
  .tooltip(tr(`${name} 열기`, `Open ${name}`))
  .on_click((_e, cx) => { cx.stop_propagation(); onOpen(); })
  .child(name);

export class StewardView {
  constructor(isActive) {
    this.isActive = isActive;
    this.data = null;
    this.error = null;
    this.running = false;
    this.started = false;
    this.drag = null;
    this.sizes = null;
  }

  start(cx) {
    if (checking() || this.started) return;
    this.started = true;
    cx.timer.every(REFRESH_MS, tcx => {
      if (window()?.visible === false || !this.isActive() || this.drag) return;
      this.refresh(tcx);
    });
  }

  refresh(cx) {
    if (this.running || checking()) return;
    this.running = true;
    const cwd = localFolder();
    cx.spawn(async cx => {
      try {
        const r = await exec("steward", ["status", "--json", "--events", String(EVENTS)], { timeout: 15000, ...(cwd ? { cwd } : {}) });
        if (r.code !== 0) throw new Error(r.stderr || `exit ${r.code}`);
        this.data = JSON.parse(r.stdout);
        this.error = null;
      } catch (e) {
        this.error = tr("steward 상태를 읽지 못했습니다", "Could not read steward status") + (e?.message ? `: ${e.message}` : "");
      } finally {
        this.running = false;
        cx.notify();
      }
    });
  }

  // 경계 끌기: 누른 자리와 시작 크기를 기억하고, 창 전체의 움직임으로 크기를 바꿉니다.
  startDrag(kind, e) { this.drag = { kind, x: e.position.x, y: e.position.y, start: { ...this.sizes } }; }
  moveDrag(e, cx) {
    const d = this.drag;
    if (!d) return;
    if (e.pressed_button !== "left") { this.endDrag(); cx.notify(); return; }
    const dx = e.position.x - d.x, dy = e.position.y - d.y;
    const next = { attention: d.start.attention + dy, workers: d.start.workers + dy, side: d.start.side - dx, cliWidth: d.start.cliWidth + dx }[d.kind];
    const v = clamp(next, LIMITS[d.kind]);
    if (v !== this.sizes[d.kind]) { this.sizes = { ...this.sizes, [d.kind]: v }; cx.notify(); }
  }
  endDrag() {
    if (!this.drag) return;
    this.drag = null;
    setShared(SIZES_KEY, this.sizes);
  }
  splitter(kind, vertical) {
    const dots = Array.from({ length: 3 }, () => div().size(3).bg(INK));
    const el = vertical
      ? v_flex().w(10).h_full().cursor_col_resize().gap(3)
      : h_flex().h(10).w_full().cursor_row_resize().gap(3);
    return el.id(`steward-split-${kind}`).flex_none().items_center().justify_center().opacity(this.drag?.kind === kind ? 1 : 0.45)
      .hover(s => s.opacity(1))
      .on_mouse_down("left", e => this.startDrag(kind, e))
      .children(dots);
  }

  render(cx, toggle) {
    this.start(cx);
    this.sizes ??= loadSizes();
    if (!this.data && !this.error) this.refresh(cx);
    const d = this.data, s = this.sizes;
    return v_flex().id("steward-view").size_full().min_h(0).bg(C.grass).text_color(INK)
      .on_window_mouse_move((e, cx) => this.moveDrag(e, cx))
      .on_window_mouse_up("left", (_e, cx) => { if (this.drag) { this.endDrag(); cx.notify(); } })
      .child(this.toolbar(toggle))
      .child(v_flex().id("steward-body").flex_1().min_h(0).p(10)
        .when(Boolean(this.error), el => el.child(pixelBox(C.bubble, div()).id("steward-error").mb(8).px(10).py(6)
          .text_size(11).text_color(C.plotError).whitespace_normal().child(this.error)))
        .when(Boolean(d), el => el.child(h_flex().flex_1().min_h(0)
          // 메인: 확인 필요(비면 내용 높이만) → 워커 → CLI 쿨다운 | worktree
          .child(v_flex().flex_1().min_w(0).h_full()
            .child((d.attention ?? []).length ? this.attention(d).h(s.attention).flex_none() : this.attention(d).flex_none())
            .child((d.attention ?? []).length ? this.splitter("attention", false) : div().h(10).flex_none())
            .child(this.workers(d).h(s.workers).flex_none())
            .child(this.splitter("workers", false))
            .child(h_flex().flex_1().min_h(60)
              .child(this.clis(d).w(s.cliWidth).flex_none().h_full())
              .child(this.splitter("cliWidth", true))
              .child(this.worktrees(d).flex_1().min_w(0).h_full())))
          .child(this.splitter("side", true))
          // 오른쪽: 최근 이벤트
          .child(this.events(d).w(s.side).flex_none().h_full())))
        .when(!d && !this.error, el => el.child(h_flex().gap(8).items_center()
          .child(cat("steward", "sleep", 32))
          .child(div().text_size(11).text_color(INK).child(tr("집사가 장부를 펼치는 중…", "The steward is opening the ledger…"))))));
  }

  toolbar(toggle) {
    const t = theme(), d = this.data;
    const active = (d?.workers ?? []).filter(w => ["running", "review", "blocked"].includes(w.status)).length;
    const need = d?.attention?.length ?? 0;
    return h_flex().id("steward-toolbar").flex_none().h(30).px(14).gap(8).items_center()
      .bg(t.surface).border_b(1).border_color(t.border)
      .child(toggle)
      .child(div().text_size(10).text_color(t.muted).child(d
        ? tr(`워커 ${active}/${d.maxWorkers || "-"} · 확인 필요 ${need}`, `Workers ${active}/${d.maxWorkers || "-"} · ${need} need attention`)
        : tr("steward 상태", "steward status")))
      .child(div().flex_1().min_w(0).truncate().text_size(9).text_color(t.muted)
        .child(tr("경계를 끌어 영역 크기 조절", "Drag the edges to resize")))
      .when(Boolean(d?.generatedAt), el => el.child(div().text_size(9).text_color(t.muted)
        .child(tr(`갱신 ${clock(d.generatedAt)}`, `Updated ${clock(d.generatedAt)}`))))
      .child(div().id("steward-refresh").flex_none().px(6).py(2).rounded(4).cursor_pointer().text_size(10)
        .border(1).border_color(t.border).hover(s => s.bg(t.hover))
        .tooltip(tr("지금 새로 고침", "Refresh now"))
        .on_click((_e, cx) => this.refresh(cx))
        .child(this.running ? tr("읽는 중", "Loading") : tr("새로 고침", "Refresh")));
  }

  // 텃밭 같은 영역: 도트 아이콘 헤더 + 따로 스크롤되는 몸통
  area(id, icon, title, count, body) {
    return pixelBox(C.plot).id(`steward-section-${id}`).min_w(0).min_h(0).overflow_hidden()
      .child(h_flex().h(32).flex_none().px(8).gap(6).items_center().bg(PAPER).border_b(2).border_color(INK)
        .child(div().flex_none().h(28).w(28).flex().items_end().justify_center().overflow_hidden().child(icon))
        .child(div().text_size(11.5).font_semibold().text_color(INK).child(title))
        .when(count != null, el => el.child(div().px(5).bg(INK).text_size(9.5).font_semibold().text_color(PAPER).child(String(count)))))
      .child(v_flex().id(`steward-scroll-${id}`).flex_1().min_h(0).overflow_y_scrollbar()
        .child(v_flex().p(8).gap(6).min_w(0).children(body)));
  }

  empty(slug, text) {
    return h_flex().gap(8).items_center().px(4).child(cat(slug, "sleep", 28))
      .child(div().text_size(10.5).text_color(C.muted).whitespace_normal().child(text));
  }

  attention(d) {
    const list = d.attention ?? [];
    const cards = list.length ? list.map((a, i) => {
      const [ko, en, tone, pose] = ATTENTION[a.kind] ?? [a.kind, a.kind, "review", "sit"];
      const note = noteForAttention(d, a);
      return pixelBox(tone === "blocked" ? "#fff0ed" : C.bubble, h_flex()).id(`steward-attention-${i}`).min_w(0).gap(8).px(8).py(6).items_start()
        .when(Boolean(note), el => el.cursor_pointer().hover(s => s.bg(tone === "blocked" ? "#ffe4df" : "#ffefc9"))
          .tooltip(tr(`눌러서 ${note} 보기`, `Click to view ${note}`))
          .on_click(() => openNote(d.notesDir, note)))
        .child(cat(a.slug || "steward", pose, 32))
        .child(v_flex().flex_1().min_w(0).gap(3)
          .child(h_flex().gap(6).items_center().min_w(0)
            .child(chip(tr(ko, en), tone))
            .child(div().flex_none().text_size(11).font_semibold().child(a.slug || "-"))
            .child(div().flex_1().min_w(0).text_size(10.5).whitespace_normal().child(a.message)))
          .when(Boolean(a.next), el => el.child(div().text_size(10).text_color(C.bubbleInk).whitespace_normal().child(`→ ${a.next}`)))
          .when(Boolean(note), el => el.child(h_flex().gap(4).items_center()
            .child(noteChip(`steward-attention-note-${i}`, note, () => openNote(d.notesDir, note))))));
    }) : [this.empty("steward", tr("확인할 일이 없어요. 집사가 낮잠 중입니다.", "Nothing to check. The steward is napping."))];
    return this.area("attention", prop("mailbox", 2), tr("확인 필요", "Needs attention"), list.length, cards);
  }

  workers(d) {
    const list = d.workers ?? [];
    const cards = list.map(w => {
      const [ko, en, tone, pose0] = STATUS[w.status] ?? [w.status, w.status, "muted", "sit"];
      const pose = w.stale ? "sleep" : pose0;
      const pid = w.pid > 0 ? (w.alive ? tr(`PID ${w.pid} 실행 중`, `PID ${w.pid} running`) : tr(`PID ${w.pid} 없음`, `PID ${w.pid} gone`)) : null;
      const elapsed = shortDuration(w.elapsedSeconds) + (w.stale ? tr(` · 유휴 ${shortDuration(w.idleSeconds)}`, ` · idle ${shortDuration(w.idleSeconds)}`) : "");
      return pixelBox(PAPER, h_flex()).id(`steward-worker-${w.slug}`).w(280).flex_grow(1).min_w(220).gap(8).px(8).py(6).items_start()
        .child(cat(w.slug, pose, 36))
        .child(v_flex().flex_1().min_w(0).gap(3)
          .child(h_flex().gap(6).items_center().min_w(0)
            .child(div().flex_1().min_w(0).text_size(11.5).font_semibold().whitespace_normal().child(w.slug))
            .child(chip(tr(ko, en), tone)))
          .child(h_flex().gap(6).flex_wrap().items_center()
            .child(div().text_size(10).text_color(C.muted).child(w.model ? `${w.cli} · ${w.model}` : w.cli))
            .child(div().text_size(10).text_color(w.stale ? TONE.review[0] : C.muted).child(elapsed))
            .when(Boolean(pid), el => el.child(div().text_size(10).text_color(w.alive ? TONE.working[0] : TONE.blocked[0]).child(pid))))
          .child(div().text_size(10).text_color(INK).whitespace_normal().child(homePath(w.worktree)))
          .when((w.notes ?? []).length > 0, el => el.child(h_flex().gap(4).flex_wrap().items_center()
            .child(div().text_size(9.5).text_color(C.muted).child(tr("메모", "Notes")))
            .children(w.notes.map((n, i) => noteChip(`steward-note-${w.slug}-${i}`, n, () => openNote(d.notesDir, n)))))));
    });
    const active = list.filter(w => ["running", "review", "blocked"].includes(w.status)).length;
    const body = cards.length ? [h_flex().flex_wrap().gap(6).items_start().children(cards)]
      : [this.empty("worker", tr("워커 기록이 없습니다.", "No workers recorded."))];
    return this.area("workers", cat("steward", "sit", 26), tr(`워커 ${active}/${d.maxWorkers || "-"}`, `Workers ${active}/${d.maxWorkers || "-"}`), null, body);
  }

  clis(d) {
    const cards = (d.clis ?? []).map(c => pixelBox(PAPER, h_flex()).id(`steward-cli-${c.cli}`).gap(6).px(8).py(5).items_center().min_w(0)
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(11).font_semibold().child(c.cli))
        .child(div().text_size(9.5).text_color(C.muted).whitespace_normal().child(c.model || "-")))
      .child(c.available ? chip(tr("가능", "ok"), "ok") : chip(`${tr("쿨다운", "cooldown")} ${shortDuration(c.remainingSeconds)}`, "blocked")));
    return this.area("clis", prop("lantern", 2), tr("CLI · 쿨다운", "CLI · cooldown"), null, cards);
  }

  worktrees(d) {
    const repo = d.repo ?? {}, list = d.worktrees ?? [];
    let body;
    if (!repo.inRepo) body = [this.empty("tree", tr("현재 스페이스가 git 저장소가 아닙니다.", "The current space is not a git repository."))];
    else if (repo.error) body = [div().text_size(10.5).text_color(C.plotError).whitespace_normal().child(repo.error)];
    else body = [div().text_size(10).text_color(C.muted).whitespace_normal()
      .child(tr(`저장소 ${homePath(repo.path)} · 기본 ${repo.base || "-"}`, `Repo ${homePath(repo.path)} · base ${repo.base || "-"}`))]
      .concat(list.length ? list.map(w => pixelBox(PAPER).id(`steward-wt-${w.slug}`).min_w(0).gap(2).px(8).py(5)
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().flex_1().min_w(0).text_size(11).font_semibold().whitespace_normal().child(w.slug))
          .child(w.cleanable ? chip(tr("정리 가능", "Cleanable"), "ok") : chip(tr("유지", "Keep"), "muted")))
        .when(Boolean(w.reason), el => el.child(div().text_size(10).text_color(C.muted).whitespace_normal().child(w.reason)))
        .child(div().text_size(10).text_color(INK).whitespace_normal().child(homePath(w.path))))
        : [this.empty("tree", tr("steward/ worktree가 없습니다.", "No steward/ worktrees."))]);
    return this.area("worktrees", prop("bush", 2), "Git worktree", repo.inRepo ? list.length : null, body);
  }

  events(d) {
    const list = d.events ?? [];
    const tone = type => /failed|limited|unknown/.test(type) ? "blocked" : /completed|passed|saved|recovered/.test(type) ? "ok" : "muted";
    const cards = list.length ? list.map((e, i) => pixelBox(PAPER, h_flex()).id(`steward-event-${i}`).gap(6).px(7).py(4).items_start().min_w(0)
      .child(div().flex_none().text_size(9.5).text_color(C.muted).child(clock(e.at)))
      .child(chip(e.type, tone(e.type)))
      .child(div().flex_1().min_w(0).text_size(10).whitespace_normal().child([e.slug, e.cli, e.status, e.detail].filter(Boolean).join(" · ") || "-")))
      : [this.empty("event", tr("이벤트가 없습니다.", "No events."))];
    return this.area("events", prop("flag", 2), tr("최근 이벤트", "Recent events"), list.length, cards);
  }
}
