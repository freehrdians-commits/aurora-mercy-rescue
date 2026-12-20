// Aurora Mercy renderer: a small software 3D pipeline on a 2D canvas.
// Sky, aurora, a heightfield fjord, lit ice strip, beacon rings, camps and
// the ski-plane itself are all projected by hand — no library, no assets,
// nothing loaded over the network. Chase and cockpit cameras share it.

import { CAMPS, RINGS, WORLD } from './config.js';
import { clamp, headingVector, lerp, scatterCabins, scatterTrees, seededRandom, terrainHeight, wrapAngle } from './terrain.js';

function mix(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
function css(c, alpha = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
}
const ICE = [118, 165, 188];
const ICE_DARK = [74, 116, 142];
const SNOW = [206, 226, 238];
const SHORE = [150, 178, 198];
const ROCK = [66, 84, 106];
const PEAK = [226, 238, 246];
const FOG = [24, 54, 72];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.trees = scatterTrees();
    this.cabins = scatterCabins();
    const rand = seededRandom(4242);
    this.stars = Array.from({ length: 340 }, () => ({
      az: rand() * Math.PI * 2, el: 0.06 + rand() * 1.25,
      r: 0.6 + rand() * 1.5, tw: rand() * Math.PI * 2,
    }));
    this.snowflakes = Array.from({ length: 260 }, () => ({
      x: rand(), y: rand(), s: 0.4 + rand(), drift: rand() * Math.PI * 2,
    }));
    this.cam = { heading: 0, pitch: 0, roll: 0, x: 0, y: 40, z: 3600 };
    this.view = 'chase'; // or 'cockpit'
    this.shake = 0;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    }
    this.w = w; this.h = h; this.dpr = dpr;
  }

  // Build the camera basis for this frame and remember the projection.
  setupCamera(sortie, dt) {
    const chase = this.view === 'chase';
    const fwd = headingVector(sortie.heading);
    const back = chase ? 36 : -2;
    const lift = chase ? 12.5 : 2.6;
    const target = {
      x: sortie.pos.x - fwd.x * back,
      y: sortie.pos.y + lift,
      z: sortie.pos.z - fwd.z * back,
      heading: sortie.heading,
      pitch: chase ? sortie.pitch * 0.5 - 0.055 : sortie.pitch,
      roll: chase ? sortie.roll * 0.52 : sortie.roll,
    };
    const k = dt > 0 ? 1 - Math.exp(-dt * 7) : 1;
    this.cam.heading += wrapAngle(target.heading - this.cam.heading) * k;
    this.cam.pitch = lerp(this.cam.pitch, target.pitch, k);
    this.cam.roll = lerp(this.cam.roll, target.roll, k);
    this.cam.x = lerp(this.cam.x, target.x, dt > 0 ? 1 - Math.exp(-dt * 14) : 1);
    this.cam.y = lerp(this.cam.y, target.y, dt > 0 ? 1 - Math.exp(-dt * 10) : 1);
    this.cam.z = lerp(this.cam.z, target.z, dt > 0 ? 1 - Math.exp(-dt * 14) : 1);
    const ground = terrainHeight(this.cam.x, this.cam.z) + 4;
    if (this.cam.y < ground) this.cam.y = ground;

    const { heading: h, pitch: p, roll: r } = this.cam;
    this.fwd = { x: Math.sin(h) * Math.cos(p), y: Math.sin(p), z: -Math.cos(h) * Math.cos(p) };
    const right0 = { x: Math.cos(h), y: 0, z: Math.sin(h) };
    const up0 = {
      x: right0.y * this.fwd.z - right0.z * this.fwd.y,
      y: right0.z * this.fwd.x - right0.x * this.fwd.z,
      z: right0.x * this.fwd.y - right0.y * this.fwd.x,
    };
    this.right = {
      x: right0.x * Math.cos(r) - up0.x * Math.sin(r),
      y: right0.y * Math.cos(r) - up0.y * Math.sin(r),
      z: right0.z * Math.cos(r) - up0.z * Math.sin(r),
    };
    this.up = {
      x: right0.x * Math.sin(r) + up0.x * Math.cos(r),
      y: right0.y * Math.sin(r) + up0.y * Math.cos(r),
      z: right0.z * Math.sin(r) + up0.z * Math.cos(r),
    };
    this.focal = this.h * 0.92;
    this.cx = this.w / 2;
    this.cy = this.h * (chase ? 0.46 : 0.5);
    if (this.shake > 0.01) {
      this.cx += (Math.random() - 0.5) * this.shake * 22;
      this.cy += (Math.random() - 0.5) * this.shake * 16;
      this.shake *= Math.exp(-dt * 5);
    }
  }

  project(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const cz = dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z;
    if (cz < 2) return null;
    const cxv = dx * this.right.x + dy * this.right.y + dz * this.right.z;
    const cyv = dx * this.up.x + dy * this.up.y + dz * this.up.z;
    return {
      x: this.cx + (cxv / cz) * this.focal,
      y: this.cy - (cyv / cz) * this.focal,
      depth: cz,
      scale: this.focal / cz,
    };
  }

  draw(sortie, dt, screen) {
    this.resize();
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.setupCamera(sortie, screen === 'title' ? 0 : dt);
    this.drawSky(sortie);
    this.drawTerrain();
    this.drawGroundObjects(sortie);
    this.drawRings(sortie);
    this.drawCrates(sortie);
    if (this.view === 'chase') this.drawSearchlight(sortie);
    if (screen !== 'title') {
      if (this.view === 'chase') this.drawAircraft(sortie);
      else this.drawCockpit(sortie);
    } else if (this.view === 'chase') {
      this.drawAircraft(sortie);
    }
    this.drawSnow(sortie, dt);
    // Vignette to seat the night in.
    const grad = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.42, this.w / 2, this.h / 2, this.h * 0.95);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(2,8,16,0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);
  }

  drawSky(sortie) {
    const ctx = this.ctx, w = this.w, h = this.h;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#020a18');
    sky.addColorStop(0.42, '#0a2438');
    sky.addColorStop(0.72, '#17445a');
    sky.addColorStop(1, '#1d5064');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Stars, fixed to the sky sphere so turns sweep them past.
    for (const star of this.stars) {
      const rel = wrapAngle(star.az - this.cam.heading);
      if (Math.abs(rel) > 1.15) continue;
      const x = this.cx + Math.tan(rel) * this.focal;
      const y = this.cy - Math.tan(star.el - this.cam.pitch) * this.focal;
      if (y < -4 || y > h * 0.72) continue;
      const tw = 0.55 + 0.45 * Math.sin(sortie.time * 2.2 + star.tw);
      ctx.fillStyle = `rgba(220,238,255,${0.75 * tw})`;
      ctx.beginPath(); ctx.arc(x, y, star.r, 0, Math.PI * 2); ctx.fill();
    }

    // Moon, north-west and high.
    const moonRel = wrapAngle(-0.85 - this.cam.heading);
    if (Math.abs(moonRel) < 1.1) {
      const mx = this.cx + Math.tan(moonRel) * this.focal;
      const my = this.cy - Math.tan(0.62 - this.cam.pitch) * this.focal;
      const glow = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
      glow.addColorStop(0, 'rgba(210,232,255,0.5)');
      glow.addColorStop(1, 'rgba(210,232,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(mx - 90, my - 90, 180, 180);
      ctx.fillStyle = '#e8f2fb';
      ctx.beginPath(); ctx.arc(mx, my, 21, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(170,195,218,0.55)';
      ctx.beginPath(); ctx.arc(mx - 7, my + 4, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(mx + 8, my - 7, 3.2, 0, Math.PI * 2); ctx.fill();
    }

    // Aurora: three breathing ribbons, additive over the stars.
    const strength = sortie.mission.aurora;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ribbons = [
      { base: 0.1, amp: 46, thick: 120, hue: '64,255,170', speed: 0.11, alpha: 0.34 },
      { base: 0.2, amp: 62, thick: 86, hue: '52,220,255', speed: 0.07, alpha: 0.26 },
      { base: 0.05, amp: 34, thick: 150, hue: '150,110,255', speed: 0.05, alpha: 0.16 },
    ];
    for (const rb of ribbons) {
      const top = [], bottom = [];
      for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        const x = t * w;
        const wave = Math.sin(t * 5.2 + sortie.time * rb.speed * 6 + this.cam.heading * 1.6) * rb.amp +
          Math.sin(t * 11 - sortie.time * rb.speed * 9) * rb.amp * 0.32;
        const y = h * rb.base + wave + Math.sin(this.cam.roll) * (t - 0.5) * -60;
        top.push([x, y]);
        bottom.push([x, y + rb.thick * (0.7 + 0.5 * Math.sin(t * 7 + sortie.time * 0.4))]);
      }
      const grad = ctx.createLinearGradient(0, h * rb.base - 30, 0, h * rb.base + rb.thick + 70);
      grad.addColorStop(0, `rgba(${rb.hue},0)`);
      grad.addColorStop(0.35, `rgba(${rb.hue},${rb.alpha * strength})`);
      grad.addColorStop(1, `rgba(${rb.hue},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (const p of top) ctx.lineTo(p[0], p[1]);
      for (let i = bottom.length - 1; i >= 0; i--) ctx.lineTo(bottom[i][0], bottom[i][1]);
      ctx.closePath(); ctx.fill();
      // Bright lower edge, the curtain hem.
      ctx.strokeStyle = `rgba(${rb.hue},${0.5 * strength})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      bottom.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
      ctx.stroke();
    }
    ctx.restore();
  }

  terrainColour(hgt, slope, shade, dist) {
    let base;
    if (hgt < 4) base = mix(ICE_DARK, ICE, clamp(hgt / 4, 0, 1));
    else if (hgt < 34) base = mix(SHORE, SNOW, (hgt - 4) / 30);
    else if (hgt < 300) base = mix(SNOW, ROCK, clamp(slope * 1.5 + (hgt - 34) / 700, 0, 0.85));
    else base = mix(ROCK, PEAK, clamp((hgt - 300) / 420, 0, 1) * (1 - clamp(slope, 0, 0.6)));
    const lit = mix(base, [255, 255, 255], clamp(shade - 0.62, 0, 0.22));
    const dark = mix(lit, [8, 22, 38], clamp(0.62 - shade, 0, 0.4));
    return css(mix(dark, FOG, clamp(dist / 8200, 0, 0.88)));
  }

  drawTerrain() {
    const ctx = this.ctx;
    const polys = [];
    const heightCache = new Map();
    const heightAt = (x, z) => {
      const key = `${x},${z}`;
      let v = heightCache.get(key);
      if (v === undefined) { v = terrainHeight(x, z); heightCache.set(key, v); }
      return v;
    };
    const grids = [
      { cell: 460, radius: 9000 },
      { cell: 128, radius: 2900 },
    ];
    for (const grid of grids) {
      const cx = Math.round(this.cam.x / grid.cell) * grid.cell;
      const cz = Math.round(this.cam.z / grid.cell) * grid.cell;
      const n = Math.ceil(grid.radius / grid.cell);
      for (let i = -n; i < n; i++) {
        for (let j = -n; j < n; j++) {
          const x0 = cx + i * grid.cell, z0 = cz + j * grid.cell;
          const dx = x0 + grid.cell / 2 - this.cam.x;
          const dz = z0 + grid.cell / 2 - this.cam.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > grid.radius) continue;
          if (grid.cell > 200 && dist < 2500) continue; // near grid covers it
          const corners = [
            [x0, z0], [x0 + grid.cell, z0],
            [x0 + grid.cell, z0 + grid.cell], [x0, z0 + grid.cell],
          ].map(([x, z]) => [x, heightAt(x, z), z]);
          const midH = (corners[0][1] + corners[1][1] + corners[2][1] + corners[3][1]) / 4;
          const slope = Math.max(
            Math.abs(corners[1][1] - corners[0][1]),
            Math.abs(corners[3][1] - corners[0][1]),
          ) / grid.cell;
          const shade = clamp(0.66 + (corners[0][1] - corners[2][1]) / (grid.cell * 1.6), 0.3, 1);
          polys.push({ corners, midH, slope, shade, dist });
        }
      }
    }
    // Painter: far cells first.
    polys.sort((a, b) => b.dist - a.dist);
    for (const poly of polys) {
      const pts = poly.corners.map(([x, y, z]) => this.project(x, y, z));
      if (pts.some((p) => !p)) continue;
      if (pts.every((p) => p.x < -80 || p.x > this.w + 80 || p.y < -80 || p.y > this.h + 80)) continue;
      ctx.fillStyle = this.terrainColour(poly.midH, poly.slope, poly.shade, poly.dist);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath(); ctx.fill();
    }
  }

  glowDot(p, radius, colour, alpha = 1) {
    const ctx = this.ctx;
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
    grad.addColorStop(0, colour.replace('A', String(alpha)));
    grad.addColorStop(1, colour.replace('A', '0'));
    ctx.fillStyle = grad;
    ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
  }

  drawGroundObjects(sortie) {
    const ctx = this.ctx;
    const items = [];
    const add = (x, z, draw) => {
      const d = Math.hypot(x - this.cam.x, z - this.cam.z);
      if (d < 9500) items.push({ d, draw });
    };
    add(WORLD.runway.x, WORLD.runway.z, () => this.drawRunway(sortie));
    add(WORLD.hangar.x, WORLD.hangar.z, () => this.drawHangar());
    add(WORLD.lighthouse.x, WORLD.lighthouse.z, () => this.drawLighthouse(sortie));
    for (const cabin of this.cabins) add(cabin.x, cabin.z, () => this.drawCabin(cabin));
    for (const camp of Object.values(CAMPS)) add(camp.x, camp.z, () => this.drawCamp(camp, sortie));
    items.sort((a, b) => b.d - a.d);
    for (const item of items) item.draw();
    this.drawTrees();
  }

  drawTrees() {
    const ctx = this.ctx;
    for (const tree of this.trees) {
      const d = Math.hypot(tree.x - this.cam.x, tree.z - this.cam.z);
      if (d > 3000 || d < 30) continue;
      const base = this.project(tree.x, tree.h, tree.z);
      const top = this.project(tree.x + tree.lean * 20, tree.h + 17 * tree.s, tree.z);
      if (!base || !top) continue;
      const width = Math.max(1.5, 7 * tree.s * base.scale * 0.14);
      ctx.fillStyle = d > 1600 ? 'rgba(18,48,58,0.85)' : 'rgba(13,42,48,0.95)';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(base.x - width, base.y);
      ctx.lineTo(base.x + width, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(210,230,242,0.5)';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x - width * 0.32, top.y + (base.y - top.y) * 0.3);
      ctx.lineTo(top.x + width * 0.32, top.y + (base.y - top.y) * 0.3);
      ctx.closePath(); ctx.fill();
    }
  }

  quad(points, fill) {
    const ctx = this.ctx;
    const pts = points.map(([x, y, z]) => this.project(x, y, z));
    if (pts.some((p) => !p)) return null;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath(); ctx.fill();
    return pts;
  }

  drawRunway(sortie) {
    const ctx = this.ctx;
    const rw = WORLD.runway;
    const y = 2.4;
    const hw = rw.width / 2, hl = rw.length / 2;
    this.quad([
      [rw.x - hw, y, rw.z - hl], [rw.x + hw, y, rw.z - hl],
      [rw.x + hw, y, rw.z + hl], [rw.x - hw, y, rw.z + hl],
    ], 'rgba(52,78,96,0.92)');
    // Centreline dashes and threshold bars.
    ctx.fillStyle = 'rgba(235,246,252,0.85)';
    for (let z = -hl + 50; z < hl - 40; z += 90) {
      this.quad([
        [rw.x - 1.6, y + 0.2, rw.z + z], [rw.x + 1.6, y + 0.2, rw.z + z],
        [rw.x + 1.6, y + 0.2, rw.z + z + 42], [rw.x - 1.6, y + 0.2, rw.z + z + 42],
      ], 'rgba(235,246,252,0.8)');
    }
    for (const end of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        this.quad([
          [rw.x + i * 11 - 3, y + 0.2, rw.z + end * (hl - 26)],
          [rw.x + i * 11 + 3, y + 0.2, rw.z + end * (hl - 26)],
          [rw.x + i * 11 + 3, y + 0.2, rw.z + end * (hl - 62)],
          [rw.x + i * 11 - 3, y + 0.2, rw.z + end * (hl - 62)],
        ], 'rgba(235,246,252,0.9)');
      }
    }
    // Edge lights: amber jewels down both sides, green at the far threshold.
    for (let z = -hl; z <= hl; z += 76) {
      for (const side of [-1, 1]) {
        const p = this.project(rw.x + side * (hw + 7), y + 2.5, rw.z + z);
        if (!p) continue;
        const r = clamp(90 * p.scale * 0.09, 2, 15);
        this.glowDot(p, r, 'rgba(255,190,90,A)', 0.85);
        ctx.fillStyle = '#ffd9a0';
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(r * 0.24, 1, 3.4), 0, Math.PI * 2); ctx.fill();
      }
    }
    const objective = sortie.objective;
    if (objective && objective.kind === 'land') {
      const p = this.project(rw.x, y + 130, rw.z);
      if (p) this.glowDot(p, 70, 'rgba(90,255,190,A)', 0.35 + 0.2 * Math.sin(sortie.time * 4));
    }
  }

  drawHangar() {
    const { x, z } = WORLD.hangar;
    const y = terrainHeight(x, z);
    const w = 58, d = 44, hgt = 22;
    this.quad([[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y + hgt, z - d / 2], [x - w / 2, y + hgt, z - d / 2]], '#5a3d34');
    this.quad([[x - w / 2, y + hgt, z - d / 2], [x + w / 2, y + hgt, z - d / 2], [x + w / 2, y + hgt + 8, z], [x - w / 2, y + hgt + 8, z]], '#7d5648');
    this.quad([[x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y + hgt, z + d / 2], [x + w / 2, y + hgt, z - d / 2]], '#4a332c');
    const door = this.project(x, y + 10, z - d / 2 - 0.5);
    if (door) this.glowDot(door, clamp(160 * door.scale * 0.09, 6, 60), 'rgba(255,205,120,A)', 0.8);
  }

  drawCabin(cabin) {
    const y = terrainHeight(cabin.x, cabin.z);
    const w = cabin.w, d = cabin.w * 0.8, hgt = 9;
    const cos = Math.cos(cabin.rot), sin = Math.sin(cabin.rot);
    const corner = (lx, ly, lz) => [cabin.x + lx * cos - lz * sin, y + ly, cabin.z + lx * sin + lz * cos];
    this.quad([corner(-w / 2, 0, -d / 2), corner(w / 2, 0, -d / 2), corner(w / 2, hgt, -d / 2), corner(-w / 2, hgt, -d / 2)], '#4c3a30');
    this.quad([corner(-w / 2 - 2, hgt, -d / 2 - 2), corner(w / 2 + 2, hgt, -d / 2 - 2), corner(w / 2 + 2, hgt + 5, 0), corner(-w / 2 - 2, hgt + 5, 0)], '#d7e6ef');
    this.quad([corner(w / 2, 0, -d / 2), corner(w / 2, 0, d / 2), corner(w / 2, hgt, d / 2), corner(w / 2, hgt, -d / 2)], '#3e2f27');
    if (cabin.lit) {
      const win = this.project(...corner(0, 5, -d / 2 - 0.4));
      if (win) {
        this.glowDot(win, clamp(70 * win.scale * 0.09, 3, 26), 'rgba(255,200,110,A)', 0.9);
        this.ctx.fillStyle = '#ffe2ae';
        const s = clamp(9 * win.scale * 0.09, 1, 5);
        this.ctx.fillRect(win.x - s / 2, win.y - s / 2, s, s);
      }
    }
  }

  drawLighthouse(sortie) {
    const ctx = this.ctx;
    const { x, z } = WORLD.lighthouse;
    const y = terrainHeight(x, z);
    const top = this.project(x, y + 64, z);
    const base = this.project(x, y, z);
    if (!top || !base) return;
    const width = clamp(26 * base.scale * 0.09, 2, 30);
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      ctx.fillStyle = i % 2 ? '#c8452c' : '#e9eef2';
      ctx.beginPath();
      ctx.moveTo(lerp(base.x - width, top.x - width * 0.55, t0), lerp(base.y, top.y, t0));
      ctx.lineTo(lerp(base.x + width, top.x + width * 0.55, t0), lerp(base.y, top.y, t0));
      ctx.lineTo(lerp(base.x + width, top.x + width * 0.55, t1), lerp(base.y, top.y, t1));
      ctx.lineTo(lerp(base.x - width, top.x - width * 0.55, t1), lerp(base.y, top.y, t1));
      ctx.closePath(); ctx.fill();
    }
    // Rotating beam sweeping the fjord.
    const beamAngle = sortie.time * 0.45;
    const beamEnd = this.project(x + Math.sin(beamAngle) * 1500, y + 30, z - Math.cos(beamAngle) * 1500);
    if (beamEnd) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createLinearGradient(top.x, top.y, beamEnd.x, beamEnd.y);
      grad.addColorStop(0, 'rgba(255,240,190,0.4)');
      grad.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(beamEnd.x, beamEnd.y - 26);
      ctx.lineTo(beamEnd.x, beamEnd.y + 26);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    this.glowDot(top, clamp(220 * top.scale * 0.09, 8, 70), 'rgba(255,240,190,A)', 0.95);
  }

  drawCamp(camp, sortie) {
    const ctx = this.ctx;
    const y = terrainHeight(camp.x, camp.z);
    const objective = sortie.objective;
    const isTarget = objective && objective.kind === 'drop' && objective.ref === camp.id;
    // Tents: three orange triangles with a stove glow.
    const tents = [[-26, 10], [18, -14], [42, 26]];
    for (const [ox, oz] of tents) {
      const a = this.project(camp.x + ox - 11, y, camp.z + oz);
      const b = this.project(camp.x + ox + 11, y, camp.z + oz);
      const c = this.project(camp.x + ox, y + 13, camp.z + oz);
      if (!a || !b || !c) continue;
      ctx.fillStyle = '#c65a28';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(240,248,252,0.85)';
      ctx.beginPath(); ctx.moveTo(c.x, c.y);
      ctx.lineTo(lerp(c.x, a.x, 0.4), lerp(c.y, a.y, 0.4));
      ctx.lineTo(lerp(c.x, b.x, 0.4), lerp(c.y, b.y, 0.4));
      ctx.closePath(); ctx.fill();
    }
    // Flare: a pulsing red-white beacon the crew fires as you approach.
    const flare = this.project(camp.x, y + 26 + Math.sin(sortie.time * 1.3) * 4, camp.z);
    if (flare) {
      const pulse = 0.65 + 0.35 * Math.sin(sortie.time * 6);
      this.glowDot(flare, clamp(340 * flare.scale * 0.09, 8, 90), 'rgba(255,110,70,A)', pulse);
      ctx.fillStyle = '#fff1e0';
      ctx.beginPath(); ctx.arc(flare.x, flare.y, clamp(14 * flare.scale * 0.09, 1.5, 5), 0, Math.PI * 2); ctx.fill();
    }
    if (isTarget) {
      // Light pillar so the drop zone reads from kilometres out.
      const bottom = this.project(camp.x, y, camp.z);
      const top = this.project(camp.x, y + 330, camp.z);
      if (bottom && top) {
        const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
        grad.addColorStop(0, 'rgba(255,170,80,0)');
        grad.addColorStop(1, 'rgba(255,170,80,0.34)');
        ctx.fillStyle = grad;
        const wdt = clamp(46 * bottom.scale * 0.09, 3, 42);
        ctx.fillRect(bottom.x - wdt / 2, top.y, wdt, bottom.y - top.y);
      }
      // Drop-zone ring on the ice.
      ctx.strokeStyle = 'rgba(255,190,100,0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const p = this.project(camp.x + Math.sin(a) * 150, y + 2, camp.z + Math.cos(a) * 150);
        if (!p) continue;
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }

  drawRings(sortie) {
    const ctx = this.ctx;
    for (const ring of Object.values(RINGS)) {
      const objective = sortie.objective;
      const isTarget = objective && objective.kind === 'ring' && objective.ref === ring.id;
      const right = { x: Math.cos(ring.heading), z: Math.sin(ring.heading) };
      ctx.save();
      if (isTarget) { ctx.shadowColor = 'rgba(80,255,200,0.9)'; ctx.shadowBlur = 18; }
      ctx.strokeStyle = isTarget ? 'rgba(110,255,205,0.98)' : 'rgba(120,200,220,0.4)';
      ctx.lineWidth = isTarget ? 7 : 4;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const px = ring.x + right.x * Math.cos(a) * ring.radius;
        const pz = ring.z + right.z * Math.cos(a) * ring.radius;
        const py = ring.alt + Math.sin(a) * ring.radius;
        const p = this.project(px, py, pz);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.restore();
      // Beacon beads around the rim, chasing each other on the target ring.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const p = this.project(
          ring.x + right.x * Math.cos(a) * ring.radius,
          ring.alt + Math.sin(a) * ring.radius,
          ring.z + right.z * Math.cos(a) * ring.radius,
        );
        if (!p) continue;
        const chase = isTarget ? 0.45 + 0.55 * Math.max(0, Math.sin(sortie.time * 7 - i * 0.9)) : 0.35;
        this.glowDot(p, clamp(120 * p.scale * 0.09, 3, 34), isTarget ? 'rgba(110,255,205,A)' : 'rgba(140,210,235,A)', chase);
      }
      if (isTarget) {
        const centre = this.project(ring.x, ring.alt, ring.z);
        if (centre) this.glowDot(centre, 60, 'rgba(110,255,205,A)', 0.22 + 0.12 * Math.sin(sortie.time * 4));
      }
    }
  }

  drawCrates(sortie) {
    const ctx = this.ctx;
    for (const crate of sortie.fallingCrates) {
      const p = this.project(crate.x, crate.y, crate.z);
      if (!p) continue;
      const s = clamp(30 * p.scale * 0.09, 2, 26);
      if (!crate.landed) {
        ctx.fillStyle = 'rgba(230,90,50,0.95)';
        ctx.beginPath();
        ctx.arc(p.x, p.y - s * 1.5, s * 1.25, Math.PI, 0);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(240,240,230,0.8)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x - s * 1.2, p.y - s * 1.5); ctx.lineTo(p.x, p.y);
        ctx.moveTo(p.x + s * 1.2, p.y - s * 1.5); ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a6a42';
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      ctx.strokeStyle = '#5d452a';
      ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
      this.glowDot(p, s * 2.2, 'rgba(255,190,100,A)', 0.55);
    }
  }

  drawSearchlight(sortie) {
    const ctx = this.ctx;
    const fwd = headingVector(sortie.heading);
    const groundX = sortie.pos.x + fwd.x * 260;
    const groundZ = sortie.pos.z + fwd.z * 260;
    const spot = this.project(groundX, terrainHeight(groundX, groundZ) + 2, groundZ);
    if (!spot || sortie.onGround) return;
    const origin = { x: this.cx, y: this.h * 0.64 };
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createLinearGradient(origin.x, origin.y, spot.x, spot.y);
    grad.addColorStop(0, 'rgba(255,244,200,0.34)');
    grad.addColorStop(1, 'rgba(255,244,200,0.05)');
    ctx.fillStyle = grad;
    const spread = clamp(160 * spot.scale * 0.09, 24, 150);
    ctx.beginPath();
    ctx.moveTo(origin.x - 14, origin.y);
    ctx.lineTo(spot.x - spread, spot.y);
    ctx.lineTo(spot.x + spread, spot.y);
    ctx.lineTo(origin.x + 14, origin.y);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    this.glowDot(spot, spread, 'rgba(255,244,200,A)', 0.4);
  }

  // The rescue ski-plane from behind and above: high wing, orange cowling,
  // twin skis, spinning prop disc, blinking nav lights.
  drawAircraft(sortie) {
    const ctx = this.ctx;
    const w = this.w, h = this.h;
    const scale = Math.min(w, h) / 720;
    ctx.save();
    ctx.translate(w / 2, h * 0.655 + Math.sin(sortie.time * 2.1) * 3 * scale - sortie.pitch * 26 * scale);
    ctx.rotate(-sortie.roll * 0.82);
    ctx.scale(scale, scale);
    const blink = (sortie.time % 1.4) < 0.12;

    // Skis and struts first, under everything.
    ctx.strokeStyle = '#2c3540'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 34, 34); ctx.lineTo(side * 62, 86); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(side * 10, 48); ctx.lineTo(side * 62, 86); ctx.stroke();
      ctx.fillStyle = '#39434f';
      ctx.beginPath();
      ctx.moveTo(side * 62 - 52, 96); ctx.lineTo(side * 62 + 58, 90);
      ctx.quadraticCurveTo(side * 62 + 76, 84, side * 62 + 70, 76);
      ctx.lineTo(side * 62 - 44, 84); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8f0f4';
      ctx.fillRect(side * 62 - 48, 88, 104, 4);
    }

    // Tailplane and fin, nearest the camera.
    ctx.fillStyle = '#d8542e';
    ctx.beginPath();
    ctx.moveTo(-118, 44); ctx.lineTo(118, 44); ctx.lineTo(88, 66); ctx.lineTo(-88, 66);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2f5f7';
    ctx.beginPath();
    ctx.moveTo(-118, 44); ctx.lineTo(-84, 44); ctx.lineTo(-70, 64); ctx.lineTo(-92, 65);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(118, 44); ctx.lineTo(84, 44); ctx.lineTo(70, 64); ctx.lineTo(92, 65);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c64524';
    ctx.beginPath();
    ctx.moveTo(-7, 52); ctx.lineTo(0, -34); ctx.lineTo(14, -30); ctx.lineTo(12, 52);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AM-1', 3, 26);

    // Fuselage tapering to the cowling.
    const bodyGrad = ctx.createLinearGradient(0, -70, 0, 70);
    bodyGrad.addColorStop(0, '#f6f8f9');
    bodyGrad.addColorStop(0.55, '#dfe7ec');
    bodyGrad.addColorStop(1, '#aebfcc');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -96);
    ctx.bezierCurveTo(30, -92, 40, -58, 38, -18);
    ctx.bezierCurveTo(36, 22, 24, 52, 10, 66);
    ctx.lineTo(-10, 66);
    ctx.bezierCurveTo(-24, 52, -36, 22, -38, -18);
    ctx.bezierCurveTo(-40, -58, -30, -92, 0, -96);
    ctx.closePath(); ctx.fill();
    // Rescue cheatline.
    ctx.fillStyle = '#e05a2b';
    ctx.beginPath();
    ctx.moveTo(-38, 6); ctx.quadraticCurveTo(0, 20, 38, 6);
    ctx.lineTo(37, 22); ctx.quadraticCurveTo(0, 36, -37, 22);
    ctx.closePath(); ctx.fill();

    // Cabin windows, lit warm against the night.
    ctx.fillStyle = '#ffd98f';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 21, -34, 11, 15, side * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(90,60,30,0.55)';
    ctx.beginPath(); ctx.ellipse(0, -40, 15, 17, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe7b3';
    ctx.beginPath(); ctx.ellipse(-4, -44, 8, 11, -0.2, 0, Math.PI * 2); ctx.fill();

    // High wing with struts and tip tanks.
    ctx.strokeStyle = '#39434f'; ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 30, 26); ctx.lineTo(side * 168, -30); ctx.stroke();
    }
    const wingGrad = ctx.createLinearGradient(-260, 0, 260, 0);
    wingGrad.addColorStop(0, '#cfdde6');
    wingGrad.addColorStop(0.5, '#f4f8fa');
    wingGrad.addColorStop(1, '#cfdde6');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-262, -44); ctx.lineTo(262, -44); ctx.lineTo(238, -12); ctx.lineTo(-238, -12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e05a2b';
    ctx.beginPath(); ctx.moveTo(-262, -44); ctx.lineTo(-206, -44); ctx.lineTo(-196, -12); ctx.lineTo(-238, -12); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(262, -44); ctx.lineTo(206, -44); ctx.lineTo(196, -12); ctx.lineTo(238, -12); ctx.closePath(); ctx.fill();
    // Aileron hinge lines.
    ctx.strokeStyle = 'rgba(70,90,105,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-196, -16); ctx.lineTo(-96, -16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(196, -16); ctx.lineTo(96, -16); ctx.stroke();

    // Cowling and prop disc ahead of the wing.
    ctx.fillStyle = '#d8542e';
    ctx.beginPath(); ctx.ellipse(0, -88, 27, 19, 0, 0, Math.PI * 2); ctx.fill();
    const propAlpha = 0.1 + sortie.throttle * 0.22;
    ctx.fillStyle = `rgba(220,235,245,${propAlpha})`;
    ctx.beginPath(); ctx.ellipse(0, -100, 92, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(240,248,252,${propAlpha + 0.18})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -100, 92, 15, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#2c3540';
    ctx.beginPath(); ctx.ellipse(0, -100, 9, 7, 0, 0, Math.PI * 2); ctx.fill();

    // Nav lights: red left, green right, white strobe on the tail.
    const light = (x, y, colour, on) => {
      if (!on) return;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, 26);
      grad.addColorStop(0, colour);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - 26, y - 26, 52, 52);
    };
    light(-258, -30, 'rgba(255,60,50,0.95)', true);
    light(258, -30, 'rgba(60,255,140,0.95)', true);
    light(0, 58, 'rgba(255,255,255,0.95)', blink);
    ctx.restore();
  }

  // Cockpit: nose and prop over a lit instrument panel, yoke answering
  // the pilot's hands.
  drawCockpit(sortie) {
    const ctx = this.ctx, w = this.w, h = this.h;
    const horizonY = h * 0.52;
    // Nose: a low cowling hump, not a dome — the strip stays in view.
    const noseGrad = ctx.createLinearGradient(0, h * 0.68, 0, h * 0.82);
    noseGrad.addColorStop(0, '#e05a2b');
    noseGrad.addColorStop(1, '#9c3a1e');
    ctx.fillStyle = noseGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.4, h * 0.8);
    ctx.quadraticCurveTo(w * 0.5, h * 0.685, w * 0.6, h * 0.8);
    ctx.lineTo(w * 0.6, h * 0.83); ctx.lineTo(w * 0.4, h * 0.83);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,180,0.35)';
    ctx.beginPath(); ctx.ellipse(w / 2, h * 0.725, w * 0.045, h * 0.012, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(220,235,245,${0.08 + sortie.throttle * 0.16})`;
    ctx.beginPath(); ctx.ellipse(w / 2, h * 0.7, w * 0.115, h * 0.024, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(240,248,252,${0.14 + sortie.throttle * 0.2})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(w / 2, h * 0.7, w * 0.115, h * 0.024, 0, 0, Math.PI * 2); ctx.stroke();
    // Windshield pillars, from the top corners down to the panel.
    ctx.fillStyle = '#141c24';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.055, 0); ctx.lineTo(w * 0.13, h * 0.8); ctx.lineTo(w * 0.045, h * 0.8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w * 0.945, 0); ctx.lineTo(w * 0.87, h * 0.8); ctx.lineTo(w * 0.955, h * 0.8); ctx.closePath(); ctx.fill();
    void horizonY;
    // Panel.
    const panelY = h * 0.79;
    const panelGrad = ctx.createLinearGradient(0, panelY, 0, h);
    panelGrad.addColorStop(0, '#26313c');
    panelGrad.addColorStop(1, '#10161e');
    ctx.fillStyle = panelGrad;
    ctx.fillRect(0, panelY, w, h - panelY);
    ctx.fillStyle = 'rgba(255,190,110,0.16)';
    ctx.fillRect(0, panelY, w, 3);

    const gauge = (cx, label, value, fraction, colour = '#ffd98f') => {
      const r = Math.min(w, h) * 0.062;
      const cy = panelY + (h - panelY) * 0.48;
      ctx.fillStyle = '#0a0f16';
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = colour; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
        ctx.strokeStyle = 'rgba(230,240,248,0.75)'; ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
        ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
        ctx.stroke();
      }
      const needle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
      ctx.strokeStyle = '#ff7847'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(needle) * r * 0.78, cy + Math.sin(needle) * r * 0.78);
      ctx.stroke();
      ctx.fillStyle = '#e8f2f8';
      ctx.font = `bold ${Math.max(12, r * 0.34)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(value, cx, cy + r * 0.52);
      ctx.fillStyle = 'rgba(200,220,235,0.8)';
      ctx.font = `${Math.max(9, r * 0.24)}px system-ui, sans-serif`;
      ctx.fillText(label, cx, cy + r * 1.32);
    };
    gauge(w * 0.2, 'KNOTS', String(Math.round(sortie.speedKt)), sortie.speedKt / 170);
    gauge(w * 0.35, 'ALT FT', String(Math.round(sortie.altitudeFt)), (sortie.altitudeFt % 1000) / 1000, '#8fe8ff');
    gauge(w * 0.65, 'HEADING', String(Math.round(sortie.headingDeg)).padStart(3, '0') + '°', sortie.headingDeg / 360, '#9dffc8');
    gauge(w * 0.8, 'FUEL', String(Math.round(sortie.fuel)), sortie.fuel / 100, sortie.fuel < 20 ? '#ff7a5c' : '#ffd98f');

    // Artificial horizon in the middle.
    const hx = w * 0.5, hy = panelY + (h - panelY) * 0.48, hr = Math.min(w, h) * 0.062;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(sortie.roll);
    const pitchPx = sortie.pitch * hr * 1.6;
    ctx.fillStyle = '#2b6a8c'; ctx.fillRect(-hr * 1.4, -hr * 1.4 + pitchPx, hr * 2.8, hr * 1.4);
    ctx.fillStyle = '#e8f0f4'; ctx.fillRect(-hr * 1.4, pitchPx, hr * 2.8, hr * 1.4);
    ctx.restore();
    ctx.strokeStyle = '#ffd98f'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(hx - hr * 0.62, hy); ctx.lineTo(hx - hr * 0.18, hy);
    ctx.moveTo(hx + hr * 0.18, hy); ctx.lineTo(hx + hr * 0.62, hy);
    ctx.stroke();

    // Yoke, turning with the pilot.
    ctx.save();
    ctx.translate(w * 0.5, h * 0.97);
    ctx.rotate(sortie.roll * 0.7);
    ctx.strokeStyle = '#0c1118'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-w * 0.075, 0); ctx.quadraticCurveTo(0, -h * 0.045, w * 0.075, 0); ctx.stroke();
    ctx.restore();
    // Throttle quadrant.
    ctx.fillStyle = '#0a0f16';
    ctx.fillRect(w * 0.9, panelY + 14, 16, (h - panelY) * 0.62);
    ctx.fillStyle = '#ff7847';
    const leverY = panelY + 14 + (1 - sortie.throttle) * (h - panelY) * 0.62;
    ctx.beginPath(); ctx.arc(w * 0.9 + 8, leverY, 13, 0, Math.PI * 2); ctx.fill();
  }

  drawSnow(sortie, dt) {
    const amount = sortie.mission.snow;
    if (amount <= 0.02) return;
    const ctx = this.ctx;
    ctx.strokeStyle = `rgba(235,245,252,${0.25 + amount * 0.4})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const count = Math.floor(this.snowflakes.length * amount);
    for (let i = 0; i < count; i++) {
      const flake = this.snowflakes[i];
      flake.y += dt * (0.14 + flake.s * 0.22) * (1 + sortie.speed * 0.008);
      flake.x += dt * (Math.sin(sortie.time * 2 + flake.drift) * 0.02 - sortie.roll * 0.05);
      if (flake.y > 1) { flake.y -= 1; flake.x = Math.random(); }
      if (flake.x < 0) flake.x += 1; if (flake.x > 1) flake.x -= 1;
      const x = flake.x * this.w, y = flake.y * this.h;
      const len = 5 + flake.s * 9 + sortie.speed * 0.12;
      ctx.moveTo(x, y);
      ctx.lineTo(x - sortie.roll * len * 0.7, y + len);
    }
    ctx.stroke();
  }
}
