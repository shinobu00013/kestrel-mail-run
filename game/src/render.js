// Chase-view renderer: dawn sky, projected delta ground, villages, the
// golden rings and their gust lanes, the kestrel herself, and a lit
// instrument cluster. Pure canvas 2D — every shape is drawn from the
// simulation state, so screenshots are honest renders of the game.

import { CELL, cellDressing, groundTone, isWaterAt, laneSegment } from "./world.js";
import { clamp, headingDegrees, formatClock } from "./util.js";
import { feet, knots } from "./flight.js";

const AMBER = "#ffd98a";
const PANEL = "rgba(8,22,34,0.72)";

export function makeCamera(plane, w, h) {
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  return {
    x: plane.x - fx * 42,
    y: plane.y + 13,
    z: plane.z - fz * 42,
    fx, fz,
    rx: fz, rz: -fx,
    cx: w / 2,
    horizon: h * 0.46 + plane.pitch * h * 0.34 + plane.climb * 1.1,
    focal: h * 1.12,
    w, h,
  };
}

// Project a world point; null when it is behind the camera.
export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const fwd = dx * cam.fx + dz * cam.fz;
  if (fwd < 6) return null;
  const rgt = dx * cam.rx + dz * cam.rz;
  const scale = cam.focal / fwd;
  return { sx: cam.cx + rgt * scale, sy: cam.horizon - dy * scale, scale, fwd };
}

