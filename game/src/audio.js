// audio.js — tiny synthesized sounds, no files, no network.
// Engine hum, pickup chime, boost whoosh, spin thud, finish fanfare.

let ctx = null, engine = null, engineGain = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    engine = ctx.createOscillator();
    engineGain = ctx.createGain();
    engine.type = 'sawtooth';
    engine.frequency.value = 60;
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 520;
    engine.connect(filter).connect(engineGain).connect(ctx.destination);
    engine.start();
  } catch (e) { ctx = null; }
}

export function engineSound(speedRatio, drifting) {
  if (!ctx || !engine) return;
  engine.frequency.setTargetAtTime(55 + speedRatio * 165 + (drifting ? 22 : 0), ctx.currentTime, 0.06);
  engineGain.gain.setTargetAtTime(0.015 + speedRatio * 0.035, ctx.currentTime, 0.08);
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  pickup() { tone(880, 0.12, 'sine', 0.14); tone(1318, 0.16, 'sine', 0.12, null, 0.07); },
  boost() { tone(220, 0.42, 'sawtooth', 0.10, 880); },
  driftReady() { tone(1568, 0.14, 'triangle', 0.13); },
  hit() { tone(160, 0.35, 'square', 0.14, 60); },
  shell() { tone(520, 0.3, 'triangle', 0.1, 1040); },
  count(final) { tone(final ? 1046 : 587, final ? 0.5 : 0.22, 'square', 0.11); },
  lap() { tone(784, 0.14, 'triangle', 0.13); tone(1046, 0.2, 'triangle', 0.13, null, 0.11); },
  finish() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.14, null, i * 0.14)); },
  thunder() { tone(90, 0.5, 'sawtooth', 0.16, 40); tone(1400, 0.18, 'square', 0.06, 300); },
};
