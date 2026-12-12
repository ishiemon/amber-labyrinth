// Deterministic ?shot=... staging for the 4 make.fun competition screenshots:
// cover (Maze 5 mid-run), title (maze-select), vault (Maze 10 low oil + Flare), clear (Maze 5 3-star).
// Paced at 14 ticks per move (~2.6 moves/sec feel) using genuine world.step(1/60) simulation.

import { FIXED_DT } from './config.js';
import { VIS_UNEXPLORED } from './fog.js';
import { DIRS, bfsDistances, bfsPath, canPass } from './maze.js';
import { fireFlare, loadLevel, queueDirection, stepWorld } from './world.js';

export function parseShotParams(search) {
  const params = new URLSearchParams(search || '');
  const shot = params.get('shot');
  const seedParam = params.get('seed');
  const seed = seedParam !== null ? Number(seedParam) : undefined;
  return { shot, seed: Number.isFinite(seed) ? seed : undefined };
}

function advanceTicks(world, ticks) {
  for (let i = 0; i < ticks; i++) {
    stepWorld(world, FIXED_DT);
  }
}

function walkPathPaced(world, path, ticksPerMove = 14) {
  for (let i = 1; i < path.length; i++) {
    if (world.screen !== 'playing') break;
    const cur = { x: world.player.x, y: world.player.y };
    const next = path[i];
    const dirIdx = DIRS.findIndex((d) => cur.x + d.dx === next.x && cur.y + d.dy === next.y);
    if (dirIdx === -1) break;
    queueDirection(world, dirIdx);
    advanceTicks(world, ticksPerMove);
  }
}

function findBestTour(maze, includeShards) {
  const pts = [maze.start];
  for (const s of includeShards) pts.push(s);
  pts.push(maze.exit);
  const fullPath = [maze.start];
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = bfsPath(maze, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, new Set());
    for (let j = 1; j < seg.length; j++) fullPath.push(seg[j]);
  }
  return fullPath;
}

function optimalThreeShardOrder(maze) {
  const pts = [maze.start, ...maze.shards, maze.exit];
  const dists = pts.map((p) => bfsDistances(maze, p.x, p.y, new Set()).dist);
  const d = (a, b) => dists[a][pts[b].y * maze.cols + pts[b].x];
  const perms = [
    [1, 2, 3],
    [1, 3, 2],
    [2, 1, 3],
    [2, 3, 1],
    [3, 1, 2],
    [3, 2, 1],
  ];
  let bestOrder = [1, 2, 3];
  let bestLen = Infinity;
  for (const ord of perms) {
    const len = d(0, ord[0]) + d(ord[0], ord[1]) + d(ord[1], ord[2]) + d(ord[2], 4);
    if (len < bestLen) {
      bestLen = len;
      bestOrder = ord;
    }
  }
  return bestOrder.map((i) => maze.shards[i - 1]);
}

function exploreUntilTarget(world, { targetMappedPct, maxShards, ticksPerMove = 14 }) {
  const { maze, fog } = world;
  const total = maze.cols * maze.rows;
  let safety = 0;

  while (world.screen === 'playing' && safety++ < 260) {
    const mappedPct = (fog.mappedCount / total) * 100;
    if (mappedPct >= targetMappedPct && world.collectedShards.size >= maxShards) {
      break;
    }

    const px = world.player.x;
    const py = world.player.y;
    const { dist } = bfsDistances(maze, px, py, world.openGates);

    // Pick next target: uncollected shard (up to maxShards) or nearest unexplored frontier (never exit!)
    let target = null;
    let bestScore = Infinity;

    if (world.collectedShards.size < maxShards) {
      maze.shards.forEach((s, idx) => {
        if (world.collectedShards.has(idx)) return;
        const d = dist[s.y * maze.cols + s.x];
        if (d > 0 && d < bestScore) {
          bestScore = d;
          target = s;
        }
      });
    }

    if (!target) {
      for (let y = 0; y < maze.rows; y++) {
        for (let x = 0; x < maze.cols; x++) {
          if (x === maze.exit.x && y === maze.exit.y) continue;
          if (fog.state[y * maze.cols + x] !== VIS_UNEXPLORED) continue;
          // Avoid stepping onto unallowed 3rd shard when maxShards < 3
          const isLockedShard = maze.shards.some(
            (s, idx) => !world.collectedShards.has(idx) && world.collectedShards.size >= maxShards && s.x === x && s.y === y
          );
          if (isLockedShard) continue;
          const d = dist[y * maze.cols + x];
          if (d > 0 && d < bestScore) {
            bestScore = d;
            target = { x, y };
          }
        }
      }
    }

    if (!target) {
      // Wander any reachable non-exit cell to advance ticks realistically
      for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
        if (canPass(maze, px, py, dirIdx, world.openGates)) {
          const nx = px + DIRS[dirIdx].dx;
          const ny = py + DIRS[dirIdx].dy;
          if (nx !== maze.exit.x || ny !== maze.exit.y) {
            target = { x: nx, y: ny };
            break;
          }
        }
      }
    }

    if (!target) break;
    const path = bfsPath(maze, px, py, target.x, target.y, world.openGates);
    if (path.length < 2) break;

    const next = path[1];
    // Never accidentally step onto exit or disallowed shard mid-staging
    if (next.x === maze.exit.x && next.y === maze.exit.y) break;
    const dirIdx = DIRS.findIndex((d) => px + d.dx === next.x && py + d.dy === next.y);
    if (dirIdx === -1) break;
    queueDirection(world, dirIdx);
    advanceTicks(world, ticksPerMove);
  }
}

export function stageShot(world, shotName) {
  if (shotName === 'title') {
    loadLevel(world, 0, 'title');
    // Seed a plausible progress badge on Maze 1-4 so the title grid looks rich
    world.records['1'] = { stars: 3, bestTime: 22.4, fewestMoves: 48, bestShards: 3 };
    world.records['2'] = { stars: 2, bestTime: 26.8, fewestMoves: 56, bestShards: 2 };
    return;
  }

  if (shotName === 'cover') {
    // Maze 5 mid-run: ~60% mapped, 2/3 shards, ~55% oil
    loadLevel(world, 4, 'playing');
    exploreUntilTarget(world, { targetMappedPct: 58, maxShards: 2, ticksPerMove: 14 });
    let guard = 0;
    while (world.lantern.oil > 0.56 && guard++ < 400) {
      advanceTicks(world, 5);
    }
    return;
  }

  if (shotName === 'vault') {
    // Maze 10 deep run: ~80% mapped, oil <20% (pulsing crimson), flare ring visible
    loadLevel(world, 9, 'playing');
    exploreUntilTarget(world, { targetMappedPct: 76, maxShards: 2, ticksPerMove: 14 });
    let guard = 0;
    while (world.lantern.oil > 0.295 && guard++ < 1200) {
      advanceTicks(world, 5);
    }
    fireFlare(world);
    advanceTicks(world, 18); // Expand sonar ring visibly around player (~19% oil left)
    return;
  }

  if (shotName === 'clear') {
    // Maze 5 clear/debrief: 3/3 shards, 3 stars, route-vs-par overlay, MAPPED %
    loadLevel(world, 4, 'playing');
    const orderedShards = optimalThreeShardOrder(world.maze);
    const fullTour = findBestTour(world.maze, orderedShards);
    walkPathPaced(world, fullTour, 14);
    advanceTicks(world, 12);
    return;
  }
}