function drawSky(ctx, cam, plane, time) {
  const { w, h } = cam;
  const grad = ctx.createLinearGradient(0, 0, 0, cam.horizon + 60);
  grad.addColorStop(0, "#2c5d84");
  grad.addColorStop(0.45, "#7fb2c9");
  grad.addColorStop(0.8, "#f2c98d");
  grad.addColorStop(1, "#ffd9a0");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Rising sun, fixed in the east: it slides across the sky as you turn.
  const sunBearing = Math.PI / 2 - plane.heading;
  const sunX = cam.cx + Math.sin(sunBearing) * w * 0.62;
  const sunY = cam.horizon - h * 0.16;
  if (Math.cos(sunBearing) > -0.25) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 240);
    glow.addColorStop(0, "rgba(255,236,190,0.95)");
    glow.addColorStop(0.25, "rgba(255,205,130,0.55)");
    glow.addColorStop(1, "rgba(255,205,130,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 240, sunY - 240, 480, 480);
    ctx.fillStyle = "#fff3d6";
    ctx.beginPath();
    ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cloud bands drifting with parallax against the heading.
  ctx.fillStyle = "rgba(255,244,226,0.5)";
  for (let i = 0; i < 9; i++) {
    const drift = ((i * 373 + time * (3 + i)) % (w + 420)) - 210;
    const cx = drift - Math.sin(plane.heading) * (30 + i * 14);
    const cy = 36 + i * 27 + Math.sin(i * 2.7) * 10;
    const s = 30 + (i % 4) * 15;
    ctx.beginPath();
    ctx.ellipse(cx, cy, s * 1.9, s * 0.34, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + s * 0.7, cy - s * 0.16, s * 1.1, s * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Far ridge line on the horizon.
  ctx.fillStyle = "rgba(70,104,120,0.85)";
  ctx.beginPath();
  ctx.moveTo(0, cam.horizon + 2);
  for (let x = 0; x <= w; x += 32) {
    const a = plane.heading + (x - cam.cx) / cam.focal;
    const ridge = 26 + 20 * Math.sin(a * 5.1) + 13 * Math.sin(a * 11.7 + 2);
    ctx.lineTo(x, cam.horizon - Math.max(4, ridge));
  }
  ctx.lineTo(w, cam.horizon + 2);
  ctx.closePath();
  ctx.fill();
}

function drawGround(ctx, cam, plane, time) {
  const { w, h } = cam;
  ctx.fillStyle = "#4e7f63";
  ctx.fillRect(0, cam.horizon, w, h - cam.horizon);

  const pcx = Math.floor(plane.x / CELL);
  const pcz = Math.floor(plane.z / CELL);
  const cells = [];
  const R = 12;
  for (let cz = pcz - R; cz <= pcz + R; cz++) {
    for (let cx = pcx - R; cx <= pcx + R; cx++) {
      const mx = (cx + 0.5) * CELL, mz = (cz + 0.5) * CELL;
      const fwd = (mx - cam.x) * cam.fx + (mz - cam.z) * cam.fz;
      if (fwd < -CELL || fwd > 2600) continue;
      cells.push({ cx, cz, fwd });
    }
  }
  cells.sort((a, b) => b.fwd - a.fwd);
  for (const cell of cells) {
    const x0 = cell.cx * CELL, z0 = cell.cz * CELL;
    const corners = [
      project(cam, x0, 0, z0), project(cam, x0 + CELL, 0, z0),
      project(cam, x0 + CELL, 0, z0 + CELL), project(cam, x0, 0, z0 + CELL),
    ];
    if (corners.some((c) => !c)) continue;
    ctx.fillStyle = groundTone(cell.cx, cell.cz);
    ctx.beginPath();
    ctx.moveTo(corners[0].sx, corners[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].sx, corners[i].sy);
    ctx.closePath();
    ctx.fill();
    // Sun glitter on the water patches.
    const mx = x0 + CELL / 2, mz = z0 + CELL / 2;
    if (isWaterAt(mx, mz) && cell.fwd < 1500) {
      ctx.strokeStyle = `rgba(255,230,180,${0.16 + 0.12 * Math.sin(time * 2.4 + cell.cx * 3 + cell.cz)})`;
      ctx.lineWidth = Math.max(1, corners[0].scale * 1.6);
      for (let s = 0; s < 3; s++) {
        const gy = z0 + CELL * (0.25 + s * 0.25);
        const a = project(cam, x0 + 14, 0.4, gy);
        const b = project(cam, x0 + CELL - 14, 0.4, gy);
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
        }
      }
    }
  }
  return cells;
}

function drawHouse(ctx, p, size, tone) {
  const wpx = size * p.scale;
  const hpx = size * 0.72 * p.scale;
  if (wpx < 2) return;
  ctx.fillStyle = "rgba(60,44,30,0.9)";
  ctx.fillRect(p.sx - wpx * 0.42, p.sy - hpx * 0.34, wpx * 0.09, hpx * 0.34);
  ctx.fillRect(p.sx + wpx * 0.33, p.sy - hpx * 0.34, wpx * 0.09, hpx * 0.34);
  ctx.fillStyle = tone > 0.5 ? "#e8dcc0" : "#d9c49c";
  ctx.fillRect(p.sx - wpx / 2, p.sy - hpx, wpx, hpx * 0.68);
  ctx.fillStyle = tone > 0.5 ? "#a8503c" : "#8a5a34";
  ctx.beginPath();
  ctx.moveTo(p.sx - wpx * 0.62, p.sy - hpx);
  ctx.lineTo(p.sx, p.sy - hpx * 1.5);
  ctx.lineTo(p.sx + wpx * 0.62, p.sy - hpx);
  ctx.closePath();
  ctx.fill();
  if (wpx > 14) {
    ctx.fillStyle = "#ffd98a";
    ctx.fillRect(p.sx - wpx * 0.16, p.sy - hpx * 0.82, wpx * 0.32, hpx * 0.3);
  }
}

function drawPalm(ctx, p, size, time, seed) {
  const hpx = size * p.scale;
  if (hpx < 3) return;
  const sway = Math.sin(time * 1.6 + seed * 9) * hpx * 0.04;
  ctx.strokeStyle = "#5d4630";
  ctx.lineWidth = Math.max(1, hpx * 0.07);
  ctx.beginPath();
  ctx.moveTo(p.sx, p.sy);
  ctx.quadraticCurveTo(p.sx + sway * 0.4, p.sy - hpx * 0.6, p.sx + sway, p.sy - hpx);
  ctx.stroke();
  ctx.strokeStyle = "#3e7d46";
  ctx.lineWidth = Math.max(1, hpx * 0.05);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI - 0.2;
    ctx.beginPath();
    ctx.moveTo(p.sx + sway, p.sy - hpx);
    ctx.quadraticCurveTo(
      p.sx + sway + Math.cos(a) * hpx * 0.42, p.sy - hpx - Math.sin(a) * hpx * 0.3,
      p.sx + sway + Math.cos(a) * hpx * 0.62, p.sy - hpx - Math.sin(a) * hpx * 0.12 + hpx * 0.14,
    );
    ctx.stroke();
  }
}

