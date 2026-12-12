# Amber Labyrinth — Implementation & Verification Summary

## 1. File-by-File Inventory

### Root & Entrypoint
- `main.ts`: Rewrote only the top header comment block (lines 1–6) in our own words to describe **Amber Labyrinth**; left all dossier-building logic and caps unchanged.
- `shots.json`: Updated to define the 4 required competition scenes (`1-cover.jpg`, `2-title.jpg`, `3-vault.jpg`, `4-clear.jpg`).
- `serve.ts`, `vendor/makefun-game.ts`, `LICENSE`: Kept unchanged from starter.
- `tools/verify-levels.mjs`: Created outside `game/` to validate luminance separation, maze structure, reachability, graph diameter, shard distances, 3-star tour achievability, seed search, oil calibration, simulated playthroughs, and shot staging.
- `screenshots/1-cover.jpg`, `2-title.jpg`, `3-vault.jpg`, `4-clear.jpg`: Captured live 1280×720 renders of the 4 `shots.json` scenes via headless Chrome (replaced starter `1-start.jpg`, `2-play.jpg`, `3-end.jpg`).
- `CHANGES.md`: This summary document.

### Game (`game/`)
- `game/index.html`: Minimal offline 1280×720 responsive canvas shell (`#080d12` backdrop, hidden `aria-live="polite"` status region, inline empty data-URI favicon, zero external assets/requests).
- `game/src/random.js`: Deterministic Mulberry32 seeded PRNG (`createRng`) — zero `Math.random()` or `Date.now()` in game logic.
- `game/src/config.js`: Logical canvas geometry (`HUD` 1280×56, `PLAYFIELD` 920×648, `PANEL` 328×648, `AUTOMAP` 296×240), semantic color palette, tier wall/floor luminance pairs, mechanics constants, and the 12 locked maze specs (`LEVELS`).
- `game/src/maze.js`: Growing Tree generator (60% newest / 40% random), controlled dead-end braiding, shortcut-only sealed rune gates + switches (Tier 3), exact all-pairs BFS diameter `(start, exit)`, distinct-branch 3-shard placement (`pairwise BFS >= 6`), waystone braziers (Tier 2–3), and BFS path/connectivity utilities.
- `game/src/fog.js`: 3-state visibility (`UNEXPLORED`, `MAPPED` at 55% luminance, `LIT` at 100%) with grid-crossing line-of-sight (wall-blocked) and wall-piercing Flare sonar mapping.
- `game/src/lantern.js`: Linear oil drain over per-maze `oilBudget`, 5.2 → 2.6 cell radius curve, 3.0s 0%-oil flicker grace period, 1.4s shard reveal pulse (+2.5 cells), and Flare cooldown/cost/ping targeting.
- `game/src/world.js`: Fixed-timestep simulation, 85ms cubic-ease cell-to-cell movement with 1-turn input buffer, mouse hover BFS preview + auto-walk, entity interactions, 1–3 star calculation, and `localStorage` persistence (`amber_labyrinth_records_v1`).
- `game/src/input.js`: Keyboard (`WASD`/Arrows, `Space`, `R`, `M`, `H`/`?`, `Enter`, `Escape`) and logical-coordinate mouse handler (hover preview, left-click auto-walk & UI buttons, right-click Flare).
- `game/src/audio.js`: Zero-asset Web Audio synthesizer (footsteps, rising 3-note shard chime, flare whoosh, brazier ignite, rune-gate chime, exit chord, low-oil pulse, `M` mute toggle).
- `game/src/render-maze.js`: 2.5D extruded orthographic stone maze renderer (south extrusion `#0b1218`, 2px `#4d7080` bevel, floor ambient occlusion, textured mist with zero wall spoilers, glowing emerald arch Exit Portal, Flare sonar ring + pings, clear-screen amber route vs dashed emerald BFS par route).
- `game/src/render-map.js`: Cartographer's Panel renderer (`22px` glowing oil gauge with pulsing `#ff2e4c` below 20%, clickable `[SPACE] FLARE` badge, `296×240` dark-parchment `#111c23` automap strictly masking unexplored cells, `% MAPPED` bar, `PAR <n> MOVES`, tier badge, 12-dot progress strip).
- `game/src/render-ui.js`: Top HUD bar (masthead, 22px bold monospace `TIME` / `MOVES` / `SHARDS` pills, `M` / `?` buttons), title/12-maze selector modal confined inside the playfield, Cartographer's Debrief clear card, Extinguished retry overlay, and Help legend.
- `game/src/shots.js`: Deterministic `?shot=...&seed=N` scene staging (`cover`, `title`, `vault`, `clear`) paced at 14 ticks/move via `stepWorld`.
- `game/src/main.js`: Canvas DPR scaling, fixed `1/60s` simulation loop, audio dispatch, ARIA status updates, and `window.__shotReady` hook.
- Removed placeholder `game/src/render.js` (replaced by `render-maze.js`, `render-map.js`, `render-ui.js`).

