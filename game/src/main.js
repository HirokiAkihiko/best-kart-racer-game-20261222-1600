// main.js — Grudge Circuit: race state, physics, AI rivals, items, camera,
// HUD and screens. The track remembers your rivals (ledger.js); this file
// is where those memories come back to race you.

import { TRACKS, buildTrack, roadDistance } from './tracks.js';
import { RIVALS, PLAYER, loadLedger, saveLedger, grudgeOf, recordResult, fmtTime } from './ledger.js';
import { drawKart, drawItemBox, roundRect, ITEMS } from './kartArt.js';
import { ensureAudio, engineSound, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;
canvas.width = W; canvas.height = H;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let ledger = loadLedger();
let trackDef = TRACKS[0];
let track = buildTrack(trackDef);
let state = 'menu'; // menu | countdown | race | finish
let karts = [], boxes = [], peels = [], shells = [], particles = [];
let keys = {}, mouse = { x: 0, y: 0 };
let raceTime = 0, countT = 0, lastCount = 4, banner = '', bannerT = 0;
let cam = { x: 0, y: 0, zoom: 0.55, shake: 0 };
let camOverride = null;
let finishOrder = [], playerBestLap = null, lapStart = 0, foundCut = false, cutAnnounced = false;
let time = 0, menuTrack = 0;

const player = () => karts[0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function angleDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

function makeKarts() {
  const defs = [PLAYER, ...RIVALS];
  return defs.map((d, i) => ({
    ...d, number: i + 1, isPlayer: i === 0, seed: i * 1.7 + 0.3,
    x: 0, y: 0, angle: 0, speed: 0, slip: 0, idx: 0, progress: 0, lap: 1,
    item: null, rouletteT: 0, boostT: 0, spinT: 0, starT: 0, shieldT: 0, shrinkT: 0,
    driftCharge: 0, drifting: false, driftDir: 0, offroad: false, onCut: false,
    finished: false, finishTime: 0, aiOffset: (i % 3 - 1) * 34, aiItemT: 3 + i, invulnT: 0,
    skill: d.skill || 1, pos: i + 1,
  }));
}

function placeOnGrid() {
  const s = track.samples, m = s.length;
  // Grid order: grudge rival on pole, player last — the ledger sets the grid.
  const grudge = grudgeOf(ledger);
  const rivalsSorted = karts.filter((k) => !k.isPlayer).sort((a, b) => {
    if (a.name === grudge) return -1; if (b.name === grudge) return 1;
    return b.skill - a.skill;
  });
  const order = [...rivalsSorted, player()];
  order.forEach((k, slot) => {
    const row = Math.floor(slot / 2), col = slot % 2;
    const back = 46 + row * 62 + col * 9;
    const idx = ((m - Math.round(back / (track.length / m))) % m + m) % m;
    const p = s[idx], lat = col === 0 ? -36 : 36;
    k.x = p.x + p.nx * lat; k.y = p.y + p.ny * lat;
    k.angle = Math.atan2(p.ty, p.tx);
    k.idx = idx; k.progress = -back / (track.length / m);
    k.speed = 0; k.lap = 1; k.finished = false; k.item = null;
    k.boostT = k.spinT = k.starT = k.shieldT = k.shrinkT = 0; k.driftCharge = 0;
  });
  boxes = [];
  for (const row of track.boxRows) {
    for (const lat of [-54, -18, 18, 54]) {
      boxes.push({ x: row.at.x + row.at.nx * lat, y: row.at.y + row.at.ny * lat, t: 0, seed: boxes.length * 0.9 });
    }
  }
  peels = []; shells = []; particles = []; finishOrder = [];
  raceTime = 0; playerBestLap = null; lapStart = 0; foundCut = false; cutAnnounced = false;
}

function startRace(trackIndex) {
  menuTrack = trackIndex;
  trackDef = TRACKS[trackIndex];
  track = buildTrack(trackDef);
  karts = makeKarts();
  placeOnGrid();
  state = 'countdown'; countT = 3.6; lastCount = 4;
  banner = trackDef.name + ' — ' + grudgeOf(ledger) + ' holds the grudge crown 👑';
  bannerT = 3.4;
  camOverride = null;
  ensureAudio();
}

function positions() {
  const sorted = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1; if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((k, i) => { k.pos = i + 1; });
  return sorted;
}

// Item boxes remember who leads: leaders get defence, the back gets comebacks,
// and a player owed by the ledger (grudge ahead) gets better odds still.
function dealItem(kart) {
  const pos = kart.pos, r = Math.random();
  const owed = kart.isPlayer && karts.some((k) => k.name === grudgeOf(ledger) && k.pos < kart.pos);
  if (pos === 1) return r < 0.45 ? 'peel' : r < 0.8 ? 'shield' : 'boost';
  if (pos <= 3) return r < 0.3 ? 'boost' : r < 0.58 ? 'shell' : r < 0.8 ? 'peel' : 'shield';
  if (pos <= 6) return r < 0.34 ? 'boost' : r < 0.62 ? 'shell' : r < 0.82 ? 'star' : 'shield';
  if (owed && r < 0.22) return 'bolt';
  return r < 0.3 ? 'boost' : r < 0.55 ? 'star' : r < 0.78 ? 'shell' : 'bolt';
}

function useItem(kart) {
  if (!kart.item || kart.spinT > 0) return;
  const item = kart.item; kart.item = null;
  if (item === 'boost') { kart.boostT = Math.max(kart.boostT, 1.5); if (kart.isPlayer) sfx.boost(); }
  if (item === 'star') { kart.starT = 6; kart.boostT = Math.max(kart.boostT, 2); }
  if (item === 'shield') kart.shieldT = 9;
  if (item === 'peel') {
    peels.push({ x: kart.x - Math.cos(kart.angle) * 42, y: kart.y - Math.sin(kart.angle) * 42, owner: kart.name });
  }
  if (item === 'shell') {
    const ahead = positions().filter((k) => k.pos < kart.pos && !k.finished);
    const target = ahead[ahead.length - 1] || null;
    shells.push({ x: kart.x + Math.cos(kart.angle) * 40, y: kart.y + Math.sin(kart.angle) * 40,
      angle: kart.angle, speed: 620, target, owner: kart.name, life: 7 });
    if (kart.isPlayer) sfx.shell();
  }
  if (item === 'bolt') {
    for (const k of karts) {
      if (k !== kart && k.pos < kart.pos && k.starT <= 0) { k.shrinkT = 5; k.speed *= 0.55; }
    }
    banner = '⚡ LEDGER BOLT — everyone ahead shrinks!'; bannerT = 2;
    if (kart.isPlayer) sfx.thunder();
  }
}

function hitKart(kart, byName) {
  if (kart.spinT > 0 || kart.invulnT > 0 || kart.finished) return;
  if (kart.starT > 0) return;
  if (kart.shieldT > 0) { kart.shieldT = 0; kart.invulnT = 1.2; burst(kart.x, kart.y, '#9be7ff', 14); return; }
  kart.spinT = 1.15; kart.speed *= 0.25; kart.invulnT = 1.6;
  burst(kart.x, kart.y, '#ffd23f', 16);
  if (kart.isPlayer) { ledger.hitsTaken++; saveLedger(ledger); sfx.hit(); cam.shake = 7; banner = '💥 ' + byName + ' got you — the ledger writes it down'; bannerT = 2.2; }
  else if (byName === 'YOU') { ledger.hitsDealt++; saveLedger(ledger); banner = '🎯 Direct hit on ' + kart.name + '!'; bannerT = 1.8; }
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 190;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.55 + Math.random() * 0.4, color, r: 2.5 + Math.random() * 3.5 });
  }
}

