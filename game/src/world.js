// The flooded delta: a winding river, patchwork paddies, stilt villages,
// and the courier course — ten golden rings with a mail dock under each.
// Coordinates are metres: x east, z north, y up. Heading 0 faces north.

import { cellHash, clamp } from "./util.js";

export const CELL = 140; // ground patch size, metres
export const RING_COUNT = 10;

export function riverCenterX(z) {
  return 430 * Math.sin(z * 0.00105) + 190 * Math.sin(z * 0.0036 + 1.7);
}

export function isWaterAt(x, z) {
  return Math.abs(x - riverCenterX(z)) < 155;
}

const FIELD_TONES = [
  "#5d8f4e", "#6fa055", "#7fae57", "#a9b85c", "#c2b264",
  "#4e7f4a", "#8aa653", "#b5a558", "#63955b", "#77984f",
];
const WATER_TONES = ["#2e6f8e", "#357b99", "#2a6584", "#3d86a3"];

// Colour of one ground patch, decided by its cell hash so the delta is
// the same every flight and needs no stored map.
export function groundTone(cx, cz) {
  const x = (cx + 0.5) * CELL;
  const z = (cz + 0.5) * CELL;
  const h = cellHash(cx, cz, 7);
  if (isWaterAt(x, z)) return WATER_TONES[Math.floor(h * WATER_TONES.length)];
  if (h > 0.965) return "#9a8a68"; // a dry village apron
  return FIELD_TONES[Math.floor(h * FIELD_TONES.length)];
}

// The courier course. Rings shrink and wander further off the river as
// the route goes on; each dock sits on the water edge below its ring.
export function buildCourse() {
  const rings = [];
  for (let i = 0; i < RING_COUNT; i++) {
    const z = 260 + i * 640;
    const x = riverCenterX(z) + 340 * Math.sin(i * 1.42 + 0.4);
    const y = 122 + 42 * Math.sin(i * 2.05 + 0.8);
    const radius = Math.max(19, 31 - i * 1.25);
    rings.push({
      index: i, x, y, z, radius,
      passed: false, resolved: false, quality: 0,
      dock: { x: x + 105, z: z + 70, radius: 44, hit: false },
    });
  }
  return rings;
}

// A gust lane is the corridor from the previous ring (or the start) to
// the next one. Inside it, the dawn tailwind charges the multiplier.
export function laneSegment(rings, targetIndex, start) {
  const to = rings[targetIndex];
  const from = targetIndex === 0 ? start : rings[targetIndex - 1];
  return { ax: from.x, ay: from.y, az: from.z, bx: to.x, by: to.y, bz: to.z };
}

// Distance from a point to the lane's centre line, and how far along
// the lane (0..1) the nearest point sits.
export function laneProximity(seg, px, py, pz) {
  const dx = seg.bx - seg.ax, dy = seg.by - seg.ay, dz = seg.bz - seg.az;
  const len2 = dx * dx + dy * dy + dz * dz;
  const t = clamp(((px - seg.ax) * dx + (py - seg.ay) * dy + (pz - seg.az) * dz) / len2, 0, 1);
  const nx = seg.ax + dx * t, ny = seg.ay + dy * t, nz = seg.az + dz * t;
  const dist = Math.hypot(px - nx, py - ny, pz - nz);
  const len = Math.sqrt(len2);
  return { dist, t, dirX: dx / len, dirY: dy / len, dirZ: dz / len };
}

// Village dressing for one cell: a few stilt houses and palms, placed by
// hash so the renderer can rebuild them on the fly each frame.
export function cellDressing(cx, cz) {
  const items = [];
  const baseX = cx * CELL, baseZ = cz * CELL;
  const village = cellHash(cx, cz, 21);
  if (village > 0.82 && !isWaterAt(baseX + CELL / 2, baseZ + CELL / 2)) {
    const houses = 3 + Math.floor(cellHash(cx, cz, 22) * 4);
    for (let i = 0; i < houses; i++) {
      items.push({
        kind: "house",
        x: baseX + 18 + cellHash(cx, cz, 30 + i) * (CELL - 36),
        z: baseZ + 18 + cellHash(cx, cz, 50 + i) * (CELL - 36),
        size: 9 + cellHash(cx, cz, 70 + i) * 7,
        tone: cellHash(cx, cz, 90 + i),
      });
    }
  }
  const palms = Math.floor(cellHash(cx, cz, 23) * 4);
  for (let i = 0; i < palms; i++) {
    const x = baseX + 10 + cellHash(cx, cz, 110 + i) * (CELL - 20);
    const z = baseZ + 10 + cellHash(cx, cz, 130 + i) * (CELL - 20);
    if (!isWaterAt(x, z)) items.push({ kind: "palm", x, z, size: 11 + cellHash(cx, cz, 150 + i) * 6, tone: cellHash(cx, cz, 170 + i) });
  }
  return items;
}
