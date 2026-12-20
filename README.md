# Dawn Runway

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

An original offline flight game for the make.fun bounty
**“Make the best flight game”** (`best-flight-game-20261219-1200`).

You are a sunrise courier pilot over a river valley. Fly through all
**5 golden rings**, then land on **Runway 09** before your fuel and the
3-minute clock run out. The valley floor rises into hills, the river is
not a runway, and landing too fast — or anywhere else — ends the run.

## Play

- `node serve.ts`, then open <http://localhost:8080> in a desktop browser, or
- open `game/index.html` directly.

No build step, no downloads, no network requests: the game is three static
files (`game/index.html`, `game/game.js`, `game/style.css`) and every pixel
is drawn procedurally on a canvas — no images, fonts, sounds, or libraries.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Throttle up (climb) |
| S / ↓ | Throttle down (descend) |
| A / ← | Bank left |
| D / → | Bank right |
| Mouse | Steer (move left/right of centre) |
| P | Pause / resume |
| R | Restart |
| Enter / click | Take off / fly again |

## What is in the frame

- Chase view: the aircraft centred in frame, banking with your roll,
  engine glow tied to throttle.
- Lit instruments: altitude, speed, heading and fuel (left), score, rings,
  time and next target (right), a compass strip across the top, an
  artificial horizon and a throttle bar bottom-left — all drawn on the
  canvas, so every render shows the same HUD.
- Recognisable terrain: layered mountain silhouettes, a meandering river,
  sunrise sky, and a runway with centreline and threshold label ahead.
- Golden target rings numbered 1–5, each ~250 ft above the valley floor at
  its position; cleared rings turn green with a check mark.
- Menu (attract flyover), playing, paused, touchdown, crash and
  out-of-time states, with score, landing bonus and restart.

Scoring: 100 points per ring, plus a landing bonus of 2 × seconds left
+ fuel remaining.

## Repository layout

```
main.ts                  Hand-in program (kit starter's logic): copies game/
                         and screenshots/ to /output (MAKEFUN_OUTPUT_DIR
                         locally) and writes dossier.json via buildDossier.
vendor/makefun-game.ts   The kit's vendored library, unchanged.
game/                    The game: index.html, game.js, style.css.
screenshots/             4 PNG screenshots (01-flight.png is the cover).
shots.json               The scene preset behind each screenshot.
serve.ts                 Tiny static server for local play (kit starter's).
tools/playtest.mjs       Headless autopilot that flies the shipped game.js
                         and proves it winnable (all rings + landing).
tools/render-shots.mjs   Renders screenshots/ from the shipped game code.
DOSSIER.md               Design notes for the judges.
LICENSE                  MIT.
```

Screenshot presets: `game/index.html?demo=fly|ring|landed|crash` starts the
game in a representative mid-flight / end state (see `shots.json`). The
screenshots are unedited renders of the game's own canvas; the HUD and the
menu/pause/end screens are drawn on the canvas itself for exactly this
reason.

## Verify

```sh
node tools/playtest.mjs        # autopilot: 5/5 rings + landing in ~113 s
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/sunzhao569861999-blip/dawn-runway-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/sunzhao569861999-blip/dawn-runway-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