function updateKart(kart, dt, input) {
  const m = track.samples.length;
  for (const f of ['boostT', 'starT', 'shieldT', 'shrinkT', 'invulnT']) kart[f] = Math.max(0, kart[f] - dt);
  if (kart.rouletteT > 0) {
    kart.rouletteT -= dt;
    if (kart.rouletteT <= 0) { kart.item = dealItem(kart); if (kart.isPlayer) sfx.pickup(); }
  }
  const road = roadDistance(track, kart.x, kart.y, kart.idx);
  const delta = ((road.index - kart.idx + m * 1.5) % m) - m / 2;
  // Only trust sane deltas; shortcut jumps still move progress forward.
  if (Math.abs(delta) < m * 0.3) kart.progress += delta;
  kart.idx = road.index;
  kart.offroad = road.dist > trackDef.width / 2;
  kart.onCut = road.onCut && !kart.offroad;
  if (kart.isPlayer && kart.onCut && !foundCut) {
    foundCut = true;
    if (!cutAnnounced) { cutAnnounced = true; banner = '🗺 SHORTCUT FOUND: ' + trackDef.shortcut.label + ' — the ledger remembers'; bannerT = 2.6; sfx.lap(); }
  }
  const newLap = clamp(Math.floor(kart.progress / m) + 1, 1, trackDef.laps + 1);
  if (newLap !== kart.lap) {
    if (kart.isPlayer && kart.lap >= 1 && raceTime > 5) {
      const lapMs = (raceTime - lapStart) * 1000;
      if (!playerBestLap || lapMs < playerBestLap) playerBestLap = lapMs;
      lapStart = raceTime;
      if (newLap === trackDef.laps) { banner = '🏁 FINAL LAP — ' + grudgeOf(ledger) + ' is watching'; bannerT = 2.4; sfx.lap(); }
      else if (newLap <= trackDef.laps) { banner = 'LAP ' + newLap + ' / ' + trackDef.laps + '  ·  ' + fmtTime(lapMs); bannerT = 2; sfx.lap(); }
    }
    kart.lap = newLap;
  }
  if (!kart.finished && kart.progress >= trackDef.laps * m) {
    kart.finished = true; kart.finishTime = raceTime; finishOrder.push(kart.name);
    burst(kart.x, kart.y, kart.color, 30);
    if (kart.isPlayer) onPlayerFinish();
  }

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.angle += dt * 11;
    kart.speed = lerp(kart.speed, 0, dt * 3.2);
  } else {
    const shrinkCap = kart.shrinkT > 0 ? 0.62 : 1;
    let maxSpeed = (kart.isPlayer ? 438 : 438 * kart.skill) * shrinkCap;
    if (kart.boostT > 0) maxSpeed = 640 * shrinkCap;
    if (kart.offroad && kart.starT <= 0) maxSpeed = Math.min(maxSpeed, 205);
    const accel = kart.boostT > 0 ? 560 : 330;
    if (input.throttle) kart.speed += accel * dt;
    else kart.speed -= 150 * dt;
    if (input.brake) kart.speed -= 520 * dt;
    kart.speed = clamp(kart.speed, -120, maxSpeed);
    if (!input.throttle && kart.speed < 0) kart.speed = Math.min(0, kart.speed + 240 * dt);

    const steerPower = 2.55 * clamp(Math.abs(kart.speed) / 300, 0.25, 1) * (kart.speed < 0 ? -1 : 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0.1 && kart.speed > 240;
    if (wantDrift && !kart.drifting) { kart.drifting = true; kart.driftDir = Math.sign(input.steer); kart.driftCharge = 0; }
    if (kart.drifting) {
      if (!input.drift || kart.speed < 170) {
        // Release: charged drift becomes boost — drift with intent.
        if (kart.driftCharge > 1.15) { kart.boostT = Math.max(kart.boostT, 1.5); if (kart.isPlayer) { sfx.boost(); banner = '🔥 PERFECT DRIFT BOOST'; bannerT = 1.3; } }
        else if (kart.driftCharge > 0.45) { kart.boostT = Math.max(kart.boostT, 0.8); if (kart.isPlayer) sfx.boost(); }
        kart.drifting = false; kart.driftCharge = 0;
      } else {
        kart.driftCharge += dt;
        if (kart.isPlayer && kart.driftCharge > 1.15 && kart.driftCharge - dt <= 1.15) sfx.driftReady();
        kart.angle += kart.driftDir * steerPower * 1.28 * dt;
        kart.speed -= 26 * dt;
        if (Math.random() < 0.75) particles.push({ x: kart.x - Math.cos(kart.angle) * 24, y: kart.y - Math.sin(kart.angle) * 24,
          vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 50, life: 0.5, color: kart.driftCharge > 1.15 ? '#ff9f1c' : kart.driftCharge > 0.45 ? '#7ad7ff' : '#e8e8e8', r: 5 + Math.random() * 5 });
      }
    } else {
      kart.angle += input.steer * steerPower * dt;
    }
    kart.slip = lerp(kart.slip, kart.drifting ? kart.driftDir * 0.42 : 0, dt * 7);
  }
  const moveAngle = kart.angle - kart.slip * 0.55;
  kart.x += Math.cos(moveAngle) * kart.speed * dt;
  kart.y += Math.sin(moveAngle) * kart.speed * dt;
  kart.x = clamp(kart.x, -1150, 1150); kart.y = clamp(kart.y, -900, 900);

  // Boost pads
  for (const pad of track.pads) {
    if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 52 && kart.boostT < 0.4) {
      kart.boostT = 1.1; if (kart.isPlayer) sfx.boost();
    }
  }
  // Item boxes
  if (!kart.item && kart.rouletteT <= 0) {
    for (const b of boxes) {
      if (b.t <= 0 && Math.hypot(kart.x - b.x, kart.y - b.y) < 36) {
        b.t = 6; kart.rouletteT = 0.85;
        burst(b.x, b.y, '#ffe66d', 10);
        break;
      }
    }
  }
  // Peels
  for (const p of peels) {
    if (p.owner !== kart.name && Math.hypot(kart.x - p.x, kart.y - p.y) < 30) {
      p.dead = true; hitKart(kart, p.owner);
    }
  }
  peels = peels.filter((p) => !p.dead);
}

