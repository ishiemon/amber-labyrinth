// Core simulation state: discrete 85ms movement, 1-turn buffer, auto-walk, entity interactions,
// clear/fail transitions, deterministic particles, and localStorage persistence.

import {
  BRAZIER_OIL,
  LEVELS,
  MOVE_DURATION,
  PALETTE,
  PLAYFIELD,
  SHARD_OIL,
} from './config.js';
import { VIS_MAPPED, VIS_UNEXPLORED, createFog, revealAll, updateVisibility } from './fog.js';
import {
  addOil,
  createLantern,
  getLightRadius,
  stepLantern,
  triggerFlare,
  triggerShardPulse,
} from './lantern.js';
import { DIRS, bfsPath, canPass, generateMaze } from './maze.js';
import { createRng } from './random.js';

const STORAGE_KEY = 'amber_labyrinth_records_v1';

function loadRecords() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveRecords(records) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

export function computeMazeMetrics(cols, rows) {
  const innerW = PLAYFIELD.w - PLAYFIELD.pad * 2;
  const innerH = PLAYFIELD.h - PLAYFIELD.pad * 2;
  const cellSize = Math.floor(Math.min(innerW / cols, innerH / rows));
  const gridW = cellSize * cols;
  const gridH = cellSize * rows;
  const originX = PLAYFIELD.x + Math.floor((PLAYFIELD.w - gridW) / 2);
  const originY = PLAYFIELD.y + Math.floor((PLAYFIELD.h - gridH) / 2);
  return { cellSize, gridW, gridH, originX, originY };
}

export function createWorld(initialLevelIndex = 0) {
  const world = {
    screen: 'title', // 'title' | 'playing' | 'cleared' | 'failed'
    levelIndex: initialLevelIndex,
    hoveredLevel: -1,
    maze: null,
    fog: null,
    lantern: null,
    player: {
      x: 0,
      y: 0,
      fromX: 0,
      fromY: 0,
      renderX: 0,
      renderY: 0,
      moving: false,
      moveT: 0,
      facing: 1,
    },
    heldDir: -1,
    bufferedDir: -1,
    autoWalkPath: [],
    hoverCell: null,
    hoverPath: [],
    moves: 0,
    elapsed: 0,
    simTime: 0,
    route: [],
    collectedShards: new Set(),
    litBraziers: new Set(),
    openGates: new Set(),
    particles: [],
    callouts: [],
    helpOpen: false,
    muted: false,
    lowOilPulseCooldown: 0,
    stars: 0,
    mappedAtClear: 0,
    records: loadRecords(),
    fxRng: createRng(1337),
    audioEvents: [],
    statusText: '',
    statusDirty: false,
    uiRegions: [],
  };

  loadLevel(world, initialLevelIndex, 'title');
  return world;
}

export function loadLevel(world, levelIndex, targetScreen = 'playing', seedOverride) {
  const idx = Math.max(0, Math.min(LEVELS.length - 1, levelIndex));
  const spec = LEVELS[idx];
  const maze = generateMaze(spec, seedOverride);
  const fog = createFog(maze);
  const lantern = createLantern(spec.oilBudget);

  world.levelIndex = idx;
  world.screen = targetScreen;
  world.maze = maze;
  world.fog = fog;
  world.lantern = lantern;
  world.fxRng = createRng((maze.seed ^ 0x9e3779b9) >>> 0);

  world.player = {
    x: maze.start.x,
    y: maze.start.y,
    fromX: maze.start.x,
    fromY: maze.start.y,
    renderX: maze.start.x,
    renderY: maze.start.y,
    moving: false,
    moveT: 0,
    facing: 1,
  };

  world.heldDir = -1;
  world.bufferedDir = -1;
  world.autoWalkPath = [];
  world.hoverCell = null;
  world.hoverPath = [];
  world.moves = 0;
  world.elapsed = 0;
  world.route = [{ x: maze.start.x, y: maze.start.y }];
  world.collectedShards = new Set();
  world.litBraziers = new Set();
  world.openGates = new Set();
  world.particles = [];
  world.callouts = [];
  world.lowOilPulseCooldown = 0;
  world.stars = 0;
  world.mappedAtClear = 0;

  fog.visited[maze.start.y * maze.cols + maze.start.x] = 1;
  updateVisibility(
    fog,
    maze,
    world.openGates,
    maze.start.x,
    maze.start.y,
    getLightRadius(lantern),
    world.litBraziers,
    lantern.flare
  );

  world.statusText =
    targetScreen === 'title'
      ? `Amber Labyrinth title screen. ${spec.name} selected.`
      : `Maze ${spec.id}: ${spec.name}. Par ${maze.par} moves.`;
  world.statusDirty = true;
}

