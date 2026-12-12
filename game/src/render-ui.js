// Top HUD bar (1280x56), Title / 12-maze selector inside playfield,
// Cartographer's Debrief clear card, Extinguished overlay, and Help legend.

import { HUD, LEVELS, PALETTE, PLAYFIELD, TIERS } from './config.js';
import { getMappedPercent, loadLevel } from './world.js';

export function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  const mStr = String(mins).padStart(2, '0');
  const sWhole = Math.floor(secs);
  const tenths = Math.floor((secs - sWhole) * 10);
  return `${mStr}:${String(sWhole).padStart(2, '0')}.${tenths}`;
}

function drawButton(ctx, world, x, y, w, h, label, bg, border, textColor, onClick) {
  ctx.save();
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();

  world.uiRegions.push({ x, y, w, h, onClick });
}

export function renderHUD(ctx, world, audio) {
  const { maze } = world;
  ctx.save();

  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(HUD.x, HUD.y, HUD.w, HUD.h);
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, HUD.h - 0.5);
  ctx.lineTo(HUD.w, HUD.h - 0.5);
  ctx.stroke();

  // Masthead left
  ctx.font = 'bold 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.lanternGlow;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const titleLead = 'AMBER LABYRINTH · ';
  ctx.fillText(titleLead, 20, HUD.h / 2);
  const leadW = ctx.measureText(titleLead).width;
  ctx.fillStyle = PALETTE.textMain;
  ctx.fillText(`MAZE ${maze.levelId}/12 — ${maze.name.toUpperCase()}`, 20 + leadW, HUD.h / 2);

  // Three large pill readouts (22px bold monospace)
  const pills = [
    { label: 'TIME', value: formatTime(world.elapsed), color: PALETTE.textMain, w: 185 },
    { label: 'MOVES', value: String(world.moves), color: '#ffd38a', w: 145 },
    { label: 'SHARDS', value: `${world.collectedShards.size}/3`, color: PALETTE.shard, w: 148 },
  ];

  let px = 678;
  for (const pill of pills) {
    ctx.fillStyle = '#122029';
    ctx.strokeStyle = '#28404d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(px, 9, pill.w, 38, 19);
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.textAlign = 'left';
    ctx.fillText(pill.label, px + 14, 28);

    ctx.font = 'bold 22px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = pill.color;
    ctx.textAlign = 'right';
    ctx.fillText(pill.value, px + pill.w - 14, 29);

    px += pill.w + 10;
  }

  // Mute & Help icon buttons right
  drawButton(
    ctx,
    world,
    1186,
    11,
    36,
    34,
    world.muted ? 'M×' : 'M♪',
    '#122029',
    world.muted ? '#5b6c75' : '#355363',
    world.muted ? '#8ea3b0' : PALETTE.textMain,
    () => {
      world.muted = audio.toggleMute();
    }
  );
  drawButton(
    ctx,
    world,
    1228,
    11,
    36,
    34,
    '?',
    world.helpOpen ? '#243c49' : '#122029',
    world.helpOpen ? PALETTE.lanternGlow : '#355363',
    PALETTE.textMain,
    () => {
      world.helpOpen = !world.helpOpen;
    }
  );

  ctx.restore();
}

export function renderOverlays(ctx, world) {
  if (world.screen === 'title') {
    renderTitleModal(ctx, world);
  } else if (world.screen === 'cleared') {
    renderClearDebrief(ctx, world);
  } else if (world.screen === 'failed') {
    renderFailedOverlay(ctx, world);
  }

  if (world.helpOpen) {
    renderHelpModal(ctx, world);
  }
}

