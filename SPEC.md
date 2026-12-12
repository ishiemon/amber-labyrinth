# SPEC — Amber Labyrinth (make.fun entry, build in THIS session)

You are building a make.fun competition entry in this folder from scratch, in this session. The folder contains the competition starter (LICENSE, main.ts, serve.ts, vendor/makefun-game.ts, shots.json, placeholder game/). Replace the placeholder game with your own original maze game "Amber Labyrinth", written by you in this session. Do not copy the starter game's code; its files are only a layout reference.

## Game identity
- Title: **Amber Labyrinth**. Hook: race a dying lantern through mazes that map themselves as you run.
- 2.5D extruded orthographic top-down maze on a 1280×720 canvas. Left playfield 920×648, right "Cartographer's Panel" 328 wide.
- 12 mazes across 3 tiers, 4 per tier; 3 lantern shards per maze (36 total); deterministic seeded generation; 12 fixed seeds chosen by YOUR OWN verification harness in this session (see Verification).

## Levels
- Tier 1 "Sunlit Cloister" (Mazes 1–4): grids 15×11, 15×11, 17×11, 17×13. Braid 18%. Braziers 0. Rune gates 0.
- Tier 2 "Sunken Archive" (Mazes 5–8): grids 19×13, 19×13, 21×15, 21×15. Braid 12%. Braziers 2 per maze. Rune gates 0.
- Tier 3 "Obsidian Vault" (Mazes 9–12): grids 23×15, 23×15, 25×17, 25×17. Braid 8%. Braziers 2 per maze. Rune gates 1–2 per maze, placed ONLY on braided shortcut edges so the maze stays solvable with all gates closed (no soft-locks).
- Generation: Growing Tree algorithm (60% newest cell / 40% random) + controlled braiding at the tier rates above. Exit placed at a graph-diameter endpoint. Shards on distinct branches.
- Oil budget per maze: calibrate so that steady play (about 2.6 moves/sec, collecting at least 2 shards) finishes with 15–30% oil left. Starting points before calibration: Tier 1 ≈ 55s, Tier 2 ≈ 70s, Tier 3 ≈ 85s of oil; tune per maze from your own simulation and record the final numbers in CHANGES.md.

## Layout (1280×720)
- Top HUD bar (1280×56): masthead "AMBER LABYRINTH · <maze number/name>" left; three large pill readouts (22–24px bold monospace): TIME 00:34.6 / MOVES 46 / SHARDS 2/3; small mute/help icons right.
- Left playfield (920×648, 16px margins): orthographic 2.5D extruded stone maze — wall top cap, 2px bevel #4d7080, south extrusion darker #0b1218, floor ambient occlusion. Single-screen full maze on every tier, including 25×17.
- Right Cartographer's Panel (328×648):
  - Lantern oil gauge (top): thick 22px glowing bar, #ff9e2c → #ff5722 → pulsing #ff2e4c below 20%, with % readout and Flare cooldown badge "[SPACE] FLARE".
  - Live automap (middle, 296×240): blank dark-parchment grid #111c23 that inks in walls #d6c7a1, visited corridors #2b4c5c, breadcrumb trail #ffb84d, player dot, shards #ffe066, braziers #ff6b2b, exit #2ef2b4 — strictly as cells become MAPPED. No wall spoilers for unexplored cells.
  - Progress readouts (bottom): "% MAPPED" bar, "PAR <n> MOVES", tier badge, 12-dot maze progress strip.

## Visibility (3 states)
- Unexplored: textured mist, no wall shapes visible.
- Mapped memory: 55% luminance.
- Inside the active lantern light radius: 100%. Light uses line-of-sight so walls block it; the Flare ring (below) intentionally pierces walls.
- Wall vs floor luminance separation at least 38%.