function aiInput(kart, dt) {
  const s = track.samples, m = s.length;
  const look = Math.round(16 + kart.speed * 0.075);
  const target = s[((kart.idx + look) % m + m) % m];
  const wobble = Math.sin(time * 0.5 + kart.seed * 3) * 22;
  const tx = target.x + target.nx * (kart.aiOffset + wobble);
  const ty = target.y + target.ny * (kart.aiOffset + wobble);
  const want = Math.atan2(ty - kart.y, tx - kart.x);
  const diff = angleDiff(want, kart.angle);
  // Rubber-band gently toward the player so comebacks stay possible.
  const gap = player().progress - kart.progress;
  const rubber = clamp(gap * 0.00055, -0.035, 0.05);
  const curveAhead = s[((kart.idx + 26) % m + m) % m].curve;
  const grudgeBoost = kart.name === grudgeOf(ledger) ? 0.012 : 0;
  kart.skillNow = kart.skill + rubber + grudgeBoost;
  const throttle = curveAhead < 0.62 || kart.speed < 300;
  kart.aiItemT -= dt;
  if (kart.item && kart.aiItemT <= 0) { useItem(kart); kart.aiItemT = 2.5 + Math.random() * 4; }
  return { throttle, brake: curveAhead > 0.85 && kart.speed > 360,
    steer: clamp(diff * 2.4, -1, 1), drift: curveAhead > 0.5 && kart.speed > 330 && Math.abs(diff) > 0.35 };
}

function playerInput() {
  return {
    throttle: !!(keys.ArrowUp || keys.KeyW),
    brake: !!(keys.ArrowDown || keys.KeyS),
    steer: (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0),
    drift: !!(keys.ShiftLeft || keys.ShiftRight || keys.Space),
  };
}

function onPlayerFinish() {
  const order = positions().map((k) => k.name);
  // Unfinished rivals rank by progress behind the player at the flag.
  recordResult(ledger, order, trackDef.id, playerBestLap, foundCut);
  state = 'finish';
  sfx.finish();
  banner = player().pos === 1 ? '🏆 YOU CROSS FIRST — the ledger bows' : '🏁 Finished P' + player().pos + ' — the ledger remembers';
  bannerT = 4;
  for (let i = 0; i < 90; i++) {
    particles.push({ x: player().x + (Math.random() - 0.5) * 500, y: player().y - 220 - Math.random() * 160,
      vx: (Math.random() - 0.5) * 70, vy: 90 + Math.random() * 130, life: 1.6 + Math.random(),
      color: ['#ff5d8f', '#ffe66d', '#00c2c7', '#2fbf71', '#ff9f1c'][i % 5], r: 3.5 + Math.random() * 3.5 });
  }
}

