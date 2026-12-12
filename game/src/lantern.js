// Lantern oil drain, light radius curve, flicker grace, and wall-piercing Flare pulse.

import {
  FLARE_COOLDOWN,
  FLARE_COST,
  FLARE_DURATION,
  FLARE_PING_DURATION,
  FLARE_RADIUS,
  GRACE_SEC,
  LIGHT_MAX,
  LIGHT_MIN,
  SHARD_PULSE_BONUS,
  SHARD_PULSE_SEC,
} from './config.js';
import { bfsDistances } from './maze.js';

export function createLantern(oilBudget) {
  return {
    oil: 1.0,
    oilBudget,
    graceTimer: 0,
    extinguished: false,
    shardPulseTimer: 0,
    flareCooldown: 0,
    flare: {
      active: false,
      timer: 0,
      duration: FLARE_DURATION,
      pingTimer: 0,
      pingDuration: FLARE_PING_DURATION,
      originX: 0,
      originY: 0,
      currentRadius: 0,
      maxRadius: FLARE_RADIUS,
      shardTarget: null,
      exitTarget: null,
    },
  };
}

export function getLightRadius(lantern) {
  const base = LIGHT_MIN + (LIGHT_MAX - LIGHT_MIN) * Math.max(0, lantern.oil);
  const pulseFrac = lantern.shardPulseTimer > 0 ? lantern.shardPulseTimer / SHARD_PULSE_SEC : 0;
  return base + SHARD_PULSE_BONUS * pulseFrac;
}

export function addOil(lantern, amount) {
  lantern.oil = Math.min(1.0, lantern.oil + amount);
  if (lantern.oil > 0) {
    lantern.graceTimer = 0;
    lantern.extinguished = false;
  }
}

export function triggerShardPulse(lantern) {
  lantern.shardPulseTimer = SHARD_PULSE_SEC;
}

export function stepLantern(lantern, dt) {
  if (lantern.extinguished) return false;

  if (lantern.shardPulseTimer > 0) {
    lantern.shardPulseTimer = Math.max(0, lantern.shardPulseTimer - dt);
  }
  if (lantern.flareCooldown > 0) {
    lantern.flareCooldown = Math.max(0, lantern.flareCooldown - dt);
  }
  if (lantern.flare.active) {
    lantern.flare.timer += dt;
    const t = Math.min(1, lantern.flare.timer / lantern.flare.duration);
    lantern.flare.currentRadius = FLARE_RADIUS * (1 - Math.pow(1 - t, 2));
    if (lantern.flare.timer >= lantern.flare.duration) {
      lantern.flare.active = false;
      lantern.flare.currentRadius = FLARE_RADIUS;
    }
  }
  if (lantern.flare.pingTimer > 0) {
    lantern.flare.pingTimer = Math.max(0, lantern.flare.pingTimer - dt);
  }

  if (lantern.oil > 0) {
    lantern.oil = Math.max(0, lantern.oil - dt / lantern.oilBudget);
  } else {
    lantern.graceTimer += dt;
    if (lantern.graceTimer >= GRACE_SEC) {
      lantern.extinguished = true;
      return true;
    }
  }
  return false;
}

export function triggerFlare(lantern, px, py, maze, openGates, collectedShards) {
  if (lantern.extinguished || lantern.flareCooldown > 0 || lantern.oil <= 0.01) {
    return false;
  }

  lantern.oil = Math.max(0, lantern.oil - FLARE_COST);
  lantern.flareCooldown = FLARE_COOLDOWN;

  // Locate nearest uncollected shard and the exit for ping beacons
  const { dist } = bfsDistances(maze, px, py, openGates);
  let nearestShard = null;
  let nearestDist = Infinity;
  maze.shards.forEach((s, idx) => {
    if (collectedShards.has(idx)) return;
    const d = dist[s.y * maze.cols + s.x];
    if (d >= 0 && d < nearestDist) {
      nearestDist = d;
      nearestShard = { x: s.x, y: s.y };
    }
  });

  lantern.flare.active = true;
  lantern.flare.timer = 0;
  lantern.flare.pingTimer = FLARE_PING_DURATION;
  lantern.flare.originX = px;
  lantern.flare.originY = py;
  lantern.flare.currentRadius = 0.75;
  lantern.flare.shardTarget = nearestShard;
  lantern.flare.exitTarget = { x: maze.exit.x, y: maze.exit.y };
  return true;
}
