// Aurora Mercy flight model and sortie rules. Pure simulation: no DOM, no
// canvas, no audio — the browser loop, the screenshot staging and the
// headless bot test all step this same code, so what is tested is what flies.
//
// Controls arrive as one plain object per step:
//   pitch  -1 (nose down) .. 1 (nose up)     roll  -1 (left) .. 1 (right)
//   rudder -1 .. 1    throttleDelta -1..1    brake, drop, flapsToggle booleans

import { CAMPS, MISSIONS, PLANE, RINGS, WORLD } from './config.js';
import { bearingTo, clamp, distance2d, headingVector, isOnRunway, lerp, terrainHeight, terrainSlope, wrapAngle } from './terrain.js';

const GRAVITY = 9.81;
const FEET = 3.28084;
const KNOTS = 1.94384;

export function objectiveTarget(objective) {
  if (!objective) return null;
  if (objective.kind === 'ring') { const r = RINGS[objective.ref]; return { x: r.x, z: r.z, alt: r.alt, name: r.name }; }
  if (objective.kind === 'drop') { const c = CAMPS[objective.ref]; return { x: c.x, z: c.z, alt: 150, name: c.name }; }
  return { x: WORLD.runway.x, z: WORLD.runway.z, alt: 60, name: 'Home ice strip' };
}

export class Sortie {
  constructor(missionIndex = 0, seed = 1) {
    this.mission = MISSIONS[clamp(missionIndex, 0, MISSIONS.length - 1)];
    this.seed = seed;
    this.reset();
  }

  reset() {
    const m = this.mission;
    this.time = 0;
    this.pos = { x: WORLD.start.x, y: terrainHeight(WORLD.start.x, WORLD.start.z) + PLANE.gearHeight, z: WORLD.start.z };
    this.heading = WORLD.start.heading;
    this.pitch = 0; this.roll = 0; this.speed = 0; this.vy = 0;
    this.throttle = 0; this.flaps = 0; // 0 up, 1 half, 2 full
    this.fuel = m.fuel; this.hull = 100; this.icing = 0;
    this.onGround = true; this.airborneOnce = false;
    this.crates = PLANE.crateCount;
    this.fallingCrates = [];
    this.objectiveIndex = 0;
    this.score = 0; this.events = [];
    this.finished = false; this.won = false; this.endReason = '';
    this.landingGrade = null; this.bestDrop = null; this.ringsThreaded = 0;
    this.stall = false; this.terrainWarning = false;
    this.gustPhase = (this.seed % 97) * 0.37;
    this.message = 'Throttle up with W, rotate past 60 kt, and climb away north.';
    this.messageTime = 0;
  }

  get objective() { return this.mission.objectives[this.objectiveIndex] || null; }
  get altitudeFt() { return Math.max(0, this.pos.y * FEET); }
  get speedKt() { return this.speed * KNOTS; }
  get headingDeg() { return ((this.heading * 180 / Math.PI) % 360 + 360) % 360; }
  get groundHeight() { return terrainHeight(this.pos.x, this.pos.z); }
  get heightAboveGround() { return this.pos.y - this.groundHeight; }

  windNow() {
    const w = this.mission.wind;
    const gust = Math.sin(this.time * 0.55 + this.gustPhase) * 0.6 +
      Math.sin(this.time * 1.7 + this.gustPhase * 2) * 0.4;
    const speed = Math.max(0, w.speed + gust * w.gust);
    const v = headingVector(w.dir);
    return { x: v.x * speed, z: v.z * speed, speed, dir: w.dir };
  }

  say(text) { this.message = text; this.messageTime = this.time; }
  emit(kind, data = {}) { this.events.push({ kind, time: this.time, ...data }); }

  dropCrate() {
    if (this.onGround || this.crates <= 0 || this.finished) return false;
    this.crates--;
    const v = headingVector(this.heading);
    this.fallingCrates.push({
      x: this.pos.x, y: this.pos.y - 3, z: this.pos.z,
      vx: v.x * this.speed * 0.92, vz: v.z * this.speed * 0.92, vy: this.vy - 1,
      spin: 0,
    });
    this.emit('drop');
    return true;
  }

