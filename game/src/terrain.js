// The frozen fjord: an analytic heightfield, so physics, rendering and the
// headless bot all agree on where the ground is without any asset files.
// Sea ice lies flat in the channel; snow mountains wall both shores; the
// home strip, village and camps are flattened into the ice.

import { CAMPS, WORLD } from './config.js';

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(lo, hi, v) {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
// Heading convention: 0 = north (-z), growing clockwise seen from above.
export function headingVector(h) { return { x: Math.sin(h), z: -Math.cos(h) }; }
export function bearingTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, -(toZ - fromZ));
}
export function distance2d(ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  return Math.sqrt(dx * dx + dz * dz);
}

// Deterministic value noise from layered sines — no tables, same every run.
function fbm(x, z) {
  let v = 0;
  v += Math.sin(x * 0.0016 + Math.sin(z * 0.0011) * 2.1) * 0.55;
  v += Math.sin(z * 0.0027 - Math.sin(x * 0.0019) * 1.7) * 0.3;
  v += Math.sin((x + z) * 0.0061) * 0.15;
  return v; // roughly -1..1
}
function detail(x, z) {
  return Math.sin(x * 0.021 + z * 0.013) * 0.5 + Math.sin(z * 0.031 - x * 0.007) * 0.5;
}

export function fjordCentreX(z) { return 700 * Math.sin(z / 2600 + 0.4); }

const FLATS = [
  { x: WORLD.village.x, z: WORLD.village.z, r: 300, h: 4 },
  { x: WORLD.hangar.x, z: WORLD.hangar.z, r: 220, h: 2 },
  ...Object.values(CAMPS).map((c) => ({ x: c.x, z: c.z, r: 190, h: 2 })),
];

export function terrainHeight(x, z) {
  const d = Math.abs(x - fjordCentreX(z));
  const shore = smoothstep(820, 1900, d);
  const mountain = smoothstep(1500, 4300, d);
  let h = shore * (26 + 30 * (0.5 + 0.5 * fbm(x * 0.7, z * 0.7)));
  h += mountain * (430 + 330 * (0.5 + 0.5 * fbm(x, z)) + 26 * detail(x, z));
  // The fjord closes at both ends so a lost pilot meets a wall of snow,
  // not the edge of the world.
  const endWall = smoothstep(4700, 6200, Math.abs(z)) + smoothstep(4700, 6200, Math.abs(x));
  h += clamp(endWall, 0, 1.4) * 520;
  // Home ice strip: blend to a level 2 m along the runway segment.
  const rw = WORLD.runway;
  const along = clamp(z, rw.z - rw.length / 2, rw.z + rw.length / 2);
  const stripDist = distance2d(x, z, rw.x, along);
  const stripBlend = 1 - smoothstep(90, 340, stripDist);
  h = lerp(h, 2, stripBlend);
  for (const flat of FLATS) {
    const fd = distance2d(x, z, flat.x, flat.z);
    if (fd < flat.r) h = lerp(h, flat.h, 1 - smoothstep(flat.r * 0.45, flat.r, fd));
  }
  return h;
}

export function terrainSlope(x, z) {
  const e = 14;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}

export function isOnRunway(x, z) {
  const rw = WORLD.runway;
  return Math.abs(x - rw.x) < rw.width / 2 + 42 &&
    Math.abs(z - rw.z) < rw.length / 2 + 40;
}

// Seeded scatter for trees, pressure ridges and village cabins. A tiny
// mulberry32 keeps every visitor's fjord identical.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scatterTrees(count = 900, seed = 20261220) {
  const rand = seededRandom(seed);
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const x = (rand() * 2 - 1) * 5200;
    const z = (rand() * 2 - 1) * 5200;
    const h = terrainHeight(x, z);
    if (h < 14 || h > 240) continue;
    if (isOnRunway(x, z)) continue;
    trees.push({ x, z, h, s: 0.75 + rand() * 0.9, lean: (rand() - 0.5) * 0.08 });
  }
  return trees;
}

export function scatterCabins(seed = 771) {
  const rand = seededRandom(seed);
  const cabins = [];
  for (let i = 0; i < 26; i++) {
    const x = WORLD.village.x + (rand() * 2 - 1) * 260;
    const z = WORLD.village.z + (rand() * 2 - 1) * 220;
    cabins.push({ x, z, rot: rand() * Math.PI, w: 14 + rand() * 12, lit: rand() > 0.25 });
  }
  return cabins;
}