function update(dt) {
  time += dt;
  bannerT = Math.max(0, bannerT - dt);
  for (const b of boxes) b.t = Math.max(0, b.t - dt);
  particles = particles.filter((p) => (p.life -= dt) > 0);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; }

  if (state === 'countdown') {
    countT -= dt;
    const c = Math.ceil(countT);
    if (c !== lastCount && c >= 0) { lastCount = c; sfx.count(c === 0); }
    if (countT <= 0) { state = 'race'; banner = 'GO!'; bannerT = 1.1; lapStart = 0; }
  }
  if (state === 'race' || state === 'finish') {
    if (state === 'race') raceTime += dt;
    positions();
    for (const kart of karts) {
      if (kart.finished && !kart.isPlayer) { kart.speed = lerp(kart.speed, 180, dt); }
      const input = kart.isPlayer
        ? (state === 'race' ? playerInput() : { throttle: true, brake: false, steer: 0, drift: false })
        : aiInput(kart, dt);
      const savedSkill = kart.skill;
      if (!kart.isPlayer && kart.skillNow) kart.skill = kart.skillNow;
      updateKart(kart, dt, input);
      kart.skill = savedSkill;
    }
    // Kart-to-kart bumps: star karts spin whoever they touch, once.
    for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 46 && d > 0.01) {
        const push = (46 - d) / 2, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
        a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
        if (a.starT > 0) hitKart(b, a.name);
        if (b.starT > 0) hitKart(a, b.name);
      }
    }
    // Shells home on the kart ahead, read clearly, spin exactly once.
    for (const sh of shells) {
      sh.life -= dt;
      if (sh.target && !sh.target.finished) {
        const want = Math.atan2(sh.target.y - sh.y, sh.target.x - sh.x);
        sh.angle += clamp(angleDiff(want, sh.angle), -3.4 * dt, 3.4 * dt);
      }
      sh.x += Math.cos(sh.angle) * sh.speed * dt;
      sh.y += Math.sin(sh.angle) * sh.speed * dt;
      for (const k of karts) {
        if (k.name !== sh.owner && Math.hypot(k.x - sh.x, k.y - sh.y) < 34) {
          hitKart(k, sh.owner); sh.life = 0; break;
        }
      }
    }
    shells = shells.filter((s) => s.life > 0);
    engineSound(clamp(Math.abs(player().speed) / 640, 0, 1), player().drifting);
  }
  // Camera
  if (camOverride) { cam.x = camOverride.x; cam.y = camOverride.y; cam.zoom = camOverride.zoom; }
  else if (state === 'menu') {
    cam.x = Math.sin(time * 0.07) * 130; cam.y = Math.cos(time * 0.05) * 80; cam.zoom = 0.46;
  } else {
    const p = player();
    const lookX = p.x + Math.cos(p.angle) * clamp(p.speed, 0, 500) * 0.34;
    const lookY = p.y + Math.sin(p.angle) * clamp(p.speed, 0, 500) * 0.34;
    cam.x = lerp(cam.x, lookX, 1 - Math.pow(0.0015, dt));
    cam.y = lerp(cam.y, lookY, 1 - Math.pow(0.0015, dt));
    cam.zoom = lerp(cam.zoom, p.boostT > 0 ? 0.82 : 0.92, dt * 2.2);
  }
  cam.shake = Math.max(0, cam.shake - dt * 22);
}

// ---------- rendering ----------
function tracePath(ctx2, samples) {
  ctx2.beginPath();
  samples.forEach((s, i) => { if (i === 0) ctx2.moveTo(s.x, s.y); else ctx2.lineTo(s.x, s.y); });
  ctx2.closePath();
}

