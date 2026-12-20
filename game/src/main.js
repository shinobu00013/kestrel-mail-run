// Kestrel Mail Run — game state and loop.
// Dawn courier work over a flooded delta: thread ten golden rings,
// ride the gust lanes between them to charge the score multiplier,
// and drop mail capsules onto the glowing docks below.

import { buildCourse, isWaterAt, laneProximity, laneSegment } from "./world.js";
import { START, crosswind, dropCapsule, newPlane, stepCapsule, stepFlight } from "./flight.js";
import { drawScene } from "./render.js";
import { FlightAudio } from "./audio.js";
import { clamp } from "./util.js";

const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");
const audio = new FlightAudio();
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") || 1);
void seed; // the delta is hash-built; the seed documents the pose set

const RUN_SECONDS = 240;
const LANE_HALF_WIDTH = 56;

function freshGame() {
  return {
    phase: "title", // title | flying | paused | ended
    plane: newPlane(),
    start: { x: START.x, y: START.y, z: START.z },
    rings: buildCourse(),
    targetIndex: 0,
    capsules: [],
    capsulesLeft: 10,
    score: 0,
    multiplier: 1,
    inLane: false,
    deliveries: 0,
    docksHit: 0,
    time: 0,
    timeLeft: RUN_SECONDS,
    wind: crosswind(0, 0),
    message: "",
    messageColor: "#fff3d6",
    messageUntil: 0,
    dropPrompt: false,
    prevRingSide: null,
    stallBeepAt: 0,
    endReason: "",
  };
}

let game = freshGame();
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false };

function say(text, color = "#fff3d6", seconds = 2.4) {
  game.message = text;
  game.messageColor = color;
  game.messageUntil = game.time + seconds;
}

function bestScore() {
  try {
    return Number(localStorage.getItem("kestrel-mail-best") || 0);
  } catch {
    return 0;
  }
}

function saveBest() {
  try {
    if (game.score > bestScore()) localStorage.setItem("kestrel-mail-best", String(game.score));
  } catch {
    /* private mode: the run still counts */
  }
}

function showPanel(id) {
  for (const pid of ["titlePanel", "endPanel", "pausePanel"]) {
    document.getElementById(pid).classList.toggle("hidden", pid !== id);
  }
}

function startRun() {
  const keepPhase = game.phase;
  game = freshGame();
  game.phase = "flying";
  void keepPhase;
  showPanel(null);
  audio.ensure();
  say("RING 1 AHEAD — RIDE THE GUST LANE", "#8ef0ff", 3.2);
}

