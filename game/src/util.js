// Small shared helpers: seeded randomness and angle arithmetic.
// Everything in the delta is generated from a seed so a run (and every
// screenshot pose) is reproducible byte for byte.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

// Deterministic 0..1 hash of integer cell coordinates, for terrain dressing.
export function cellHash(cx, cz, salt = 0) {
  let h = (cx * 374761393 + cz * 668265263 + salt * 974634211) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

// Shortest signed difference between two headings, in radians.
export function angleDelta(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function headingDegrees(rad) {
  const deg = Math.round(((rad * 180) / Math.PI) % 360);
  return ((deg % 360) + 360) % 360;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
