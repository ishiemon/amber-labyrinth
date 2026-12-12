// Level verification, seed finder, and deterministic simulated playthrough tool.
// Usage:
//   node tools/verify-levels.mjs          # Verify all 12 locked seeds + simulated playthroughs + shot scenes
//   node tools/verify-levels.mjs --search # Search seeds & calibrate oil budgets (15-30% oil left)

import { FIXED_DT, LEVELS, TIERS, hexLuminance } from '../game/src/config.js';
import { VIS_UNEXPLORED } from '../game/src/fog.js';
import {
  DIRS,
  bfsDistances,
  bfsPath,
  canPass,
  generateMaze,
  min3ShardTourLength,
  verifyConnectivity,
} from '../game/src/maze.js';
import { stageShot } from '../game/src/shots.js';
import {
  createWorld,
  fireFlare,
  getMappedPercent,
  loadLevel,
  queueDirection,
  stepWorld,
} from '../game/src/world.js';

const EXPECTED_SPEC = [
  { id: 1,  tier: 1, cols: 15, rows: 11, braziers: 0, minGates: 0, maxGates: 0 },
  { id: 2,  tier: 1, cols: 15, rows: 11, braziers: 0, minGates: 0, maxGates: 0 },
  { id: 3,  tier: 1, cols: 17, rows: 11, braziers: 0, minGates: 0, maxGates: 0 },
  { id: 4,  tier: 1, cols: 17, rows: 13, braziers: 0, minGates: 0, maxGates: 0 },
  { id: 5,  tier: 2, cols: 19, rows: 13, braziers: 2, minGates: 0, maxGates: 0 },
  { id: 6,  tier: 2, cols: 19, rows: 13, braziers: 2, minGates: 0, maxGates: 0 },
  { id: 7,  tier: 2, cols: 21, rows: 15, braziers: 2, minGates: 0, maxGates: 0 },
  { id: 8,  tier: 2, cols: 21, rows: 15, braziers: 2, minGates: 0, maxGates: 0 },
  { id: 9,  tier: 3, cols: 23, rows: 15, braziers: 2, minGates: 1, maxGates: 2 },
  { id: 10, tier: 3, cols: 23, rows: 15, braziers: 2, minGates: 1, maxGates: 2 },
  { id: 11, tier: 3, cols: 25, rows: 17, braziers: 2, minGates: 1, maxGates: 2 },
  { id: 12, tier: 3, cols: 25, rows: 17, braziers: 2, minGates: 1, maxGates: 2 },
];

function computeExactDiameter(maze) {
  const closed = new Set();
  const total = maze.cols * maze.rows;
  let maxD = 0;
  for (let i = 0; i < total; i++) {
    const { dist } = bfsDistances(maze, i % maze.cols, (i / maze.cols) | 0, closed);
    for (let j = i + 1; j < total; j++) {
      if (dist[j] > maxD) maxD = dist[j];
    }
  }
  return maxD;
}