function endRun(reason) {
  game.phase = "ended";
  game.endReason = reason;
  saveBest();
  const ringsPassed = game.rings.filter((r) => r.passed).length;
  const titles = {
    complete: ["ROUTE COMPLETE", "EVERY VILLAGE HAS ITS MAIL"],
    crash: ["DOWN IN THE DELTA", "THE MAIL GETS WET TODAY"],
    time: ["THE SUN IS UP", "DAWN LIGHT SPENT"],
  };
  const [title, sub] = titles[reason] || titles.complete;
  document.getElementById("endTitle").textContent = title;
  document.getElementById("endSub").textContent = sub;
  const stars = game.score >= 2600 ? 3 : game.score >= 1500 ? 2 : game.score >= 700 ? 1 : 0;
  document.getElementById("endStars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  document.getElementById("endScore").textContent = String(game.score);
  document.getElementById("endRings").textContent = `${ringsPassed}/${game.rings.length}`;
  document.getElementById("endDrops").textContent = String(game.docksHit);
  document.getElementById("endBest").textContent = String(bestScore());
  document.getElementById("endNote").textContent =
    reason === "complete"
      ? "Ten rings threaded before the heat. The delta postmaster owes you breakfast."
      : reason === "crash"
        ? "The kestrel settles into the paddies. Shake off the mud and fly the route again."
        : "The light ran out with mail still aboard. Shorter lines through the gust lanes next dawn.";
  showPanel("endPanel");
  audio.update(0, 0, false);
}

function readInput() {
  let bankAxis = 0, pitchAxis = 0, throttleAxis = 0;
  if (keys.has("arrowleft") || keys.has("a")) bankAxis -= 1;
  if (keys.has("arrowright") || keys.has("d")) bankAxis += 1;
  if (keys.has("arrowup")) pitchAxis += 1;
  if (keys.has("arrowdown")) pitchAxis -= 1;
  if (keys.has("w")) throttleAxis += 1;
  if (keys.has("s")) throttleAxis -= 1;
  if (mouse.active && bankAxis === 0 && pitchAxis === 0) {
    bankAxis = clamp((mouse.x - 0.5) * 2.6, -1, 1);
    pitchAxis = clamp((0.5 - mouse.y) * 2.4, -1, 1);
    if (Math.abs(bankAxis) < 0.07) bankAxis = 0;
    if (Math.abs(pitchAxis) < 0.07) pitchAxis = 0;
  }
  return { bankAxis, pitchAxis, throttleAxis };
}

function resolveRing(ring, passed, quality) {
  ring.resolved = true;
  ring.passed = passed;
  ring.quality = quality;
  game.deliveries += 1;
  if (passed) {
    const centre = quality < 0.35;
    const points = Math.round((100 + (centre ? 50 : 0)) * game.multiplier);
    game.score += points;
    say(centre ? `DEAD CENTRE +${points}` : `RING ${ring.index + 1} +${points}`, centre ? "#8ef0ff" : "#ffcf5c");
    audio.ringChime(game.multiplier);
  } else {
    game.multiplier = 1;
    say(`RING ${ring.index + 1} MISSED — MULTIPLIER LOST`, "#ff9a7a");
  }
  game.targetIndex += 1;
  game.prevRingSide = null;
  if (game.targetIndex >= game.rings.length) {
    endRun("complete");
  } else if (passed) {
    // keep the toast; the marker already points at the next ring
  }
}

function update(dt) {
  game.time += dt;
  const plane = game.plane;
  game.wind = crosswind(game.deliveries, game.time);

  if (game.phase === "title" || game.phase === "ended") {
    // Gentle autopilot circle behind the panels.
    plane.heading += dt * 0.05;
    plane.bank = 0.24;
    plane.pitch = 0.02;
    plane.x += Math.sin(plane.heading) * 30 * dt;
    plane.z += Math.cos(plane.heading) * 30 * dt;
    plane.y += (110 - plane.y) * dt * 0.4;
    plane.speed = 44;
    game.inLane = false;
    return;
  }
  if (game.phase !== "flying") return;

  game.timeLeft -= dt;
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    endRun("time");
    return;
  }

  // Gust lane membership for the current leg.
  const ring = game.rings[game.targetIndex];
  let lanePush = null;
  game.inLane = false;
  if (ring) {
    const seg = laneSegment(game.rings, game.targetIndex, game.start);
    const prox = laneProximity(seg, plane.x, plane.y, plane.z);
    if (prox.dist < LANE_HALF_WIDTH && prox.t > 0.02 && prox.t < 1) {
      game.inLane = true;
      lanePush = { dirX: prox.dirX, dirY: prox.dirY, dirZ: prox.dirZ, strength: 7.5 };
      game.multiplier = Math.min(5, game.multiplier + dt * 0.85);
    }
  }
  if (!game.inLane) game.multiplier = Math.max(1, game.multiplier - dt * 0.34);

  stepFlight(plane, readInput(), game.wind, lanePush, dt);
  audio.update(plane.throttle, plane.speed, true);
  if (plane.stalled && game.time > game.stallBeepAt) {
    game.stallBeepAt = game.time + 0.85;
    audio.stallBeep();
  }
  if (plane.crashed) {
    audio.splash();
    endRun("crash");
    return;
  }

  // Ring crossing: sign change of the along-course distance, with the
  // lateral offset deciding pass or miss.
  if (ring) {
    const seg = laneSegment(game.rings, game.targetIndex, game.start);
    const along = (plane.x - ring.x) * (seg.bx - seg.ax) + (plane.z - ring.z) * (seg.bz - seg.az);
    const side = Math.sign(along);
    const dist3d = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
    if (dist3d < ring.radius * 0.92) {
      resolveRing(ring, true, dist3d / ring.radius);
    } else if (game.prevRingSide !== null && game.prevRingSide < 0 && side > 0) {
      resolveRing(ring, false, dist3d / ring.radius);
    } else {
      game.prevRingSide = side;
    }
  }

  // Dock drop prompt for the current ring's dock.
  game.dropPrompt = false;
  const dockRing = game.rings[Math.min(game.targetIndex, game.rings.length - 1)];
  if (dockRing && !dockRing.dock.hit && game.capsulesLeft > 0) {
    const d = Math.hypot(plane.x - dockRing.dock.x, plane.z - dockRing.dock.z);
    game.dropPrompt = d < 230 && plane.y < 190;
  }

  for (const cap of game.capsules) {
    const wasLanded = cap.landed;
    stepCapsule(cap, game.wind, dt);
    if (!wasLanded && cap.landed) {
      cap.splash = isWaterAt(cap.x, cap.z);
      let best = null;
      for (const r of game.rings) {
        const d = Math.hypot(cap.x - r.dock.x, cap.z - r.dock.z);
        if (!best || d < best.d) best = { ring: r, d };
      }
      if (best && best.d <= best.ring.dock.radius && !best.ring.dock.hit) {
        best.ring.dock.hit = true;
        game.docksHit += 1;
        const points = Math.round(150 * game.multiplier);
        game.score += points;
        say(`MAIL DELIVERED +${points}`, "#7fe0a0");
        audio.dropThump();
      } else if (best && best.d <= best.ring.dock.radius * 2.1) {
        const points = Math.round(60 * game.multiplier);
        game.score += points;
        say(`NEAR THE DOCK +${points}`, "#ffcf5c");
        audio.dropThump();
      } else {
        say(cap.splash ? "CAPSULE IN THE RIVER" : "CAPSULE IN THE PADDIES", "#ff9a7a");
        if (cap.splash) audio.splash();
      }
    }
  }
}