---

## 2. Locked Seeds & Per-Maze Structural Metrics

Luminance separation (WCAG relative luminance difference between wall top cap and floor):
- Tier 1 (**Sunlit Cloister**): `47.4%` (`#a8bfb5` vs `#172229`) — PASS (`>= 38%`)
- Tier 2 (**Sunken Archive**): `43.2%` (`#96b7c7` vs `#131f27`) — PASS (`>= 38%`)
- Tier 3 (**Obsidian Vault**): `42.3%` (`#9db2c9` vs `#101822`) — PASS (`>= 38%`)

| Maze | Tier | Grid | Seed | Par (Shortest Path) | Min Par (`1.55×(c+r)`) | Shard Pairwise BFS | Optimal 3-Shard Tour | Braziers | Rune Gates |
|---:|---|---|---:|---:|---:|---|---:|---:|---:|
| 1 | 1 | 15×11 | 1004 | 47 | 40.3 | 21 / 39 / 20 | 51 | 0 | 0 |
| 2 | 1 | 15×11 | 2001 | 49 | 40.3 | 20 / 32 / 16 | 59 | 0 | 0 |
| 3 | 1 | 17×11 | 3005 | 53 | 43.4 | 23 / 42 / 23 | 63 | 0 | 0 |
| 4 | 1 | 17×13 | 4001 | 61 | 46.5 | 26 / 47 / 25 | 69 | 0 | 0 |
| 5 | 2 | 19×13 | 5001 | 81 | 49.6 | 26 / 48 / 26 | 89 | 2 | 0 |
| 6 | 2 | 19×13 | 6004 | 83 | 49.6 | 28 / 54 / 30 | 91 | 2 | 0 |
| 7 | 2 | 21×15 | 7002 | 61 | 55.8 | 26 / 46 / 24 | 71 | 2 | 0 |
| 8 | 2 | 21×15 | 8006 | 60 | 55.8 | 21 / 39 / 22 | 68 | 2 | 0 |
| 9 | 3 | 23×15 | 9001 | 112 | 58.9 | 23 / 43 / 24 | 122 | 2 | 1 |
| 10 | 3 | 23×15 | 10002 | 94 | 58.9 | 32 / 54 / 26 | 100 | 2 | 2 |
| 11 | 3 | 25×17 | 11001 | 90 | 65.1 | 26 / 46 / 24 | 98 | 2 | 2 |
| 12 | 3 | 25×17 | 12001 | 90 | 65.1 | 30 / 53 / 27 | 100 | 2 | 2 |

All 12 mazes have 100% BFS reachability with all rune gates closed, every rune gate on a braided shortcut edge only, and `optimal 3-shard tour <= floor(1.25 × par)` so 3-star mastery is achievable on every level.

---

## 3. Calibrated Oil Budgets & Simulated Playthrough Results

> **Note:** The results below are from the deterministic fog-aware autopilot simulation in `tools/verify-levels.mjs` running at `2.6 moves/s` (23 ticks per move at 60 Hz), **not a human playtest**.

