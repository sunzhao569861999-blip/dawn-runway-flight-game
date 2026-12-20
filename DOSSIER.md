# Dawn Runway — judges' notes

Entry for make.fun “Make the best flight game”
(`best-flight-game-20261219-1200`). One original game, no library, no
assets: three static files under `game/` that play offline in a desktop
browser with zero network requests.

## The game

A sunrise courier flight over a river valley, chase view. Thread 5 golden
rings in order, then land slow and low on Runway 09 inside 3 minutes and
one tank of fuel. Throttle is altitude (power climbs, idle descends and
sinks), bank turns the heading, the mouse steers. Terrain is real:
`groundAt(x)` is a deterministic layered-noise heightfield, the same
function that draws the mountains, sets ring altitudes (~250 ft above the
floor at each ring, so threading one never scrapes terrain) and decides
crashes. Landing anywhere but the runway, or faster than 110 kt, crashes.

## Screenshots (all unedited renders of the shipped canvas)

- `01-flight.png` (cover) — mid-flight at 632 ft / 221 kt, about to thread
  ring 3, ring 4 ahead, full lit HUD: ALT/SPD/HDG/FUEL, SCORE/RINGS/TIME/
  NEXT, compass strip, artificial horizon, throttle bar.
- `02-ring.png` — final ring dead ahead, runway and its label below.
- `03-menu.png` — title screen over the attract-mode valley flyover.
- `04-landed.png` — touchdown screen: 5/5 rings, landing bonus, score 960.

The HUD and menu/pause/end screens are drawn on the canvas itself (DOM
overlays are transparent click targets), so a screenshot can never show a
different screen from the one a player sees. Scene presets are disclosed
in `shots.json` (`?demo=fly|ring|landed`).

## Systems

- Flight model: throttle → target speed 90–260 kt and pitch; roll banks
  and turns heading; sink when slow; fuel burn rises with throttle.
- World: valley ~105 mi, rings at 10/24/40/58/78 mi, runway at 100 mi.
- States: menu (attract), playing, paused, landed, crashed, timeout.
- Scoring: 100/ring + landing bonus (2 × seconds left + fuel left).

## Originality

Name, art, layout and code are original to this entry. All art is
procedural canvas drawing (sky gradient, sun, clouds, mountain
silhouettes, banded ground, river polygon, runway, rings, aircraft). The
only vendored file is `vendor/makefun-game.ts`, the kit's own library,
copied unchanged (sha256 verified against the kit). `main.ts` and
`serve.ts` are the kit starter's hand-in/server logic, as the rules
prescribe, with the header comment rewritten for this game.

## Testing performed

- `node tools/playtest.mjs` — a headless autopilot drives the shipped
  `game.js` with keyboard input only (throttle-managed altitude, no
  steering cheats): clears all 5 rings and lands at t≈113 s of the 180 s
  limit, score 711. The game is winnable; an earlier layout that made it
  unwinnable (world too long for the clock) was caught and fixed by this
  test.
- `MAKEFUN_OUTPUT_DIR=out node main.ts` — hand-in runs clean: `game/` and
  `screenshots/` copied, `dossier.json` written (cover = `01-flight.png`,
  4 images), no dossier refusals. Each screenshot is under the 256 KiB cap.
- Offline check: no `http(s)://`, `fetch`, XHR or WebSocket reference
  anywhere under `game/`; the only files loaded are `style.css` and
  `game.js` beside `index.html`.
- `node serve.ts` smoke test: index and `game.js` served with HTTP 200.
- Every screenshot was visually inspected frame by frame (HUD values,
  compass legibility, ring/runway visibility, no text overlap); three
  defects found this way — overlapping compass labels, a staircase river,
  toast text over the aircraft — were fixed and re-rendered.
