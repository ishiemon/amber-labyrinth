// Keyboard and mouse input wiring with logical 1280x720 coordinate mapping,
// directional buffering, auto-walk, and clickable UI region dispatch.

import { CANVAS_H, CANVAS_W, LEVELS } from './config.js';
import { DIR_E, DIR_N, DIR_S, DIR_W } from './maze.js';
import {
  computeMazeMetrics,
  fireFlare,
  loadLevel,
  queueDirection,
  triggerAutoWalk,
  updateHoverPath,
} from './world.js';

const KEY_TO_DIR = {
  ArrowUp: DIR_N,
  KeyW: DIR_N,
  ArrowRight: DIR_E,
  KeyD: DIR_E,
  ArrowDown: DIR_S,
  KeyS: DIR_S,
  ArrowLeft: DIR_W,
  KeyA: DIR_W,
};

function toCanvasCoords(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * CANVAS_W,
    y: ((clientY - rect.top) / rect.height) * CANVAS_H,
  };
}

export function attachInput(canvas, world, audio) {
  const activeDirs = [];

  function syncHeldDir() {
    world.heldDir = activeDirs.length > 0 ? activeDirs[activeDirs.length - 1] : -1;
  }

  function onKeyDown(e) {
    audio.unlock();

    if (e.code === 'KeyM') {
      e.preventDefault();
      world.muted = audio.toggleMute();
      return;
    }

    if (e.code === 'KeyH' || e.key === '?' || e.code === 'Slash') {
      if (e.key === '?' || e.code === 'KeyH') {
        e.preventDefault();
        world.helpOpen = !world.helpOpen;
        return;
      }
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      if (world.helpOpen) {
        world.helpOpen = false;
      } else if (world.screen !== 'title') {
        loadLevel(world, world.levelIndex, 'title');
      }
      return;
    }

    // Any key press cancels mouse auto-walk
    if (world.autoWalkPath.length > 0) {
      world.autoWalkPath = [];
    }

    if (world.helpOpen) {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        world.helpOpen = false;
      }
      return;
    }

    if (world.screen === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        loadLevel(world, world.levelIndex, 'playing');
      } else if (e.code in KEY_TO_DIR) {
        e.preventDefault();
        const dir = KEY_TO_DIR[e.code];
        const delta = dir === DIR_E ? 1 : dir === DIR_W ? -1 : dir === DIR_S ? 4 : -4;
        const next = Math.max(0, Math.min(LEVELS.length - 1, world.levelIndex + delta));
        world.levelIndex = next;
        loadLevel(world, next, 'title');
      }
      return;
    }

    if (world.screen === 'failed') {
      if (e.code === 'KeyR' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        loadLevel(world, world.levelIndex, 'playing');
      }
      return;
    }

    if (world.screen === 'cleared') {
      if (e.code === 'KeyR') {
        e.preventDefault();
        loadLevel(world, world.levelIndex, 'playing');
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        const nextIdx = (world.levelIndex + 1) % LEVELS.length;
        loadLevel(world, nextIdx, 'playing');
      }
      return;
    }

    // Playing state
    if (e.code === 'KeyR') {
      e.preventDefault();
      loadLevel(world, world.levelIndex, 'playing');
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      fireFlare(world);
      return;
    }

    if (e.code in KEY_TO_DIR) {
      e.preventDefault();
      const dir = KEY_TO_DIR[e.code];
      if (!activeDirs.includes(dir)) activeDirs.push(dir);
      syncHeldDir();
      if (!e.repeat) queueDirection(world, dir);
    }
  }

  function onKeyUp(e) {
    if (e.code in KEY_TO_DIR) {
      const dir = KEY_TO_DIR[e.code];
      const idx = activeDirs.indexOf(dir);
      if (idx !== -1) activeDirs.splice(idx, 1);
      syncHeldDir();
    }
  }

  function hitRegion(pt) {
    for (let i = world.uiRegions.length - 1; i >= 0; i--) {
      const r = world.uiRegions[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  function onPointerMove(e) {
    const pt = toCanvasCoords(canvas, e.clientX, e.clientY);
    const region = hitRegion(pt);
    world.hoveredLevel = region && region.levelIndex !== undefined ? region.levelIndex : -1;
    canvas.style.cursor = region ? 'pointer' : 'default';

    if (world.screen === 'playing' && !world.helpOpen && !region && world.maze) {
      const m = computeMazeMetrics(world.maze.cols, world.maze.rows);
      if (
        pt.x >= m.originX &&
        pt.x < m.originX + m.gridW &&
        pt.y >= m.originY &&
        pt.y < m.originY + m.gridH
      ) {
        const cx = Math.floor((pt.x - m.originX) / m.cellSize);
        const cy = Math.floor((pt.y - m.originY) / m.cellSize);
        updateHoverPath(world, { x: cx, y: cy });
        if (world.hoverPath.length > 1) canvas.style.cursor = 'pointer';
        return;
      }
    }
    updateHoverPath(world, null);
  }

  function onPointerDown(e) {
    audio.unlock();
    const pt = toCanvasCoords(canvas, e.clientX, e.clientY);

    if (e.button === 2) {
      e.preventDefault();
      if (world.screen === 'playing' && !world.helpOpen) {
        fireFlare(world);
      }
      return;
    }

    if (e.button !== 0) return;

    const region = hitRegion(pt);
    if (region) {
      region.onClick();
      return;
    }

    if (world.screen === 'playing' && !world.helpOpen) {
      onPointerMove(e);
      triggerAutoWalk(world);
    }
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  function onBlur() {
    activeDirs.length = 0;
    syncHeldDir();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', onContextMenu);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('contextmenu', onContextMenu);
  };
}