function drawWorld() {
  ctx.fillStyle = trackDef.grass;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  const shx = (Math.random() - 0.5) * cam.shake, shy = (Math.random() - 0.5) * cam.shake;
  ctx.translate(W / 2 + shx, H / 2 + shy);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // mown stripes
  ctx.fillStyle = trackDef.grass2;
  for (let x = -1400; x < 1400; x += 190) if (((x / 190) | 0) % 2 === 0) ctx.fillRect(x, -1050, 190, 2100);

  // decorations (trees / lanterns / embers by circuit)
  for (const d of track.deco) {
    if (trackDef.deco === 'harbor') {
      ctx.fillStyle = '#274b63';
      ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 1.5, d.r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath(); ctx.arc(d.x, d.y - d.r * 0.4, 4.5, 0, Math.PI * 2); ctx.fill();
    } else if (trackDef.deco === 'cinder') {
      ctx.fillStyle = '#4a3828';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = d.hue > 0.6 ? '#ff7b33' : '#6b5138';
      ctx.beginPath(); ctx.arc(d.x - d.r * 0.25, d.y - d.r * 0.25, d.r * 0.45, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(d.x + 5, d.y + 8, d.r, d.r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = d.k === 0 ? '#2e7d32' : d.k === 1 ? '#388e3c' : d.k === 2 ? '#43a047' : '#66bb6a';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.beginPath(); ctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.42, 0, Math.PI * 2); ctx.fill();
      if (d.hue > 0.72) { ctx.fillStyle = '#ff8fab'; ctx.beginPath(); ctx.arc(d.x + d.r * 0.4, d.y, 5, 0, Math.PI * 2); ctx.fill(); }
    }
  }

  const s = track.samples, wdt = trackDef.width;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // dirt shortcut chord, under the ribbon ends
  ctx.strokeStyle = trackDef.dirt;
  ctx.lineWidth = wdt * 0.72;
  ctx.beginPath(); ctx.moveTo(track.cutA.x, track.cutA.y); ctx.lineTo(track.cutB.x, track.cutB.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 5; ctx.setLineDash([22, 26]);
  ctx.beginPath(); ctx.moveTo(track.cutA.x, track.cutA.y); ctx.lineTo(track.cutB.x, track.cutB.y); ctx.stroke();
  ctx.setLineDash([]);
  // kerbs: red base, white dashes — edges you can read at speed
  tracePath(ctx, s);
  ctx.strokeStyle = '#d63a2f'; ctx.lineWidth = wdt + 34; ctx.stroke();
  tracePath(ctx, s);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = wdt + 34;
  ctx.setLineDash([46, 46]); ctx.lineDashOffset = 23; ctx.stroke(); ctx.setLineDash([]);
  // asphalt
  tracePath(ctx, s);
  ctx.strokeStyle = '#3d4149'; ctx.lineWidth = wdt; ctx.stroke();
  tracePath(ctx, s);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = wdt * 0.62; ctx.stroke();
  // centre dashes
  tracePath(ctx, s);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 5;
  ctx.setLineDash([34, 42]); ctx.stroke(); ctx.setLineDash([]);

  // shortcut label
  const mx = (track.cutA.x + track.cutB.x) / 2, my = (track.cutA.y + track.cutB.y) / 2;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.atan2(track.cutB.y - track.cutA.y, track.cutB.x - track.cutA.x));
  ctx.fillStyle = 'rgba(40,26,10,0.82)';
  roundRect(ctx, -86, -17, 172, 34, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 19px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('✂ ' + trackDef.shortcut.label, 0, 1);
  ctx.restore();

  // start/finish checker + arch
  const st = s[0];
  ctx.save();
  ctx.translate(st.x, st.y);
  ctx.rotate(Math.atan2(st.ty, st.tx));
  for (let r = 0; r < 2; r++) for (let c = 0; c < 10; c++) {
    ctx.fillStyle = (r + c) % 2 ? '#16161c' : '#ffffff';
    ctx.fillRect(-13 + r * 13, -wdt / 2 + c * (wdt / 10), 13, wdt / 10);
  }
  ctx.restore();
  drawArch(st);

  // boost pads
  for (const pad of track.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(Math.atan2(pad.ty, pad.tx));
    ctx.fillStyle = '#ff9f1c';
    roundRect(ctx, -30, -34, 60, 68, 10); ctx.fill();
    ctx.fillStyle = '#fff3b0';
    for (const ox of [-14, 6]) {
      ctx.beginPath();
      ctx.moveTo(ox, -20); ctx.lineTo(ox + 16, 0); ctx.lineTo(ox, 20); ctx.lineTo(ox + 7, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  for (const p of peels) {
    ctx.font = '30px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🍌', p.x, p.y);
  }
  for (const b of boxes) if (b.t <= 0) drawItemBox(ctx, b.x, b.y, time, b.seed);
  for (const sh of shells) {
    ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(sh.angle);
    ctx.fillStyle = '#2fbf71';
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(-2, 0, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  const grudge = grudgeOf(ledger);
  const drawOrder = [...karts].sort((a, b) => a.y - b.y);
  for (const kart of drawOrder) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.rotate(kart.angle + kart.slip);
    drawKart(ctx, kart, time);
    ctx.restore();
    if (kart.spinT > 0) {
      ctx.font = '24px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('💫', kart.x, kart.y - 40);
    }
    if (kart.isPlayer || kart.name === grudge) {
      const label = kart.isPlayer ? '▼ YOU' : '👑 ' + kart.name + ' · GRUDGE';
      ctx.font = 'bold 16px system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 18;
      ctx.fillStyle = kart.isPlayer ? 'rgba(0,110,115,0.92)' : 'rgba(150,20,20,0.92)';
      roundRect(ctx, kart.x - tw / 2, kart.y - 66, tw, 24, 8); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, kart.x, kart.y - 53);
    }
  }
  ctx.restore();
}

function drawArch(st) {
  const ang = Math.atan2(st.ty, st.tx);
  const nx = -Math.sin(ang), ny = Math.cos(ang), half = trackDef.width / 2 + 34;
  ctx.strokeStyle = '#22222a'; ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(st.x + nx * half, st.y + ny * half);
  ctx.lineTo(st.x - nx * half, st.y - ny * half);
  ctx.stroke();
  // bunting
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, x = st.x + nx * half * (1 - 2 * t), y = st.y + ny * half * (1 - 2 * t);
    ctx.fillStyle = ['#ff5d8f', '#ffe66d', '#00c2c7', '#2fbf71'][i % 4];
    ctx.beginPath();
    ctx.moveTo(x - 11, y); ctx.lineTo(x + 11, y); ctx.lineTo(x, y + 24);
    ctx.closePath(); ctx.fill();
  }
  ctx.save();
  ctx.translate(st.x, st.y - 6);
  ctx.rotate(ang + Math.PI / 2);
  if (Math.cos(ang) < 0) ctx.rotate(Math.PI);
  ctx.fillStyle = '#16161c';
  roundRect(ctx, -132, -21, 264, 42, 10); ctx.fill();
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🏁 GRUDGE CIRCUIT', 0, 1);
  ctx.restore();
}

function panel(x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = 'rgba(16,18,28,' + alpha + ')';
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function drawHUD() {
  const p = player(), grudge = grudgeOf(ledger);
  const vs = ledger.vs[grudge] || { beatYou: 0, youBeat: 0 };
  // lap + position, the two numbers a kart racer lives by
  panel(18, 16, 252, 104);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#9be7ff'; ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('LAP', 38, 50);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText(Math.min(p.lap, trackDef.laps) + '/' + trackDef.laps, 96, 66);
  ctx.fillStyle = '#ffe66d'; ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('POS', 38, 102);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(p.pos + '/8', 96, 108);
  // race clock + track
  panel(W / 2 - 170, 16, 340, 62);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(fmtTime(raceTime * 1000), W / 2, 52);
  ctx.fillStyle = '#c9d4e8'; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(trackDef.name + ' · best ' + fmtTime(ledger.bestLap[trackDef.id]), W / 2, 72);
  drawMinimap();
  // item slot
  panel(18, H - 132, 252, 114);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9be7ff'; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('ITEM  [E / click]', 36, H - 102);
  if (p.rouletteT > 0) {
    const icons = Object.values(ITEMS).map((i) => i.icon);
    ctx.font = '52px system-ui, sans-serif';
    ctx.fillText(icons[Math.floor(time * 14) % icons.length], 44, H - 40);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText('the box is deciding…', 112, H - 52);
  } else if (p.item) {
    ctx.font = '52px system-ui, sans-serif';
    ctx.fillText(ITEMS[p.item].icon, 44, H - 40);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText(ITEMS[p.item].name, 112, H - 58);
    ctx.fillStyle = '#ffe66d'; ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('press E to use it', 112, H - 34);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    roundRect(ctx, 40, H - 92, 58, 58, 10); ctx.stroke();
    ctx.font = 'bold 30px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText('?', 60, H - 52);
    ctx.font = 'bold 18px system-ui, sans-serif'; ctx.fillStyle = '#c9d4e8';
    ctx.fillText('hit a ? box', 112, H - 52);
  }
  // speed + drift meter
  panel(W - 270, H - 132, 252, 114);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(String(Math.round(Math.abs(p.speed) * 0.42)), W - 110, H - 72);
  ctx.fillStyle = '#9be7ff'; ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('km/h', W - 40, H - 72);
  ctx.textAlign = 'left'; ctx.fillStyle = '#c9d4e8'; ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(p.drifting ? 'DRIFT — release for boost!' : 'SHIFT / SPACE = drift', W - 252, H - 44);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, W - 252, H - 36, 216, 13, 6); ctx.fill();
  ctx.fillStyle = p.driftCharge > 1.15 ? '#ff9f1c' : p.driftCharge > 0.45 ? '#7ad7ff' : '#e8e8e8';
  if (p.driftCharge > 0) { roundRect(ctx, W - 252, H - 36, 216 * clamp(p.driftCharge / 1.3, 0, 1), 13, 6); ctx.fill(); }
  // ledger strip: the memory, always on screen
  panel(W / 2 - 330, H - 58, 660, 42, 0.78);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('📖 LEDGER  👑 ' + grudge + ' beat you ' + vs.beatYou + '× · you beat them ' + vs.youBeat +
    '× · 🏆 ' + ledger.wins + '/' + ledger.races + ' wins · ' + ledger.points + ' pts', W / 2, H - 31);
  // live order, right side under minimap
  const order = positions();
  panel(W - 196, 196, 178, 8 * 27 + 34, 0.72);
  ctx.textAlign = 'left'; ctx.fillStyle = '#9be7ff'; ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('LIVE ORDER', W - 180, 222);
  order.forEach((k, i) => {
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(W - 168, 244 + i * 27, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.isPlayer ? '#ffe66d' : '#ffffff';
    ctx.font = (k.isPlayer ? 'bold ' : '') + '17px system-ui, sans-serif';
    ctx.fillText((i + 1) + '. ' + k.name + (k.name === grudge ? ' 👑' : ''), W - 150, 250 + i * 27);
  });
  if (bannerT > 0 && banner) {
    ctx.font = 'bold 34px system-ui, sans-serif';
    const tw = Math.min(W - 80, ctx.measureText(banner).width + 56);
    panel(W / 2 - tw / 2, 96, tw, 58, 0.88);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe66d';
    ctx.fillText(banner, W / 2, 136);
  }
  if (state === 'countdown') {
    const c = Math.ceil(countT);
    ctx.textAlign = 'center';
    ctx.font = 'bold 150px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillText(c > 0 ? String(c) : 'GO!', W / 2 + 5, H / 2 + 55);
    ctx.fillStyle = c > 0 ? '#ffffff' : '#2fbf71';
    ctx.fillText(c > 0 ? String(c) : 'GO!', W / 2, H / 2 + 50);
  }
}

function drawMinimap() {
  const x = W - 196, y = 16, w = 178, h = 164;
  panel(x, y, w, h, 0.78);
  const s = track.samples;
  const map = (px, py) => [x + w / 2 + px * 0.098, y + h / 2 + py * 0.098];
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath();
  s.forEach((p, i) => { const [mx, my] = map(p.x, p.y); if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my); });
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = trackDef.dirt; ctx.lineWidth = 4;
  ctx.beginPath();
  const [ax, ay] = map(track.cutA.x, track.cutA.y), [bx, by] = map(track.cutB.x, track.cutB.y);
  ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  for (const k of karts) {
    const [mx, my] = map(k.x, k.y);
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(mx, my, k.isPlayer ? 6.5 : 5, 0, Math.PI * 2); ctx.fill();
    if (k.isPlayer) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke(); }
  }
}

function drawMenu() {
  ctx.fillStyle = 'rgba(10,14,24,0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('GRUDGE CIRCUIT', W / 2 + 4, 116);
  ctx.fillStyle = '#ffe66d';
  ctx.fillText('GRUDGE CIRCUIT', W / 2, 112);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 25px system-ui, sans-serif';
  ctx.fillText('The track that remembers your rivals', W / 2, 152);
  ctx.fillStyle = '#c9d4e8'; ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('3 tracks · 8 karts · 6 items · 3 laps · 1 ledger that never forgets a beating', W / 2, 184);
  // ledger card
  const grudge = grudgeOf(ledger);
  const vs = ledger.vs[grudge] || { beatYou: 0, youBeat: 0 };
  panel(W / 2 - 360, 204, 720, 96, 0.88);
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('📖 THE RIVALRY LEDGER  —  👑 ' + grudge + ' holds the grudge crown', W / 2, 240);
  ctx.fillStyle = '#ffffff'; ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(grudge + ' beat you ' + vs.beatYou + '× · you beat them ' + vs.youBeat + '× · ' +
    ledger.wins + '/' + ledger.races + ' wins · ' + ledger.points + ' championship pts · ' +
    Object.keys(ledger.cuts).length + '/3 shortcuts found', W / 2, 272);
  // track cards
  TRACKS.forEach((t, i) => {
    const x = 120 + i * 360, y = 330, w = 320, h = 190;
    const sel = i === menuTrack;
    ctx.fillStyle = sel ? 'rgba(255,230,109,0.95)' : 'rgba(16,18,28,0.88)';
    roundRect(ctx, x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = sel ? '#ffffff' : 'rgba(255,255,255,0.3)'; ctx.lineWidth = sel ? 4 : 1.5; ctx.stroke();
    ctx.fillStyle = sel ? '#16161c' : '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText((i + 1) + '. ' + t.name, x + w / 2, y + 52);
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillStyle = sel ? '#444' : '#c9d4e8';
    ctx.fillText(t.sub, x + w / 2, y + 84);
    ctx.fillText('3 laps · ✂ ' + t.shortcut.label.toLowerCase() +
      (ledger.cuts[t.id] ? ' (found ✓)' : ''), x + w / 2, y + 118);
    ctx.fillText('best lap ' + fmtTime(ledger.bestLap[t.id]), x + w / 2, y + 148);
    if (sel) { ctx.font = 'bold 21px system-ui, sans-serif'; ctx.fillStyle = '#16161c'; ctx.fillText('▶ ENTER to race', x + w / 2, y + 178); }
  });
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('WASD / arrows drive · SHIFT drift (release = boost) · E or click = item · 1-3 pick track', W / 2, 578);
  ctx.fillStyle = '#ffe9a8'; ctx.font = '19px system-ui, sans-serif';
  ctx.fillText('Item boxes remember who leads. The ledger remembers everything else.', W / 2, 612);
}

function drawFinish() {
  const order = positions();
  panel(W / 2 - 330, 120, 660, 470, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe66d'; ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(player().pos === 1 ? '🏆 YOU CROSS FIRST!' : '🏁 P' + player().pos + ' — RACE DONE', W / 2, 182);
  ctx.fillStyle = '#c9d4e8'; ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(trackDef.name + ' · your best lap ' + fmtTime(playerBestLap) +
    ' · shortcut ' + (foundCut ? 'found ✓' : 'still hidden'), W / 2, 216);
  order.forEach((k, i) => {
    const y = 258 + i * 34;
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(W / 2 - 210, y - 6, 11, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = k.isPlayer ? '#ffe66d' : '#ffffff';
    ctx.font = (k.isPlayer ? 'bold ' : '') + '23px system-ui, sans-serif';
    const vs = ledger.vs[k.name];
    ctx.fillText((i + 1) + '.  ' + k.name + (k.name === grudgeOf(ledger) ? ' 👑' : ''), W / 2 - 185, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#9be7ff'; ctx.font = '19px system-ui, sans-serif';
    ctx.fillText(k.isPlayer ? ledger.points + ' pts total' : vs ? 'ledger: ' + vs.beatYou + '–' + vs.youBeat : '', W / 2 + 270, y);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('R = rematch (same grudge) · N = next track · M = menu', W / 2, 566);
}

// ---------- screenshot staging: real states of the real game ----------
function stageShot(name) {
  startRace(0);
  state = 'race';
  const s = track.samples, m = s.length;
  const put = (kart, frac, lat, speed) => {
    const idx = Math.floor(frac * m) % m, p = s[idx];
    kart.x = p.x + p.nx * lat; kart.y = p.y + p.ny * lat;
    kart.angle = Math.atan2(p.ty, p.tx); kart.idx = idx;
    kart.progress = frac * m; kart.speed = speed || 0;
  };
  if (name === 'cover') {
    // Grid start, wide: full grid, kerbs, ? boxes ahead, lap + position HUD.
    placeOnGrid();
    state = 'race';
    banner = 'GO! 👑 VEX on pole — you start last';
    bannerT = 9;
    camOverride = { x: s[6].x, y: s[6].y + 30, zoom: 0.98 };
    raceTime = 0;
  } else if (name === 'drift') {
    karts.forEach((k, i) => put(k, 0.345 - i * 0.011, (i % 3 - 1) * 38, 400));
    const p = player();
    put(p, 0.335, -20, 430);
    p.lap = 2; p.drifting = true; p.driftDir = 1; p.driftCharge = 1.25; p.slip = 0.42;
    p.boostT = 1.2; p.item = 'shell';
    raceTime = 74.3; banner = '🔥 PERFECT DRIFT BOOST — release to fire it'; bannerT = 9;
    camOverride = { x: p.x + 40, y: p.y, zoom: 1.08 };
    for (let i = 0; i < 26; i++) particles.push({ x: p.x - i * 7, y: p.y + Math.sin(i) * 14,
      vx: 0, vy: 0, life: 1, color: i % 2 ? '#ff9f1c' : '#e8e8e8', r: 5 + (i % 5) });
  } else if (name === 'item') {
    karts.forEach((k, i) => put(k, 0.655 - i * 0.012, (i % 3 - 1) * 36, 390));
    const p = player(), vex = karts.find((k) => k.name === 'VEX');
    put(p, 0.645, 10, 420); p.lap = 3; p.item = 'boost';
    put(vex, 0.665, -14, 90); vex.spinT = 1.0; vex.angle += 1.9;
    peels.push({ x: p.x - 90, y: p.y + 46, owner: 'MIRA' });
    shells.push({ x: vex.x - 56, y: vex.y + 20, angle: vex.angle, speed: 0, target: vex, owner: 'YOU', life: 9 });
    raceTime = 151.8; banner = '🎯 Shell spins 👑 VEX on the final lap — exactly once'; bannerT = 9;
    camOverride = { x: (p.x + vex.x) / 2, y: (p.y + vex.y) / 2, zoom: 1.05 };
    burst(vex.x, vex.y, '#ffd23f', 18);
  } else if (name === 'finish') {
    karts.forEach((k, i) => put(k, 0.972 - i * 0.013, (i % 3 - 1) * 38, 380));
    const p = player();
    put(p, 0.998, 0, 470); p.lap = 3; p.boostT = 1.4;
    raceTime = 183.4; playerBestLap = 58200; foundCut = true;
    positions();
    // Record into a staged ledger so the podium card shows real memory.
    ledger = { races: 6, wins: 2, points: 61, vs: { VEX: { beatYou: 4, youBeat: 2 }, MIRA: { beatYou: 2, youBeat: 4 } },
      bestLap: { grudge: 58200 }, cuts: { grudge: true, harbor: true }, hitsTaken: 9, hitsDealt: 11, lastGrudge: 'VEX' };
    finishOrder = positions().map((k) => k.name);
    state = 'finish';
    banner = ''; bannerT = 0;
    camOverride = { x: p.x, y: p.y + 30, zoom: 0.85 };
    for (let i = 0; i < 70; i++) particles.push({ x: p.x + (Math.random() - 0.5) * 620, y: p.y - 260 + Math.random() * 300,
      vx: 0, vy: 60, life: 2, color: ['#ff5d8f', '#ffe66d', '#00c2c7', '#2fbf71'][i % 4], r: 4 });
  }
  positions();
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  ensureAudio();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (state === 'menu') {
    if (e.code === 'Digit1') menuTrack = 0;
    if (e.code === 'Digit2') menuTrack = 1;
    if (e.code === 'Digit3') menuTrack = 2;
    if (e.code === 'Enter') startRace(menuTrack);
  } else if (state === 'race') {
    if (e.code === 'KeyE' || e.code === 'KeyF') useItem(player());
    if (e.code === 'KeyM') { state = 'menu'; trackDef = TRACKS[menuTrack]; track = buildTrack(trackDef); karts = makeKarts(); placeOnGrid(); }
  } else if (state === 'finish') {
    if (e.code === 'KeyR') startRace(menuTrack);
    if (e.code === 'KeyN') startRace((menuTrack + 1) % 3);
    if (e.code === 'KeyM') { state = 'menu'; karts = makeKarts(); placeOnGrid(); }
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * W / r.width;
  mouse.y = (e.clientY - r.top) * H / r.height;
});
canvas.addEventListener('click', () => {
  ensureAudio();
  if (state === 'menu') {
    for (let i = 0; i < 3; i++) {
      const x = 120 + i * 360;
      if (mouse.x > x && mouse.x < x + 320 && mouse.y > 330 && mouse.y < 520) {
        if (menuTrack === i) startRace(i); else menuTrack = i;
        return;
      }
    }
  } else if (state === 'race') useItem(player());
  else if (state === 'finish') startRace((menuTrack + 1) % 3);
});

// ---------- boot ----------
karts = makeKarts();
placeOnGrid();
if (shot) stageShot(shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) update(dt);
  else {
    time += dt;
    if (camOverride) { cam.x = camOverride.x; cam.y = camOverride.y; cam.zoom = camOverride.zoom; }
  }
  drawWorld();
  if (state === 'menu') drawMenu();
  else { drawHUD(); if (state === 'finish') drawFinish(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
