// Flight model for the little mail kestrel: bank to turn, pitch to
// climb or dive, throttle sets the cruise speed the airframe settles at.
// The dawn crosswind pushes the whole air mass sideways; gust lanes add
// a friendly tailwind along the course.

import { clamp, lerp } from "./util.js";

export const START = { x: 0, y: 126, z: -560, heading: 0 };

export function newPlane() {
  return {
    x: START.x, y: START.y, z: START.z,
    heading: START.heading, bank: 0, pitch: 0,
    speed: 46, throttle: 0.55, climb: 0,
    stalled: false, crashed: false,
  };
}

// Crosswind for a given delivery count: it veers slowly and stiffens
// as the route progresses, which is the game's rising difficulty.
export function crosswind(deliveries, time) {
  const strength = 3.5 + deliveries * 1.7;
  const dir = 1.15 + 0.55 * Math.sin(time * 0.021 + deliveries * 0.8);
  return { x: Math.sin(dir) * strength, z: Math.cos(dir) * strength, strength, dir };
}

// input: { bankAxis, pitchAxis, throttleAxis } each in -1..1.
// lanePush: null, or { dirX, dirY, dirZ, strength } inside a gust lane.
export function stepFlight(plane, input, wind, lanePush, dt) {
  plane.throttle = clamp(plane.throttle + input.throttleAxis * dt * 0.55, 0, 1);

  const targetBank = input.bankAxis * 0.92;
  plane.bank = lerp(plane.bank, targetBank, clamp(dt * 3.4, 0, 1));
  plane.heading += plane.bank * 0.62 * dt * clamp(plane.speed / 46, 0.55, 1.25);

  const targetPitch = input.pitchAxis * 0.5;
  plane.pitch = lerp(plane.pitch, targetPitch, clamp(dt * 2.8, 0, 1));

  // Speed settles toward what the throttle and the nose attitude ask for:
  // climbing bleeds speed, diving buys it back.
  const cruise = 27 + plane.throttle * 58;
  const attitude = -plane.pitch * 34;
  plane.speed = lerp(plane.speed, cruise + attitude, clamp(dt * 0.7, 0, 1));
  if (lanePush) plane.speed = Math.min(plane.speed + lanePush.strength * dt * 2.2, 104);

  plane.stalled = plane.speed < 25;
  const liftClimb = Math.sin(plane.pitch) * plane.speed * 0.62;
  plane.climb = lerp(plane.climb, plane.stalled ? -13 : liftClimb, clamp(dt * 2.2, 0, 1));

  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  plane.x += (fx * plane.speed + wind.x) * dt;
  plane.z += (fz * plane.speed + wind.z) * dt;
  plane.y += plane.climb * dt;
  if (lanePush) {
    plane.x += lanePush.dirX * lanePush.strength * dt;
    plane.z += lanePush.dirZ * lanePush.strength * dt;
    plane.y += lanePush.dirY * lanePush.strength * dt * 0.4;
  }
  plane.y = Math.min(plane.y, 420);
  if (plane.y <= 2.5) {
    plane.y = 2.5;
    plane.crashed = true;
  }
  return plane;
}

// A dropped mail capsule: it keeps the plane's momentum, then the little
// parachute opens and it drifts down with the crosswind.
export function dropCapsule(plane) {
  return {
    x: plane.x, y: plane.y - 3, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vy: -2,
    vz: Math.cos(plane.heading) * plane.speed * 0.82,
    chute: 0, landed: false, splash: false,
  };
}

export function stepCapsule(cap, wind, dt) {
  if (cap.landed) return cap;
  cap.chute = Math.min(1, cap.chute + dt * 1.6);
  const drag = lerp(0.12, 1.9, cap.chute);
  cap.vx = lerp(cap.vx, wind.x * 0.85, clamp(dt * drag, 0, 1));
  cap.vz = lerp(cap.vz, wind.z * 0.85, clamp(dt * drag, 0, 1));
  cap.vy = lerp(cap.vy, lerp(-26, -6.5, cap.chute), clamp(dt * 2.4, 0, 1));
  cap.x += cap.vx * dt;
  cap.y += cap.vy * dt;
  cap.z += cap.vz * dt;
  if (cap.y <= 1.2) {
    cap.y = 1.2;
    cap.landed = true;
  }
  return cap;
}

export const knots = (metresPerSecond) => Math.round(metresPerSecond * 1.944);
export const feet = (metres) => Math.round(metres * 3.281);