## Mechanics
- Movement: discrete cell-to-cell, 85ms cubic-ease interpolation, 1-turn input buffer, WASD + arrow keys. Each cell entered = 1 move, compared against the exact BFS par for the maze. Route is logged for the post-run overlay.
- Shards: +25% oil (clamp 100%), a 1.4s reveal pulse (+2.5 cells light), mastery slots on the clear screen. Shards NEVER lock the exit.
- Lantern: oil drains linearly over the maze's oil budget. Light radius interpolates from 5.2 cells at full oil down to a 2.6-cell floor (never full blindness). At 0% oil (after a 3s flicker grace) the lantern goes out and the run fails: "EXTINGUISHED — PRESS R TO RETRY".
- Flare: Space key or right-click. Costs 10% oil, 3.0s cooldown. A 6.5-cell sonar ring that inks walls onto the automap and pings the nearest shard and the exit.
- Waystone Braziers (Tier 2–3): lighting one gives +12% oil and a permanent 4.0-cell warm light pool.
- Sealed Rune Gates (Tier 3): on shortcut edges only; a switch opens them; with all gates closed the maze must still be 100% solvable.
- Mouse: hovering a mapped or adjacent walkable cell previews the BFS shortest path in faint amber dots; left-click auto-walks that path (any key press cancels); right-click fires Flare.
- Exit: reaching the emerald Exit Portal ends the run. The portal must read clearly even on a small downscaled screenshot: a glowing emerald arch glyph roughly 72–76% of a cell, double ring, radial glow, gentle pulse. Semantic colors: player/lantern warm ivory-gold #fff4cc / #ff9e2c; exit emerald-mint #2ef2b4; shards gold-white diamonds #ffe066; braziers copper #ff6b2b; rune gates violet-cyan #9b7bff.
- Clear screen ("Cartographer's Debrief"): full maze lit, your amber route vs the dashed emerald BFS par route, TIME / MOVES vs PAR / SHARDS / MAPPED %, and 1–3 stars: ★1 escaped; ★2 escaped + ≥2 shards (or ≤1.35× par moves); ★3 escaped + 3/3 shards + ≤1.25× par moves + oil > 0. Best time / fewest moves / best shards / stars persist per maze in localStorage.
- Title screen: "AMBER LABYRINTH" with the line "12 MAZES · 3 TIERS · 36 LANTERN SHARDS · ZERO DOWNLOADS" and a select grid of all 12 maze cards. The title modal must stay inside the playfield area (do not cover the Cartographer's Panel).
- Audio: zero-asset Web Audio synth (src/audio.js): footsteps, rising 3-note shard chime, flare whoosh, brazier ignite, rune-gate chime, exit chord, low-oil pulse. M toggles mute.

## Architecture
- ES modules under game/src/ (about 13 modules: main, config, random, maze, fog, lantern, world, input, audio, render-maze, render-map, shots, plus index.html at game/index.html). Static files only, no build step, no network requests, playable offline in desktop Chrome from any static server.
- Deterministic: seeded RNG only; no Date.now()/Math.random() in game logic.
- Keep main.ts, serve.ts, vendor/, LICENSE from the starter, with ONE change you author yourself: rewrite the header comment block at the top of main.ts in your own words, stating that this entrypoint hands in the game "Amber Labyrinth" (copies game/ and screenshots/ and writes dossier.json). Do not change main.ts logic.
- shots.json at the folder root defines exactly these 4 scenes, each staging a deterministic state via ?shot=...&seed=N and setting window.__shotReady when rendered:
  1. 1-cover.jpg — Maze 5 mid-run hero gameplay: about 60% mapped, 2/3 shards collected, oil around 55%, timer and moves running.
  2. 2-title.jpg — the title / maze-select screen.
  3. 3-vault.jpg — a Tier 3 maze (Maze 10) deep in the run: about 80% mapped, oil low (around 20%), flare ring visible.
  4. 4-clear.jpg — the clear/debrief screen for Maze 5: 3/3 shards, 3 stars, route-vs-par overlay, MAPPED % shown.
  The shot scenes' autopilot must be paced realistically (roughly 12–16 ticks per move) so HUD time/oil values look like real play.

## Verification (write the tool yourself, run it, fix failures)
- tools/verify-levels.mjs (OUTSIDE game/): for each of the 12 mazes assert — grid size as specified; 100% BFS reachability with all rune gates closed; exit at a diameter endpoint with shortest path ≥ 1.55 × (cols + rows); exactly 3 shards with pairwise BFS distance ≥ 6; braziers/gates counts per tier. Use it to SEARCH for the 12 fixed seeds (try seeds until all criteria pass) and lock them into config. Zero tolerance: all 12 must pass.
- Simulated playthrough: a deterministic autopilot that explores and finishes each maze; at normal cadence (2.6 moves/s) all 12 must clear with 13–62% oil remaining; report per-maze time and oil in CHANGES.md. (This is a simulation, not a human playtest — say so plainly.)
- Dossier: run `MAKEFUN_OUTPUT_DIR=out node main.ts`, confirm exit 0, print dossier.json size, then delete out/.
- node --check (or equivalent parse check) on every game module.

## Deliverables in this folder
1. The complete game (game/index.html + game/src/*.js) per this spec.
2. shots.json with the 4 scenes above.
3. tools/verify-levels.mjs, run, all checks passing.
4. CHANGES.md at the folder root: what you built file by file, the 12 locked seeds with per-maze metrics (grid, shortest path, par, shard distances, braziers, gates), the final oil budgets and simulated-playthrough results, and every deviation from this spec with the reason. REQUIRED — write it to disk.

## Rules
- Write all game code yourself in this session. Do not read or copy any other Amber Labyrinth implementation (none is provided; do not go looking for one outside this folder).
- Do not run git. Do not modify anything outside this folder.
- If you start `node serve.ts` to smoke-test, stop only that exact process; otherwise node tests + parse checks are an acceptable smoke test — say which you did in CHANGES.md.
- Work until the game is complete and all your checks pass; write CHANGES.md as the final step.
