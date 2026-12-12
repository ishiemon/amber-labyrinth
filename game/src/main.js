// Game entrypoint: canvas DPR setup, fixed-timestep loop, audio dispatch,
// ARIA status announcements, and deterministic ?shot=... capture hook.

import { createAudio } from './audio.js';
import { CANVAS_H, CANVAS_W, FIXED_DT, PALETTE } from './config.js';
import { attachInput } from './input.js';
import { renderCartographerPanel } from './render-map.js';
import { renderMaze } from './render-maze.js';
import { renderHUD, renderOverlays } from './render-ui.js';
import { parseShotParams, stageShot } from './shots.js';
import { createWorld, stepWorld } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = CANVAS_W * dpr;
  canvas.height = CANVAS_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const audio = createAudio();
const world = createWorld(0);
const { shot } = parseShotParams(window.location.search);

function renderFrame() {
  world.uiRegions = [];
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  renderMaze(ctx, world);
  renderCartographerPanel(ctx, world);
  renderHUD(ctx, world, audio);
  renderOverlays(ctx, world);

  if (world.statusDirty && statusEl) {
    statusEl.textContent = world.statusText;
    world.statusDirty = false;
  }
}

if (shot) {
  stageShot(world, shot);
  world.audioEvents.length = 0;
  renderFrame();
  window.__shotReady = true;
} else {
  attachInput(canvas, world, audio);
  let lastTime = performance.now();
  let accumulator = 0;

  function frame(now) {
    const delta = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += delta;

    while (accumulator >= FIXED_DT) {
      stepWorld(world, FIXED_DT);
      accumulator -= FIXED_DT;
    }

    while (world.audioEvents.length > 0) {
      audio.play(world.audioEvents.shift());
    }

    renderFrame();
    requestAnimationFrame(frame);
  }

  renderFrame();
  requestAnimationFrame(frame);
}
