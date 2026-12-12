// 2.5D extruded orthographic maze renderer:
// floor AO, south wall extrusions (#0b1218), 2px #4d7080 bevel, 3-state visibility,
// semantic entities, flare sonar ring, and clear-screen amber-vs-par route overlay.

import { PALETTE, PLAYFIELD, TIERS } from './config.js';
import { VIS_LIT, VIS_MAPPED, VIS_UNEXPLORED } from './fog.js';
import { DIR_E, DIR_N, DIR_S, DIR_W } from './maze.js';
import { createRng } from './random.js';
import { computeMazeMetrics } from './world.js';

let mistPatternCanvas = null;

function getMistPattern(ctx) {
  if (!mistPatternCanvas && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = PALETTE.mistBase;
    g.fillRect(0, 0, 64, 64);
    const rng = createRng(90210);
    for (let i = 0; i < 42; i++) {
      const x = rng.range(0, 64);
      const y = rng.range(0, 64);
      const r = rng.range(6, 18);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rng.chance(0.5) ? 'rgba(38, 60, 74, 0.22)' : 'rgba(18, 30, 40, 0.26)');
      grad.addColorStop(1, 'rgba(10, 17, 23, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    mistPatternCanvas = c;
  }
  return mistPatternCanvas ? ctx.createPattern(mistPatternCanvas, 'repeat') : PALETTE.mistBase;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixColor(hexA, hexB, t) {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r},${g},${b})`;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function renderMaze(ctx, world) {
  const { maze, fog, lantern, player, simTime } = world;
  const tier = TIERS[maze.tier - 1];
  const m = computeMazeMetrics(maze.cols, maze.rows);
  const { cellSize, gridW, gridH, originX, originY } = m;

  // Playfield frame
  ctx.save();
  ctx.fillStyle = '#080e13';
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, PLAYFIELD.x, PLAYFIELD.y, PLAYFIELD.w, PLAYFIELD.h, 8);
  ctx.fill();
  ctx.stroke();

  // Clip inner maze viewport
  drawRoundedRect(ctx, PLAYFIELD.x + 2, PLAYFIELD.y + 2, PLAYFIELD.w - 4, PLAYFIELD.h - 4, 6);
  ctx.clip();

  const wallT = Math.max(5, Math.round(cellSize * 0.2));
  const halfW = Math.floor(wallT / 2);
  const extrudeH = Math.max(4, Math.round(cellSize * 0.16));

  const isCellVisible = (x, y) => {
    if (x < 0 || x >= maze.cols || y < 0 || y >= maze.rows) return false;
    return fog.state[y * maze.cols + x] !== VIS_UNEXPLORED;
  };
  const cellState = (x, y) => {
    if (x < 0 || x >= maze.cols || y < 0 || y >= maze.rows) return VIS_UNEXPLORED;
    return fog.state[y * maze.cols + x];
  };

  // 1. Floor tiles (mapped / lit) + Floor Ambient Occlusion
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const idx = y * maze.cols + x;
      const st = fog.state[idx];
      if (st === VIS_UNEXPLORED) continue;

      const px = originX + x * cellSize;
      const py = originY + y * cellSize;
      const lum = st === VIS_LIT ? fog.light[idx] : 0.55;
      const baseFloor = (maze.tileVariations[idx] & 1) ? tier.floorAlt : tier.floor;
      ctx.fillStyle = mixColor('#090f14', baseFloor, lum);
      ctx.fillRect(px, py, cellSize + 0.5, cellSize + 0.5);

      // Subtle stone tile seam
      if (maze.tileVariations[idx] === 2 || maze.tileVariations[idx] === 5) {
        ctx.fillStyle = st === VIS_LIT ? 'rgba(255, 224, 150, 0.035)' : 'rgba(140, 175, 195, 0.025)';
        ctx.fillRect(px + 4, py + 4, cellSize - 8, cellSize - 8);
      }

      // Warm lantern floor tint inside lit area
      if (st === VIS_LIT) {
        ctx.fillStyle = `rgba(255, 168, 64, ${0.09 * lum})`;
        ctx.fillRect(px, py, cellSize, cellSize);
      }

      // Floor ambient occlusion from north wall and west wall
      const mask = maze.passages[idx];
      if ((mask & 1) === 0) {
        const aoGrad = ctx.createLinearGradient(px, py + halfW, px, py + halfW + extrudeH + 7);
        aoGrad.addColorStop(0, 'rgba(4, 8, 12, 0.58)');
        aoGrad.addColorStop(1, 'rgba(4, 8, 12, 0)');
        ctx.fillStyle = aoGrad;
        ctx.fillRect(px, py + halfW, cellSize, extrudeH + 7);
      }
      if ((mask & 8) === 0) {
        const aoW = ctx.createLinearGradient(px + halfW, py, px + halfW + 7, py);
        aoW.addColorStop(0, 'rgba(4, 8, 12, 0.36)');
        aoW.addColorStop(1, 'rgba(4, 8, 12, 0)');
        ctx.fillStyle = aoW;
        ctx.fillRect(px + halfW, py, 7, cellSize);
      }
    }
  }

  // 2. Hover BFS path preview (faint amber dots)
  if (world.screen === 'playing' && world.hoverPath.length > 1) {
    for (let i = 1; i < world.hoverPath.length; i++) {
      const step = world.hoverPath[i];
      const cx = originX + (step.x + 0.5) * cellSize;
      const cy = originY + (step.y + 0.5) * cellSize;
      const isLast = i === world.hoverPath.length - 1;
      ctx.fillStyle = isLast ? 'rgba(255, 184, 77, 0.78)' : 'rgba(255, 184, 77, 0.42)';
      ctx.beginPath();
      ctx.arc(cx, cy, isLast ? cellSize * 0.14 : cellSize * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Floor switches & open rune gate traces
  for (const gate of maze.gates) {
    const swSt = cellState(gate.switchX, gate.switchY);
    if (swSt !== VIS_UNEXPLORED) {
      const sx = originX + (gate.switchX + 0.5) * cellSize;
      const sy = originY + (gate.switchY + 0.5) * cellSize;
      const isOpen = world.openGates.has(gate.id);
      const r = cellSize * 0.25;
      ctx.save();
      ctx.globalAlpha = swSt === VIS_LIT ? 1 : 0.58;
      ctx.strokeStyle = isOpen ? '#55d8b8' : PALETTE.gate;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = isOpen ? 'rgba(46, 242, 180, 0.26)' : 'rgba(155, 123, 255, 0.35)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx, sy - r * 0.65);
      ctx.lineTo(sx + r * 0.65, sy);
      ctx.lineTo(sx, sy + r * 0.65);
      ctx.lineTo(sx - r * 0.65, sy);
      ctx.closePath();
      ctx.fillStyle = isOpen ? PALETTE.exit : '#d4c4ff';
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Shards, Braziers, Start marker, Exit Portal (drawn where cell is mapped/lit)
  const startSt = cellState(maze.start.x, maze.start.y);
  if (startSt !== VIS_UNEXPLORED) {
    const sx = originX + (maze.start.x + 0.5) * cellSize;
    const sy = originY + (maze.start.y + 0.5) * cellSize;
    ctx.save();
    ctx.globalAlpha = startSt === VIS_LIT ? 0.55 : 0.32;
    ctx.strokeStyle = PALETTE.mapWall;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, cellSize * 0.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  maze.braziers.forEach((bz, idx) => {
    const st = cellState(bz.x, bz.y);
    if (st === VIS_UNEXPLORED) return;
    const cx = originX + (bz.x + 0.5) * cellSize;
    const cy = originY + (bz.y + 0.5) * cellSize;
    const lit = world.litBraziers.has(idx);
    const r = cellSize * 0.26;
    ctx.save();
    ctx.globalAlpha = st === VIS_LIT ? 1 : 0.6;
    if (lit) {
      const pulse = 1 + 0.08 * Math.sin(simTime * 8 + idx);
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cellSize * 0.68 * pulse);
      glow.addColorStop(0, 'rgba(255, 125, 50, 0.55)');
      glow.addColorStop(1, 'rgba(255, 107, 43, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * 0.68 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#33444f';
    ctx.strokeStyle = PALETTE.brazier;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (lit) {
      ctx.fillStyle = '#ff6b2b';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe596';
      ctx.beginPath();
      ctx.arc(cx, cy - 1, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 107, 43, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  maze.shards.forEach((sh, idx) => {
    if (world.collectedShards.has(idx)) return;
    const st = cellState(sh.x, sh.y);
    if (st === VIS_UNEXPLORED) return;
    const cx = originX + (sh.x + 0.5) * cellSize;
    const cy = originY + (sh.y + 0.5) * cellSize;
    const bob = Math.sin(simTime * 3.5 + idx * 1.4) * (cellSize * 0.04);
    const r = cellSize * 0.25;
    ctx.save();
    ctx.globalAlpha = st === VIS_LIT ? 1 : 0.65;
    const glow = ctx.createRadialGradient(cx, cy + bob, 1, cx, cy + bob, cellSize * 0.55);
    glow.addColorStop(0, 'rgba(255, 224, 102, 0.55)');
    glow.addColorStop(1, 'rgba(255, 224, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy + bob, cellSize * 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy + bob - r);
    ctx.lineTo(cx + r * 0.72, cy + bob);
    ctx.lineTo(cx, cy + bob + r);
    ctx.lineTo(cx - r * 0.72, cy + bob);
    ctx.closePath();
    ctx.fillStyle = PALETTE.shard;
    ctx.fill();
    ctx.strokeStyle = '#fff9d6';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  });

  // Exit Portal (74% cell arch glyph, double ring, radial glow, gentle pulse)
  {
    const ex = maze.exit.x;
    const ey = maze.exit.y;
    const st = cellState(ex, ey);
    if (st !== VIS_UNEXPLORED) {
      const cx = originX + (ex + 0.5) * cellSize;
      const cy = originY + (ey + 0.5) * cellSize;
      const pulse = 1 + 0.06 * Math.sin(simTime * 3.0);
      const portalR = cellSize * 0.37 * pulse;
      ctx.save();
      ctx.globalAlpha = st === VIS_LIT ? 1 : 0.72;
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cellSize * 0.72 * pulse);
      glow.addColorStop(0, 'rgba(46, 242, 180, 0.62)');
      glow.addColorStop(0.55, 'rgba(46, 242, 180, 0.2)');
      glow.addColorStop(1, 'rgba(46, 242, 180, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * 0.72 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Double ring
      ctx.strokeStyle = PALETTE.exit;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, portalR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#b9ffea';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, portalR * 0.74, 0, Math.PI * 2);
      ctx.stroke();

      // Glowing emerald arch glyph (~74% of cell height)
      const archW = cellSize * 0.38;
      const archH = cellSize * 0.52;
      const baseY = cy + archH * 0.45;
      ctx.beginPath();
      ctx.moveTo(cx - archW * 0.5, baseY);
      ctx.lineTo(cx - archW * 0.5, baseY - archH * 0.5);
      ctx.arc(cx, baseY - archH * 0.5, archW * 0.5, Math.PI, 0, false);
      ctx.lineTo(cx + archW * 0.5, baseY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(46, 242, 180, 0.38)';
      ctx.fill();
      ctx.strokeStyle = '#dcfff4';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 5. Textured Mist over UNEXPLORED cells (zero wall spoilers inside unexplored cells)
  const mistPattern = getMistPattern(ctx);
  ctx.fillStyle = mistPattern;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (fog.state[y * maze.cols + x] === VIS_UNEXPLORED) {
        ctx.fillRect(originX + x * cellSize, originY + y * cellSize, cellSize + 0.5, cellSize + 0.5);
      }
    }
  }

  // 6. Rune Gate barriers (across shortcut edges)
  for (const gate of maze.gates) {
    const visA = isCellVisible(gate.ax, gate.ay);
    const visB = isCellVisible(gate.bx, gate.by);
    if (!visA && !visB) continue;
    const isOpen = world.openGates.has(gate.id);
    const lit = cellState(gate.ax, gate.ay) === VIS_LIT || cellState(gate.bx, gate.by) === VIS_LIT;
    const horiz = gate.ay !== gate.by;
    ctx.save();
    ctx.globalAlpha = isOpen ? 0.28 : lit ? 0.95 : 0.6;
    if (horiz) {
      const gx = originX + gate.ax * cellSize + halfW;
      const gy = originY + Math.max(gate.ay, gate.by) * cellSize;
      const gw = cellSize - wallT;
      ctx.strokeStyle = isOpen ? PALETTE.exit : PALETTE.gate;
      ctx.lineWidth = isOpen ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + gw, gy);
      ctx.stroke();
      if (!isOpen) {
        ctx.fillStyle = '#e0d6ff';
        ctx.beginPath();
        ctx.arc(gx + gw * 0.5, gy, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const gx = originX + Math.max(gate.ax, gate.bx) * cellSize;
      const gy = originY + gate.ay * cellSize + halfW;
      const gh = cellSize - wallT;
      ctx.strokeStyle = isOpen ? PALETTE.exit : PALETTE.gate;
      ctx.lineWidth = isOpen ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx, gy + gh);
      ctx.stroke();
      if (!isOpen) {
        ctx.fillStyle = '#e0d6ff';
        ctx.beginPath();
        ctx.arc(gx, gy + gh * 0.5, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 7. 2.5D Extruded Walls (painter's order top-to-bottom, ONLY adjacent to mapped/lit cells)
  const hasHWall = (x, vy) => {
    if (vy === 0) return true;
    if (vy === maze.rows) return true;
    const topMask = maze.passages[(vy - 1) * maze.cols + x];
    return (topMask & 4) === 0;
  };
  const hasVWall = (vx, y) => {
    if (vx === 0) return true;
    if (vx === maze.cols) return true;
    const leftMask = maze.passages[y * maze.cols + (vx - 1)];
    return (leftMask & 2) === 0;
  };

  for (let row = 0; row <= maze.rows; row++) {
    // Horizontal wall row `row`
    for (let x = 0; x < maze.cols; x++) {
      if (!hasHWall(x, row)) continue;
      const stAbove = cellState(x, row - 1);
      const stBelow = cellState(x, row);
      if (stAbove === VIS_UNEXPLORED && stBelow === VIS_UNEXPLORED) continue;
      const lit = stAbove === VIS_LIT || stBelow === VIS_LIT;
      const wx = originX + x * cellSize - halfW;
      const wy = originY + row * cellSize - halfW;
      const ww = cellSize + wallT;
      const wh = wallT;

      // South extrusion drop (#0b1218)
      ctx.fillStyle = PALETTE.extrusion;
      ctx.fillRect(wx, wy + wh, ww, extrudeH);
      // Top stone cap (tier color, 55% dim in mapped memory)
      ctx.fillStyle = lit ? tier.wallCap : tier.wallCapDim;
      ctx.fillRect(wx, wy, ww, wh);
      // 2px #4d7080 top bevel
      ctx.fillStyle = lit ? PALETTE.bevel : '#314752';
      ctx.fillRect(wx, wy, ww, 2);
    }

    // Vertical wall row `row` (for cells y = row)
    if (row < maze.rows) {
      for (let vx = 0; vx <= maze.cols; vx++) {
        if (!hasVWall(vx, row)) continue;
        const stLeft = cellState(vx - 1, row);
        const stRight = cellState(vx, row);
        if (stLeft === VIS_UNEXPLORED && stRight === VIS_UNEXPLORED) continue;
        const lit = stLeft === VIS_LIT || stRight === VIS_LIT;
        const wx = originX + vx * cellSize - halfW;
        const wy = originY + row * cellSize - halfW;
        const ww = wallT;
        const wh = cellSize + wallT;

        ctx.fillStyle = PALETTE.extrusion;
        ctx.fillRect(wx, wy + wh, ww, extrudeH);
        ctx.fillStyle = lit ? tier.wallCap : tier.wallCapDim;
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = lit ? PALETTE.bevel : '#314752';
        ctx.fillRect(wx, wy, 2, wh);
        ctx.fillRect(wx, wy, ww, 2);
      }
    }
  }

  // 8. Clear Screen: Amber Player Route vs Dashed Emerald BFS Par Route
  if (world.screen === 'cleared') {
    const drawRoute = (pts, color, width, dashed) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (dashed) ctx.setLineDash([7, 6]);
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const px = originX + (pt.x + 0.5) * cellSize;
        const py = originY + (pt.y + 0.5) * cellSize;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    };

    drawRoute(world.route, 'rgba(255, 184, 77, 0.88)', Math.max(3, cellSize * 0.13), false);
    drawRoute(maze.parPath, PALETTE.exit, Math.max(2.5, cellSize * 0.1), true);
  }

  // 9. Flare Sonar Ring & Pings (wall-piercing)
  if (lantern.flare.active || lantern.flare.pingTimer > 0) {
    const f = lantern.flare;
    if (f.active) {
      const fx = originX + (f.originX + 0.5) * cellSize;
      const fy = originY + (f.originY + 0.5) * cellSize;
      const rad = f.currentRadius * cellSize;
      const alpha = Math.max(0.15, 1 - f.timer / f.duration);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 196, 86, ${0.9 * alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(fx, fy, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(46, 242, 180, ${0.45 * alpha})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(fx, fy, Math.max(4, rad - 4), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (f.pingTimer > 0) {
      const pAlpha = Math.min(1, f.pingTimer / 0.8) * 0.9;
      const pulse = 1 + 0.25 * Math.sin(simTime * 10);
      const drawPing = (target, color) => {
        if (!target) return;
        const tx = originX + (target.x + 0.5) * cellSize;
        const ty = originY + (target.y + 0.5) * cellSize;
        ctx.save();
        ctx.globalAlpha = pAlpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(tx, ty, cellSize * 0.42 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(tx, ty, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawPing(f.shardTarget, PALETTE.shard);
      drawPing(f.exitTarget, PALETTE.exit);
    }
  }

  // 10. Player Lantern Bearer
  if (world.screen !== 'cleared') {
    const px = originX + (player.renderX + 0.5) * cellSize;
    const py = originY + (player.renderY + 0.5) * cellSize;
    const flicker =
      lantern.oil <= 0
        ? 0.45 + 0.45 * Math.sin(simTime * 34)
        : 0.94 + 0.06 * Math.sin(simTime * 9);
    const haloR = cellSize * (lantern.extinguished ? 0.55 : 1.15) * flicker;

    if (!lantern.extinguished) {
      const halo = ctx.createRadialGradient(px, py, 2, px, py, haloR);
      halo.addColorStop(0, 'rgba(255, 244, 204, 0.72)');
      halo.addColorStop(0.45, 'rgba(255, 158, 44, 0.34)');
      halo.addColorStop(1, 'rgba(255, 158, 44, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(px, py, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    const bodyR = Math.max(6, cellSize * 0.27);
    ctx.fillStyle = lantern.extinguished ? '#5b6870' : PALETTE.lanternGlow;
    ctx.beginPath();
    ctx.arc(px, py, bodyR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = lantern.extinguished ? '#8ea3b0' : PALETTE.playerCore;
    ctx.beginPath();
    ctx.arc(px, py, bodyR * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Facing indicator dot
    const fDirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    const [fx, fy] = fDirs[player.facing] || [1, 0];
    ctx.fillStyle = '#251707';
    ctx.beginPath();
    ctx.arc(px + fx * bodyR * 0.42, py + fy * bodyR * 0.42, Math.max(1.8, bodyR * 0.18), 0, Math.PI * 2);
    ctx.fill();
  }

  // 11. Particles & Callouts
  for (const pt of world.particles) {
    const a = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(originX + pt.x * cellSize, originY + pt.y * cellSize, pt.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const c of world.callouts) {
    const a = Math.min(1, c.life / (c.maxLife * 0.4));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#070b0f';
    ctx.fillText(c.text, originX + c.x * cellSize + 1, originY + c.y * cellSize + 1);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, originX + c.x * cellSize, originY + c.y * cellSize);
    ctx.restore();
  }

  ctx.restore();
}