function renderTitleModal(ctx, world) {
  // Strictly stay inside PLAYFIELD (do not cover Cartographer's Panel)
  const mx = PLAYFIELD.x + 24;
  const my = PLAYFIELD.y + 20;
  const mw = PLAYFIELD.w - 48;
  const mh = PLAYFIELD.h - 40;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 19, 0.90)';
  ctx.strokeStyle = '#334e5d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = 'bold 40px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.lanternGlow;
  ctx.fillText('AMBER LABYRINTH', mx + mw / 2, my + 60);

  ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#c8d6de';
  ctx.fillText('12 MAZES · 3 TIERS · 36 LANTERN SHARDS · ZERO DOWNLOADS', mx + mw / 2, my + 90);

  ctx.font = '13px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(
    'Race a dying lantern through uncharted stone vaults that ink onto your map as you run.',
    mx + mw / 2,
    my + 114
  );

  // 4 columns x 3 rows grid of 12 maze cards
  const cols = 4;
  const gap = 12;
  const gridX = mx + 24;
  const gridY = my + 136;
  const cardW = Math.floor((mw - 48 - gap * (cols - 1)) / cols);
  const cardH = 126;

  for (let i = 0; i < LEVELS.length; i++) {
    const lvl = LEVELS[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = gridX + col * (cardW + gap);
    const cy = gridY + row * (cardH + gap);
    const tier = TIERS[lvl.tier - 1];
    const selected = i === world.levelIndex;
    const hovered = i === world.hoveredLevel;
    const rec = world.records[String(lvl.id)];

    ctx.fillStyle = selected ? '#182b37' : hovered ? '#14232d' : '#0f1a22';
    ctx.strokeStyle = selected ? PALETTE.lanternGlow : hovered ? tier.accent : '#243a47';
    ctx.lineWidth = selected ? 2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();

    // Tier strip
    ctx.fillStyle = tier.accent;
    ctx.fillRect(cx + 10, cy + 10, 4, 18);

    ctx.textAlign = 'left';
    ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = tier.accent;
    ctx.fillText(`MAZE ${String(lvl.id).padStart(2, '0')} · T${lvl.tier}`, cx + 20, cy + 23);

    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillText(lvl.name, cx + 12, cy + 48);

    ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = PALETTE.textMuted;
    const feat = lvl.gates > 0 ? `${lvl.gates} Gate` : lvl.braziers > 0 ? `${lvl.braziers} Brazier` : 'Cloister';
    ctx.fillText(`${lvl.cols}×${lvl.rows} · ${feat}`, cx + 12, cy + 70);

    // Stars & best stats
    const stars = rec?.stars ?? 0;
    ctx.font = 'bold 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    for (let s = 0; s < 3; s++) {
      ctx.fillStyle = s < stars ? PALETTE.shard : '#283d4a';
      ctx.fillText('★', cx + 12 + s * 18, cy + 98);
    }
    if (rec) {
      ctx.textAlign = 'right';
      ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#9ec7b8';
      ctx.fillText(`${rec.bestShards}/3 ◆ · ${rec.fewestMoves}m`, cx + cardW - 10, cy + 97);
    } else {
      ctx.textAlign = 'right';
      ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#4e6775';
      ctx.fillText(`${lvl.oilBudget}s OIL`, cx + cardW - 10, cy + 97);
    }

    world.uiRegions.push({
      x: cx,
      y: cy,
      w: cardW,
      h: cardH,
      levelIndex: i,
      onClick: () => loadLevel(world, i, 'playing'),
    });
  }

  // Footer CTA inside playfield
  const footY = my + mh - 52;
  drawButton(
    ctx,
    world,
    mx + mw / 2 - 140,
    footY,
    280,
    38,
    `ENTER MAZE ${LEVELS[world.levelIndex].id} [ENTER]`,
    '#2a1f10',
    PALETTE.lanternGlow,
    '#ffe5b4',
    () => loadLevel(world, world.levelIndex, 'playing')
  );

  ctx.restore();
}

function renderClearDebrief(ctx, world) {
  // Compact Cartographer's Debrief docked away from the Exit Portal so route-vs-par and exit shine clearly
  const cardW = 790;
  const cardH = 152;
  const cx = PLAYFIELD.x + Math.floor((PLAYFIELD.w - cardW) / 2);
  const dockTop = world.maze.exit.y > world.maze.rows * 0.6;
  const cy = dockTop ? PLAYFIELD.y + 14 : PLAYFIELD.y + PLAYFIELD.h - cardH - 14;
  const mappedPct = Math.round(world.mappedAtClear || getMappedPercent(world));
  const oilLeft = Math.round(world.lantern.oil * 100);

  ctx.save();
  ctx.fillStyle = 'rgba(10, 18, 25, 0.93)';
  ctx.strokeStyle = PALETTE.exit;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, cardH, 10);
  ctx.fill();
  ctx.stroke();

  // Header & Stars
  ctx.textAlign = 'left';
  ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.exit;
  ctx.fillText("CARTOGRAPHER'S DEBRIEF", cx + 20, cy + 28);

  // Route Legend
  ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.breadcrumb;
  ctx.fillText('━ YOUR ROUTE', cx + 285, cy + 27);
  ctx.fillStyle = PALETTE.exit;
  ctx.fillText('╌ BFS PAR ROUTE', cx + 402, cy + 27);

  // 3 Stars
  ctx.textAlign = 'right';
  ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, monospace';
  for (let s = 0; s < 3; s++) {
    ctx.fillStyle = s < world.stars ? PALETTE.shard : '#273a46';
    ctx.fillText('★', cx + cardW - 76 + s * 28, cy + 32);
  }

  // Stats row
  const statY = cy + 68;
  const stats = [
    { k: 'TIME', v: formatTime(world.elapsed), c: PALETTE.textMain },
    { k: 'MOVES vs PAR', v: `${world.moves} / ${world.maze.par}`, c: world.moves <= Math.floor(world.maze.par * 1.25) ? PALETTE.exit : '#ffd38a' },
    { k: 'MAPPED', v: `${mappedPct}%`, c: '#5fd4c8' },
    { k: 'OIL LEFT', v: `${oilLeft}%`, c: PALETTE.lanternGlow },
  ];
  stats.forEach((st, idx) => {
    const sx = cx + 20 + idx * 145;
    ctx.textAlign = 'left';
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(st.k, sx, statY);
    ctx.font = 'bold 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = st.c;
    ctx.fillText(st.v, sx, statY + 24);
  });

  // 3 Shard Mastery Slots
  const slotX = cx + 610;
  ctx.textAlign = 'left';
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(`SHARDS (${world.collectedShards.size}/3)`, slotX, statY);
  for (let i = 0; i < 3; i++) {
    const dx = slotX + 16 + i * 32;
    const dy = statY + 18;
    const got = i < world.collectedShards.size;
    ctx.beginPath();
    ctx.moveTo(dx, dy - 10);
    ctx.lineTo(dx + 8, dy);
    ctx.lineTo(dx, dy + 10);
    ctx.lineTo(dx - 8, dy);
    ctx.closePath();
    ctx.fillStyle = got ? PALETTE.shard : '#192a35';
    ctx.fill();
    ctx.strokeStyle = got ? '#fff9d6' : '#334d5b';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Action buttons
  const btnY = cy + 110;
  const hasNext = world.levelIndex < LEVELS.length - 1;
  drawButton(
    ctx,
    world,
    cx + 20,
    btnY,
    210,
    34,
    hasNext ? 'NEXT MAZE [ENTER]' : 'PLAY MAZE 1 [ENTER]',
    '#112e28',
    PALETTE.exit,
    '#dcfff4',
    () => loadLevel(world, (world.levelIndex + 1) % LEVELS.length, 'playing')
  );
  drawButton(
    ctx,
    world,
    cx + 244,
    btnY,
    140,
    34,
    'RETRY [R]',
    '#16232c',
    '#4d7080',
    PALETTE.textMain,
    () => loadLevel(world, world.levelIndex, 'playing')
  );
  drawButton(
    ctx,
    world,
    cx + 398,
    btnY,
    150,
    34,
    'MAZE SELECT [ESC]',
    '#16232c',
    '#4d7080',
    PALETTE.textMain,
    () => loadLevel(world, world.levelIndex, 'title')
  );

  ctx.restore();
}