function validateMazeStructure(levelSpec, maze, exp) {
  const errors = [];
  if (maze.cols !== exp.cols || maze.rows !== exp.rows) {
    errors.push(`grid ${maze.cols}x${maze.rows} != ${exp.cols}x${exp.rows}`);
  }
  if (maze.tier !== exp.tier) {
    errors.push(`tier ${maze.tier} != ${exp.tier}`);
  }

  const closed = new Set();
  const conn = verifyConnectivity(maze, closed);
  if (!conn.allReachable) {
    errors.push(`reachability ${conn.reachable}/${conn.total} with gates closed`);
  }

  // Verify braziers & gates counts
  if (maze.braziers.length !== exp.braziers) {
    errors.push(`braziers ${maze.braziers.length} != ${exp.braziers}`);
  }
  if (maze.gates.length < exp.minGates || maze.gates.length > exp.maxGates) {
    errors.push(`gates ${maze.gates.length} not in [${exp.minGates},${exp.maxGates}]`);
  }

  // Verify every gate is on a braided shortcut edge
  const braidKeys = new Set(maze.braidedEdges.map((e) => e.key));
  for (const g of maze.gates) {
    if (!braidKeys.has(g.key)) {
      errors.push(`gate ${g.id} at ${g.key} is not on a braided edge`);
    }
  }

  // Verify exact diameter & par threshold >= 1.55 * (cols + rows)
  const exactDia = computeExactDiameter(maze);
  const minPar = 1.55 * (maze.cols + maze.rows);
  if (maze.par !== exactDia) {
    errors.push(`par ${maze.par} != exact diameter ${exactDia}`);
  }
  if (maze.par < minPar) {
    errors.push(`par ${maze.par} < 1.55*(cols+rows)=${minPar.toFixed(2)}`);
  }

  // Verify 3 shards and pairwise BFS distances >= 6
  if (maze.shards.length !== 3) {
    errors.push(`shards ${maze.shards.length} != 3`);
    return { ok: false, errors };
  }

  const d0 = bfsDistances(maze, maze.shards[0].x, maze.shards[0].y, closed).dist;
  const d1 = bfsDistances(maze, maze.shards[1].x, maze.shards[1].y, closed).dist;
  const idx1 = maze.shards[1].y * maze.cols + maze.shards[1].x;
  const idx2 = maze.shards[2].y * maze.cols + maze.shards[2].x;
  const pairDists = [d0[idx1], d0[idx2], d1[idx2]];

  for (let i = 0; i < 3; i++) {
    if (pairDists[i] < 6) {
      errors.push(`shard pairwise dist[${i}] = ${pairDists[i]} < 6`);
    }
  }

  const tour3 = min3ShardTourLength(maze, closed);
  const maxTour3 = Math.floor(maze.par * 1.25);
  if (tour3 > maxTour3) {
    errors.push(`3-shard tour ${tour3} > 1.25*par=${maxTour3}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    metrics: {
      par: maze.par,
      minPar: Number(minPar.toFixed(2)),
      pairDists,
      tour3,
      braziers: maze.braziers.length,
      gates: maze.gates.length,
    },
  };
}

// Deterministic fog-aware autopilot at 2.6 moves/sec (23 ticks per move at 60Hz)
function simulatePlaythrough(levelIndex, oilBudgetOverride) {
  const world = createWorld(levelIndex);
  loadLevel(world, levelIndex, 'playing');
  if (oilBudgetOverride !== undefined) {
    world.lantern.oilBudget = oilBudgetOverride;
  }

  const { maze, fog } = world;
  const ticksPerMove = 23; // 60 / 23 = 2.6087 moves/sec
  const maxSteps = 2000;
  let steps = 0;

  while (world.screen === 'playing' && steps++ < maxSteps) {
    const px = world.player.x;
    const py = world.player.y;

    // BFS over known cells (+ 1-step frontier cells adjacent to mapped cells)
    const { dist } = bfsDistances(maze, px, py, world.openGates);
    let target = null;

    // 1. Seek nearest mapped uncollected shard until we have >= 2 shards
    if (world.collectedShards.size < 2) {
      let bestShardDist = Infinity;
      maze.shards.forEach((s, idx) => {
        if (world.collectedShards.has(idx)) return;
        if (fog.state[s.y * maze.cols + s.x] === VIS_UNEXPLORED) return;
        const d = dist[s.y * maze.cols + s.x];
        if (d > 0 && d < bestShardDist) {
          bestShardDist = d;
          target = s;
        }
      });
    }

    // 2. If mapped exit is visible AND we collected >= 2 shards, head to exit
    if (
      !target &&
      world.collectedShards.size >= 2 &&
      fog.state[maze.exit.y * maze.cols + maze.exit.x] !== VIS_UNEXPLORED
    ) {
      target = maze.exit;
    }

    // 3. Light nearby mapped unlit brazier if <= 2 steps away and oil < 0.82
    if (!target && world.lantern.oil < 0.82) {
      let bestBz = Infinity;
      maze.braziers.forEach((bz, idx) => {
        if (world.litBraziers.has(idx)) return;
        if (fog.state[bz.y * maze.cols + bz.x] === VIS_UNEXPLORED) return;
        const d = dist[bz.y * maze.cols + bz.x];
        if (d > 0 && d <= 2 && d < bestBz) {
          bestBz = d;
          target = bz;
        }
      });
    }

    // 4. Head to nearest unexplored frontier cell reachable from mapped space
    if (!target) {
      let bestFront = Infinity;
      for (let y = 0; y < maze.rows; y++) {
        for (let x = 0; x < maze.cols; x++) {
          if (fog.state[y * maze.cols + x] !== VIS_UNEXPLORED) continue;
          // Must border a mapped cell across an open passage
          let bordersMapped = false;
          for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
            const d = DIRS[dirIdx];
            const nx = x + d.dx;
            const ny = y + d.dy;
            if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) continue;
            if (
              fog.state[ny * maze.cols + nx] !== VIS_UNEXPLORED &&
              canPass(maze, nx, ny, (dirIdx + 2) % 4, world.openGates)
            ) {
              bordersMapped = true;
              break;
            }
          }
          if (!bordersMapped) continue;
          const d = dist[y * maze.cols + x];
          if (d > 0 && d < bestFront) {
            bestFront = d;
            target = { x, y };
          }
        }
      }
    }

    // 5. Fallback: if exit is mapped (even with <2 shards) head to exit
    if (!target && fog.state[maze.exit.y * maze.cols + maze.exit.x] !== VIS_UNEXPLORED) {
      target = maze.exit;
    }

    if (!target) break;

    const path = bfsPath(maze, px, py, target.x, target.y, world.openGates);
    if (path.length < 2) break;
    const next = path[1];
    const dirIdx = DIRS.findIndex((d) => px + d.dx === next.x && py + d.dy === next.y);
    if (dirIdx === -1) break;

    // Optional Flare on large Tier 2-3 mazes if still searching for shards and oil is comfortable
    if (
      maze.tier >= 2 &&
      world.collectedShards.size < 2 &&
      world.lantern.flareCooldown <= 0 &&
      world.lantern.oil > 0.55 &&
      world.moves > 18 &&
      world.moves % 26 === 0
    ) {
      fireFlare(world);
    }

    queueDirection(world, dirIdx);
    for (let t = 0; t < ticksPerMove; t++) {
      stepWorld(world, FIXED_DT);
      if (world.screen !== 'playing') break;
    }
  }

  return {
    cleared: world.screen === 'cleared',
    screen: world.screen,
    elapsed: world.elapsed,
    moves: world.moves,
    par: maze.par,
    shards: world.collectedShards.size,
    mappedPct: Math.round(world.screen === 'cleared' ? world.mappedAtClear : getMappedPercent(world)),
    oilLeftPct: Number((world.lantern.oil * 100).toFixed(1)),
    stars: world.stars,
  };
}

function checkLuminance() {
  const results = [];
  for (const t of TIERS) {
    const lWall = hexLuminance(t.wallCap);
    const lFloor = hexLuminance(t.floor);
    const sepPct = (lWall - lFloor) * 100;
    results.push({ tier: t.id, name: t.name, lWall, lFloor, sepPct: Number(sepPct.toFixed(1)) });
  }
  return results;
}

function searchSeedsAndCalibrate() {
  console.log('Searching seeds and calibrating oil budgets...\n');
  const found = [];

  for (let idx = 0; idx < LEVELS.length; idx++) {
    const spec = LEVELS[idx];
    const exp = EXPECTED_SPEC[idx];
    let matchedSeed = null;
    let matchedMetrics = null;
    let bestBudget = spec.oilBudget;
    let bestSim = null;

    // Scan valid seeds and find one whose calibrated oilBudget yields 15-30% oil remaining
    for (let candidate = spec.id * 1000 + 1; candidate < spec.id * 1000 + 4000; candidate++) {
      const maze = generateMaze(spec, candidate);
      const res = validateMazeStructure(spec, maze, exp);
      if (!res.ok) continue;

      spec.seed = candidate;
      const minBudget = spec.tier === 1 ? 36 : spec.tier === 2 ? 48 : 60;
      // Quick baseline run at generous budget to skip trivial direct-line seeds
      const probe = simulatePlaythrough(idx, 120);
      if (!probe.cleared || probe.shards < 2 || probe.elapsed < minBudget * 0.85) continue;

      // Coarse sweep minBudget..150 step 4, then fine sweep +-3
      let candidateBudget = null;
      let candidateSim = null;
      for (let b = minBudget; b <= 150; b += 4) {
        const sim = simulatePlaythrough(idx, b);
        if (sim.cleared && sim.shards >= 2 && sim.oilLeftPct >= 15 && sim.oilLeftPct <= 30) {
          candidateBudget = b;
          candidateSim = sim;
          break;
        }
      }
      if (candidateBudget === null) {
        for (let b = minBudget; b <= 150; b += 1) {
          const sim = simulatePlaythrough(idx, b);
          if (sim.cleared && sim.shards >= 2 && sim.oilLeftPct >= 15 && sim.oilLeftPct <= 30) {
            candidateBudget = b;
            candidateSim = sim;
            break;
          }
        }
      }
      if (candidateBudget !== null) {
        // Fine-tune toward ~22% oil remaining
        let bestDistTo22 = Math.abs(candidateSim.oilLeftPct - 22);
        for (let b = Math.max(15, candidateBudget - 4); b <= candidateBudget + 4; b++) {
          const sim = simulatePlaythrough(idx, b);
          if (sim.cleared && sim.shards >= 2 && sim.oilLeftPct >= 15 && sim.oilLeftPct <= 30) {
            const d22 = Math.abs(sim.oilLeftPct - 22);
            if (d22 < bestDistTo22) {
              bestDistTo22 = d22;
              candidateBudget = b;
              candidateSim = sim;
            }
          }
        }
        matchedSeed = candidate;
        matchedMetrics = res.metrics;
        bestBudget = candidateBudget;
        bestSim = candidateSim;
        break;
      }
    }

    if (matchedSeed === null || !bestSim) {
      console.error(`FAILED to find valid seed+budget for Maze ${spec.id}`);
      process.exit(1);
    }

    found.push({ id: spec.id, seed: matchedSeed, oilBudget: bestBudget, metrics: matchedMetrics, sim: bestSim });
    console.log(
      `Maze ${String(spec.id).padStart(2)}: seed=${matchedSeed}, oilBudget=${bestBudget}s, par=${matchedMetrics.par}, tour3=${matchedMetrics.tour3}, pair=${matchedMetrics.pairDists.join('/')}, sim=${bestSim.cleared ? 'CLEAR' : 'FAIL'} time=${bestSim.elapsed.toFixed(1)}s moves=${bestSim.moves} shards=${bestSim.shards}/3 oilLeft=${bestSim.oilLeftPct}%`
    );
  }

  console.log('\nPaste into LEVELS in game/src/config.js:');
  for (const f of found) {
    console.log(`Maze ${f.id}: seed: ${f.seed}, oilBudget: ${f.oilBudget}`);
  }
}

function runVerification() {
  let allPassed = true;

  console.log('=== 1. Luminance Separation Check ===');
  for (const lum of checkLuminance()) {
    const ok = lum.sepPct >= 38;
    if (!ok) allPassed = false;
    console.log(`Tier ${lum.tier} (${lum.name}): wall-floor separation = ${lum.sepPct}% [${ok ? 'PASS' : 'FAIL'}]`);
  }

  console.log('\n=== 2. Level Structure & Seed Verification (12 Mazes) ===');
  for (let i = 0; i < LEVELS.length; i++) {
    const spec = LEVELS[i];
    const exp = EXPECTED_SPEC[i];
    const maze = generateMaze(spec);
    const res = validateMazeStructure(spec, maze, exp);
    if (!res.ok) {
      allPassed = false;
      console.log(`Maze ${spec.id} (seed ${spec.seed}): FAIL -> ${res.errors.join('; ')}`);
    } else {
      const m = res.metrics;
      console.log(
        `Maze ${String(spec.id).padStart(2)} (${spec.cols}x${spec.rows}, seed ${spec.seed}): PASS | par=${m.par} (>=${m.minPar}) | shards=[${m.pairDists.join(',')}] | tour3=${m.tour3} | bz=${m.braziers} | gates=${m.gates}`
      );
    }
  }

  console.log('\n=== 3. Simulated Playthroughs (2.6 moves/s) ===');
  for (let i = 0; i < LEVELS.length; i++) {
    const spec = LEVELS[i];
    const sim = simulatePlaythrough(i);
    const ok = sim.cleared && sim.oilLeftPct >= 13 && sim.oilLeftPct <= 62;
    if (!ok) allPassed = false;
    console.log(
      `Maze ${String(spec.id).padStart(2)} (budget ${spec.oilBudget}s): ${ok ? 'PASS' : 'FAIL'} | time=${sim.elapsed.toFixed(1)}s | moves=${sim.moves}/${sim.par} | shards=${sim.shards}/3 | mapped=${sim.mappedPct}% | oilLeft=${sim.oilLeftPct}% | stars=${sim.stars}`
    );
  }

  console.log('\n=== 4. Shot Scenes Staging Sanity ===');
  for (const shotName of ['cover', 'title', 'vault', 'clear']) {
    const w = createWorld(0);
    stageShot(w, shotName);
    console.log(
      `shot=${shotName.padEnd(5)} | screen=${w.screen.padEnd(7)} | maze=${w.maze.levelId} | mapped=${Math.round(w.screen === 'cleared' ? w.mappedAtClear : getMappedPercent(w))}% | shards=${w.collectedShards.size}/3 | oil=${Math.round(w.lantern.oil * 100)}% | moves=${w.moves}/${w.maze.par} | stars=${w.stars} | flare=${w.lantern.flare.active}`
    );
  }

  if (!allPassed) {
    console.error('\nOVERALL: FAILED');
    process.exit(1);
  }
  console.log('\nOVERALL: ALL 12 MAZES PASSED');
}

if (process.argv.includes('--search')) {
  searchSeedsAndCalibrate();
} else {
  runVerification();
}
