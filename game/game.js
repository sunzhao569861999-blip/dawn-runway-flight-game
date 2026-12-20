/* Dawn Runway — original offline flight game.
   All art is procedural canvas drawing; no external assets, no network. */
(function () {
  "use strict";
  var cv = document.getElementById("game");
  var ctx = cv.getContext("2d");
  var W = cv.width, H = cv.height;

  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);

  /* ---------- deterministic terrain ---------- */
  function hash(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function noise(x) {
    var i = Math.floor(x), f = x - i;
    var u = f * f * (3 - 2 * f);
    return hash(i) * (1 - u) + hash(i + 1) * u;
  }
  // Ground height (feet) at world x (miles). Valley floor ~0, hills rise to ~900.
  function groundAt(x) {
    var h = 260 * noise(x * 0.045) + 420 * noise(x * 0.013 + 40) + 180 * noise(x * 0.11 + 7);
    return Math.max(0, h - 120);
  }
  // River meanders across the valley.
  function riverX(z) { return 60 + 90 * Math.sin(z * 0.02) + 40 * Math.sin(z * 0.043 + 2); }

  /* ---------- rings & runway ---------- */
  // Ring altitudes sit ~250 ft above the valley floor at their position,
  // so threading a ring never means scraping terrain.
  var RINGS = [
    { x: 10, z: 0, alt: 490, r: 90, done: false },
    { x: 24, z: 0, alt: 420, r: 85, done: false },
    { x: 40, z: 0, alt: 570, r: 90, done: false },
    { x: 58, z: 0, alt: 650, r: 80, done: false },
    { x: 78, z: 0, alt: 640, r: 85, done: false }
  ];
  var RUNWAY = { x: 100, len: 26, width: 6 }; // world x of runway centre
  var START = { x: -5, alt: 900, spd: 150, hdg: 90 };

  var state = "menu"; // menu | playing | paused | crashed | landed | timeout
  var plane, keys, mouseX, score, ringsDone, timeLeft, bannerTimer, toastTimer;

  function reset() {
    plane = { x: START.x, alt: START.alt, spd: START.spd, hdg: START.hdg,
              pitch: 0, roll: 0, throttle: 0.62, fuel: 100 };
    keys = {};
    mouseX = null;
    score = 0; ringsDone = 0; timeLeft = 180;
    bannerTimer = 0; toastTimer = 0;
    RINGS.forEach(function (r) { r.done = false; });
  }
  reset();

  /* ---------- projection: chase camera ---------- */
  // Camera sits behind the plane; forward is +x world. Screen projection:
  // depth d = worldX - plane.x (miles ahead), lateral offset = (ring.x - plane.x) is
  // depth, and altitude difference maps to vertical screen position.
  function project(wx, alt, lateral) {
    var d = wx - plane.x;
    if (d < 0.5) d = 0.5;
    var scale = 900 / d;              // perspective
    var horizonY = H * 0.46 - plane.pitch * 260;
    var sx = W / 2 + (lateral || 0) * scale * 0.9;
    var sy = horizonY - (alt - plane.alt) * scale * 0.02 - (plane.alt * 0);
    return { x: sx, y: sy, s: scale, d: d };
  }

  /* ---------- update ---------- */
  function update(dt) {
    if (state !== "playing") return;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; return endGame("timeout"); }

    // throttle
    if (keys["ArrowUp"] || keys["w"] || keys["W"]) plane.throttle = Math.min(1, plane.throttle + dt * 0.35);
    if (keys["ArrowDown"] || keys["s"] || keys["S"]) plane.throttle = Math.max(0, plane.throttle - dt * 0.35);

    // roll / turn
    var rollTarget = 0;
    if (keys["ArrowLeft"] || keys["a"] || keys["A"]) rollTarget = -1;
    if (keys["ArrowRight"] || keys["d"] || keys["D"]) rollTarget = 1;
    if (mouseX !== null) rollTarget = Math.max(-1, Math.min(1, (mouseX - W / 2) / (W / 2) * 1.4));
    plane.roll += (rollTarget * 0.9 - plane.roll) * Math.min(1, dt * 4);
    plane.hdg += plane.roll * dt * 22;
    if (plane.hdg < 0) plane.hdg += 360;
    if (plane.hdg > 360) plane.hdg -= 360;

    // pitch: gentle auto-level + mouse vertical? keep pitch tied to throttle & roll
    var pitchTarget = (plane.throttle - 0.55) * 0.35 - Math.abs(plane.roll) * 0.05;
    plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, dt * 2);

    // speed & altitude (min 90 kt so the plane keeps flying while descending)
    var targetSpd = 90 + plane.throttle * 170;
    plane.spd += (targetSpd - plane.spd) * Math.min(1, dt * 0.5);
    plane.alt += plane.pitch * plane.spd * dt * 0.55;
    plane.alt -= (1 - plane.throttle) * 12 * dt;      // sink when slow
    if (plane.alt < 40) plane.alt = 40;

    // forward motion (heading 90 = east, our world axis)
    var hdgRad = (plane.hdg - 90) * Math.PI / 180;
    plane.x += Math.cos(hdgRad) * plane.spd * dt * 0.005;
    // lateral drift off the valley line when turning (visualised via rings offset)
    plane.lat = (plane.lat || 0) + Math.sin(hdgRad) * plane.spd * dt * 0.005;
    plane.lat *= Math.max(0, 1 - dt * 0.05);

    plane.fuel -= dt * (0.10 + plane.throttle * 0.22);
    if (plane.fuel <= 0) { plane.fuel = 0; plane.throttle = 0; }

    // rings
    RINGS.forEach(function (r, i) {
      if (r.done) return;
      var dx = plane.x - r.x;
      if (Math.abs(dx) < 1.6 && Math.abs(plane.alt - r.alt) < r.r * 0.7) {
        r.done = true; ringsDone++; score += 100;
        showBanner("RING " + (i + 1) + " CLEARED  +100");
        toast("Ring " + (i + 1) + " of 5 — " + (5 - ringsDone) + " to go");
      }
    });

    // terrain collision
    var g = groundAt(plane.x);
    if (plane.alt <= g + 25) {
      if (onRunway() && plane.spd < 95 && Math.abs(plane.alt - g) < 60) return endGame("landed");
      return endGame("crashed");
    }
    // landing check: over runway, low and slow
    if (onRunway() && plane.alt < g + 90 && plane.spd < 110) return endGame("landed");
    // flew far past runway without landing
    if (plane.x > RUNWAY.x + 40) return endGame("timeout");
  }

  function onRunway() {
    return Math.abs(plane.x - RUNWAY.x) < RUNWAY.len / 2 && Math.abs(plane.lat || 0) < 4;
  }

  function endGame(kind) {
    state = kind;
    if (kind === "landed") {
      var bonus = Math.round(timeLeft) * 2 + Math.round(plane.fuel);
      score += bonus;
      showEnd("TOUCHDOWN!", "All rings: " + ringsDone + " / 5 · landing bonus +" + bonus, true);
    } else if (kind === "crashed") {
      showEnd("CRASHED", "You hit the valley floor at " + Math.round(plane.alt) + " ft. The rings are still waiting.", false);
    } else {
      showEnd("OUT OF TIME", "Fuel or time ran out at " + ringsDone + " / 5 rings. Fly the valley again.", false);
    }
    $("hud").classList.add("hidden");
  }

  var endInfo = null; // {title, color, sub, lines} for the canvas end screen
  function showEnd(title, sub, win) {
    var stats1 = "Score " + score + " · Rings " + ringsDone + " / 5 · Distance " +
      Math.max(0, Math.round(plane.x - START.x)) + " mi · Time left " + fmtTime(timeLeft);
    var stats2 = "Best possible: 500 ring points + landing bonus. Beat it on the next run.";
    endInfo = { title: title, color: win ? "#7ee081" : "#ff8a7a", sub: sub, lines: [stats1, stats2] };
    $("end-title").textContent = title;
    $("end-title").style.color = endInfo.color;
    $("end-sub").textContent = sub;
    $("end-stats").innerHTML = "<p>" + stats1 + "</p><p>" + stats2 + "</p>";
    $("end-menu").classList.remove("hidden");
  }

  function showBanner(t) { var b = $("ring-banner"); b.textContent = t; b.classList.remove("hidden"); bannerTimer = 1.6; }
  function toast(t) { $("toast").textContent = t; toastTimer = 3; }
  function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }

  /* ---------- drawing ---------- */
  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1b2a52"); g.addColorStop(0.35, "#e8825a");
    g.addColorStop(0.5, "#f7b267"); g.addColorStop(0.62, "#cfe0ee"); g.addColorStop(1, "#8fb4d6");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // sun
    var sx = W * 0.72, sy = H * 0.30;
    var sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 120);
    sg.addColorStop(0, "rgba(255,236,180,0.95)"); sg.addColorStop(0.35, "rgba(255,200,110,0.55)");
    sg.addColorStop(1, "rgba(255,200,110,0)");
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 120, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff3c4"; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, 7); ctx.fill();
    // clouds
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (var i = 0; i < 7; i++) {
      var cx = ((i * 197 + 60) % 1300) - 40, cy = 70 + (i % 3) * 46;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 70 + (i % 3) * 22, 13 + (i % 2) * 5, 0, 0, 7);
      ctx.fill();
    }
  }

  function drawTerrain() {
    var horizonY = H * 0.46 - plane.pitch * 260;
    // far mountain silhouettes
    ctx.fillStyle = "#5a6d94";
    ctx.beginPath(); ctx.moveTo(0, horizonY);
    for (var x = 0; x <= W; x += 16) {
      var wx = plane.x + (x - W / 2) / 40;
      ctx.lineTo(x, horizonY - (groundAt(wx * 2.2) * 0.55 + 60) * 0.5);
    }
    ctx.lineTo(W, horizonY); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#46587a";
    ctx.beginPath(); ctx.moveTo(0, horizonY);
    for (x = 0; x <= W; x += 16) {
      wx = plane.x + (x - W / 2) / 26;
      ctx.lineTo(x, horizonY - (groundAt(wx * 1.6 + 300) * 0.7 + 30) * 0.5);
    }
    ctx.lineTo(W, horizonY); ctx.closePath(); ctx.fill();

    // ground: horizontal bands receding into the distance
    var riverPts = []; // smooth river polygon, built from band boundaries
    for (var band = 0; band < 26; band++) {
      var d0 = 2 + band * band * 0.55;            // distance ahead (miles)
      var d1 = 2 + (band + 1) * (band + 1) * 0.55;
      var y0 = horizonY + (H - horizonY) * (1 - 2.2 / (d0 + 2.2));
      var y1 = horizonY + (H - horizonY) * (1 - 2.2 / (d1 + 2.2));
      var wx0 = plane.x + d0;
      var shade = (0.55 + 0.45 * (band / 26)) * (0.88 + 0.24 * noise(wx0 * 0.3 + band * 0.7));
      var green = Math.floor(96 * shade + 30), red = Math.floor(70 * shade + 26);
      ctx.fillStyle = "rgb(" + red + "," + green + "," + Math.floor(52 * shade + 20) + ")";
      ctx.fillRect(0, y0, W, Math.max(1, y1 - y0 + 1));
      // river: record centre + half-width at each band boundary
      var rcx = W / 2 + (riverX(d0) - 60) * (900 / d0) * 0.02 - (plane.lat || 0) * 30;
      riverPts.push({ x: rcx, y: y0, w: Math.max(2, 260 / d0) / 2 });
      if (band === 25) riverPts.push({ x: rcx, y: y1, w: Math.max(2, 260 / d1) / 2 });
      // runway
      if (wx0 > RUNWAY.x - RUNWAY.len / 2 && wx0 < RUNWAY.x + RUNWAY.len / 2) {
        var rwx = W / 2 - (plane.lat || 0) * 30;
        ctx.fillStyle = "#3a3f4a";
        ctx.fillRect(rwx - 1300 / d0, y0, 2600 / d0, Math.max(2, y1 - y0 + 1));
        ctx.fillStyle = "#f5f5f5";
        ctx.fillRect(rwx - 4, y0, 8, Math.max(2, y1 - y0 + 1));
      }
    }
    // river as one smooth polygon (left edge down, right edge back up)
    if (riverPts.length > 2) {
      ctx.fillStyle = "rgba(90,150,210,0.85)";
      ctx.beginPath();
      ctx.moveTo(riverPts[0].x - riverPts[0].w, riverPts[0].y);
      for (var rp = 1; rp < riverPts.length; rp++) ctx.lineTo(riverPts[rp].x - riverPts[rp].w, riverPts[rp].y);
      for (rp = riverPts.length - 1; rp >= 0; rp--) ctx.lineTo(riverPts[rp].x + riverPts[rp].w, riverPts[rp].y);
      ctx.closePath(); ctx.fill();
    }
    // runway threshold marker
    var rp2 = project(RUNWAY.x, 0, 0);
    if (rp2.d > 2 && rp2.d < 220) {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = "bold " + Math.max(10, 900 / rp2.d * 0.35) + "px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("RUNWAY 09", W / 2, rp2.y - 14);
    }
  }

  function drawRings() {
    // far to near so near rings overlap far ones
    var sorted = RINGS.slice().sort(function (a, b) { return (b.x - plane.x) - (a.x - plane.x); });
    sorted.forEach(function (r) {
      var p = project(r.x, r.alt, 0);
      if (p.d < 1 || p.d > 260) return;
      var rad = Math.max(4, 900 / p.d * 0.28);
      ctx.save();
      ctx.translate(W / 2, p.y);
      ctx.strokeStyle = r.done ? "rgba(126,224,129,0.95)" : "rgba(255,209,102,0.95)";
      ctx.lineWidth = Math.max(2, rad * 0.14);
      ctx.shadowColor = r.done ? "#7ee081" : "#ffd166";
      ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, 7); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = r.done ? "#7ee081" : "#fff3c4";
      ctx.font = "bold " + Math.max(11, rad * 0.3) + "px sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(r.done ? "✓" : String(RINGS.indexOf(r) + 1), 0, 1);
      ctx.restore();
    });
  }

  function drawPlane() {
    var cx = W / 2, cy = H * 0.66;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll * 0.5);
    // shadow on ground far below
    // fuselage
    ctx.fillStyle = "#e8eef7";
    ctx.beginPath(); ctx.moveTo(0, -64); ctx.quadraticCurveTo(14, -30, 12, 20);
    ctx.quadraticCurveTo(10, 52, 0, 58); ctx.quadraticCurveTo(-10, 52, -12, 20);
    ctx.quadraticCurveTo(-14, -30, 0, -64); ctx.fill();
    ctx.fillStyle = "#d63c2f";
    ctx.fillRect(-12, -18, 24, 7);                       // cheatline
    ctx.fillStyle = "#1c2b45";
    ctx.beginPath(); ctx.ellipse(0, -44, 8, 12, 0, 0, 7); ctx.fill(); // canopy
    ctx.fillStyle = "rgba(180,220,255,0.85)";
    ctx.beginPath(); ctx.ellipse(0, -44, 5, 8, 0, 0, 7); ctx.fill();
    // wings
    ctx.fillStyle = "#c7d3e6";
    ctx.beginPath(); ctx.moveTo(-12, -6); ctx.lineTo(-118, 26); ctx.lineTo(-112, 40); ctx.lineTo(-10, 22); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(12, -6); ctx.lineTo(118, 26); ctx.lineTo(112, 40); ctx.lineTo(10, 22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#d63c2f";
    ctx.fillRect(-118, 26, 10, 12); ctx.fillRect(108, 26, 10, 12);
    // tail
    ctx.fillStyle = "#c7d3e6";
    ctx.beginPath(); ctx.moveTo(-8, 44); ctx.lineTo(-34, 66); ctx.lineTo(-26, 70); ctx.lineTo(0, 56); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(8, 44); ctx.lineTo(34, 66); ctx.lineTo(26, 70); ctx.lineTo(0, 56); ctx.closePath(); ctx.fill();
    // engine glow
    ctx.fillStyle = "rgba(255,180,80,0.9)";
    ctx.beginPath(); ctx.arc(0, 60, 4 + plane.throttle * 4, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawHUD() {
    // Keep the DOM readouts in sync (they are hidden; the canvas HUD below is
    // the single visible source of truth, so every render captures it).
    $("hud-alt").textContent = Math.round(plane.alt);
    $("hud-spd").textContent = Math.round(plane.spd);
    $("hud-hdg").textContent = String(Math.round(plane.hdg)).padStart(3, "0") + "°";
    $("hud-fuel").textContent = Math.round(plane.fuel);
    $("hud-score").textContent = score;
    $("hud-rings").textContent = ringsDone + " / 5";
    $("hud-time").textContent = fmtTime(timeLeft);
    $("throttle-fill").style.height = Math.round(plane.throttle * 100) + "%";

    ctx.save();
    ctx.textBaseline = "alphabetic";
    // --- left instrument panel ---
    panel(16, 16, 210, 118);
    hudRow(30, 40, "ALT", Math.round(plane.alt) + " ft");
    hudRow(30, 68, "SPD", Math.round(plane.spd) + " kt");
    hudRow(30, 96, "HDG", String(Math.round(plane.hdg)).padStart(3, "0") + "°");
    hudRow(30, 124, "FUEL", Math.round(plane.fuel) + "%");
    // --- right instrument panel ---
    panel(W - 226, 16, 210, 118);
    hudRow(W - 212, 40, "SCORE", String(score), true);
    hudRow(W - 212, 68, "RINGS", ringsDone + " / 5", true);
    hudRow(W - 212, 96, "TIME", fmtTime(timeLeft), true);
    hudRow(W - 212, 124, "NEXT", nextRingLabel(), true);
    // --- compass strip: ticks every 15°, numbers every 45° ---
    panel(W / 2 - 160, 16, 320, 30);
    ctx.textAlign = "center";
    for (var d = -150; d <= 150; d += 15) {
      var h = ((Math.round(plane.hdg) + d) % 360 + 360) % 360;
      var cxp = W / 2 + d * 1.0;
      ctx.strokeStyle = "#cfe3ff"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cxp, 40); ctx.lineTo(cxp, 46); ctx.stroke();
      if (h % 45 === 0) {
        ctx.fillStyle = "#cfe3ff"; ctx.font = "13px monospace";
        ctx.fillText((h % 90 === 0 ? "◆" : "") + String(h).padStart(3, "0"), cxp, 34);
      }
    }
    ctx.fillStyle = "#ffb703"; ctx.font = "13px sans-serif";
    ctx.fillText("▲", W / 2, 14);
    // --- artificial horizon (bottom-left) ---
    var hx = 91, hy = H - 91, hr = 75;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(-plane.roll * 0.6);
    ctx.fillStyle = "#3f7fd0"; ctx.fillRect(-hr, -hr, hr * 2, hr);
    ctx.fillStyle = "#8a5a2e"; ctx.fillRect(-hr, 0, hr * 2, hr);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-hr, 0); ctx.lineTo(hr, 0); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "rgba(160,200,255,0.55)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.stroke();
    ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(hx - 20, hy); ctx.lineTo(hx, hy - 5); ctx.lineTo(hx + 20, hy); ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("PITCH " + (plane.pitch * 57).toFixed(0) + "°", hx, hy + hr - 8);
    // --- throttle bar ---
    var tx = 186, ty = H - 166, th = 150, tw = 26;
    ctx.fillStyle = "rgba(8,16,32,0.6)"; ctx.fillRect(tx, ty, tw, th);
    ctx.strokeStyle = "rgba(160,200,255,0.55)"; ctx.lineWidth = 2; ctx.strokeRect(tx, ty, tw, th);
    var fillH = th * plane.throttle;
    var tg = ctx.createLinearGradient(0, ty + th, 0, ty);
    tg.addColorStop(0, "#7ee081"); tg.addColorStop(1, "#ffb703");
    ctx.fillStyle = tg; ctx.fillRect(tx + 2, ty + th - fillH, tw - 4, fillH);
    ctx.fillStyle = "#9db8dd"; ctx.font = "11px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("THR", tx + tw / 2, ty + th + 14);
    // --- ring banner / toast ---
    if (bannerTimer > 0) {
      bannerTimer -= 1 / 60;
      ctx.fillStyle = "#ffd166"; ctx.font = "bold 34px sans-serif"; ctx.textAlign = "center";
      ctx.shadowColor = "rgba(255,209,102,0.8)"; ctx.shadowBlur = 22;
      ctx.fillText($("ring-banner").textContent || "RING CLEARED +100", W / 2, H * 0.38);
      ctx.shadowBlur = 0;
      if (bannerTimer <= 0) $("ring-banner").classList.add("hidden");
    }
    if (toastTimer > 0) {
      toastTimer -= 1 / 60;
      ctx.fillStyle = "#ffe08a"; ctx.font = "20px sans-serif"; ctx.textAlign = "center";
      ctx.fillText($("toast").textContent, W / 2, H - 24);
      if (toastTimer <= 0) $("toast").textContent = "";
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = "rgba(8,16,32,0.62)";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "rgba(140,190,255,0.4)"; ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }
  function hudRow(x, y, label, value, right) {
    ctx.textAlign = right ? "right" : "left";
    ctx.fillStyle = "#9db8dd"; ctx.font = "12px monospace";
    ctx.fillText(label, x, y);
    ctx.fillStyle = "#ffe08a"; ctx.font = "bold 20px monospace";
    ctx.fillText(value, right ? x + 182 : x + 62, y);
  }
  function nextRingLabel() {
    for (var i = 0; i < RINGS.length; i++) if (!RINGS[i].done) return "RING " + (i + 1);
    return "LAND!";
  }

  // Menu / pause / end screens are drawn on the canvas itself (the DOM
  // overlays are transparent click targets), so every render of the game —
  // browser or screenshot — shows exactly the same screen.
  function drawOverlay(title, color, tag, lines, buttonLabel) {
    ctx.save();
    ctx.fillStyle = "rgba(6,12,26,0.5)"; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    var y = H * 0.5 - (150 + lines.length * 30) / 2;
    ctx.fillStyle = color; ctx.font = "bold 64px sans-serif";
    ctx.shadowColor = "rgba(255,209,102,0.5)"; ctx.shadowBlur = 24;
    ctx.fillText(title, W / 2, y); ctx.shadowBlur = 0;
    y += 56;
    ctx.fillStyle = "#cfe3ff"; ctx.font = "18px sans-serif";
    ctx.fillText(tag, W / 2, y);
    y += 44;
    ctx.fillStyle = "#eaf2ff"; ctx.font = "16px sans-serif";
    lines.forEach(function (line) { ctx.fillText(line, W / 2, y); y += 30; });
    // button pill
    y += 34;
    var bw = 280, bh = 54;
    var bg = ctx.createLinearGradient(0, y - bh / 2, 0, y + bh / 2);
    bg.addColorStop(0, "#ffe08a"); bg.addColorStop(1, "#ffb703");
    ctx.fillStyle = bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(W / 2 - bw / 2, y - bh / 2, bw, bh, bh / 2);
    else ctx.rect(W / 2 - bw / 2, y - bh / 2, bw, bh);
    ctx.fill();
    ctx.fillStyle = "#10233f"; ctx.font = "bold 20px sans-serif";
    ctx.fillText(buttonLabel, W / 2, y + 1);
    ctx.restore();
    return y;
  }

  function draw() {
    drawSky();
    if (state === "menu") {
      // gentle attract mode: slow flyover behind the title
      plane.x += 0.02; plane.alt = 900; plane.pitch = 0;
      drawTerrain(); drawRings();
      var by = drawOverlay("DAWN RUNWAY", "#ffd166",
        "A sunrise courier flight over the valley",
        ["Fly through all 5 golden rings, then land on Runway 09",
         "before your fuel runs out. Watch the terrain — the valley",
         "floor rises into hills, and the river is not a runway.",
         "",
         "W / ↑ throttle up · S / ↓ throttle down · A / ← bank left · D / → bank right",
         "Mouse steer · P pause · R restart"],
        "TAKE OFF ▶");
      ctx.fillStyle = "#8fa8c8"; ctx.font = "12px sans-serif"; ctx.textAlign = "center";
      ctx.fillText("Offline · no downloads · keyboard + mouse · original game", W / 2, by + 52);
      return;
    }
    drawTerrain(); drawRings(); drawPlane();
    if (state === "playing" || state === "paused") drawHUD();
    if (state === "paused") {
      drawOverlay("PAUSED", "#ffd166", "The valley waits. Your fuel does not.",
        ["P resume · R restart"], "RESUME ▶");
    } else if (endInfo && (state === "landed" || state === "crashed" || state === "timeout")) {
      drawOverlay(endInfo.title, endInfo.color, endInfo.sub, endInfo.lines, "FLY AGAIN ▶");
    }
  }

  /* ---------- loop ---------- */
  var last = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  /* ---------- input ---------- */
  function startGame() {
    reset();
    state = "playing";
    $("menu").classList.add("hidden");
    $("end-menu").classList.add("hidden");
    $("pause-menu").classList.add("hidden");
    $("hud").classList.remove("hidden");
    toast("Fly through the golden rings, then land on Runway 09");
  }
  $("start-btn").addEventListener("click", startGame);
  $("restart-btn").addEventListener("click", startGame);
  $("restart-btn-2").addEventListener("click", startGame);
  $("resume-btn").addEventListener("click", function () {
    state = "playing"; $("pause-menu").classList.add("hidden");
  });
  // The canvas-drawn screens are clicked through their DOM overlays.
  $("menu").addEventListener("click", function () { if (state === "menu") startGame(); });
  $("end-menu").addEventListener("click", function () {
    if (state === "landed" || state === "crashed" || state === "timeout") startGame();
  });
  $("pause-menu").addEventListener("click", function (e) {
    if (state === "paused" && e.target.id !== "restart-btn-2") {
      state = "playing"; $("pause-menu").classList.add("hidden");
    }
  });
  window.addEventListener("keydown", function (e) {
    keys[e.key] = true;
    if (e.key === "Enter" && (state === "menu" || state === "crashed" || state === "landed" || state === "timeout")) startGame();
    if (e.key === "p" || e.key === "P") {
      if (state === "playing") { state = "paused"; $("pause-menu").classList.remove("hidden"); }
      else if (state === "paused") { state = "playing"; $("pause-menu").classList.add("hidden"); }
    }
    if (e.key === "r" || e.key === "R") { if (state !== "menu") startGame(); }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].indexOf(e.key) >= 0) e.preventDefault();
  });
  window.addEventListener("keyup", function (e) { keys[e.key] = false; });
  cv.addEventListener("mousemove", function (e) {
    var r = cv.getBoundingClientRect();
    mouseX = (e.clientX - r.left) * (W / r.width);
  });
  cv.addEventListener("mouseleave", function () { mouseX = null; });

  /* ---------- demo hooks (screenshots / testing only) ---------- */
  var demo = params.get("demo");
  if (demo === "fly") { startGame(); plane.x = 34; plane.alt = 620; plane.spd = 210; plane.throttle = 0.8; RINGS[0].done = RINGS[1].done = true; ringsDone = 2; score = 200; }
  if (demo === "ring") { startGame(); plane.x = 72; plane.alt = 640; plane.spd = 200; plane.throttle = 0.75; for (var di = 0; di < 4; di++) RINGS[di].done = true; ringsDone = 4; score = 400; }
  if (demo === "landed") { startGame(); plane.x = RUNWAY.x; plane.alt = groundAt(RUNWAY.x) + 10; plane.spd = 80; for (var dj = 0; dj < 5; dj++) RINGS[dj].done = true; ringsDone = 5; score = 500; endGame("landed"); }
  if (demo === "crash") { startGame(); plane.x = 100; plane.alt = 120; endGame("crashed"); }

  // Debug/testing handle: read-only view of live state (used by tools/playtest).
  window.__dawn = {
    state: function () { return state; },
    plane: function () { return plane; },
    score: function () { return score; },
    ringsDone: function () { return ringsDone; },
    groundAt: groundAt,
    runwayX: function () { return RUNWAY.x; },
    nextRing: function () { for (var i = 0; i < RINGS.length; i++) if (!RINGS[i].done) return RINGS[i]; return null; }
  };

  requestAnimationFrame(loop);
})();