export function getMappedPercent(world) {
  if (world.screen === 'cleared' && world.mappedAtClear > 0) {
    return world.mappedAtClear;
  }
  if (!world.fog || !world.maze) return 0;
  return (world.fog.mappedCount / (world.maze.cols * world.maze.rows)) * 100;
}

function spawnParticles(world, cx, cy, color, count, speed = 1.6, life = 0.65) {
  for (let i = 0; i < count; i++) {
    const angle = world.fxRng.range(0, Math.PI * 2);
    const spd = world.fxRng.range(speed * 0.4, speed);
    world.particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life,
      maxLife: life,
      size: world.fxRng.range(2, 4.5),
      color,
    });
  }
}

function spawnCallout(world, cx, cy, text, color) {
  world.callouts.push({
    x: cx,
    y: cy - 0.35,
    text,
    color,
    life: 1.25,
    maxLife: 1.25,
  });
}

function tryStartMove(world, dirIdx) {
  if (world.screen !== 'playing' || world.player.moving) return false;
  if (!canPass(world.maze, world.player.x, world.player.y, dirIdx, world.openGates)) {
    return false;
  }
  const d = DIRS[dirIdx];
  world.player.fromX = world.player.x;
  world.player.fromY = world.player.y;
  world.player.x += d.dx;
  world.player.y += d.dy;
  world.player.facing = dirIdx;
  world.player.moving = true;
  world.player.moveT = 0;
  world.audioEvents.push('step');
  return true;
}

function computeStars(world) {
  const shards = world.collectedShards.size;
  const par = world.maze.par;
  const moves = world.moves;
  const oil = world.lantern.oil;
  if (shards === 3 && moves <= Math.floor(par * 1.25) && oil > 0) return 3;
  if (shards >= 2 || moves <= Math.floor(par * 1.35)) return 2;
  return 1;
}