function tryDrop() {
  if (game.phase !== "flying" || game.capsulesLeft <= 0) return;
  game.capsules.push(dropCapsule(game.plane));
  game.capsulesLeft -= 1;
  say("CAPSULE AWAY", "#8ef0ff", 1.4);
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
  if (key === "enter" && game.phase === "title") startRun();
  else if (key === "r" && game.phase === "ended") startRun();
  else if (key === "p" && (game.phase === "flying" || game.phase === "paused")) {
    game.phase = game.phase === "flying" ? "paused" : "flying";
    showPanel(game.phase === "paused" ? "pausePanel" : null);
  } else if (key === "m") {
    audio.ensure();
    say(audio.toggleMute() ? "SOUND OFF" : "SOUND ON", "#b9c9d4", 1.2);
  } else if (key === " " && !event.repeat) {
    tryDrop();
  }
  keys.add(key === " " ? "space" : key);
});
window.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});
canvas.addEventListener("pointermove", (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (event.clientX - rect.left) / rect.width;
  mouse.y = (event.clientY - rect.top) / rect.height;
  mouse.active = true;
});
canvas.addEventListener("pointerleave", () => {
  mouse.active = false;
});
document.getElementById("startBtn").addEventListener("click", startRun);
document.getElementById("againBtn").addEventListener("click", startRun);

