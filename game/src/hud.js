// Heads-up display and screens for Aurora Mercy. Altitude, speed and
// heading stay large and readable at a glance — the three numbers a rescue
// pilot (and a screenshot) lives by — with a compass tape, objective marker,
// minimap, warnings, and the title / briefing / debrief screens around them.

import { CAMPS, CONTROLS_TEXT, GAME_SUBTITLE, GAME_TITLE, MISSIONS, RINGS, WORLD } from './config.js';
import { clamp, fjordCentreX, wrapAngle } from './terrain.js';

const PANEL = 'rgba(6,18,30,0.72)';
const EDGE = 'rgba(130,220,235,0.55)';
const INK = '#eef7fc';
const DIM = 'rgba(195,220,235,0.85)';
const AMBER = '#ffc46b';
const MINT = '#7dffc4';

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill(); ctx.stroke();
}

function bar(ctx, x, y, w, label, fraction, colour) {
  ctx.fillStyle = DIM;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 9, 4); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x, y, w * clamp(fraction, 0, 1), 9, 4); ctx.fill();
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function drawHud(ctx, w, h, sortie, renderer, view) {
  const info = sortie.objectiveInfo();
  // --- big flight numbers, left and right ---------------------------------
  panel(ctx, 18, 18, 196, 118);
  ctx.textAlign = 'left';
  ctx.fillStyle = DIM; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('ALTITUDE', 34, 44);
  ctx.fillStyle = INK; ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(`${Math.round(sortie.altitudeFt).toLocaleString('en-US')}`, 34, 84);
  ctx.fillStyle = DIM; ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('FT', 168, 84);
  ctx.fillStyle = sortie.stall ? '#ff7a5c' : DIM; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('SPEED', 34, 110);
  ctx.fillStyle = sortie.stall ? '#ff7a5c' : INK; ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(`${Math.round(sortie.speedKt)}`, 104, 112);
  ctx.fillStyle = DIM; ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('KT', 160, 112);

  panel(ctx, w - 214, 18, 196, 118);
  ctx.fillStyle = DIM; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('HEADING', w - 198, 44);
  ctx.fillStyle = INK; ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(`${String(Math.round(sortie.headingDeg)).padStart(3, '0')}°`, w - 198, 84);
  ctx.fillStyle = DIM; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('CLIMB', w - 198, 110);
  const vsi = Math.round(sortie.vy * 196.85 / 10) * 10;
  ctx.fillStyle = INK; ctx.font = '800 23px system-ui, sans-serif';
  ctx.fillText(`${vsi > 0 ? '+' : ''}${vsi}`, w - 142, 112);
  ctx.fillStyle = DIM; ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('FT/M', w - 62, 112);

  // --- compass tape ---------------------------------------------------------
  const tapeW = Math.min(520, w * 0.44), tapeX = (w - tapeW) / 2;
  panel(ctx, tapeX, 16, tapeW, 46, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(tapeX, 16, tapeW, 46, 10); ctx.clip();
  const pxPerDeg = tapeW / 90;
  for (let deg = 0; deg < 360; deg += 15) {
    const rel = wrapAngle((deg - sortie.headingDeg) * Math.PI / 180) * 180 / Math.PI;
    if (Math.abs(rel) > 48) continue;
    const x = w / 2 + rel * pxPerDeg;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    ctx.strokeStyle = 'rgba(220,240,250,0.8)';
    ctx.lineWidth = cardinal ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x, cardinal ? 30 : 37); ctx.stroke();
    ctx.fillStyle = cardinal === 'N' ? AMBER : INK;
    ctx.font = `800 ${cardinal ? 17 : 12}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    if (cardinal || deg % 30 === 0) ctx.fillText(cardinal || String(deg / 10), x, 28);
  }
  if (info) {
    const rel = info.relativeBearing * 180 / Math.PI;
    if (Math.abs(rel) < 48) {
      const x = w / 2 + rel * pxPerDeg;
      ctx.fillStyle = MINT;
      ctx.beginPath();
      ctx.moveTo(x, 58); ctx.lineTo(x - 7, 46); ctx.lineTo(x + 7, 46);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2, 66); ctx.lineTo(w / 2 - 8, 54); ctx.lineTo(w / 2 + 8, 54);
  ctx.closePath(); ctx.fill();

  // --- objective banner -------------------------------------------------------
  if (info) {
    const verb = info.kind === 'ring' ? 'THREAD THE GATE' : info.kind === 'drop' ? 'DROP A CRATE · SPACE' : 'LAND ON THE ICE STRIP';
    const distText = info.distance > 950 ? `${(info.distance / 1000).toFixed(1)} KM` : `${Math.round(info.distance)} M`;
    panel(ctx, w / 2 - 250, 74, 500, 54, 12);
    ctx.textAlign = 'center';
    ctx.fillStyle = MINT; ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(verb, w / 2, 96);
    ctx.fillStyle = INK; ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText(`${info.name} · ${distText}`, w / 2, 120);
  } else if (sortie.mission.objectives.length === 0) {
    panel(ctx, w / 2 - 210, 74, 420, 44, 12);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK; ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText('FREE FLIGHT · ESC TO END SORTIE', w / 2, 102);
  }

  // --- aircraft state, bottom left (the cockpit panel shows these itself) ---
  const cockpit = view === 'cockpit';
  const stateY = h - 132;
  if (!cockpit) {
  panel(ctx, 18, stateY, 232, 114);
  bar(ctx, 34, stateY + 28, 198, `THROTTLE ${Math.round(sortie.throttle * 100)}%`, sortie.throttle, AMBER);
  bar(ctx, 34, stateY + 62, 198, `FUEL ${Math.round(sortie.fuel)}`, sortie.fuel / 100, sortie.fuel < 20 ? '#ff7a5c' : '#8fe8ff');
  bar(ctx, 34, stateY + 96, 198, `HULL ${Math.round(sortie.hull)}`, sortie.hull / 100, sortie.hull < 40 ? '#ff7a5c' : MINT);

  // --- sortie state, bottom centre -------------------------------------------
  panel(ctx, w / 2 - 230, h - 64, 460, 46, 12);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK; ctx.font = '700 17px system-ui, sans-serif';
  const clock = sortie.mission.timeLimit > 0
    ? `TIME LEFT ${formatTime(sortie.mission.timeLimit - sortie.time)}`
    : `TIME ${formatTime(sortie.time)}`;
  ctx.fillText(
    `${clock}   ·   CRATES ${sortie.crates}   ·   FLAPS ${['UP', 'HALF', 'FULL'][sortie.flaps]}   ·   SCORE ${sortie.score}`,
    w / 2, h - 35,
  );
  }

  // --- radio message ------------------------------------------------------------
  if (sortie.message && sortie.time - sortie.messageTime < 9) {
    ctx.font = '600 17px system-ui, sans-serif';
    const textW = Math.min(w - 80, ctx.measureText(sortie.message).width + 44);
    const messageY = cockpit ? h * 0.79 - 52 : h - 118;
    panel(ctx, (w - textW) / 2, messageY, textW, 38, 10);
    ctx.fillStyle = '#ffe2ae'; ctx.textAlign = 'center';
    ctx.fillText(sortie.message, w / 2, messageY + 24);
  }

  // --- warnings -------------------------------------------------------------------
  const warnings = [];
  if (sortie.stall) warnings.push(['STALL — NOSE DOWN, ADD POWER', '#ff7a5c']);
  if (sortie.terrainWarning) warnings.push(['TERRAIN AHEAD — CLIMB OR TURN', '#ff7a5c']);
  if (sortie.icing > 0.35) warnings.push(['ICING — DESCEND BELOW THE CLOUD', '#8fe8ff']);
  if (sortie.fuel < 18 && sortie.fuel > 0) warnings.push(['FUEL LOW', AMBER]);
  if (sortie.fuel <= 0) warnings.push(['ENGINE OUT — GLIDE FOR THE ICE', '#ff7a5c']);
  warnings.forEach(([text, colour], i) => {
    const y = 142 + i * 42;
    panel(ctx, w / 2 - 230, y, 460, 36, 9);
    ctx.fillStyle = colour; ctx.font = '800 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    if (Math.sin(sortie.time * 7) > -0.35) ctx.fillText(text, w / 2, y + 24);
  });

  if (!cockpit) drawMinimap(ctx, w, h, sortie);
  drawObjectiveMarker(ctx, w, h, sortie, renderer, info);
}

function drawObjectiveMarker(ctx, w, h, sortie, renderer, info) {
  if (!info || sortie.finished) return;
  const p = renderer.project(info.x, info.alt, info.z);
  const margin = 70;
  let x, y, onScreen = false;
  if (p && p.x > margin && p.x < w - margin && p.y > 150 && p.y < h - 150) {
    x = p.x; y = p.y; onScreen = true;
  } else {
    const angle = Math.atan2(
      p ? p.y - h / 2 : Math.sin(info.relativeBearing) * 0.4,
      p ? p.x - w / 2 : Math.sin(info.relativeBearing),
    );
    x = clamp(w / 2 + Math.cos(angle) * w * 0.36, margin, w - margin);
    y = clamp(h / 2 + Math.sin(angle) * h * 0.3, 170, h - 170);
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = MINT; ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(90,255,190,0.9)'; ctx.shadowBlur = 12;
  const s = onScreen ? 15 : 12;
  ctx.strokeRect(-s / 2, -s / 2, s, s);
  ctx.restore();
  ctx.fillStyle = MINT; ctx.font = '800 14px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(info.distance > 950 ? `${(info.distance / 1000).toFixed(1)} km` : `${Math.round(info.distance)} m`, x, y + 30);
}

function drawMinimap(ctx, w, h, sortie) {
  const size = 178, x0 = w - size - 18, y0 = h - size - 18;
  panel(ctx, x0, y0, size, size, 14);
  const toMap = (x, z) => [
    x0 + size / 2 + (x / 6200) * size / 2,
    y0 + size / 2 + (z / 6200) * size / 2,
  ];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y0, size, size, 14); ctx.clip();
  ctx.fillStyle = 'rgba(16,44,62,0.9)';
  ctx.fillRect(x0, y0, size, size);
  // Fjord channel.
  ctx.strokeStyle = 'rgba(140,200,228,0.75)';
  ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = -5600; z <= 5600; z += 400) {
    const [mx, my] = toMap(fjordCentreX(z), z);
    if (z === -5600) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.stroke();
  // Runway.
  const [rx, ry] = toMap(WORLD.runway.x, WORLD.runway.z);
  ctx.fillStyle = '#ffd98f';
  ctx.fillRect(rx - 2.5, ry - 9, 5, 18);
  ctx.fillStyle = DIM; ctx.font = '700 10px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('HOME', rx + 7, ry + 3);
  for (const camp of Object.values(CAMPS)) {
    const [mx, my] = toMap(camp.x, camp.z);
    ctx.fillStyle = '#ff9a5c';
    ctx.beginPath(); ctx.arc(mx, my, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  for (const ring of Object.values(RINGS)) {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.strokeStyle = 'rgba(125,255,196,0.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(mx, my, 4.4, 0, Math.PI * 2); ctx.stroke();
  }
  const info = sortie.objectiveInfo();
  if (info) {
    const [mx, my] = toMap(info.x, info.z);
    ctx.strokeStyle = MINT; ctx.lineWidth = 2;
    const pulse = 7 + Math.sin(sortie.time * 5) * 2;
    ctx.beginPath(); ctx.arc(mx, my, pulse, 0, Math.PI * 2); ctx.stroke();
  }
  // Own ship: a little arrow.
  const [px, py] = toMap(sortie.pos.x, sortie.pos.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(sortie.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = DIM; ctx.font = '800 11px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('N', x0 + size / 2, y0 + 15);
  ctx.restore();
}

// Mission cards on the title screen; main.js hit-tests clicks against the
// same rectangles this returns.
export function missionCardRects(w, h) {
  const cardW = Math.min(300, (w - 120) / 4);
  const totalW = cardW * 4 + 54;
  const startX = (w - totalW) / 2;
  const y = h * 0.56;
  return MISSIONS.map((mission, i) => ({
    mission, index: i,
    x: startX + i * (cardW + 18), y, w: cardW, h: 168,
  }));
}

export function drawTitle(ctx, w, h, sortie, hoverIndex) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(2,10,22,0.25)');
  grad.addColorStop(0.55, 'rgba(2,10,22,0.08)');
  grad.addColorStop(1, 'rgba(2,10,22,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = MINT; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('S K I - P L A N E   R E S C U E   ·   P O L A R   N I G H T', w / 2, h * 0.13);
  ctx.fillStyle = INK;
  ctx.font = `900 ${Math.min(96, w * 0.075)}px system-ui, sans-serif`;
  ctx.shadowColor = 'rgba(80,255,190,0.55)'; ctx.shadowBlur = 26;
  ctx.fillText(GAME_TITLE, w / 2, h * 0.13 + 78);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe2ae'; ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText(GAME_SUBTITLE, w / 2, h * 0.13 + 116);
  ctx.fillStyle = DIM; ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillText('Thread the beacon gates, drop crates to the camps by flare light, and land back on the ice.', w / 2, h * 0.13 + 146);

  for (const card of missionCardRects(w, h)) {
    const hover = card.index === hoverIndex;
    ctx.fillStyle = hover ? 'rgba(18,58,76,0.92)' : PANEL;
    ctx.strokeStyle = hover ? MINT : EDGE;
    ctx.lineWidth = hover ? 2.4 : 1.4;
    ctx.beginPath(); ctx.roundRect(card.x, card.y, card.w, card.h, 14); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = AMBER; ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText(card.mission.difficulty.toUpperCase(), card.x + 16, card.y + 28);
    ctx.fillStyle = INK; ctx.font = '800 19px system-ui, sans-serif';
    wrapText(ctx, card.mission.name, card.x + 16, card.y + 54, card.w - 32, 23, 2);
    ctx.fillStyle = DIM; ctx.font = '500 13.5px system-ui, sans-serif';
    wrapText(ctx, card.mission.brief, card.x + 16, card.y + 104, card.w - 32, 18, 3);
    ctx.fillStyle = MINT; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(`PRESS ${card.index + 1} OR CLICK TO FLY`, card.x + 16, card.y + card.h - 14);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(220,238,248,0.92)';
  ctx.font = '600 15px system-ui, sans-serif';
  CONTROLS_TEXT.forEach((line, i) => ctx.fillText(line, w / 2, h - 84 + i * 21));
  void sortie;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else line = trial;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

export function drawDebrief(ctx, w, h, sortie) {
  ctx.fillStyle = 'rgba(2,10,22,0.55)';
  ctx.fillRect(0, 0, w, h);
  const boxW = Math.min(680, w - 60), boxH = 430;
  const x = (w - boxW) / 2, y = (h - boxH) / 2;
  panel(ctx, x, y, boxW, boxH, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = sortie.won ? MINT : '#ff9a7a';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(sortie.won ? 'SORTIE COMPLETE' : 'SORTIE LOST', w / 2, y + 66);
  ctx.fillStyle = DIM; ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(sortie.mission.name, w / 2, y + 94);
  ctx.fillStyle = INK; ctx.font = '500 17px system-ui, sans-serif';
  wrapTextCentred(ctx, sortie.endReason, w / 2, y + 132, boxW - 90, 24);

  const rows = [
    ['Score', String(sortie.score)],
    ['Grade', sortie.grade()],
    ['Time', formatTime(sortie.time)],
    ['Gates threaded', String(sortie.ringsThreaded)],
    ['Best crate drop', sortie.bestDrop === null ? '—' : `${Math.round(sortie.bestDrop)} m from camp`],
    ['Landing', sortie.landingGrade || '—'],
    ['Hull / fuel left', `${Math.round(sortie.hull)} / ${Math.round(sortie.fuel)}`],
  ];
  ctx.font = '600 17px system-ui, sans-serif';
  rows.forEach(([label, value], i) => {
    const ry = y + 196 + i * 27;
    ctx.textAlign = 'left'; ctx.fillStyle = DIM;
    ctx.fillText(label, x + 70, ry);
    ctx.textAlign = 'right'; ctx.fillStyle = INK;
    ctx.fillText(value, x + boxW - 70, ry);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('ENTER — FLY IT AGAIN      ESC — MISSION BOARD', w / 2, y + boxH - 26);
}

function wrapTextCentred(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, cx, y + lines * lineHeight);
      lines++; line = word;
    } else line = trial;
  }
  if (line) ctx.fillText(line, cx, y + lines * lineHeight);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(2,10,22,0.6)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK; ctx.font = '900 48px system-ui, sans-serif';
  ctx.fillText('PAUSED', w / 2, h * 0.38);
  ctx.fillStyle = DIM; ctx.font = '600 17px system-ui, sans-serif';
  CONTROLS_TEXT.forEach((line, i) => ctx.fillText(line, w / 2, h * 0.38 + 52 + i * 25));
  ctx.fillStyle = AMBER; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('P — RESUME      R — RESTART      ESC — MISSION BOARD', w / 2, h * 0.38 + 52 + CONTROLS_TEXT.length * 25 + 22);
}