function renderFailedOverlay(ctx, world) {
  const bw = 540;
  const bh = 156;
  const bx = PLAYFIELD.x + Math.floor((PLAYFIELD.w - bw) / 2);
  const by = PLAYFIELD.y + Math.floor((PLAYFIELD.h - bh) / 2);

  ctx.save();
  ctx.fillStyle = 'rgba(11, 14, 20, 0.94)';
  ctx.strokeStyle = PALETTE.oilLow;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = 'bold 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.oilLow;
  ctx.fillText('EXTINGUISHED — PRESS R TO RETRY', bx + bw / 2, by + 54);

  ctx.font = '13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(
    `Mapped ${Math.round(getMappedPercent(world))}% · ${world.moves} Moves · ${world.collectedShards.size}/3 Shards`,
    bx + bw / 2,
    by + 82
  );

  drawButton(
    ctx,
    world,
    bx + 86,
    by + 102,
    170,
    36,
    'RETRY MAZE [R]',
    '#2c141b',
    PALETTE.oilLow,
    '#ffd6dd',
    () => loadLevel(world, world.levelIndex, 'playing')
  );
  drawButton(
    ctx,
    world,
    bx + 284,
    by + 102,
    170,
    36,
    'MAZE SELECT [ESC]',
    '#16232c',
    '#4d7080',
    PALETTE.textMain,
    () => loadLevel(world, world.levelIndex, 'title')
  );

  ctx.restore();
}

function renderHelpModal(ctx, world) {
  const hw = 600;
  const hh = 340;
  const hx = PLAYFIELD.x + Math.floor((PLAYFIELD.w - hw) / 2);
  const hy = PLAYFIELD.y + Math.floor((PLAYFIELD.h - hh) / 2);

  ctx.save();
  ctx.fillStyle = 'rgba(10, 17, 24, 0.96)';
  ctx.strokeStyle = PALETTE.lanternGlow;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(hx, hy, hw, hh, 10);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = PALETTE.lanternGlow;
  ctx.fillText('EXPLORER FIELD MANUAL', hx + 24, hy + 34);

  const lines = [
    ['WASD / ARROWS', 'Move cell-by-cell (1-turn buffer supported)'],
    ['MOUSE CLICK', 'Hover mapped tile for BFS path, click to auto-walk'],
    ['SPACE / R-CLICK', 'Fire Flare (-10% oil, 3s cd): inks walls & pings goals'],
    ['SHARDS (◆)', '+25% oil, 1.4s light pulse; needed for 2★ / 3★ mastery'],
    ['BRAZIERS (●)', '+12% oil & permanent 4-cell warm light pool (Tiers 2–3)'],
    ['RUNE GATES', 'Shortcut barriers; step on violet sigil switch to unseal'],
    ['M / R / ESC', 'Mute audio / Retry current maze / Maze Select'],
  ];

  lines.forEach(([k, desc], idx) => {
    const ly = hy + 72 + idx * 32;
    ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#ffd38a';
    ctx.fillText(k, hx + 24, ly);
    ctx.font = '13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillText(desc, hx + 178, ly);
  });

  drawButton(
    ctx,
    world,
    hx + hw / 2 - 80,
    hy + hh - 48,
    160,
    34,
    'RESUME [ESC]',
    '#16232c',
    PALETTE.lanternGlow,
    PALETTE.textMain,
    () => {
      world.helpOpen = false;
    }
  );
  ctx.restore();
}