// Deterministic screenshot poses (?shot=start|play|drop|end&seed=1):
// the simulation is wound to a fixed, photogenic moment and held there,
// so the dossier screenshots are real renders of this exact code.
function poseShot(name) {
  game = freshGame();
  const ring = game.rings[2];
  if (name === "start") {
    game.phase = "title";
    game.plane.x = ring.x - 60;
    game.plane.z = ring.z - 520;
    game.plane.y = ring.y + 16;
    game.plane.heading = Math.atan2(ring.x - game.plane.x, ring.z - game.plane.z);
    game.targetIndex = 2;
    showPanel("titlePanel");
  } else if (name === "play") {
    game.phase = "flying";
    game.targetIndex = 2;
    game.rings[0].passed = game.rings[0].resolved = true;
    game.rings[1].passed = game.rings[1].resolved = true;
    game.rings[0].dock.hit = true;
    game.deliveries = 2;
    game.docksHit = 1;
    game.score = 740;
    game.multiplier = 3.4;
    game.inLane = true;
    game.timeLeft = 171;
    game.capsulesLeft = 8;
    game.plane.x = ring.x - 26;
    game.plane.z = ring.z - 330;
    game.plane.y = ring.y + 7;
    game.plane.heading = Math.atan2(ring.x - game.plane.x, ring.z - game.plane.z);
    game.plane.bank = 0.34;
    game.plane.pitch = 0.06;
    game.plane.speed = 71;
    game.plane.throttle = 0.78;
    game.wind = crosswind(2, 40);
    say("GUST LANE — MULTIPLIER CHARGING", "#8ef0ff", 99);
    showPanel(null);
  } else if (name === "drop") {
    game.phase = "flying";
    game.targetIndex = 3;
    for (let i = 0; i < 3; i++) game.rings[i].passed = game.rings[i].resolved = true;
    game.rings[0].dock.hit = game.rings[1].dock.hit = true;
    game.deliveries = 3;
    game.docksHit = 2;
    game.score = 1280;
    game.multiplier = 2.6;
    game.timeLeft = 138;
    game.capsulesLeft = 6;
    const target = game.rings[3];
    game.plane.x = target.dock.x - 90;
    game.plane.z = target.dock.z - 300;
    game.plane.y = 118;
    game.plane.heading = Math.atan2(target.x - game.plane.x, target.z - game.plane.z);
    game.plane.bank = -0.22;
    game.plane.speed = 63;
    game.plane.throttle = 0.66;
    game.wind = crosswind(3, 80);
    const cap = dropCapsule(game.plane);
    cap.x = target.dock.x - 26;
    cap.z = target.dock.z - 74;
    cap.y = 58;
    cap.chute = 1;
    cap.vy = -6.5;
    game.capsules.push(cap);
    game.dropPrompt = true;
    say("CAPSULE AWAY", "#8ef0ff", 99);
    showPanel(null);
  } else if (name === "end") {
    game.phase = "flying";
    game.targetIndex = 9;
    for (let i = 0; i < 9; i++) {
      game.rings[i].passed = game.rings[i].resolved = i !== 5;
      if (i === 5) game.rings[i].resolved = true;
    }
    game.rings[0].dock.hit = game.rings[1].dock.hit = true;
    game.rings[3].dock.hit = game.rings[6].dock.hit = true;
    game.deliveries = 9;
    game.docksHit = 4;
    game.score = 2470;
    game.multiplier = 4.2;
    game.inLane = true;
    game.timeLeft = 44;
    game.capsulesLeft = 3;
    const last = game.rings[9];
    game.plane.x = last.x + 30;
    game.plane.z = last.z - 360;
    game.plane.y = last.y + 10;
    game.plane.heading = Math.atan2(last.x - game.plane.x, last.z - game.plane.z);
    game.plane.bank = 0.18;
    game.plane.speed = 76;
    game.plane.throttle = 0.84;
    game.wind = crosswind(9, 160);
    say("LAST RING — BRING HER HOME", "#ffcf5c", 99);
    showPanel(null);
  }
  game.time = 120;
  if (game.message) game.messageUntil = game.time + 99;
}

const shot = params.get("shot");
if (shot) {
  poseShot(shot);
  drawScene(ctx, game);
} else {
  showPanel("titlePanel");
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (game.phase !== "paused") update(dt);
    drawScene(ctx, game);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
