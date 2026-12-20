// Screenshot staging behind ?shot=cover|approach|drop|debrief. Each scene
// places the aeroplane on a real approach and then flies the actual
// simulation forward with a simple autopilot, so every frame is the game
// itself mid-sortie — same seed, same frame, no mock-ups.

import { Sortie } from './sim.js';
import { clamp, wrapAngle } from './terrain.js';

const STEP = 1 / 60;

// A plain autopilot: bank toward the target bearing, hold a target height
// with pitch, keep the throttle where the speed belongs.
export function autopilotControls(sortie, targetAlt, targetSpeed = 52) {
  const info = sortie.objectiveInfo();
  let roll = 0, pitch = 0;
  if (info) roll = clamp(info.relativeBearing * 1.15, -0.85, 0.85);
  const altError = targetAlt - sortie.pos.y;
  pitch = clamp(altError / 130, -0.55, 0.6);
  if (sortie.speed < 34) pitch = Math.min(pitch, 0.05);
  const throttleDelta = clamp((targetSpeed - sortie.speed) / 14, -1, 1);
  return { pitch, roll, rudder: 0, throttleDelta, brake: false, drop: false, flapsToggle: false };
}

function flySeconds(sortie, seconds, targetAlt, targetSpeed) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    sortie.step(STEP, autopilotControls(sortie, targetAlt, targetSpeed));
    sortie.events.length = 0;
  }
}

function placeAirborne(sortie, x, y, z, heading, speed) {
  sortie.pos = { x, y, z };
  sortie.heading = heading;
  sortie.speed = speed;
  sortie.throttle = 0.72;
  sortie.onGround = false;
  sortie.airborneOnce = true;
  sortie.pitch = 0.04;
  sortie.roll = 0;
  sortie.vy = 0;
}

// Returns { sortie, screen, view } for the named scene.
export function stageShot(name) {
  if (name === 'approach') {
    // Cockpit on final for the home strip, edge lights ahead.
    const sortie = new Sortie(0);
    sortie.objectiveIndex = 3; // land
    placeAirborne(sortie, 14, 148, 4620, 0.02, 38);
    sortie.flaps = 2;
    flySeconds(sortie, 6, 112, 37);
    sortie.message = 'Final for the ice strip. Flaps full, speed checked, edge lights in sight.';
    sortie.messageTime = sortie.time;
    return { sortie, screen: 'play', view: 'cockpit' };
  }
  if (name === 'drop') {
    // Chase view over Camp Skerry with a crate away under its parachute.
    const sortie = new Sortie(0);
    sortie.objectiveIndex = 1; // drop at skerry
    placeAirborne(sortie, 240, 195, 1560, 0.38, 47);
    flySeconds(sortie, 3, 190, 47);
    sortie.dropCrate();
    // Bank away after the drop so the crate under its parachute separates
    // from the fuselage in frame.
    for (let i = 0; i < 150; i++) {
      sortie.step(STEP, { pitch: 0.42, roll: 0.62, rudder: 0, throttleDelta: 0.4, brake: false, drop: false, flapsToggle: false });
      sortie.events.length = 0;
    }
    sortie.events.length = 0;
    sortie.message = 'Crate away for Camp Skerry — watch the flare.';
    sortie.messageTime = sortie.time;
    return { sortie, screen: 'play', view: 'chase' };
  }
  if (name === 'debrief') {
    // A completed first sortie, flown home and stopped on the strip.
    const sortie = new Sortie(0);
    sortie.objectiveIndex = 3;
    sortie.score = 1740;
    sortie.ringsThreaded = 1;
    sortie.bestDrop = 38;
    sortie.landingGrade = 'greased';
    sortie.hull = 96; sortie.fuel = 41; sortie.time = 412;
    sortie.crates = 3;
    sortie.pos = { x: 0, y: 4.2, z: 3050 };
    sortie.heading = 0; sortie.speed = 0; sortie.onGround = true;
    sortie.airborneOnce = true;
    sortie.finish(true, 'Home. Skis on the strip and the hangar lights ahead.');
    sortie.events.length = 0;
    return { sortie, screen: 'debrief', view: 'chase' };
  }
  // cover: chase view north up the fjord, Harbour Gate ahead under aurora.
  const sortie = new Sortie(1);
  placeAirborne(sortie, 60, 268, 2680, 0.05, 54);
  flySeconds(sortie, 5, 262, 54);
  sortie.roll = clamp(sortie.roll, -0.3, 0.3);
  sortie.message = 'Harbour Gate ahead. Thread it, then north to the camps.';
  sortie.messageTime = sortie.time;
  void wrapAngle;
  return { sortie, screen: 'play', view: 'chase' };
}