| Maze | Calibrated Oil Budget | Sim Time | Moves / Par | Shards | Mapped % | Oil Remaining | Stars | Result |
|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 66s | 63.0s | 165 / 47 | 2/3 | 100% | 22.2% | 2 | PASS |
| 2 | 41s | 47.6s | 125 / 49 | 2/3 | 96% | 21.2% | 2 | PASS |
| 3 | 49s | 51.5s | 135 / 53 | 2/3 | 97% | 22.5% | 2 | PASS |
| 4 | 37s | 39.2s | 103 / 61 | 2/3 | 66% | 24.5% | 2 | PASS |
| 5 | 45s | 48.4s | 127 / 81 | 2/3 | 89% | 22.2% | 2 | PASS |
| 6 | 50s | 71.4s | 187 / 83 | 3/3 | 99% | 22.9% | 2 | PASS |
| 7 | 49s | 64.5s | 169 / 61 | 3/3 | 88% | 21.5% | 2 | PASS |
| 8 | 58s | 76.4s | 200 / 60 | 3/3 | 89% | 21.3% | 2 | PASS |
| 9 | 97s | 113.9s | 298 / 112 | 2/3 | 91% | 22.4% | 2 | PASS |
| 10 | 79s | 84.0s | 220 / 94 | 2/3 | 91% | 22.2% | 2 | PASS |
| 11 | 62s | 86.3s | 226 / 90 | 3/3 | 80% | 21.4% | 2 | PASS |
| 12 | 68s | 74.8s | 196 / 90 | 2/3 | 64% | 21.8% | 2 | PASS |

All 12 mazes clear within the `15–30%` calibrated target band (`21.2%–24.5%`, strictly inside `13–62%`).

---

## 4. Verification & Smoke Tests

1. **Syntax & Determinism Checks**:
   - Ran `node --check` on all 13 modules in `game/src/*.js` and `tools/verify-levels.mjs` — all exited 0.
   - Verified zero `Math.random()` or `Date.now()` calls in `game/src/*.js` (only a comment in `audio.js`).
2. **Level Verification (`node tools/verify-levels.mjs`)**:
   - Exited 0 (`OVERALL: ALL 12 MAZES PASSED`), verifying luminance separation, structure, reachability, diameter, shard distances, simulated playthroughs, and all 4 shot scene stagings (`cover`: 60% mapped / 2/3 shards / 56% oil; `title`: title screen; `vault`: 85% mapped / 19% oil / Flare active; `clear`: 68% mapped / 3/3 shards / 3 stars).
3. **Browser Smoke Test & Visual Screenshot Capture**:
   - Started temporary `node serve.ts --port 8765`, captured all 4 `shots.json` scenes in headless Chrome (`1280×720`, waiting for `window.__shotReady === true`) with zero browser console or runtime errors, visually inspected every JPEG (`1-cover.jpg` 107,377 B, `2-title.jpg` 121,077 B, `3-vault.jpg` 127,654 B, `4-clear.jpg` 151,952 B), and stopped only that temporary server process.
4. **Dossier Build**:
   - Ran `MAKEFUN_OUTPUT_DIR=out node main.ts` — exited 0 (`schema: makefun/dossier/v1`, `images: 4`, `textBytes: 115159` under the `163840`-byte cap, `dossier.json` size `796,893` bytes), then deleted `out/`.

---

## 5. Deviations from `SPEC.md`

1. **Debrief Card Placement on Lower-Exit Mazes (`game/src/render-ui.js`)**: When `maze.exit.y > maze.rows * 0.6`, the Cartographer's Debrief card docks near the top of the playfield instead of the bottom so the glowing emerald Exit Portal and incoming route remain unobstructed (e.g., Maze 5 in `4-clear.jpg`).
2. **Title Shot Sample Progress (`game/src/shots.js`)**: In `?shot=title` only, Mazes 1 and 2 are populated with sample completion records (`3★` / `2★`) so the 12-card maze selector and 12-dot progress strip demonstrate how earned stars and best stats render. Interactive play starts with empty `localStorage`.
3. **Calibrated Oil Budgets (`game/src/config.js`)**: Starting points in `SPEC.md` (`55s / 70s / 85s`) were tuned per maze via `tools/verify-levels.mjs --search` (`37–66s` Tier 1, `45–58s` Tier 2, `62–97s` Tier 3) so that steady `2.6 moves/s` play collecting at least 2 shards finishes in the `15–30%` oil target window (`21.2%–24.5%`).
