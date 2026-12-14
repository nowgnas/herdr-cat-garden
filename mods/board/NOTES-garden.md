# 고양이 정원 (cat garden) — runtime notes

The garden is the default view of the `board-cards` block (`role` unset);
the 고양이 정원 / 칸반 toggle switches to the old kanban (`shared("board.cards.view")`).
Pure logic: `garden.js`. Drawing: `garden-view.js`. Pixel art: `cat-sprites.js` → `cats.svg`
(cats) and `garden-sprites.js` → `garden.svg` (scene and props), both built with `pixel-sheet.js`.

## Layout: one plot per space, one cat per terminal

From top to bottom, the field (the block minus its toolbar) is:

- **Sky** (`SKY_H`): sun, three clouds that drift slowly, tiled hills, two trees, a tiled white fence, and two bushes.
- **Lawn**: the garden plots. Each Herdr space with agents (`spaces()`, in that order) is one plot with a name chip (space name + cat count).
  Agents whose space is missing from `spaces()` (remote, for example) get a plot named after `space_name` (`gardenSpaces`).
  Spaces with no agents are omitted from the plots and toolbar count. If no agents remain, the garden shows an invitation to start one.
- **Ground** (`GROUND_H`): a tiled dirt path with props (bicycle, mailbox, pond, watering can, potted plant).
  The decorative wandering cats live here.

Every `agents()` item (one terminal/pane) is one cat in its space's plot
(`groupBySpace`). Inside a plot, the left side is the **rest** side (idle and
done cats; columns fill from the left), and the right side is the **lawn** side (working,
blocked, error and unknown cats; columns fill from the right). When a status
changes between the two sides, the cat walks across its plot. Only idle cats rest in cardboard boxes.

Plot width and cat size depend only on the number of cats in the plot (`colsWorst`: the
worst rest/lawn split). A status change therefore never resizes a plot or moves the
other cats.

## Status → pose (confirmed signals only)

| status | side | pose | extra |
| --- | --- | --- | --- |
| `idle` | rest | sleep (curled, in a cardboard box) | floating "z Z" |
| `done` | rest | happy | small flag, full bar |
| `working` | lawn | walk (2 frames), paces a little | '작업 중', shimmer bar |
| `blocked` | lawn | alert | '! 승인 대기' bubble |
| `error` | lawn | alert | red 에러 chip, red plot border; only on a real `status === "error"` (none today) |
| other | lawn | sit | '상태 모름' |

Store entry: `{id, status, phase|null, progress?, space}` (`space` is the extra
field that picks the plot). Phase values are retained in the store but are not displayed.
Status labels and tooltips show only the current status, such as 작업 중 or 승인 대기.

## What the runtime offers (checked against herdr-app 0.1.18)

