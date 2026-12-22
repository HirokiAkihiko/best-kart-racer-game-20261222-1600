# Grudge Circuit — the track that remembers your rivals

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/HirokiAkihiko/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/HirokiAkihiko/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

**3 tracks, 8 karts, 6 items, 3 laps, 1 ledger that never forgets a beating.**

Every kart racer forgets you when the tab closes. Grudge Circuit keeps a
**Rivalry Ledger** between sessions: who beat you, who you beat, your best
lap on every circuit, the shortcuts you found, your championship points.
The rival who has beaten you most wears the 👑 GRUDGE crown, takes pole
position, hunts you a little harder — and item boxes remember who is
leading, dealing defence to the front and comebacks (star, bolt, homing
shell) to the back. If your grudge rival is ahead of you, the ledger owes
you one, and the boxes know it.

## The racing

- **3 original circuits** — Grudge Gardens, Lantern Harbor, Cinder Bowl —
  each with a signed dirt shortcut (Hedge Cut, Pier Cut, Ember Cut),
  boost pads, red-and-white kerbs you can read at speed, and a racing
  line worth learning.
- **8 distinct karts** by colour, number and name: VEX, MIRA, ORO,
  JUNIPER, KOBALT, PLUM, BISCUIT — and you, starting last, because the
  ledger set the grid.
- **6 items**: Ember Boost, Homing Shell, Banana Peel, Grudge Star,
  Ledger Bolt (shrinks everyone ahead), Aegis Bubble. Hits spin you
  exactly once.
- **Drift with intent**: hold SHIFT through a corner, the smoke turns
  blue then orange, release for a boost that reads.
- Live order tower, minimap with the shortcut drawn in, lap counter,
  position, speed, drift meter — and the ledger strip, always on screen.

## Play

Static files, no network: open `game/index.html` in a desktop browser,
or `node serve.ts` and visit http://localhost:8080.

WASD / arrows drive, SHIFT or SPACE drifts, E or click uses the item,
1–3 pick a track, ENTER races, R rematches, N next track, M menu.

## Layout

- `game/src/tracks.js` — three circuits, centre-line geometry, shortcuts
- `game/src/ledger.js` — the persistent Rivalry Ledger (localStorage)
- `game/src/kartArt.js` — kart, item box and item art
- `game/src/audio.js` — synthesized engine and effects, no files
- `game/src/main.js` — race state, physics, AI, items, camera, HUD
- `main.ts` — hands the entry in and writes the dossier

Entered in the make.fun bounty
[Make the best kart racer game](https://make.fun/bounty/best-kart-racer-game-20261222-1600).

MIT licensed.
