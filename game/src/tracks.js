// tracks.js — three original circuits, sampled centre-lines, shortcuts, boost pads.
// One job: track geometry. Everything else asks this file where the road is.

export const TRACKS = [
  {
    id: 'grudge', name: 'Grudge Gardens', sub: 'The ledger was born here',
    sky: '#8fd0ff', grass: '#57b24a', grass2: '#4aa33f', dirt: '#c98d54',
    width: 150, laps: 3,
    points: [[0,-520],[360,-500],[620,-330],[560,-60],[760,170],[620,430],[300,520],[-40,430],[-330,540],[-640,380],[-560,90],[-760,-160],[-560,-430],[-260,-380]],
    shortcut: { from: 0.30, to: 0.44, label: 'HEDGE CUT' },
    pads: [0.12, 0.52, 0.82], boxes: [0.06, 0.24, 0.47, 0.68, 0.90],
    deco: 'garden',
  },
  {
    id: 'harbor', name: 'Lantern Harbor', sub: 'Salt air, spiteful hairpins',
    sky: '#ffd9a0', grass: '#3f9e8f', grass2: '#358a7c', dirt: '#d9b078',
    width: 142, laps: 3,
    points: [[0,-560],[430,-470],[700,-210],[470,30],[700,300],[430,560],[60,470],[-240,600],[-620,430],[-480,120],[-740,-120],[-520,-420],[-220,-330]],
    shortcut: { from: 0.58, to: 0.72, label: 'PIER CUT' },
    pads: [0.18, 0.44, 0.76], boxes: [0.05, 0.28, 0.50, 0.71, 0.92],
    deco: 'harbor',
  },
  {
    id: 'cinder', name: 'Cinder Bowl', sub: 'Ash, embers, old scores',
    sky: '#ffb37a', grass: '#8a6a4a', grass2: '#7a5c3e', dirt: '#5c4a3a',
    width: 158, laps: 3,
    points: [[0,-540],[380,-560],[680,-320],[520,-40],[780,220],[540,500],[180,430],[-120,580],[-520,470],[-700,180],[-500,-80],[-720,-340],[-420,-520],[-180,-360]],
    shortcut: { from: 0.08, to: 0.21, label: 'EMBER CUT' },
    pads: [0.30, 0.60, 0.88], boxes: [0.10, 0.34, 0.55, 0.78, 0.95],
    deco: 'cinder',
  },
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample a closed centre-line into evenly usable points with tangents/normals.
export function buildTrack(def) {
  const pts = def.points, n = pts.length, samples = [];
  const per = 26;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const [x, y] = catmull(p0, p1, p2, p3, j / per);
      samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, curve: 0 });
    }
  }
  const m = samples.length;
  let length = 0;
  for (let i = 0; i < m; i++) {
    const a = samples[(i - 1 + m) % m], b = samples[(i + 1) % m], s = samples[i];
    let dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    s.tx = dx / d; s.ty = dy / d; s.nx = -s.ty; s.ny = s.tx;
    const nxt = samples[(i + 1) % m];
    length += Math.hypot(nxt.x - s.x, nxt.y - s.y);
    s.s = length;
  }
  for (let i = 0; i < m; i++) {
    const a = samples[(i - 6 + m) % m], b = samples[(i + 6) % m];
    samples[i].curve = Math.abs(Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx));
    if (samples[i].curve > Math.PI) samples[i].curve = 2 * Math.PI - samples[i].curve;
  }
  const at = (frac) => samples[Math.floor(frac * m) % m];
  const cutA = at(def.shortcut.from), cutB = at(def.shortcut.to);
  // Decorations: seeded, kept off the road so edges always read clean.
  const deco = [];
  let seed = def.id.length * 977 + 131;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 260 && deco.length < 90; i++) {
    const x = (rnd() - 0.5) * 2100, y = (rnd() - 0.5) * 1600;
    let near = 1e9;
    for (let j = 0; j < m; j += 4) near = Math.min(near, Math.hypot(samples[j].x - x, samples[j].y - y));
    if (near > def.width * 0.72) deco.push({ x, y, r: 14 + rnd() * 26, k: Math.floor(rnd() * 4), hue: rnd() });
  }
  return { def, samples, length, cutA, cutB, deco,
    pads: def.pads.map((f) => ({ ...at(f), frac: f })),
    boxRows: def.boxes.map((f) => ({ frac: f, at: at(f) })) };
}

export function nearestIndex(track, x, y, hint) {
  const s = track.samples, m = s.length;
  let best = hint, bd = 1e18;
  for (let o = -70; o <= 90; o++) {
    const i = ((hint + o) % m + m) % m;
    const d = (s[i].x - x) ** 2 + (s[i].y - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bd) };
}

export function distToSegment(px, py, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - (a.x + vx * t), py - (a.y + vy * t));
}

// On-road test: main ribbon OR the dirt shortcut chord.
export function roadDistance(track, x, y, hint) {
  const near = nearestIndex(track, x, y, hint);
  const cut = distToSegment(x, y, track.cutA, track.cutB);
  return { index: near.index, dist: Math.min(near.dist, cut + 18), onCut: cut + 18 < near.dist };
}