function drawDock(ctx, cam, ring, isTarget, time) {
  const d = ring.dock;
  const p = project(cam, d.x, 0, d.z);
  if (!p) return;
  const r = d.radius * p.scale;
  if (r < 2) return;
  ctx.save();
  ctx.translate(p.sx, p.sy);
  ctx.scale(1, 0.34);
  ctx.fillStyle = ring.dock.hit ? "rgba(120,220,150,0.5)" : isTarget ? "rgba(255,201,92,0.55)" : "rgba(210,190,150,0.4)";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ring.dock.hit ? "#7fe0a0" : "#ffd98a";
  ctx.lineWidth = Math.max(1.5, r * 0.05);
  ctx.setLineDash([r * 0.22, r * 0.14]);
  ctx.lineDashOffset = -time * r * 0.35;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // Dock hut and flag on posts.
  drawHouse(ctx, p, 13, 0.8);
  const flagH = 26 * p.scale;
  ctx.strokeStyle = "#e8ddc4";
  ctx.lineWidth = Math.max(1, p.scale * 0.8);
  ctx.beginPath();
  ctx.moveTo(p.sx + r * 0.5, p.sy);
  ctx.lineTo(p.sx + r * 0.5, p.sy - flagH);
  ctx.stroke();
  ctx.fillStyle = isTarget ? "#ffcf5c" : "#c96f4a";
  ctx.beginPath();
  ctx.moveTo(p.sx + r * 0.5, p.sy - flagH);
  ctx.lineTo(p.sx + r * 0.5 + flagH * 0.75, p.sy - flagH * 0.86 + Math.sin(time * 6) * flagH * 0.05);
  ctx.lineTo(p.sx + r * 0.5, p.sy - flagH * 0.7);
  ctx.closePath();
  ctx.fill();
}

function drawLane(ctx, cam, rings, targetIndex, start, time, inLane) {
  if (targetIndex >= rings.length) return;
  const seg = laneSegment(rings, targetIndex, start);
  const dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
  const len = Math.hypot(dx, dz) || 1;
  const px = dz / len, pz = -dx / len;
  const half = 52;
  const left = [], right = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = seg.ax + dx * t, z = seg.az + dz * t;
    const y = seg.ay + (seg.by - seg.ay) * t;
    left.push(project(cam, x + px * half, y, z + pz * half));
    right.push(project(cam, x - px * half, y, z - pz * half));
  }
  if (left.some((p) => !p) || right.some((p) => !p)) return;
  ctx.fillStyle = inLane ? "rgba(165,240,255,0.38)" : "rgba(170,225,245,0.17)";
  ctx.beginPath();
  ctx.moveTo(left[0].sx, left[0].sy);
  for (const p of left) ctx.lineTo(p.sx, p.sy);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].sx, right[i].sy);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = inLane ? "rgba(190,245,255,0.75)" : "rgba(190,235,250,0.4)";
  ctx.lineWidth = 2;
  for (const edge of [left, right]) {
    ctx.beginPath();
    ctx.moveTo(edge[0].sx, edge[0].sy);
    for (const p of edge) ctx.lineTo(p.sx, p.sy);
    ctx.stroke();
  }
  // Wind streaks racing along the lane toward the ring.
  ctx.strokeStyle = "rgba(230,250,255,0.85)";
  for (let i = 0; i < 14; i++) {
    const t = ((time * 0.55 + i / 14) % 1);
    const off = Math.sin(i * 12.9898) * half * 0.8;
    const x = seg.ax + dx * t + px * off;
    const z = seg.az + dz * t + pz * off;
    const y = seg.ay + (seg.by - seg.ay) * t + Math.cos(i * 7.3) * 9;
    const a = project(cam, x, y, z);
    const b = project(cam, x + (dx / len) * 34, y, z + (dz / len) * 34);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, a.scale * 1.7);
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.stroke();
  }
}

