// Layout geometry, semantic palette, mechanics constants, and 12-maze progression.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

export const HUD = { x: 0, y: 0, w: 1280, h: 56 };
export const PLAYFIELD = { x: 16, y: 64, w: 920, h: 648, pad: 16 };
export const PANEL = { x: 944, y: 64, w: 328, h: 648, pad: 16 };
export const AUTOMAP = { x: 960, y: 244, w: 296, h: 240 };

export const FIXED_DT = 1 / 60;
export const MOVE_DURATION = 0.085;

export const LIGHT_MAX = 5.2;
export const LIGHT_MIN = 2.6;
export const SHARD_OIL = 0.25;
export const SHARD_PULSE_SEC = 1.4;
export const SHARD_PULSE_BONUS = 2.5;
export const GRACE_SEC = 3.0;
export const FLARE_COST = 0.10;
export const FLARE_COOLDOWN = 3.0;
export const FLARE_RADIUS = 6.5;
export const FLARE_DURATION = 0.75;
export const FLARE_PING_DURATION = 2.6;
export const BRAZIER_OIL = 0.12;
export const BRAZIER_RADIUS = 4.0;

export const PALETTE = {
  bg: '#090f14',
  hudBg: '#0d161d',
  panelBg: '#0e1820',
  panelBorder: '#243a47',
  bevel: '#4d7080',
  extrusion: '#0b1218',
  parchment: '#111c23',
  mapWall: '#d6c7a1',
  mapVisited: '#2b4c5c',
  mapMapped: '#1b313c',
  breadcrumb: '#ffb84d',
  playerCore: '#fff4cc',
  lanternGlow: '#ff9e2c',
  exit: '#2ef2b4',
  shard: '#ffe066',
  brazier: '#ff6b2b',
  gate: '#9b7bff',
  oilHigh: '#ff9e2c',
  oilMid: '#ff5722',
  oilLow: '#ff2e4c',
  textMain: '#edf2f4',
  textMuted: '#8ea3b0',
  mistBase: '#0a1117',
};

export const TIERS = [
  {
    id: 1,
    name: 'Sunlit Cloister',
    accent: '#e6b86a',
    wallCap: '#a8bfb5',
    wallCapDim: '#5c6a65',
    floor: '#172229',
    floorAlt: '#1a272f',
  },
  {
    id: 2,
    name: 'Sunken Archive',
    accent: '#5fb8d9',
    wallCap: '#96b7c7',
    wallCapDim: '#52656f',
    floor: '#131f27',
    floorAlt: '#16242d',
  },
  {
    id: 3,
    name: 'Obsidian Vault',
    accent: '#9b7bff',
    wallCap: '#9db2c9',
    wallCapDim: '#566270',
    floor: '#101822',
    floorAlt: '#131c28',
  },
];

// Initial seeds and oil budgets will be locked by tools/verify-levels.mjs.
export const LEVELS = [
  { id: 1,  tier: 1, name: 'Cloister Threshold', cols: 15, rows: 11, braidRate: 0.18, braziers: 0, gates: 0, seed: 1004,  oilBudget: 66 },
  { id: 2,  tier: 1, name: 'Mossy Ambulatory',   cols: 15, rows: 11, braidRate: 0.18, braziers: 0, gates: 0, seed: 2001,  oilBudget: 41 },
  { id: 3,  tier: 1, name: 'Sundial Court',      cols: 17, rows: 11, braidRate: 0.18, braziers: 0, gates: 0, seed: 3005,  oilBudget: 49 },
  { id: 4,  tier: 1, name: 'Bellfry Steps',      cols: 17, rows: 13, braidRate: 0.18, braziers: 0, gates: 0, seed: 4001,  oilBudget: 37 },

  { id: 5,  tier: 2, name: 'Flooded Scriptorium', cols: 19, rows: 13, braidRate: 0.12, braziers: 2, gates: 0, seed: 5001,  oilBudget: 45 },
  { id: 6,  tier: 2, name: 'Tidewall Stacks',     cols: 19, rows: 13, braidRate: 0.12, braziers: 2, gates: 0, seed: 6004,  oilBudget: 50 },
  { id: 7,  tier: 2, name: 'Drowned Rotunda',     cols: 21, rows: 15, braidRate: 0.12, braziers: 2, gates: 0, seed: 7002,  oilBudget: 49 },
  { id: 8,  tier: 2, name: 'Cistern Index',       cols: 21, rows: 15, braidRate: 0.12, braziers: 2, gates: 0, seed: 8006,  oilBudget: 58 },

  { id: 9,  tier: 3, name: 'Basalt Ward',         cols: 23, rows: 15, braidRate: 0.08, braziers: 2, gates: 1, seed: 9001,  oilBudget: 97 },
  { id: 10, tier: 3, name: 'Runeseal Gallery',    cols: 23, rows: 15, braidRate: 0.08, braziers: 2, gates: 2, seed: 10002, oilBudget: 79 },
  { id: 11, tier: 3, name: 'Shattered Reliquary', cols: 25, rows: 17, braidRate: 0.08, braziers: 2, gates: 2, seed: 11001, oilBudget: 62 },
  { id: 12, tier: 3, name: 'Heart of Obsidian',   cols: 25, rows: 17, braidRate: 0.08, braziers: 2, gates: 2, seed: 12001, oilBudget: 68 },
];

export function hexLuminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const chan = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}
