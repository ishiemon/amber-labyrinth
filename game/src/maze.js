// Deterministic Growing Tree maze generator, controlled braiding, diameter placement,
// distinct-branch shards, braziers, and shortcut-only sealed rune gates.

import { createRng } from './random.js';

export const DIR_N = 0;
export const DIR_E = 1;
export const DIR_S = 2;
export const DIR_W = 3;

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4, idx: 0, key: 'N' },
  { dx: 1, dy: 0,  bit: 2, opp: 8, idx: 1, key: 'E' },
  { dx: 0, dy: 1,  bit: 4, opp: 1, idx: 2, key: 'S' },
  { dx: -1, dy: 0, bit: 8, opp: 2, idx: 3, key: 'W' },
];

export function cellIdx(cols, x, y) {
  return y * cols + x;
}

export function edgeKey(ax, ay, bx, by) {
  return ay < by || (ay === by && ax < bx)
    ? `${ax},${ay}-${bx},${by}`
    : `${bx},${by}-${ax},${ay}`;
}

export function canPass(maze, x, y, dirIdx, openGates) {
  const d = DIRS[dirIdx];
  const nx = x + d.dx;
  const ny = y + d.dy;
  if (nx < 0 || nx >= maze.cols || ny < 0 || ny >= maze.rows) return false;
  const mask = maze.passages[y * maze.cols + x];
  if ((mask & d.bit) === 0) return false;
  if (maze.gateMap) {
    const gateId = maze.gateMap.get(edgeKey(x, y, nx, ny));
    if (gateId !== undefined && (!openGates || !openGates.has(gateId))) return false;
  }
  return true;
}

export function bfsDistances(maze, sx, sy, openGates) {
  const { cols, rows } = maze;
  const total = cols * rows;
  const dist = new Int32Array(total).fill(-1);
  const parent = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const startI = sy * cols + sx;
  dist[startI] = 0;
  queue[tail++] = startI;

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % cols;
    const cy = (cur / cols) | 0;
    const cd = dist[cur];
    for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
      if (!canPass(maze, cx, cy, dirIdx, openGates)) continue;
      const d = DIRS[dirIdx];
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      const ni = ny * cols + nx;
      if (dist[ni] === -1) {
        dist[ni] = cd + 1;
        parent[ni] = cur;
        queue[tail++] = ni;
      }
    }
  }
  return { dist, parent };
}

