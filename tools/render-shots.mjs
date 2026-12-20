// Renders the entry screenshots by running the shipped game (game/index.html
// + game/game.js) in jsdom with a real canvas implementation (@napi-rs/canvas),
// letting its own rAF loop draw, then capturing the canvas PNG unchanged.
// The HUD and the menu/pause/end screens are drawn on the canvas by the game
// itself, so these are unedited renders of the game's own code — the same
// pixels a desktop browser paints. Scene presets come from shots.json
// (?demo=... hooks in game.js, disclosed in the README).
// Usage: node tools/render-shots.mjs   (dev-only; needs `npm install`)
import { JSDOM, VirtualConsole } from "jsdom";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const root = new URL("..", import.meta.url);
// Strip subresource tags so nothing is fetched; game.js is injected below.
const html = readFileSync(new URL("game/index.html", root), "utf8")
  .replace(/<script[^>]*><\/script>/, "")
  .replace(/<link[^>]*>/, "");
const shots = JSON.parse(readFileSync(new URL("shots.json", root), "utf8"));
mkdirSync(new URL("screenshots", root), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function render(shot) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push(String(e.detail?.message || e.message)));
  vc.on("error", (m) => errors.push(String(m)));
  const dom = new JSDOM(html, {
    url: "http://localhost:8080/" + shot.query,
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
  });
  const js = readFileSync(new URL("game/game.js", root), "utf8");
  dom.window.eval(js);
  await sleep(2200); // ~130 frames of the game's own loop
  const canvas = dom.window.document.getElementById("game");
  const dataUrl = canvas.toDataURL("image/png");
  const png = Buffer.from(dataUrl.split(",")[1], "base64");
  const out = new URL("screenshots/" + shot.name, root);
  writeFileSync(out, png);
  const dawn = dom.window.__dawn;
  const p = dawn.plane();
  console.log(
    shot.name, png.length, "bytes",
    "state=" + dawn.state(),
    "alt=" + Math.round(p.alt), "spd=" + Math.round(p.spd),
    "score=" + dawn.score(), "rings=" + dawn.ringsDone() + "/5",
    "errors:", errors.length ? errors.join(" | ") : "none"
  );
  dom.window.close();
  if (errors.length) process.exitCode = 1;
}

for (const shot of shots) await render(shot);
console.log("all screenshots rendered");
