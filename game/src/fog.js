// Three-state fog of war (Unexplored, Mapped, Lit) with wall-blocked line-of-sight
// and wall-piercing Flare sonar mapping.

import { BRAZIER_RADIUS } from './config.js';
import { DIRS, canPass } from './maze.js';

export const VIS_UNEXPLORED = 0;
export const VIS_MAPPED = 1;
export const VIS_LIT = 2;

export function createFog(maze) {
  const total = maze.cols * maze.rows;
  return {
    cols: maze.cols,
    rows: maze.rows,
    state: new Uint8Array(total),
    light: new Float32Array(total),
    visited: new Uint8Array(total),
    mappedCount: 0,
  };
}

function rayClear(maze, openGates, x0, y0, x1, y1) {
  let cx = Math.floor(x0);
  let cy = Math.floor(y0);
  const tx = Math.floor(x1);
  const ty = Math.floor(y1);

  if (cx < 0 || cx >= maze.cols || cy < 0 || cy >= maze.rows) return false;
  if (cx === tx && cy === ty) return true;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;

  let tMaxX = stepX > 0 ? (cx + 1 - x0) * tDeltaX : stepX < 0 ? (x0 - cx) * tDeltaX : Infinity;
  let tMaxY = stepY > 0 ? (cy + 1 - y0) * tDeltaY : stepY < 0 ? (y0 - cy) * tDeltaY : Infinity;

  let guard = 0;
  while ((cx !== tx || cy !== ty) && guard++ < 64) {
    if (Math.abs(tMaxX - tMaxY) < 1e-6) {
      // Corner crossing: allow only if at least one L-path is open
      const dirX = stepX > 0 ? 1 : 3;
      const dirY = stepY > 0 ? 2 : 0;
      const pathA =
        canPass(maze, cx, cy, dirX, openGates) &&
        canPass(maze, cx + stepX, cy, dirY, openGates);
      const pathB =
        canPass(maze, cx, cy, dirY, openGates) &&
        canPass(maze, cx, cy + stepY, dirX, openGates);
      if (!pathA && !pathB) return false;
      cx += stepX;
      cy += stepY;
      tMaxX += tDeltaX;
      tMaxY += tDeltaY;
    } else if (tMaxX < tMaxY) {
      const dirIdx = stepX > 0 ? 1 : 3;
      if (!canPass(maze, cx, cy, dirIdx, openGates)) return false;
      cx += stepX;
      tMaxX += tDeltaX;
    } else {
      const dirIdx = stepY > 0 ? 2 : 0;
      if (!canPass(maze, cx, cy, dirIdx, openGates)) return false;
      cy += stepY;
      tMaxY += tDeltaY;
    }
  }
  return cx === tx && cy === ty;
}

export function hasLineOfSight(maze, openGates, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return true;
  if (rayClear(maze, openGates, sx + 0.5, sy + 0.5, tx + 0.5, ty + 0.5)) return true;
  // Soft doorway peeking using inset offsets
  const offsets = [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ];
  for (const [ox, oy] of offsets) {
    if (rayClear(maze, openGates, sx + 0.5, sy + 0.5, tx + ox, ty + oy)) return true;
  }
  return false;
}

function applyLightSource(fog, maze, openGates, sx, sy, radius, minIntensity) {
  const { cols, rows } = maze;
  const rCeil = Math.ceil(radius);
  const minX = Math.max(0, sx - rCeil);
  const maxX = Math.min(cols - 1, sx + rCeil);
  const minY = Math.max(0, sy - rCeil);
  const maxY = Math.min(rows - 1, sy + rCeil);
  const r2 = radius * radius;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - sx;
      const dy = y - sy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      if (!hasLineOfSight(maze, openGates, sx, sy, x, y)) continue;
      const dist = Math.sqrt(d2);
      const falloff = Math.max(minIntensity, 1 - (dist / (radius + 0.4)) * 0.3);
      const idx = y * cols + x;
      if (fog.state[idx] === VIS_UNEXPLORED) {
        fog.mappedCount++;
      }
      fog.state[idx] = VIS_LIT;
      if (falloff > fog.light[idx]) fog.light[idx] = falloff;
    }
  }
}

export function updateVisibility(fog, maze, openGates, playerX, playerY, lanternRadius, litBraziers, flare) {
  const total = maze.cols * maze.rows;
  for (let i = 0; i < total; i++) {
    if (fog.state[i] === VIS_LIT) {
      fog.state[i] = VIS_MAPPED;
    }
    fog.light[i] = fog.state[i] === VIS_MAPPED ? 0.55 : 0;
  }

  const px = Math.round(playerX);
  const py = Math.round(playerY);
  applyLightSource(fog, maze, openGates, px, py, lanternRadius, 0.72);

  if (litBraziers && litBraziers.size > 0) {
    for (const bIdx of litBraziers) {
      const bz = maze.braziers[bIdx];
      if (bz) applyLightSource(fog, maze, openGates, bz.x, bz.y, BRAZIER_RADIUS, 0.68);
    }
  }

  // Flare intentionally pierces walls and inks explored memory onto the automap
  if (flare && flare.active) {
    const r = flare.currentRadius;
    const r2 = r * r;
    const rCeil = Math.ceil(r);
    const minX = Math.max(0, flare.originX - rCeil);
    const maxX = Math.min(maze.cols - 1, flare.originX + rCeil);
    const minY = Math.max(0, flare.originY - rCeil);
    const maxY = Math.min(maze.rows - 1, flare.originY + rCeil);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - flare.originX;
        const dy = y - flare.originY;
        if (dx * dx + dy * dy <= r2) {
          const idx = y * maze.cols + x;
          if (fog.state[idx] === VIS_UNEXPLORED) {
            fog.state[idx] = VIS_MAPPED;
            fog.light[idx] = 0.55;
            fog.mappedCount++;
          }
        }
      }
    }
  }
}

export function revealAll(fog) {
  const total = fog.state.length;
  for (let i = 0; i < total; i++) {
    fog.state[i] = VIS_LIT;
    fog.light[i] = 1.0;
  }
  fog.mappedCount = total;
}