function drawRing(ctx, cam, ring, isTarget, time) {
  const p = project(cam, ring.x, ring.y, ring.z);
  if (!p) return;
  const r = ring.radius * p.scale;
  if (r < 3) return;
  if (isTarget) {
    // Light pillar so the target reads from far off.
    const base = project(cam, ring.x, 0, ring.z);
    if (base) {
      const grad = ctx.createLinearGradient(0, p.sy, 0, base.sy);
      grad.addColorStop(0, "rgba(255,213,110,0.4)");
      grad.addColorStop(1, "rgba(255,213,110,0.02)");
      ctx.fillStyle = grad;
      ctx.fillRect(p.sx - r * 0.1, p.sy, r * 0.2, base.sy - p.sy);
    }
  }
  const pulse = isTarget ? 1 + Math.sin(time * 4.2) * 0.045 : 1;
  ctx.save();
  ctx.translate(p.sx, p.sy);
  ctx.strokeStyle = ring.resolved
    ? ring.passed ? "rgba(127,224,160,0.85)" : "rgba(160,170,175,0.55)"
    : isTarget ? "#ffcf5c" : "rgba(255,217,138,0.65)";
  ctx.lineWidth = Math.max(2.5, r * 0.13);
  ctx.shadowColor = isTarget ? "rgba(255,190,70,0.9)" : "transparent";
  ctx.shadowBlur = isTarget ? 22 : 0;
  ctx.beginPath();
  ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255,246,220,0.9)";
  ctx.lineWidth = Math.max(1.2, r * 0.035);
  ctx.beginPath();
  ctx.arc(0, 0, r * pulse * 0.9, 0, Math.PI * 2);
  ctx.stroke();
  // Four lamps around the rim.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + time * (isTarget ? 0.9 : 0.2);
    ctx.fillStyle = ring.passed ? "#b8ffd0" : "#fff0c0";
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * pulse, Math.sin(a) * r * pulse, Math.max(2, r * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  if (isTarget && r > 26) {
    ctx.fillStyle = "rgba(255,240,200,0.95)";
    ctx.font = `700 ${Math.max(13, r * 0.34)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(String(ring.index + 1), 0, r * 0.13);
  }
  ctx.restore();
}

function drawCapsule(ctx, cam, cap, time) {
  const p = project(cam, cap.x, cap.y, cap.z);
  if (!p) return;
  const s = Math.max(3, 4.6 * p.scale);
  if (cap.chute > 0.15 && !cap.landed) {
    ctx.fillStyle = "#e2604a";
    ctx.beginPath();
    ctx.arc(p.sx, p.sy - s * 2.1, s * 1.9 * cap.chute, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(240,235,220,0.9)";
    ctx.lineWidth = 1;
    for (const side of [-1, 0, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.sx + side * s * 1.7 * cap.chute, p.sy - s * 2.1);
      ctx.lineTo(p.sx, p.sy - s * 0.4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#c98f4e";
  ctx.strokeStyle = "#7a5326";
  ctx.lineWidth = 1;
  ctx.fillRect(p.sx - s * 0.8, p.sy - s * 0.5, s * 1.6, s);
  ctx.strokeRect(p.sx - s * 0.8, p.sy - s * 0.5, s * 1.6, s);
  ctx.fillStyle = "#fff3d6";
  ctx.fillRect(p.sx - s * 0.28, p.sy - s * 0.22, s * 0.56, s * 0.44);
  void time;
}

// The kestrel, seen from behind and slightly above: cream wings with
// red tips, a lit canopy, spinning prop blur, blinking nav lights.
function drawPlane(ctx, cam, plane, time) {
  const cx = cam.cx + plane.bank * -46;
  const cy = cam.h * 0.64 - plane.pitch * 90;
  const span = 330;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.82);

  // Tailplane and fin, behind the fuselage.
  ctx.fillStyle = "#b8433a";
  ctx.beginPath();
  ctx.moveTo(-58, 26); ctx.lineTo(58, 26); ctx.lineTo(44, 40); ctx.lineTo(-44, 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#cf5246";
  ctx.beginPath();
  ctx.moveTo(-7, 34); ctx.lineTo(0, -34); ctx.lineTo(9, 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(0, -30, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Main wing.
  const wingGrad = ctx.createLinearGradient(-span / 2, 0, span / 2, 0);
  wingGrad.addColorStop(0, "#e8d9b8");
  wingGrad.addColorStop(0.5, "#f6ecd2");
  wingGrad.addColorStop(1, "#e2d0aa");
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-span / 2, 6);
  ctx.lineTo(-34, -16);
  ctx.lineTo(34, -16);
  ctx.lineTo(span / 2, 6);
  ctx.lineTo(span / 2 - 14, 22);
  ctx.lineTo(-span / 2 + 14, 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#b8433a";
  ctx.beginPath();
  ctx.moveTo(-span / 2, 6); ctx.lineTo(-span / 2 + 44, -2); ctx.lineTo(-span / 2 + 40, 19); ctx.lineTo(-span / 2 + 14, 22);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(span / 2, 6); ctx.lineTo(span / 2 - 44, -2); ctx.lineTo(span / 2 - 40, 19); ctx.lineTo(span / 2 - 14, 22);
  ctx.closePath(); ctx.fill();
  // Roundels.
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#2e6f8e";
    ctx.beginPath();
    ctx.ellipse(side * 104, 6, 17, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.ellipse(side * 104, 6, 8, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuselage.
  const bodyGrad = ctx.createLinearGradient(0, -46, 0, 44);
  bodyGrad.addColorStop(0, "#f2e4c4");
  bodyGrad.addColorStop(0.55, "#dcc79c");
  bodyGrad.addColorStop(1, "#b89a6c");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 30, 52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#b8433a";
  ctx.fillRect(-30, 12, 60, 7);
  // Mail sacks slung either side.
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#a8793f";
    ctx.beginPath();
    ctx.ellipse(side * 38, 20, 13, 17, side * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff3d6";
    ctx.fillRect(side * 38 - 6, 12, 12, 8);
  }
  // Lit canopy with the pilot's silhouette.
  const canopy = ctx.createRadialGradient(-6, -34, 3, 0, -26, 30);
  canopy.addColorStop(0, "#ffe9b0");
  canopy.addColorStop(0.55, "#e8a94e");
  canopy.addColorStop(1, "#8a5a24");
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.ellipse(0, -26, 17, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(60,38,18,0.85)";
  ctx.beginPath();
  ctx.arc(0, -30, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-8, -26, 16, 13);

  // Prop blur ahead of the nose.
  ctx.save();
  ctx.translate(0, -56);
  ctx.fillStyle = "rgba(240,240,235,0.16)";
  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(70,60,50,0.55)";
  ctx.lineWidth = 5;
  const spin = time * 46;
  for (let i = 0; i < 2; i++) {
    const a = spin + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -58, Math.sin(a) * 10);
    ctx.lineTo(Math.cos(a) * 58, Math.sin(a) * -10);
    ctx.stroke();
  }
  ctx.fillStyle = "#8a3a32";
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Nav lights: red left, green right, strobing.
  const blink = (time * 1.4) % 1 < 0.14;
  ctx.fillStyle = blink ? "#ff5a4a" : "#a83a30";
  ctx.beginPath(); ctx.arc(-span / 2 + 4, 12, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = blink ? "#5aff8a" : "#2e8a4e";
  ctx.beginPath(); ctx.arc(span / 2 - 4, 12, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = "rgba(217,168,78,0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 9);
  ctx.fill();
  ctx.stroke();
}

function drawCompass(ctx, cam, plane) {
  const w = 340, x = cam.cx - w / 2, y = 14;
  panel(ctx, x, y, w, 40);
  const deg = headingDegrees(plane.heading);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 6, y + 4, w - 12, 32);
  ctx.clip();
  ctx.textAlign = "center";
  const firstTick = Math.floor((deg - 60) / 15) * 15;
  for (let tick = firstTick; tick <= deg + 60; tick += 15) {
    const heading = ((tick % 360) + 360) % 360;
    const sx = cam.cx + (tick - deg) * 2.6;
    const label = heading === 0 ? "N" : heading === 90 ? "E" : heading === 180 ? "S" : heading === 270 ? "W" : String(heading);
    ctx.fillStyle = heading % 90 === 0 ? AMBER : "#b9c9d4";
    ctx.font = heading % 90 === 0 ? "800 17px 'Segoe UI', sans-serif" : "600 12px 'Segoe UI', sans-serif";
    ctx.fillText(label, sx, y + 21);
    ctx.fillRect(sx - 0.75, y + 26, 1.5, 7);
  }
  ctx.restore();
  ctx.fillStyle = "#ffcf5c";
  ctx.beginPath();
  ctx.moveTo(cam.cx - 7, y + 2);
  ctx.lineTo(cam.cx + 7, y + 2);
  ctx.lineTo(cam.cx, y + 11);
  ctx.closePath();
  ctx.fill();
}

function dial(ctx, x, y, r, label, valueText, frac, warn) {
  ctx.fillStyle = "rgba(10,26,40,0.92)";
  ctx.strokeStyle = warn ? "#ff7a5c" : "rgba(217,168,78,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = "rgba(255,217,138,0.65)";
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = warn ? "#ff7a5c" : AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#9fd8e8";
  ctx.fillText(label, x, y + r * 0.52);
  ctx.font = "800 15px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#fff3d6";
  ctx.fillText(valueText, x, y + r * 0.52 + 17);
}

function drawInstruments(ctx, cam, game) {
  const { plane } = game;
  const baseY = cam.h - 86;
  panel(ctx, 14, baseY - 62, 356, 134);
  // Artificial horizon.
  const hx = 84, hy = baseY + 4, hr = 52;
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, hy);
  ctx.rotate(plane.bank * 0.9);
  const pitchPx = plane.pitch * 64;
  ctx.fillStyle = "#4a86b8";
  ctx.fillRect(-hr, -hr + pitchPx, hr * 2, hr);
  ctx.fillStyle = "#8a6a42";
  ctx.fillRect(-hr, pitchPx, hr * 2, hr);
  ctx.strokeStyle = "#fff3d6";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-hr, pitchPx);
  ctx.lineTo(hr, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = "rgba(217,168,78,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(hx - 30, hy);
  ctx.lineTo(hx - 9, hy);
  ctx.lineTo(hx, hy + 6);
  ctx.lineTo(hx + 9, hy);
  ctx.lineTo(hx + 30, hy);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#9fd8e8";
  ctx.fillText("ATTITUDE", hx, hy + hr + 15);

  dial(ctx, 196, baseY + 4, 52, "ALTITUDE FT", String(feet(plane.y)), plane.y / 320, plane.y < 26);
  dial(ctx, 308, baseY + 4, 52, "AIRSPEED KT", String(knots(plane.speed)), plane.speed / 105, plane.stalled);
}

function drawHud(ctx, cam, game) {
  const { plane, rings, targetIndex } = game;
  drawCompass(ctx, cam, plane);
  drawInstruments(ctx, cam, game);

  // Score block, top left.
  panel(ctx, 14, 14, 216, 92);
  ctx.textAlign = "left";
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#9fd8e8";
  ctx.fillText("SCORE", 28, 36);
  ctx.font = "800 32px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#fff3d6";
  ctx.fillText(String(game.score), 28, 68);
  ctx.font = "800 17px 'Segoe UI', sans-serif";
  ctx.fillStyle = game.inLane ? "#8ef0ff" : AMBER;
  ctx.fillText(`x${game.multiplier.toFixed(1)}`, 158, 68);
  // Multiplier charge bar.
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(28, 80, 188, 10);
  const charge = clamp((game.multiplier - 1) / 4, 0, 1);
  const barGrad = ctx.createLinearGradient(28, 0, 216, 0);
  barGrad.addColorStop(0, "#d9a84e");
  barGrad.addColorStop(1, "#8ef0ff");
  ctx.fillStyle = barGrad;
  ctx.fillRect(28, 80, 188 * charge, 10);
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillStyle = game.inLane ? "#8ef0ff" : "#8fa6b3";
  ctx.fillText(game.inLane ? "GUST LANE — CHARGING" : "FIND THE GUST LANE", 28, 102);

  // Timer and route progress, top right.
  panel(ctx, cam.w - 230, 14, 216, 92);
  ctx.textAlign = "right";
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#9fd8e8";
  ctx.fillText("DAWN LIGHT LEFT", cam.w - 28, 36);
  ctx.font = "800 32px 'Segoe UI', sans-serif";
  ctx.fillStyle = game.timeLeft < 30 ? "#ff7a5c" : "#fff3d6";
  ctx.fillText(formatClock(game.timeLeft), cam.w - 28, 68);
  for (let i = 0; i < rings.length; i++) {
    const x = cam.w - 212 + i * 19.5;
    ctx.fillStyle = rings[i].passed ? "#7fe0a0" : rings[i].resolved ? "#5c6a70" : i === targetIndex ? "#ffcf5c" : "rgba(255,217,138,0.35)";
    ctx.beginPath();
    ctx.arc(x, 90, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Throttle, wind and capsules, bottom right.
  panel(ctx, cam.w - 196, cam.h - 148, 182, 134);
  ctx.textAlign = "left";
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#9fd8e8";
  ctx.fillText("THROTTLE", cam.w - 182, cam.h - 122);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(cam.w - 182, cam.h - 114, 154, 12);
  ctx.fillStyle = "#f4c95d";
  ctx.fillRect(cam.w - 182, cam.h - 114, 154 * plane.throttle, 12);
  ctx.fillStyle = "#9fd8e8";
  ctx.fillText("CROSSWIND", cam.w - 182, cam.h - 80);
  const windDeg = headingDegrees(game.wind.dir);
  ctx.font = "800 19px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#fff3d6";
  ctx.fillText(`${knots(game.wind.strength)} kt`, cam.w - 182, cam.h - 56);
  ctx.font = "600 12px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#b9c9d4";
  ctx.fillText(`from ${String(windDeg).padStart(3, "0")}°`, cam.w - 118, cam.h - 56);
  // Wind arrow relative to the nose.
  const rel = game.wind.dir - plane.heading;
  const ax = cam.w - 52, ay = cam.h - 66;
  ctx.strokeStyle = "#8ef0ff";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(ax - Math.sin(rel) * 15, ay + Math.cos(rel) * 15);
  ctx.lineTo(ax + Math.sin(rel) * 15, ay - Math.cos(rel) * 15);
  ctx.stroke();
  ctx.fillStyle = "#8ef0ff";
  ctx.beginPath();
  ctx.arc(ax + Math.sin(rel) * 15, ay - Math.cos(rel) * 15, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#9fd8e8";
  ctx.fillText(`MAIL CAPSULES  ${"●".repeat(game.capsulesLeft)}${"○".repeat(Math.max(0, 10 - game.capsulesLeft))}`, cam.w - 182, cam.h - 30);

  // Heading readout in its own pill under the compass tape.
  panel(ctx, cam.cx - 62, 60, 124, 28);
  ctx.textAlign = "center";
  ctx.font = "800 15px 'Segoe UI', sans-serif";
  ctx.fillStyle = AMBER;
  ctx.fillText(`HDG ${String(headingDegrees(plane.heading)).padStart(3, "0")}°`, cam.cx, 79);

  // Next-ring marker with distance, clamped to the screen edge.
  const ring = rings[targetIndex];
  if (ring && game.phase === "flying") {
    const p = project(cam, ring.x, ring.y, ring.z);
    const dist = Math.round(Math.hypot(ring.x - plane.x, ring.y - plane.y, ring.z - plane.z));
    let mx, my;
    if (p && p.sx > 40 && p.sx < cam.w - 40 && p.sy > 70 && p.sy < cam.h - 60) {
      mx = p.sx; my = p.sy - Math.max(30, ring.radius * p.scale + 18);
    } else {
      const bearing = Math.atan2(ring.x - plane.x, ring.z - plane.z) - plane.heading;
      mx = clamp(cam.cx + Math.sin(bearing) * (cam.w / 2 - 70), 60, cam.w - 60);
      my = clamp(cam.horizon - Math.cos(bearing) * 120, 92, cam.h - 190);
    }
    ctx.fillStyle = "#ffcf5c";
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-8, -8, 16, 16);
    ctx.restore();
    ctx.font = "800 15px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#fff3d6";
    ctx.fillText(`RING ${ring.index + 1} · ${dist} m`, mx, my - 18);
  }

  // Centre reticle.
  ctx.strokeStyle = "rgba(255,243,214,0.75)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cam.cx, cam.h * 0.5, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cam.cx - 30, cam.h * 0.5);
  ctx.lineTo(cam.cx - 21, cam.h * 0.5);
  ctx.moveTo(cam.cx + 21, cam.h * 0.5);
  ctx.lineTo(cam.cx + 30, cam.h * 0.5);
  ctx.stroke();

  if (game.message && game.messageUntil > game.time) {
    ctx.font = "800 30px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(8,22,34,0.55)";
    const tw = ctx.measureText(game.message).width;
    ctx.beginPath();
    ctx.roundRect(cam.cx - tw / 2 - 22, cam.h * 0.2 - 36, tw + 44, 52, 12);
    ctx.fill();
    ctx.fillStyle = game.messageColor || "#fff3d6";
    ctx.fillText(game.message, cam.cx, cam.h * 0.2);
  }
  if (plane.stalled && game.phase === "flying") {
    ctx.font = "800 26px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = Math.floor(game.time * 3) % 2 ? "#ff7a5c" : "#ffd0c0";
    ctx.fillText("STALL — NOSE DOWN, THROTTLE UP", cam.cx, cam.h * 0.3);
  }
  if (game.dropPrompt && game.phase === "flying") {
    ctx.font = "800 22px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#8ef0ff";
    ctx.fillText("SPACE — DROP THE MAIL ON THE DOCK", cam.cx, cam.h * 0.82);
  }
}

export function drawScene(ctx, game) {
  const { plane, rings, targetIndex, time } = game;
  const cam = makeCamera(plane, ctx.canvas.width, ctx.canvas.height);
  drawSky(ctx, cam, plane, time);
  const cells = drawGround(ctx, cam, plane, time);

  // Plane's shadow on the delta below.
  const shadow = project(cam, plane.x, 0, plane.z);
  if (shadow && plane.y < 240) {
    ctx.fillStyle = `rgba(20,40,40,${clamp(0.34 - plane.y / 900, 0.05, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(shadow.sx, shadow.sy, 46 * shadow.scale, 12 * shadow.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawLane(ctx, cam, rings, targetIndex, game.start, time, game.inLane);

  // Dressing, docks and rings far-to-near so nearer things overlap right.
  const drawables = [];
  for (const cell of cells) {
    if (cell.fwd > 1900) continue;
    for (const item of cellDressing(cell.cx, cell.cz)) {
      const fwd = (item.x - cam.x) * cam.fx + (item.z - cam.z) * cam.fz;
      if (fwd > 10) drawables.push({ fwd, item });
    }
  }
  drawables.sort((a, b) => b.fwd - a.fwd);
  for (const d of drawables) {
    const p = project(cam, d.item.x, 0, d.item.z);
    if (!p) continue;
    if (d.item.kind === "house") drawHouse(ctx, p, d.item.size, d.item.tone);
    else drawPalm(ctx, p, d.item.size, time, d.item.tone);
  }
  for (let i = rings.length - 1; i >= 0; i--) drawDock(ctx, cam, rings[i], i === targetIndex, time);
  for (let i = rings.length - 1; i >= 0; i--) drawRing(ctx, cam, rings[i], i === targetIndex, time);
  for (const cap of game.capsules) drawCapsule(ctx, cam, cap, time);

  // Slipstream streaks when the lane is feeding speed.
  if (game.inLane && game.phase === "flying") {
    ctx.strokeStyle = "rgba(220,248,255,0.5)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.sin(time * 7 + i) * 0.1;
      const r0 = 190 + ((time * 520 + i * 67) % 260);
      ctx.beginPath();
      ctx.moveTo(cam.cx + Math.cos(a) * r0, cam.h * 0.52 + Math.sin(a) * r0 * 0.62);
      ctx.lineTo(cam.cx + Math.cos(a) * (r0 + 54), cam.h * 0.52 + Math.sin(a) * (r0 + 54) * 0.62);
      ctx.stroke();
    }
  }

  drawPlane(ctx, cam, plane, time);
  drawHud(ctx, cam, game);
  return cam;
}