Mods run in Herdr's native GPUI (gpui-kit), not in a browser. There is no HTML/CSS,
`<canvas>`, web view, Node API or `setTimeout` (`AGENTS.md`, "What you can
and can't do"). Every mod redraw redraws the whole window, so per-frame
redraw timers are explicitly discouraged ("Animate natively, never with a timer").

| Need | Available | Used |
| --- | --- | --- |
| Sprites | `image(path)`: full-color SVG **and PNG** (the d.ts says SVG/PNG/JPEG; PNG was verified in a real Herdr 0.1.18 window under Xvfb). `svg(path)` is tinted, so it can't show color art. | `image("mods/board/cats.svg")` and `image("mods/board/garden.svg")`: pixel runs merged into one `<path>` per color, `shape-rendering="crispEdges"`. A frame/prop is shown by clipping the sheet in an `overflow_hidden` box with negative `left/top`. We keep SVG (not PNG) because it is generated from the pixel data and the tests check it against that data. Large flat areas (sky, lawn, ground) are plain `div` backgrounds. |
| Movement | `.transition(prop, {duration, easing})` on `left/top/width/height/opacity`; `.loop(prop, {from,to,period})`; `.spring`; `.frames()` (text only); `svg().spin()` | Agent cat: stable element id, `left/top` set to the target slot, `.transition("left"/"top", WALK_MS=700, ease-in-out)`. GPUI retargets mid-flight, so the latest status always wins. Plots use the same transition on `left/top/width/height` when a crowded plot widens. |
| Walk cycle | `.loop("opacity")` | The body stays put. The two leg frames are stacked with opposite opacity loops, so the legs alternate without a redraw. A `.loop("top")` bob is added, and a working cat paces with `.loop("left")`. |
| Pose swap (walk → arrival pose) | — | One `cx.timer.after(WALK_MS+60)` per status change, then one `cx.notify()`. Not a frame loop. |
| Sleep "z", approval bubble, unknown progress | `.loop("top"/"opacity")`, `.loop("left")` | "z Z" floats up, the `! 승인 대기` bubble pulses, and the working-without-progress bar shimmers. |
| Clouds, wandering cats | `.loop("left")` | Clouds drift. Up to 3 wandering cats walk back and forth along the free stretches of the ground strip, between the props. They never enter the lawn, so they can't cover or block agent cats, and they are not clickable. Limitation: `loop` is a symmetric ping-pong with no hook at the turnaround, so a wanderer can't flip its sprite and walks right-facing both ways. |
| Window hidden | `window()?.visible` (X11: false when unmapped; on Wayland it mostly stays true, see `herdr.d.ts`) | While motion is on, a 1 s data timer reads `visible`. When it turns false, the view redraws once without any `loop`/`transition`, and then the timer stops. `render` restarts it when the window is visible again. `null` under `herdr-app check` → treated as visible, and no timers are created under `checking()`. |

## Options and fallbacks

`움직임 켬/끔` (shared `board.garden.motion`) removes every `transition`/`loop`
and timer. Cats are never stacked or clipped. Each plot is a grid of whole cat
slots below the 20px name-chip header. A crowded plot uses smaller slots (`TIERS`):

- `full` 80×78: bubble lane, 40px sprite, name tag, status text, bar
- `compact` 56×58: bubble lane, 30px sprite, short name tag, bar
- `mini` 46×46: bubble lane, 30px sprite, bar

Name, status, space and address are always in the cat's tooltip, and the
whole slot is clickable (`run("agent.focus", { terminal: address })`). Every
tier has a bubble lane wide enough for the full '! 승인 대기' text (in English,
compact/mini use the shorter '! Approval').

`layoutPlots` first tries one row of equal-width plots at full size. If that
fails, it steps the most crowded plot down a tier at a time and widens it, giving the
leftover width to the others (empty plots keep ≥ `MIN_PLOT_W` = 104px). After that it tries 2, 3, …
rows of plots. At the default board-cards size (field ≈298px tall, 1000–1200px
wide), up to 40 agents fit, even when they are all in one space, and so does a
crowded space of ~10 next to five others.

`fallbackReason()` switches to the static list only when the garden can't hold the cats.
The list shows the first 100 rows, one clickable row per agent with its space name and
the full '! 승인 대기' chip, and uses no timers. The reasons are:

- `narrow`: width < 420 or the field is too low for one full-size row.
- `many`: more than 40 agents.
- `crowded`: no combination of tiers, widths and rows fits (for example, 30 spaces).

The list header says which reason applies.

## Japanese garden scenery

The sky includes snow-capped Mount Fuji and sakura trees. The bottom stone path carries a torii gate, stone lantern, pond, red bridge, and bamboo, with the walking cats staying in the free stretches. All art remains original generated pixel SVG; agent interactions stay the same. Sage greens and warm stone colors apply to the plot backgrounds.

The 80px sky strip above the cats contains small machiya houses, Japanese shop signs, pagodas, office towers, apartments, Tokyo Tower, Tokyo Skytree, Kaminarimon, Osaka Castle, and Fuji. Buildings are clipped to this strip. Opaque pale green plots keep the cats clear. The default panel height increases from 290px to 330px so the cat area retains its space.

The skyline follows Seoul time and Open-Meteo weather. A timed curl request fetches current weather and daily sunrise/sunset every 30 minutes; the last successful response is cached in mod localStorage. Offline or invalid responses keep the cache, with approximate 06:00–18:00 daylight as fallback when today's sun times are unavailable. Rain and snow stay within the sky strip and respect the motion toggle. Data: Open-Meteo (CC BY 4.0).