  step(dt, input = {}) {
    if (this.finished) return;
    dt = clamp(dt, 0, 0.05);
    this.time += dt;
    const pitchIn = clamp(input.pitch || 0, -1, 1);
    const rollIn = clamp(input.roll || 0, -1, 1);
    const rudderIn = clamp(input.rudder || 0, -1, 1);
    if (input.flapsToggle) { this.flaps = (this.flaps + 1) % 3; this.emit('flaps', { stage: this.flaps }); }
    if (input.drop) this.dropCrate();

    // --- throttle and fuel -------------------------------------------------
    this.throttle = clamp(this.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
    // A full tank is roughly twenty minutes at cruise, ten flat out — long
    // enough for the fjord, short enough that Storm Mercy's 72 units bite.
    if (this.fuel > 0) this.fuel = Math.max(0, this.fuel - dt * (0.012 + this.throttle * 0.078));
    const power = this.fuel > 0 ? this.throttle : 0;

    // --- icing: cloud band roughens the wing until you descend -------------
    const band = this.mission.icingBand;
    if (band && !this.onGround && this.pos.y > band.low && this.pos.y < band.high) {
      this.icing = clamp(this.icing + dt * 0.045, 0, 1);
    } else {
      this.icing = clamp(this.icing - dt * 0.08, 0, 1);
    }
    const controlAuthority = 1 - this.icing * 0.45;

    // --- attitude ----------------------------------------------------------
    const airspeedFactor = clamp(this.speed / 42, 0.25, 1.25);
    const targetRoll = rollIn * 1.05;
    this.roll = lerp(this.roll, targetRoll, 1 - Math.exp(-dt * 2.6 * controlAuthority));
    const stallSpeed = PLANE.stallSpeed - this.flaps * 3.2 + this.icing * 7;
    this.stall = !this.onGround && this.speed < stallSpeed;
    let targetPitch = pitchIn * 0.42;
    if (this.onGround) targetPitch = pitchIn > 0 && this.speed > PLANE.rotateSpeed - 6 ? pitchIn * 0.3 : 0;
    if (this.stall) targetPitch = -0.34; // nose drops; recover with speed
    this.pitch = lerp(this.pitch, targetPitch, 1 - Math.exp(-dt * 2.1 * airspeedFactor * controlAuthority));

    // --- heading: bank turns the aeroplane, rudder only trims --------------
    if (!this.onGround) {
      const turnRate = GRAVITY * Math.tan(clamp(this.roll, -1.15, 1.15)) / Math.max(18, this.speed);
      this.heading = wrapAngle(this.heading + (turnRate + rudderIn * 0.06) * dt);
    } else if (this.speed > 2) {
      this.heading = wrapAngle(this.heading + rudderIn * dt * clamp(this.speed / 22, 0, 1) * 0.55);
    }

    // --- speed: thrust, drag, gravity along the flight path ----------------
    const flapDrag = this.flaps * 0.55;
    let accel = power * 11.5 - 0.0038 * this.speed * this.speed - flapDrag * clamp(this.speed / 40, 0, 1);
    accel -= GRAVITY * Math.sin(this.pitch) * (this.onGround ? 0.25 : 1);
    if (this.onGround) {
      accel -= this.speed * 0.045 + (input.brake ? 7.5 : 0) + (power < 0.05 ? 1.6 : 0);
    }
    this.speed = clamp(this.speed + accel * dt, 0, PLANE.maxSpeed);

    // --- vertical motion ----------------------------------------------------
    const liftSink = this.stall ? 7.5 : clamp((stallSpeed + 6 - this.speed) * 0.22, 0, 3.2);
    // Ground effect: the wing floats on its own cushion in the last metres,
    // which is what makes a gentle ski touchdown possible at all.
    const groundEffect = this.heightAboveGround < 15 ? 0.5 : 1;
    const targetVy = this.onGround ? 0
      : this.speed * Math.sin(this.pitch) - liftSink * groundEffect - this.icing * 1.6;
    this.vy = lerp(this.vy, targetVy, 1 - Math.exp(-dt * 2.4));

    // --- position, with wind drift once airborne ----------------------------
    const fwd = headingVector(this.heading);
    const wind = this.windNow();
    const drift = this.onGround ? 0 : 1;
    this.pos.x += (fwd.x * this.speed + wind.x * drift) * dt;
    this.pos.z += (fwd.z * this.speed + wind.z * drift) * dt;
    this.pos.y += this.vy * dt;
    this.pos.x = clamp(this.pos.x, -WORLD.bound - 700, WORLD.bound + 700);
    this.pos.z = clamp(this.pos.z, -WORLD.bound - 700, WORLD.bound + 700);

    this.updateGroundContact(dt, input);
    this.updateCrates(dt);
    this.updateObjective();

    const ahead = { x: this.pos.x + fwd.x * this.speed * 6, z: this.pos.z + fwd.z * this.speed * 6 };
    this.terrainWarning = !this.onGround && this.pos.y < terrainHeight(ahead.x, ahead.z) + 55;

    if (this.mission.timeLimit > 0 && this.time > this.mission.timeLimit && !this.finished) {
      this.finish(false, 'The storm window closed. The camps will have to hold on until the next clear night.');
    }
    if (this.fuel <= 0 && this.onGround && this.speed < 1 && this.airborneOnce && !this.finished) {
      const home = isOnRunway(this.pos.x, this.pos.z);
      this.finish(home && !this.objective, home
        ? 'Tanks dry on the home strip — you made it back on fumes.'
        : 'Out of fuel and stopped on the ice, far from the strip. A dogsled is coming, slowly.');
    }
  }

  updateGroundContact(dt, input) {
    const ground = this.groundHeight + PLANE.gearHeight;
    if (this.onGround) {
      this.pos.y = ground;
      // Rolling out and stopping on the strip completes the landing even
      // when the touchdown itself was fast.
      if (this.objective && this.objective.kind === 'land' && this.airborneOnce &&
          isOnRunway(this.pos.x, this.pos.z) && this.speed < 18) {
        this.completeObjective('Home. Skis on the strip and the hangar lights ahead.');
        return;
      }
      const canFly = this.speed > PLANE.rotateSpeed - this.flaps * 2.5 && this.pitch > 0.1;
      if (canFly) {
        this.onGround = false;
        this.airborneOnce = true;
        this.vy = Math.max(this.vy, 2.2);
        this.emit('takeoff');
        this.say(this.objective ? `Airborne. Next: ${objectiveTarget(this.objective).name}.` : 'Airborne. The fjord is yours.');
      }
      return;
    }
    if (this.pos.y > ground) return;
    // Touchdown: grade it by sink, speed, bank and where the skis meet ice.
    const sink = -this.vy;
    const slope = terrainSlope(this.pos.x, this.pos.z);
    const onStrip = isOnRunway(this.pos.x, this.pos.z);
    this.pos.y = ground;
    if (sink > 6.5 || this.speed > 62 || Math.abs(this.roll) > 0.75 || slope > 0.55) {
      this.hull = Math.max(0, this.hull - (sink > 9 || slope > 0.8 ? 100 : 55));
      this.emit('crash', { sink });
      if (this.hull <= 0) {
        this.finish(false, slope > 0.55
          ? 'You flew into the mountainside. The aurora keeps the watch now.'
          : 'The skis dug in and the aeroplane cartwheeled on the ice.');
        return;
      }
      this.say('A brutal arrival — bent skis, cracked cowling. She still flies, barely.');
    } else {
      const quality = sink < 1.6 && this.speed < 40 && Math.abs(this.roll) < 0.18 ? 'greased'
        : sink < 3.2 ? 'firm' : 'heavy';
      this.landingGrade = quality;
      this.hull = Math.max(0, this.hull - (quality === 'heavy' ? 14 : quality === 'firm' ? 4 : 0));
      this.emit('touchdown', { quality, onStrip });
      if (onStrip) this.score += quality === 'greased' ? 300 : quality === 'firm' ? 200 : 90;
    }
    this.onGround = true;
    this.vy = 0; this.pitch = 0; this.roll = lerp(this.roll, 0, 0.8);
    if (this.objective && this.objective.kind === 'land' && onStrip && this.speed < 46) {
      this.completeObjective('Home. Skis on the strip and the hangar lights ahead.');
    }
  }

  updateCrates(dt) {
    const wind = this.windNow();
    for (const crate of this.fallingCrates) {
      crate.vy = Math.max(crate.vy - GRAVITY * 0.62 * dt, -16); // parachute
      crate.vx = lerp(crate.vx, wind.x * 0.85, dt * 1.05);
      crate.vz = lerp(crate.vz, wind.z * 0.85, dt * 1.05);
      crate.x += crate.vx * dt; crate.z += crate.vz * dt; crate.y += crate.vy * dt;
      crate.spin += dt * 2;
      const ground = terrainHeight(crate.x, crate.z) + 1;
      if (crate.y <= ground && !crate.landed) {
        crate.y = ground; crate.landed = true;
        this.judgeCrate(crate);
      }
    }
    this.fallingCrates = this.fallingCrates.filter((c) => !c.landed || this.time - (c.landedAt || 0) < 4);
    for (const c of this.fallingCrates) if (c.landed && !c.landedAt) c.landedAt = this.time;
  }

  judgeCrate(crate) {
    const objective = this.objective;
    if (objective && objective.kind === 'drop') {
      const camp = CAMPS[objective.ref];
      const miss = distance2d(crate.x, crate.z, camp.x, camp.z);
      if (miss < 215) {
        const points = Math.round(500 * (1 - miss / 250)) + 150;
        this.score += points;
        this.bestDrop = this.bestDrop === null ? miss : Math.min(this.bestDrop, miss);
        this.emit('crateHit', { miss, points });
        this.completeObjective(`Crate down ${Math.round(miss)} m from ${camp.name}. Flares are going up — they have it.`);
        return;
      }
      this.emit('crateMiss', { miss });
      this.say(`That crate buried itself ${Math.round(miss)} m from ${camp.name}. Line up into wind and drop earlier.`);
    } else {
      this.emit('crateMiss', { miss: -1 });
      this.say('A crate into the snow for nobody. Save them for the camps.');
    }
  }

  updateObjective() {
    const objective = this.objective;
    if (!objective || this.onGround) return;
    if (objective.kind === 'ring') {
      const ring = RINGS[objective.ref];
      const dist = distance2d(this.pos.x, this.pos.z, ring.x, ring.z);
      const heightOff = Math.abs(this.pos.y - ring.alt);
      if (dist < ring.radius && heightOff < ring.radius * 0.92) {
        this.ringsThreaded++;
        const centred = 1 - Math.sqrt(dist * dist + heightOff * heightOff) / (ring.radius * 1.35);
        const points = 250 + Math.round(350 * clamp(centred, 0, 1));
        this.score += points;
        this.emit('ring', { points });
        this.completeObjective(`${ring.name} threaded clean. The beacon crew blinks twice: well flown.`);
      }
    }
  }

  completeObjective(text) {
    this.objectiveIndex++;
    this.say(text);
    if (this.objectiveIndex >= this.mission.objectives.length && this.mission.objectives.length > 0) {
      const timeBonus = this.mission.timeLimit > 0
        ? Math.max(0, Math.round((this.mission.timeLimit - this.time) * 0.8)) : 0;
      this.score += timeBonus + Math.round(this.hull * 2) + Math.round(this.fuel * 3);
      this.finish(true, text);
    } else if (this.objective) {
      const next = objectiveTarget(this.objective);
      this.say(`${text} Next: ${next.name}.`);
    }
  }

  finish(won, reason) {
    if (this.finished) return;
    this.finished = true; this.won = won; this.endReason = reason;
    this.emit(won ? 'win' : 'lose');
  }

  grade() {
    if (!this.won) return '—';
    if (this.score >= 1900 && this.hull > 85) return 'S';
    if (this.score >= 1400) return 'A';
    if (this.score >= 900) return 'B';
    return 'C';
  }

  objectiveInfo() {
    const target = objectiveTarget(this.objective);
    if (!target) return null;
    return {
      ...target,
      kind: this.objective.kind,
      distance: distance2d(this.pos.x, this.pos.z, target.x, target.z),
      bearing: bearingTo(this.pos.x, this.pos.z, target.x, target.z),
      relativeBearing: wrapAngle(bearingTo(this.pos.x, this.pos.z, target.x, target.z) - this.heading),
    };
  }
}
