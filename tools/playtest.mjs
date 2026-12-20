// Headless playtest: runs the shipped game.js with stubbed DOM/canvas and an
// autopilot (throttle-only altitude control, no steering), proving the game
// is winnable: all 5 rings clearable and the runway landing achievable.
// Usage: node tools/playtest.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../game/game.js", import.meta.url), "utf8");

// --- minimal DOM/canvas stubs (rendering is a no-op; logic is the real code) ---
function gradient() { return { addColorStop() {} }; }
function ctxStub() {
  return new Proxy({}, {
    get(t, k) {
      if (k === "createLinearGradient" || k === "createRadialGradient") return gradient;
      if (k === "measureText") return () => ({ width: 10 });
      if (typeof k === "string") return (...args) => {};
      return undefined;
    },
    set() { return true; },
  });
}
function elStub(id) {
  const el = {
    id, textContent: "", style: {}, classList: { add() {}, remove() {} },
    addEventListener() {}, getContext: () => ctxStub(),
  };
  return el;
}
const elements = {};
const listeners = {};
const windowStub = {
  addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  location: { search: "" },
};
function fire(type, key) {
  (listeners[type] || []).forEach((fn) => fn({ key, preventDefault() {} }));
}
const documentStub = {
  getElementById: (id) => (elements[id] ||= elStub(id)),
};
const sandbox = {
  window: windowStub,
  document: documentStub,
  performance: { now: () => simNow },
  requestAnimationFrame: (fn) => { rafFn = fn; },
  URLSearchParams: URLSearchParams,
  location: { search: "" },
  console,
};
sandbox.window.__dawn = undefined;
let simNow = 0;
let rafFn = null;
vm.createContext(sandbox);
vm.runInContext(src, sandbox);
if (!rafFn) throw new Error("game did not register a rAF loop");

// --- autopilot: throttle controls altitude toward the next ring, then land ---
fire("keydown", "Enter"); // start game (click path not needed; Enter starts)
const dawn = sandbox.window.__dawn;
let keys = new Set();
function setKey(key, on) {
  if (on && !keys.has(key)) { keys.add(key); fire("keydown", key); }
  if (!on && keys.has(key)) { keys.delete(key); fire("keyup", key); }
}
const DT = 1 / 60;
let t = 0;
let log = [];
while (t < 220) {
  const p = dawn.plane();
  const ring = dawn.nextRing();
  let target;
  if (ring) target = ring.alt;
  else target = dawn.groundAt(dawn.runwayX()) + 60; // final approach
  const nearRunway = !ring && Math.abs(p.x - dawn.runwayX()) < 12;
  // throttle: climb if below target, descend if above; bleed speed for landing
  if (nearRunway) { setKey("ArrowUp", false); setKey("ArrowDown", p.spd > 95); }
  else if (p.alt < target - 25) { setKey("ArrowUp", true); setKey("ArrowDown", false); }
  else if (p.alt > target + 25) { setKey("ArrowUp", false); setKey("ArrowDown", true); }
  else { setKey("ArrowUp", false); setKey("ArrowDown", false); }
  simNow += DT * 1000;
  t += DT;
  const fn = rafFn; rafFn = null;
  fn(simNow);
  const st = dawn.state();
  if (st !== "playing") { log.push(`t=${t.toFixed(1)}s state=${st} score=${dawn.score()} rings=${dawn.ringsDone()}/5 x=${p.x.toFixed(1)} alt=${Math.round(p.alt)} spd=${Math.round(p.spd)}`); break; }
  if (Math.round(t * 10) % 200 === 0) log.push(`t=${t.toFixed(0)}s x=${p.x.toFixed(1)} alt=${Math.round(p.alt)} spd=${Math.round(p.spd)} thr=${p.throttle.toFixed(2)} fuel=${Math.round(p.fuel)} rings=${dawn.ringsDone()}`);
}
console.log(log.join("\n"));
const finalState = dawn.state();
console.log("FINAL:", finalState, "score:", dawn.score(), "rings:", dawn.ringsDone() + "/5");
if (finalState !== "landed") { console.error("PLAYTEST FAILED: autopilot did not land"); process.exit(1); }
if (dawn.ringsDone() !== 5) { console.error("PLAYTEST FAILED: not all rings cleared"); process.exit(1); }
console.log("PLAYTEST PASSED: all 5 rings + landing, winnable within the time limit");