export function bfsPath(maze, sx, sy, tx, ty, openGates) {
  const { cols } = maze;
  const { dist, parent } = bfsDistances(maze, sx, sy, openGates);
  const targetI = ty * cols + tx;
  if (dist[targetI] === -1) return [];
  const path = [];
  let cur = targetI;
  while (cur !== -1) {
    path.push({ x: cur % cols, y: (cur / cols) | 0 });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

export function min3ShardTourLength(maze, openGates) {
  const pts = [maze.start, ...maze.shards, maze.exit];
  const dists = pts.map((p) => bfsDistances(maze, p.x, p.y, openGates).dist);
  const d = (a, b) => dists[a][pts[b].y * maze.cols + pts[b].x];
  const perms = [
    [1, 2, 3],
    [1, 3, 2],
    [2, 1, 3],
    [2, 3, 1],
    [3, 1, 2],
    [3, 2, 1],
  ];
  let best = Infinity;
  for (const [p1, p2, p3] of perms) {
    const total = d(0, p1) + d(p1, p2) + d(p2, p3) + d(p3, 4);
    if (total < best) best = total;
  }
  return best;
}

function findDiameterPair(maze, openGates) {
  const { cols, rows } = maze;
  const total = cols * rows;
  let bestDist = -1;
  let bestA = 0;
  let bestB = total - 1;

  for (let i = 0; i < total; i++) {
    const sx = i % cols;
    const sy = (i / cols) | 0;
    const { dist } = bfsDistances(maze, sx, sy, openGates);
    for (let j = i + 1; j < total; j++) {
      if (dist[j] > bestDist) {
        bestDist = dist[j];
        bestA = i;
        bestB = j;
      } else if (dist[j] === bestDist) {
        // Tie-break gently toward left-to-right flow across the playfield.
        const ax = sx;
        const bx = j % cols;
        const curAx = bestA % cols;
        const curBx = bestB % cols;
        if (Math.abs(ax - bx) > Math.abs(curAx - curBx)) {
          bestA = i;
          bestB = j;
        }
      }
    }
  }

  let start = { x: bestA % cols, y: (bestA / cols) | 0 };
  let exit = { x: bestB % cols, y: (bestB / cols) | 0 };
  if (start.x > exit.x) {
    const tmp = start;
    start = exit;
    exit = tmp;
  }
  return { start, exit, diameter: bestDist };
}

function countDegree(mask) {
  let c = 0;
  if (mask & 1) c++;
  if (mask & 2) c++;
  if (mask & 4) c++;
  if (mask & 8) c++;
  return c;
}

export function generateMaze(levelSpec, seedOverride) {
  const seed = seedOverride !== undefined ? seedOverride : levelSpec.seed;
  const rng = createRng(seed);
  const { cols, rows, braidRate } = levelSpec;
  const total = cols * rows;
  const passages = new Uint8Array(total);
  const carved = new Uint8Array(total);

  // 1. Growing Tree (60% newest / 40% random)
  const startCell = rng.int(0, total - 1);
  const active = [startCell];
  carved[startCell] = 1;

  while (active.length > 0) {
    const pickNewest = rng.chance(0.6);
    const activeIdx = pickNewest ? active.length - 1 : rng.int(0, active.length - 1);
    const cur = active[activeIdx];
    const cx = cur % cols;
    const cy = (cur / cols) | 0;

    const candidates = [];
    for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
      const d = DIRS[dirIdx];
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const ni = ny * cols + nx;
      if (!carved[ni]) candidates.push({ dirIdx, ni, d });
    }

    if (candidates.length === 0) {
      active.splice(activeIdx, 1);
    } else {
      const chosen = rng.pick(candidates);
      passages[cur] |= chosen.d.bit;
      passages[chosen.ni] |= chosen.d.opp;
      carved[chosen.ni] = 1;
      active.push(chosen.ni);
    }
  }

  // 2. Controlled braiding: open walls on dead ends to create shortcut loops
  const deadEnds = [];
  for (let i = 0; i < total; i++) {
    if (countDegree(passages[i]) === 1) deadEnds.push(i);
  }
  rng.shuffle(deadEnds);

  const maze = {
    levelId: levelSpec.id,
    tier: levelSpec.tier,
    name: levelSpec.name,
    cols,
    rows,
    seed,
    passages,
    braidedEdges: [],
    gates: [],
    gateMap: new Map(),
    braziers: [],
    shards: [],
    start: { x: 0, y: 0 },
    exit: { x: cols - 1, y: rows - 1 },
    par: 0,
    parPath: [],
    diameter: 0,
    tileVariations: new Uint8Array(total),
  };

  for (let i = 0; i < total; i++) {
    maze.tileVariations[i] = rng.int(0, 7);
  }

  const targetBraids = Math.round(deadEnds.length * braidRate);
  let braided = 0;
  for (let i = 0; i < deadEnds.length && braided < targetBraids; i++) {
    const cur = deadEnds[i];
    if (countDegree(passages[cur]) !== 1) continue;
    const cx = cur % cols;
    const cy = (cur / cols) | 0;
    const { dist } = bfsDistances(maze, cx, cy, null);

    let bestChoice = null;
    let bestLoopDist = -1;
    for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
      const d = DIRS[dirIdx];
      if ((passages[cur] & d.bit) !== 0) continue;
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const ni = ny * cols + nx;
      const loopDist = dist[ni];
      if (loopDist > bestLoopDist) {
        bestLoopDist = loopDist;
        bestChoice = { cx, cy, nx, ny, ni, d };
      }
    }

    if (bestChoice) {
      passages[cur] |= bestChoice.d.bit;
      passages[bestChoice.ni] |= bestChoice.d.opp;
      maze.braidedEdges.push({
        ax: bestChoice.cx,
        ay: bestChoice.cy,
        bx: bestChoice.nx,
        by: bestChoice.ny,
        dir: bestChoice.d.idx,
        key: edgeKey(bestChoice.cx, bestChoice.cy, bestChoice.nx, bestChoice.ny),
        loopDist: bestLoopDist,
      });
      braided++;
    }
  }

  // 3. Sealed Rune Gates (Tier 3 only) placed ONLY on braided shortcut edges
  if (levelSpec.gates > 0 && maze.braidedEdges.length > 0) {
    const sortedEdges = [...maze.braidedEdges].sort((a, b) => b.loopDist - a.loopDist);
    const chosenGates = [];
    for (const edge of sortedEdges) {
      if (chosenGates.length >= levelSpec.gates) break;
      const farEnough = chosenGates.every(
        (g) => Math.abs(g.ax - edge.ax) + Math.abs(g.ay - edge.ay) >= 5
      );
      if (farEnough || chosenGates.length === 0) {
        chosenGates.push(edge);
      }
    }
    // Fallback if strict spacing skipped edges
    for (const edge of sortedEdges) {
      if (chosenGates.length >= levelSpec.gates) break;
      if (!chosenGates.includes(edge)) chosenGates.push(edge);
    }

    chosenGates.forEach((edge, idx) => {
      maze.gateMap.set(edge.key, idx);
      maze.gates.push({
        id: idx,
        ax: edge.ax,
        ay: edge.ay,
        bx: edge.bx,
        by: edge.by,
        dir: edge.dir,
        key: edge.key,
        switchX: edge.ax,
        switchY: edge.ay,
      });
    });
  }

  // 4. Exact Graph-Diameter (start, exit) with all rune gates closed
  const closedGates = new Set();
  const { start, exit, diameter } = findDiameterPair(maze, closedGates);
  maze.start = start;
  maze.exit = exit;
  maze.diameter = diameter;
  maze.parPath = bfsPath(maze, start.x, start.y, exit.x, exit.y, closedGates);
  maze.par = maze.parPath.length - 1;

  // 5. Partition off-par cells into branches rooted at distinct parPath nodes
  const parIndexMap = new Int32Array(total).fill(-1);
  maze.parPath.forEach((p, idx) => {
    parIndexMap[p.y * cols + p.x] = idx;
  });

  const branchRoot = new Int32Array(total).fill(-1);
  const branchDepth = new Int32Array(total).fill(0);
  const q = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;
  for (let i = 0; i < maze.parPath.length; i++) {
    const p = maze.parPath[i];
    const pi = p.y * cols + p.x;
    branchRoot[pi] = i;
    q[qTail++] = pi;
  }
  while (qHead < qTail) {
    const cur = q[qHead++];
    const cx = cur % cols;
    const cy = (cur / cols) | 0;
    for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
      if (!canPass(maze, cx, cy, dirIdx, closedGates)) continue;
      const d = DIRS[dirIdx];
      const ni = (cy + d.dy) * cols + (cx + d.dx);
      if (branchRoot[ni] === -1) {
        branchRoot[ni] = branchRoot[cur];
        branchDepth[ni] = branchDepth[cur] + 1;
        q[qTail++] = ni;
      }
    }
  }

  const distStart = bfsDistances(maze, start.x, start.y, closedGates).dist;
  const distExit = bfsDistances(maze, exit.x, exit.y, closedGates).dist;

  // Group non-par cells by distinct branch root
  const branchBuckets = new Map();
  for (let i = 0; i < total; i++) {
    if (parIndexMap[i] !== -1) continue;
    if (distStart[i] < 3 || distExit[i] < 3) continue;
    const rootIdx = branchRoot[i];
    if (!branchBuckets.has(rootIdx)) branchBuckets.set(rootIdx, []);
    branchBuckets.get(rootIdx).push({
      x: i % cols,
      y: (i / cols) | 0,
      idx: i,
      rootIdx,
      depth: branchDepth[i],
    });
  }

  // Pick 3 shards on distinct branches with pairwise BFS >= 6, preferring shallow/mid depth so 3-star tour <= 1.25 * par
  const bucketRoots = [...branchBuckets.keys()].sort((a, b) => a - b);
  const shardCandidates = [];
  for (const r of bucketRoots) {
    const cells = branchBuckets.get(r);
    cells.sort((a, b) => a.depth - b.depth);
    // Keep up to 3 representative depths per branch (depth 1-5 preferred)
    const picked = [];
    for (const c of cells) {
      if (c.depth >= 1 && c.depth <= 5) picked.push(c);
      if (picked.length >= 2) break;
    }
    if (picked.length === 0) picked.push(cells[0]);
    shardCandidates.push(...picked);
  }

  // Select across early, middle, and late route sections
  const maxTour = Math.floor(maze.par * 1.25);
  let bestCombo = null;
  let bestScore = -Infinity;

  // Limit candidate pool deterministically for fast search
  const pool = shardCandidates.slice(0, 28);
  const distCache = new Map();
  const getDist = (cell) => {
    if (!distCache.has(cell.idx)) {
      distCache.set(cell.idx, bfsDistances(maze, cell.x, cell.y, closedGates).dist);
    }
    return distCache.get(cell.idx);
  };

  for (let a = 0; a < pool.length; a++) {
    const ca = pool[a];
    const da = getDist(ca);
    for (let b = a + 1; b < pool.length; b++) {
      const cb = pool[b];
      if (cb.rootIdx === ca.rootIdx) continue;
      if (da[cb.idx] < 6) continue;
      const db = getDist(cb);
      for (let c = b + 1; c < pool.length; c++) {
        const cc = pool[c];
        if (cc.rootIdx === ca.rootIdx || cc.rootIdx === cb.rootIdx) continue;
        if (da[cc.idx] < 6 || db[cc.idx] < 6) continue;

        // Compute quick 3-shard tour length
        const pts = [ca, cb, cc];
        const dStart = (p) => distStart[p.idx];
        const dExit = (p) => distExit[p.idx];
        const pair = (u, v) => {
          if (u === v) return 0;
          if (u === 0) return da[pts[v].idx];
          if (v === 0) return da[pts[u].idx];
          return db[pts[u === 1 ? v : u].idx];
        };
        const orders = [
          [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
        ];
        let tour = Infinity;
        for (const [i0, i1, i2] of orders) {
          const t = dStart(pts[i0]) + pair(i0, i1) + pair(i1, i2) + dExit(pts[i2]);
          if (t < tour) tour = t;
        }

        const spread = Math.min(da[cb.idx], da[cc.idx], db[cc.idx]);
        const routeSpan = Math.abs(ca.rootIdx - cc.rootIdx) + Math.abs(cb.rootIdx - ca.rootIdx);
        const depthBonus = Math.min(ca.depth, 3) + Math.min(cb.depth, 3) + Math.min(cc.depth, 3);
        const tourPenalty = tour <= maxTour ? 0 : (tour - maxTour) * 200;
        const score = spread * 4 + routeSpan * 2 + depthBonus * 5 - tourPenalty - (tour - maze.par);

        if (score > bestScore) {
          bestScore = score;
          bestCombo = [ca, cb, cc];
        }
      }
    }
  }

  // Fallback if fewer than 3 off-par branches existed
  if (bestCombo) {
    maze.shards = bestCombo.map((c) => ({ x: c.x, y: c.y }));
  } else {
    const fallback = [];
    for (let i = 0; i < total; i++) {
      const fx = i % cols;
      const fy = (i / cols) | 0;
      if ((fx === start.x && fy === start.y) || (fx === exit.x && fy === exit.y)) continue;
      if (distStart[i] < 3 || distExit[i] < 3) continue;
      const ok = fallback.every((p) => {
        const dp = bfsDistances(maze, p.x, p.y, closedGates).dist;
        return dp[i] >= 6;
      });
      if (ok) fallback.push({ x: fx, y: fy });
      if (fallback.length === 3) break;
    }
    maze.shards = fallback;
  }

  const occupied = new Set([
    `${start.x},${start.y}`,
    `${exit.x},${exit.y}`,
    ...maze.shards.map((s) => `${s.x},${s.y}`),
  ]);

  // 6. Place Waystone Braziers (Tier 2-3)
  if (levelSpec.braziers > 0) {
    const targets = [0.32, 0.68];
    for (let b = 0; b < levelSpec.braziers; b++) {
      const targetParIdx = Math.floor(maze.parPath.length * (targets[b] ?? 0.5));
      let chosen = null;
      for (let offset = 0; offset < maze.parPath.length; offset++) {
        for (const sign of [1, -1]) {
          const idx = targetParIdx + offset * sign;
          if (idx <= 2 || idx >= maze.parPath.length - 3) continue;
          const p = maze.parPath[idx];
          const k = `${p.x},${p.y}`;
          if (occupied.has(k)) continue;
          const far = maze.braziers.every((bz) => Math.abs(bz.x - p.x) + Math.abs(bz.y - p.y) >= 5);
          if (far) {
            chosen = { x: p.x, y: p.y };
            break;
          }
        }
        if (chosen) break;
      }
      if (!chosen) {
        for (let i = 0; i < total; i++) {
          const cx = i % cols;
          const cy = (i / cols) | 0;
          const k = `${cx},${cy}`;
          if (!occupied.has(k)) {
            chosen = { x: cx, y: cy };
            break;
          }
        }
      }
      if (chosen) {
        occupied.add(`${chosen.x},${chosen.y}`);
        maze.braziers.push(chosen);
      }
    }
  }

  // 7. Place Rune Gate Switches on unoccupied reachable cells near each gate
  for (const gate of maze.gates) {
    const { dist } = bfsDistances(maze, gate.ax, gate.ay, closedGates);
    let bestSwitch = null;
    let bestSwitchScore = -Infinity;
    for (let i = 0; i < total; i++) {
      const sx = i % cols;
      const sy = (i / cols) | 0;
      const k = `${sx},${sy}`;
      if (occupied.has(k)) continue;
      const d = dist[i];
      if (d < 2 || d > 10) continue;
      const onParBonus = parIndexMap[i] !== -1 ? 20 : 0;
      const score = onParBonus - Math.abs(d - 4);
      if (score > bestSwitchScore) {
        bestSwitchScore = score;
        bestSwitch = { x: sx, y: sy };
      }
    }
    if (!bestSwitch) {
      for (let i = 0; i < total; i++) {
        const sx = i % cols;
        const sy = (i / cols) | 0;
        if (!occupied.has(`${sx},${sy}`)) {
          bestSwitch = { x: sx, y: sy };
          break;
        }
      }
    }
    if (bestSwitch) {
      gate.switchX = bestSwitch.x;
      gate.switchY = bestSwitch.y;
      occupied.add(`${bestSwitch.x},${bestSwitch.y}`);
    }
  }

  return maze;
}

export function verifyConnectivity(maze, openGates = new Set()) {
  const { dist } = bfsDistances(maze, maze.start.x, maze.start.y, openGates);
  let reachable = 0;
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] >= 0) reachable++;
  }
  return {
    reachable,
    total: maze.cols * maze.rows,
    allReachable: reachable === maze.cols * maze.rows,
  };
}