function onEnterCell(world, x, y) {
  const { maze, fog, lantern } = world;
  world.moves++;
  world.route.push({ x, y });
  fog.visited[y * maze.cols + x] = 1;

  // Shards
  maze.shards.forEach((s, idx) => {
    if (!world.collectedShards.has(idx) && s.x === x && s.y === y) {
      world.collectedShards.add(idx);
      addOil(lantern, SHARD_OIL);
      triggerShardPulse(lantern);
      spawnParticles(world, x + 0.5, y + 0.5, PALETTE.shard, 18, 2.3, 0.85);
      spawnCallout(world, x + 0.5, y + 0.5, '+25% OIL · SHARD', PALETTE.shard);
      world.audioEvents.push('shard');
      world.statusText = `Collected lantern shard ${world.collectedShards.size} of 3.`;
      world.statusDirty = true;
    }
  });

  // Braziers
  maze.braziers.forEach((bz, idx) => {
    if (!world.litBraziers.has(idx) && bz.x === x && bz.y === y) {
      world.litBraziers.add(idx);
      addOil(lantern, BRAZIER_OIL);
      spawnParticles(world, x + 0.5, y + 0.5, PALETTE.brazier, 16, 1.8, 0.75);
      spawnCallout(world, x + 0.5, y + 0.5, '+12% OIL · BRAZIER LIT', PALETTE.brazier);
      world.audioEvents.push('brazier');
      world.statusText = 'Waystone brazier lit. +12% oil and permanent light pool.';
      world.statusDirty = true;
    }
  });

  // Rune Gate Switches
  maze.gates.forEach((g) => {
    if (!world.openGates.has(g.id) && g.switchX === x && g.switchY === y) {
      world.openGates.add(g.id);
      spawnParticles(world, x + 0.5, y + 0.5, PALETTE.gate, 16, 2.0, 0.8);
      spawnParticles(
        world,
        (g.ax + g.bx + 1) * 0.5,
        (g.ay + g.by + 1) * 0.5,
        PALETTE.gate,
        14,
        1.7,
        0.8
      );
      spawnCallout(world, x + 0.5, y + 0.5, 'RUNE GATE UNSEALED', PALETTE.gate);
      world.audioEvents.push('gate');
      world.statusText = 'Sealed rune gate unsealed.';
      world.statusDirty = true;
    }
  });

  // Exit Portal
  if (x === maze.exit.x && y === maze.exit.y) {
    world.screen = 'cleared';
    world.autoWalkPath = [];
    world.hoverPath = [];
    world.mappedAtClear = getMappedPercent(world);
    revealAll(fog);
    world.stars = computeStars(world);

    const key = String(maze.levelId);
    const prev = world.records[key];
    const nextRec = {
      stars: Math.max(prev?.stars ?? 0, world.stars),
      bestTime: prev?.bestTime !== undefined ? Math.min(prev.bestTime, world.elapsed) : world.elapsed,
      fewestMoves: prev?.fewestMoves !== undefined ? Math.min(prev.fewestMoves, world.moves) : world.moves,
      bestShards: Math.max(prev?.bestShards ?? 0, world.collectedShards.size),
    };
    world.records[key] = nextRec;
    saveRecords(world.records);

    spawnParticles(world, x + 0.5, y + 0.5, PALETTE.exit, 26, 2.6, 1.0);
    world.audioEvents.push('exit');
    world.statusText = `Maze cleared in ${world.moves} moves with ${world.stars} stars!`;
    world.statusDirty = true;
  }
}

export function queueDirection(world, dirIdx) {
  if (world.screen !== 'playing' || world.helpOpen) return;
  world.autoWalkPath = [];
  if (!world.player.moving) {
    if (!tryStartMove(world, dirIdx)) {
      world.bufferedDir = dirIdx;
    }
  } else {
    world.bufferedDir = dirIdx;
  }
}

export function fireFlare(world) {
  if (world.screen !== 'playing' || world.helpOpen) return false;
  const cx = world.player.x;
  const cy = world.player.y;
  const ok = triggerFlare(world.lantern, cx, cy, world.maze, world.openGates, world.collectedShards);
  if (ok) {
    updateVisibility(
      world.fog,
      world.maze,
      world.openGates,
      cx,
      cy,
      getLightRadius(world.lantern),
      world.litBraziers,
      world.lantern.flare
    );
    spawnParticles(world, cx + 0.5, cy + 0.5, PALETTE.lanternGlow, 14, 2.4, 0.7);
    world.audioEvents.push('flare');
    world.statusText = 'Flare launched! Surrounding walls mapped.';
    world.statusDirty = true;
  }
  return ok;
}

export function updateHoverPath(world, cell) {
  world.hoverCell = cell;
  if (!cell || world.screen !== 'playing' || world.helpOpen) {
    world.hoverPath = [];
    return;
  }
  const { x, y } = cell;
  const { maze, fog, player } = world;
  if (x < 0 || x >= maze.cols || y < 0 || y >= maze.rows) {
    world.hoverPath = [];
    return;
  }
  if (x === player.x && y === player.y) {
    world.hoverPath = [];
    return;
  }
  const idx = y * maze.cols + x;
  const isAdjacentWalkable =
    Math.abs(x - player.x) + Math.abs(y - player.y) === 1 &&
    DIRS.some((d, dirIdx) => player.x + d.dx === x && player.y + d.dy === y && canPass(maze, player.x, player.y, dirIdx, world.openGates));

  if (fog.state[idx] === VIS_UNEXPLORED && !isAdjacentWalkable) {
    world.hoverPath = [];
    return;
  }

  const path = bfsPath(maze, player.x, player.y, x, y, world.openGates);
  // Restrict auto-walk path to mapped cells (plus adjacent walkable)
  if (path.length > 1) {
    const valid = path.slice(1).every((step, i) => {
      const si = step.y * maze.cols + step.x;
      return fog.state[si] !== VIS_UNEXPLORED || (i === 0 && isAdjacentWalkable);
    });
    world.hoverPath = valid ? path : [];
  } else {
    world.hoverPath = [];
  }
}

