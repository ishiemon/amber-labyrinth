// Cartographer's Panel (328x648):
// Top: 22px glowing lantern oil gauge + % readout + clickable [SPACE] FLARE badge.
// Middle: 296x240 live automap on dark-parchment #111c23 (strictly mapped cells only).
// Bottom: % MAPPED bar, PAR <n> MOVES, tier badge, and 12-dot maze progress strip.

import { AUTOMAP, LEVELS, PALETTE, PANEL, TIERS } from './config.js';
import { VIS_UNEXPLORED } from './fog.js';
import { getLightRadius } from './lantern.js';
import { fireFlare, getMappedPercent } from './world.js';

export function renderCartographerPanel(ctx, world) {
  const { maze, fog, lantern, player, simTime } = world;
  const tier = TIERS[maze.tier - 1];

  ctx.save();
  ctx.fillStyle = PALETTE.panelBg;
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 8);
  ctx.fill();
  ctx.stroke();

  const innerX = PANEL.x + PANEL.pad;
  const innerW = PANEL.w - PANEL.pad * 2;
  let y = PANEL.y + 18;

  // --- TOP: Lantern Oil Gauge ---
  const oilPct = Math.round(lantern.oil * 100);
  const lowOil = lantern.oil < 0.2;
  const pulse = lowOil ? 0.65 + 0.35 * Math.sin(simTime * 10) : 1;

  ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText('LANTERN OIL', innerX, y + 10);

  ctx.font = 'bold 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = lowOil ? PALETTE.oilLow : PALETTE.textMain;
  ctx.textAlign = 'right';
  ctx.fillText(`${oilPct}%`, innerX + innerW, y + 12);

  y += 22;
  const barH = 22;
  ctx.fillStyle = '#091016';
  ctx.strokeStyle = '#253c48';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(innerX, y, innerW, barH, 5);
  ctx.fill();
  ctx.stroke();

  if (lantern.oil > 0) {
    const fillW = Math.max(6, Math.round((innerW - 4) * lantern.oil));
    const grad = ctx.createLinearGradient(innerX, y, innerX + innerW, y);
    grad.addColorStop(0, '#ffb84d');
    grad.addColorStop(0.55, '#ff9e2c');
    grad.addColorStop(1, '#ff5722');
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = lowOil ? PALETTE.oilLow : grad;
    ctx.shadowColor = lowOil ? PALETTE.oilLow : PALETTE.oilHigh;
    ctx.shadowBlur = lowOil ? 12 : 8;
    ctx.beginPath();
    ctx.roundRect(innerX + 2, y + 2, fillW, barH - 4, 3);
    ctx.fill();
    ctx.restore();
  }

  y += barH + 14;
  ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = lowOil ? '#ff7c90' : PALETTE.textMuted;
  const lightCells = getLightRadius(lantern).toFixed(1);
  ctx.fillText(
    lantern.oil <= 0
      ? `FLICKERING · ${(3 - lantern.graceTimer).toFixed(1)}s`
      : `LIGHT RADIUS ${lightCells} CELLS`,
    innerX,
    y
  );

  // Flare Cooldown Badge (clickable)
  y += 14;
  const flareReady = lantern.flareCooldown <= 0 && lantern.oil > 0.01 && world.screen === 'playing';
  const badgeH = 38;
  ctx.fillStyle = flareReady ? 'rgba(255, 158, 44, 0.14)' : '#101b22';
  ctx.strokeStyle = flareReady ? PALETTE.oilHigh : '#253946';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(innerX, y, innerW, badgeH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = flareReady ? '#ffd38a' : PALETTE.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText('[SPACE] FLARE', innerX + 12, y + 23);

  ctx.textAlign = 'right';
  ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = flareReady ? PALETTE.exit : '#6e8390';
  ctx.fillText(
    flareReady ? 'READY · -10% OIL' : `${lantern.flareCooldown.toFixed(1)}s`,
    innerX + innerW - 12,
    y + 23
  );

  if (world.screen === 'playing' && !world.helpOpen) {
    world.uiRegions.push({
      x: innerX,
      y,
      w: innerW,
      h: badgeH,
      onClick: () => fireFlare(world),
    });
  }

  // --- MIDDLE: Live Automap (296x240) ---
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText('CARTOGRAPHER AUTOMAP', AUTOMAP.x, AUTOMAP.y - 8);

  ctx.fillStyle = PALETTE.parchment;
  ctx.strokeStyle = '#2a414e';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(AUTOMAP.x, AUTOMAP.y, AUTOMAP.w, AUTOMAP.h, 6);
  ctx.fill();
  ctx.stroke();

  // Subtle blank parchment grid
  const padMap = 10;
  const availW = AUTOMAP.w - padMap * 2;
  const availH = AUTOMAP.h - padMap * 2;
  const cs = Math.floor(Math.min(availW / maze.cols, availH / maze.rows));
  const mapW = cs * maze.cols;
  const mapH = cs * maze.rows;
  const mx0 = AUTOMAP.x + Math.floor((AUTOMAP.w - mapW) / 2);
  const my0 = AUTOMAP.y + Math.floor((AUTOMAP.h - mapH) / 2);

  ctx.strokeStyle = 'rgba(214, 199, 161, 0.05)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= maze.cols; gx++) {
    ctx.beginPath();
    ctx.moveTo(mx0 + gx * cs, my0);
    ctx.lineTo(mx0 + gx * cs, my0 + mapH);
    ctx.stroke();
  }
  for (let gy = 0; gy <= maze.rows; gy++) {
    ctx.beginPath();
    ctx.moveTo(mx0, my0 + gy * cs);
    ctx.lineTo(mx0 + mapW, my0 + gy * cs);
    ctx.stroke();
  }

  const isMapped = (x, y) => {
    if (x < 0 || x >= maze.cols || y < 0 || y >= maze.rows) return false;
    return fog.state[y * maze.cols + x] !== VIS_UNEXPLORED;
  };

  // Mapped & visited cells
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      const idx = cy * maze.cols + cx;
      if (fog.state[idx] === VIS_UNEXPLORED) continue;
      ctx.fillStyle = fog.visited[idx] ? PALETTE.mapVisited : PALETTE.mapMapped;
      ctx.fillRect(mx0 + cx * cs, my0 + cy * cs, cs, cs);
    }
  }

  // Breadcrumb trail (only mapped cells)
  if (world.route.length > 1) {
    ctx.strokeStyle = PALETTE.breadcrumb;
    ctx.lineWidth = Math.max(1.5, cs * 0.18);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    world.route.forEach((pt, idx) => {
      const px = mx0 + (pt.x + 0.5) * cs;
      const py = my0 + (pt.y + 0.5) * cs;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  // Inked walls ONLY touching mapped cells (zero spoilers)
  ctx.strokeStyle = PALETTE.mapWall;
  ctx.lineWidth = Math.max(1.3, cs * 0.14);
  ctx.lineCap = 'square';
  for (let cy = 0; cy <= maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      const above = isMapped(cx, cy - 1);
      const below = isMapped(cx, cy);
      if (!above && !below) continue;
      const wall = cy === 0 || cy === maze.rows || (maze.passages[(cy - 1) * maze.cols + cx] & 4) === 0;
      if (wall) {
        ctx.beginPath();
        ctx.moveTo(mx0 + cx * cs, my0 + cy * cs);
        ctx.lineTo(mx0 + (cx + 1) * cs, my0 + cy * cs);
        ctx.stroke();
      }
    }
  }
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx <= maze.cols; cx++) {
      const left = isMapped(cx - 1, cy);
      const right = isMapped(cx, cy);
      if (!left && !right) continue;
      const wall = cx === 0 || cx === maze.cols || (maze.passages[cy * maze.cols + (cx - 1)] & 2) === 0;
      if (wall) {
        ctx.beginPath();
        ctx.moveTo(mx0 + cx * cs, my0 + cy * cs);
        ctx.lineTo(mx0 + cx * cs, my0 + (cy + 1) * cs);
        ctx.stroke();
      }
    }
  }

  // Mapped entities on automap
  for (const gate of maze.gates) {
    if (!isMapped(gate.ax, gate.ay) && !isMapped(gate.bx, gate.by)) continue;
    ctx.strokeStyle = world.openGates.has(gate.id) ? PALETTE.exit : PALETTE.gate;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (gate.ay !== gate.by) {
      const gy = my0 + Math.max(gate.ay, gate.by) * cs;
      ctx.moveTo(mx0 + gate.ax * cs + 1, gy);
      ctx.lineTo(mx0 + (gate.ax + 1) * cs - 1, gy);
    } else {
      const gx = mx0 + Math.max(gate.ax, gate.bx) * cs;
      ctx.moveTo(gx, my0 + gate.ay * cs + 1);
      ctx.lineTo(gx, my0 + (gate.ay + 1) * cs - 1);
    }
    ctx.stroke();
  }

  maze.braziers.forEach((bz) => {
    if (!isMapped(bz.x, bz.y)) return;
    ctx.fillStyle = PALETTE.brazier;
    ctx.beginPath();
    ctx.arc(mx0 + (bz.x + 0.5) * cs, my0 + (bz.y + 0.5) * cs, Math.max(2.3, cs * 0.25), 0, Math.PI * 2);
    ctx.fill();
  });

  maze.shards.forEach((sh, idx) => {
    if (world.collectedShards.has(idx) || !isMapped(sh.x, sh.y)) return;
    ctx.fillStyle = PALETTE.shard;
    const sx = mx0 + (sh.x + 0.5) * cs;
    const sy = my0 + (sh.y + 0.5) * cs;
    const r = Math.max(2.4, cs * 0.26);
    ctx.beginPath();
    ctx.moveTo(sx, sy - r);
    ctx.lineTo(sx + r, sy);
    ctx.lineTo(sx, sy + r);
    ctx.lineTo(sx - r, sy);
    ctx.closePath();
    ctx.fill();
  });

  if (isMapped(maze.exit.x, maze.exit.y)) {
    ctx.fillStyle = PALETTE.exit;
    ctx.beginPath();
    ctx.arc(mx0 + (maze.exit.x + 0.5) * cs, my0 + (maze.exit.y + 0.5) * cs, Math.max(3, cs * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }

  // Flare ring & ping markers on automap
  if (lantern.flare.active) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 196, 86, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(
      mx0 + (lantern.flare.originX + 0.5) * cs,
      my0 + (lantern.flare.originY + 0.5) * cs,
      lantern.flare.currentRadius * cs,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();
  }
  if (lantern.flare.pingTimer > 0) {
    const drawPingDot = (target, color) => {
      if (!target) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mx0 + (target.x + 0.5) * cs, my0 + (target.y + 0.5) * cs, Math.max(3.5, cs * 0.42), 0, Math.PI * 2);
      ctx.stroke();
    };
    drawPingDot(lantern.flare.shardTarget, PALETTE.shard);
    drawPingDot(lantern.flare.exitTarget, PALETTE.exit);
  }

  // Player dot on automap
  ctx.fillStyle = PALETTE.playerCore;
  ctx.beginPath();
  ctx.arc(mx0 + (player.renderX + 0.5) * cs, my0 + (player.renderY + 0.5) * cs, Math.max(2.6, cs * 0.3), 0, Math.PI * 2);
  ctx.fill();

  // --- BOTTOM: % MAPPED, PAR, Tier Badge, 12-Dot Maze Progress Strip ---
  let by = AUTOMAP.y + AUTOMAP.h + 24;
  const mappedPct = Math.round(getMappedPercent(world));

  ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText('% MAPPED', innerX, by);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.textMain;
  ctx.fillText(`${mappedPct}%`, innerX + innerW, by);

  by += 8;
  ctx.fillStyle = '#091016';
  ctx.beginPath();
  ctx.roundRect(innerX, by, innerW, 12, 4);
  ctx.fill();
  if (mappedPct > 0) {
    ctx.fillStyle = '#4ec4b8';
    ctx.beginPath();
    ctx.roundRect(innerX + 1, by + 1, Math.max(4, ((innerW - 2) * mappedPct) / 100), 10, 3);
    ctx.fill();
  }

  by += 34;
  ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.textMain;
  ctx.textAlign = 'left';
  ctx.fillText(`PAR ${maze.par} MOVES`, innerX, by);

  // Tier badge
  const badgeTxt = `TIER ${maze.tier} · ${tier.name.toUpperCase()}`;
  by += 14;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.strokeStyle = tier.accent;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(innerX, by, innerW, 28, 5);
  ctx.fill();
  ctx.stroke();
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = tier.accent;
  ctx.textAlign = 'center';
  ctx.fillText(badgeTxt, innerX + innerW / 2, by + 18);

  // 12-dot maze progress strip
  by += 48;
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText('EXPEDITION PROGRESS (12 MAZES)', innerX, by);

  by += 18;
  const stepX = innerW / 12;
  for (let i = 0; i < LEVELS.length; i++) {
    const lvl = LEVELS[i];
    const rec = world.records[String(lvl.id)];
    const cx = innerX + stepX * (i + 0.5);
    const isCurrent = i === world.levelIndex;
    const tColor = TIERS[lvl.tier - 1].accent;

    ctx.beginPath();
    ctx.arc(cx, by, isCurrent ? 7 : 5.5, 0, Math.PI * 2);
    if (rec && rec.stars > 0) {
      ctx.fillStyle = rec.stars === 3 ? PALETTE.shard : PALETTE.exit;
      ctx.fill();
    } else if (isCurrent) {
      ctx.fillStyle = PALETTE.lanternGlow;
      ctx.fill();
    } else {
      ctx.fillStyle = '#182832';
      ctx.fill();
      ctx.strokeStyle = '#334d5b';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (isCurrent) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, by, 9.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (i === 3 || i === 7) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(innerX + stepX * (i + 1), by - 9);
      ctx.lineTo(innerX + stepX * (i + 1), by + 9);
      ctx.stroke();
    }
    void tColor;
  }

  ctx.restore();
}
