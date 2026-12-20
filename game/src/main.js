// Aurora Mercy — game loop and screen state machine.
// Title (mission board) -> flying -> pause / debrief. The simulation steps
// at a fixed 120 Hz substep so handling feels identical on any refresh rate;
// rendering and HUD read the same sortie the bot test flies headlessly.

import { RescueAudio } from './audio.js';
import { drawDebrief, drawHud, drawPause, drawTitle, missionCardRects } from './hud.js';
import { PilotInput } from './input.js';
import { Renderer } from './render.js';
import { stageShot } from './shots.js';
import { Sortie } from './sim.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = new Renderer(canvas);
const audio = new RescueAudio();
const input = new PilotInput(canvas, () => audio.ensure());

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');

let screen = 'title'; // title | play | pause | debrief
let missionIndex = 0;
let sortie = new Sortie(0);
let hoverIndex = -1;
let warnCooldown = 0;

// Title backdrop: the aeroplane parked on the strip, aurora overhead.
function parkForTitle() {
  sortie = new Sortie(missionIndex);
  sortie.pos = { x: 0, y: 4.2, z: 3420 };
  sortie.heading = -0.32;
  sortie.onGround = true;
  renderer.view = 'chase';
  renderer.cam.x = 46; renderer.cam.y = 26; renderer.cam.z = 3490;
  renderer.cam.heading = -0.5; renderer.cam.pitch = -0.04; renderer.cam.roll = 0;
}

function startMission(index) {
  missionIndex = index;
  sortie = new Sortie(index, 1000 + index * 17 + Math.floor(Math.random() * 500));
  screen = 'play';
  renderer.view = 'chase';
  renderer.cam.heading = sortie.heading;
  renderer.cam.x = sortie.pos.x; renderer.cam.y = sortie.pos.y + 12;
  renderer.cam.z = sortie.pos.z + 36;
  audio.ensure();
  audio.event('click');
  announce(`${sortie.mission.name}. ${sortie.mission.brief}`);
}

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

if (shotName) {
  const staged = stageShot(shotName);
  sortie = staged.sortie;
  screen = staged.screen;
  renderer.view = staged.view;
  renderer.cam.heading = sortie.heading;
  renderer.cam.pitch = sortie.pitch * 0.5;
  renderer.cam.roll = sortie.roll * 0.5;
  const back = staged.view === 'chase' ? 36 : -2;
  renderer.cam.x = sortie.pos.x - Math.sin(sortie.heading) * back;
  renderer.cam.z = sortie.pos.z + Math.cos(sortie.heading) * back;
  renderer.cam.y = sortie.pos.y + (staged.view === 'chase' ? 12.5 : 2.6);
} else {
  parkForTitle();
}

canvas.addEventListener('pointermove', (e) => {
  if (screen !== 'title') return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  hoverIndex = -1;
  for (const card of missionCardRects(rect.width, rect.height)) {
    if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) {
      hoverIndex = card.index;
    }
  }
  canvas.style.cursor = hoverIndex >= 0 ? 'pointer' : 'default';
});

let lastTime = performance.now();
let accumulator = 0;
const SUBSTEP = 1 / 120;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  const controls = input.controls();
  const flags = controls.flags;

  if (flags.mute) audio.toggleMute();
  if (flags.camera && (screen === 'play' || screen === 'pause')) {
    renderer.view = renderer.view === 'chase' ? 'cockpit' : 'chase';
    audio.event('click');
  }

  if (screen === 'title') {
    sortie.time += dt; // aurora and beacon animation behind the board
    for (let i = 0; i < 4; i++) {
      if (flags[`mission${i + 1}`]) startMission(i);
    }
    if (flags.click && hoverIndex >= 0) startMission(hoverIndex);
    if (flags.confirm) startMission(0);
  } else if (screen === 'play') {
    if (shotName) {
      // Screenshot staging holds its frame: render, never step.
    } else if (flags.pause) screen = 'pause';
    else if (flags.restart) startMission(missionIndex);
    else if (flags.escape) {
      if (sortie.mission.objectives.length === 0 && sortie.airborneOnce) {
        sortie.finish(true, 'A quiet circuit of the fjord, home before the aurora faded.');
        screen = 'debrief';
      } else { screen = 'title'; parkForTitle(); }
    } else {
      accumulator += dt;
      let first = true;
      while (accumulator >= SUBSTEP) {
        // One-shot actions fire on the first substep only.
        sortie.step(SUBSTEP, first ? controls : { ...controls, drop: false, flapsToggle: false });
        first = false;
        accumulator -= SUBSTEP;
      }
      for (const event of sortie.events) {
        audio.event(event.kind);
        if (event.kind === 'crash') renderer.shake = 1;
        if (event.kind === 'touchdown') renderer.shake = event.quality === 'greased' ? 0.15 : 0.45;
      }
      sortie.events.length = 0;
      warnCooldown -= dt;
      if ((sortie.stall || sortie.terrainWarning) && warnCooldown <= 0) {
        audio.event('warn');
        warnCooldown = 1.1;
      }
      if (sortie.finished) {
        screen = 'debrief';
        announce(sortie.won ? `Sortie complete. Score ${sortie.score}, grade ${sortie.grade()}.` : `Sortie lost. ${sortie.endReason}`);
      }
    }
  } else if (screen === 'pause') {
    if (flags.pause || flags.confirm) screen = 'play';
    else if (flags.restart) startMission(missionIndex);
    else if (flags.escape) { screen = 'title'; parkForTitle(); }
  } else if (screen === 'debrief') {
    if (flags.confirm || flags.restart) startMission(missionIndex);
    else if (flags.escape || flags.click) { screen = 'title'; parkForTitle(); }
  }

  audio.update(sortie);
  renderer.draw(sortie, screen === 'play' ? dt : 0, screen);
  const ctx = renderer.ctx;
  if (screen === 'title') drawTitle(ctx, renderer.w, renderer.h, sortie, hoverIndex);
  else {
    drawHud(ctx, renderer.w, renderer.h, sortie, renderer, renderer.view);
    if (screen === 'pause') drawPause(ctx, renderer.w, renderer.h);
    if (screen === 'debrief') drawDebrief(ctx, renderer.w, renderer.h, sortie);
  }
}

requestAnimationFrame(frame);

// A handle for automated play-testing in the browser console.
window.auroraMercy = {
  get sortie() { return sortie; },
  get screen() { return screen; },
  startMission,
  renderer,
};