export function triggerAutoWalk(world) {
  if (world.screen !== 'playing' || world.helpOpen) return false;
  if (world.hoverPath.length > 1) {
    world.autoWalkPath = world.hoverPath.slice(1);
    world.bufferedDir = -1;
    return true;
  }
  return false;
}

export function stepWorld(world, dt) {
  world.simTime += dt;

  // Step particles and callouts on any screen
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
    p.life -= dt;
    if (p.life <= 0) world.particles.splice(i, 1);
  }
  for (let i = world.callouts.length - 1; i >= 0; i--) {
    const c = world.callouts[i];
    c.y -= 0.45 * dt;
    c.life -= dt;
    if (c.life <= 0) world.callouts.splice(i, 1);
  }

  if (world.screen !== 'playing' || world.helpOpen) {
    return;
  }

  world.elapsed += dt;
  const extinguishedNow = stepLantern(world.lantern, dt);
  if (extinguishedNow) {
    world.screen = 'failed';
    world.autoWalkPath = [];
    world.hoverPath = [];
    world.statusText = 'Lantern extinguished! Press R to retry.';
    world.statusDirty = true;
    return;
  }

  if (world.lantern.oil < 0.2) {
    world.lowOilPulseCooldown -= dt;
    if (world.lowOilPulseCooldown <= 0) {
      world.audioEvents.push('lowOil');
      world.lowOilPulseCooldown = 1.65;
    }
  } else {
    world.lowOilPulseCooldown = 0;
  }

  // Movement interpolation (85ms cubic-ease)
  const p = world.player;
  if (p.moving) {
    p.moveT += dt / MOVE_DURATION;
    if (p.moveT >= 1) {
      p.moveT = 1;
      p.moving = false;
      p.renderX = p.x;
      p.renderY = p.y;
      onEnterCell(world, p.x, p.y);
      if (world.screen === 'playing') {
        if (world.bufferedDir !== -1) {
          const nextDir = world.bufferedDir;
          world.bufferedDir = -1;
          tryStartMove(world, nextDir);
        } else if (world.autoWalkPath.length > 0) {
          const nextCell = world.autoWalkPath[0];
          const dirIdx = DIRS.findIndex(
            (d) => p.x + d.dx === nextCell.x && p.y + d.dy === nextCell.y
          );
          if (dirIdx !== -1 && tryStartMove(world, dirIdx)) {
            world.autoWalkPath.shift();
          } else {
            world.autoWalkPath = [];
          }
        } else if (world.heldDir !== -1) {
          tryStartMove(world, world.heldDir);
        }
      }
    } else {
      const ease = 1 - Math.pow(1 - p.moveT, 3);
      p.renderX = p.fromX + (p.x - p.fromX) * ease;
      p.renderY = p.fromY + (p.y - p.fromY) * ease;
    }
  } else {
    if (world.bufferedDir !== -1) {
      const nextDir = world.bufferedDir;
      world.bufferedDir = -1;
      tryStartMove(world, nextDir);
    } else if (world.autoWalkPath.length > 0) {
      const nextCell = world.autoWalkPath[0];
      const dirIdx = DIRS.findIndex(
        (d) => p.x + d.dx === nextCell.x && p.y + d.dy === nextCell.y
      );
      if (dirIdx !== -1 && tryStartMove(world, dirIdx)) {
        world.autoWalkPath.shift();
      } else {
        world.autoWalkPath = [];
      }
    } else if (world.heldDir !== -1) {
      tryStartMove(world, world.heldDir);
    }
  }

  if (world.screen === 'playing') {
    updateVisibility(
      world.fog,
      world.maze,
      world.openGates,
      p.x,
      p.y,
      getLightRadius(world.lantern),
      world.litBraziers,
      world.lantern.flare
    );
  }
}
