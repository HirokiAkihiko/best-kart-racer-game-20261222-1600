// ledger.js — THE persistent mechanic: the Rivalry Ledger.
// The track remembers, between sessions, who beat you, who you beat,
// your best lap on every circuit, shortcuts you found, and championship
// points. The rival who has beaten you most wears the GRUDGE crown and
// hunts you harder; item boxes remember who is leading and deal
// comeback items to whoever the ledger says is owed one.

const KEY = 'grudge-circuit-ledger-v1';

export const RIVALS = [
  { name: 'VEX', color: '#e63b3b', helmet: '#ffd23f', skill: 0.985, temper: 'relentless' },
  { name: 'MIRA', color: '#ff7ab6', helmet: '#ffffff', skill: 0.965, temper: 'silky' },
  { name: 'ORO', color: '#f5a623', helmet: '#333333', skill: 0.95, temper: 'bully' },
  { name: 'JUNIPER', color: '#2fbf71', helmet: '#ffe9a8', skill: 0.935, temper: 'sneaky' },
  { name: 'KOBALT', color: '#3b6fe6', helmet: '#bfe3ff', skill: 0.92, temper: 'steady' },
  { name: 'PLUM', color: '#9b59d0', helmet: '#ffd23f', skill: 0.905, temper: 'chaotic' },
  { name: 'BISCUIT', color: '#c98d54', helmet: '#e63b3b', skill: 0.89, temper: 'cheerful' },
];
export const PLAYER = { name: 'YOU', color: '#00c2c7', helmet: '#ffffff' };

export function loadLedger() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...JSON.parse(raw) };
  } catch (e) { /* private mode: ledger lives for the session */ }
  return fresh();
}
function fresh() {
  return { races: 0, wins: 0, points: 0, vs: {}, bestLap: {}, cuts: {}, hitsTaken: 0, hitsDealt: 0, lastGrudge: null };
}
export function saveLedger(l) {
  try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) { /* session only */ }
}

// Who owes whom: most net defeats inflicted on the player.
export function grudgeOf(ledger) {
  let best = null, score = 0;
  for (const r of RIVALS) {
    const v = ledger.vs[r.name] || { beatYou: 0, youBeat: 0 };
    const net = v.beatYou - v.youBeat;
    if (net > score) { score = net; best = r.name; }
  }
  return best || ledger.lastGrudge || 'VEX';
}

export function recordResult(ledger, order, trackId, bestLapMs, foundCut) {
  const playerPos = order.indexOf('YOU');
  ledger.races += 1;
  if (playerPos === 0) ledger.wins += 1;
  ledger.points += [15, 12, 10, 8, 6, 4, 2, 1][playerPos] || 0;
  for (const name of order) {
    if (name === 'YOU') continue;
    const v = ledger.vs[name] || (ledger.vs[name] = { beatYou: 0, youBeat: 0 });
    if (order.indexOf(name) < playerPos) v.beatYou += 1; else v.youBeat += 1;
  }
  if (bestLapMs && (!ledger.bestLap[trackId] || bestLapMs < ledger.bestLap[trackId])) {
    ledger.bestLap[trackId] = Math.round(bestLapMs);
  }
  if (foundCut) ledger.cuts[trackId] = true;
  ledger.lastGrudge = grudgeOf(ledger);
  saveLedger(ledger);
  return ledger;
}

export function fmtTime(ms) {
  if (!ms) return '--:--.-';
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), t = Math.floor((ms % 1000) / 100);
  return m + ':' + String(s).padStart(2, '0') + '.' + t;
}
