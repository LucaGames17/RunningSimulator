// Game rules used by BOTH the server and the browser. Tweak balance here.

export const GYM = { minX: -42, maxX: 42, minZ: -10, maxZ: 48 };
export const TRACK = { halfWidth: 15, startZ: -10, length: 2020 };

// cost = points you spend to upgrade to it. Upgrades are bought in order.
export const TIERS = [
  { name: 'Starter', mult: 1, cost: 0, color: 0x4aa3ff },
  { name: 'Bronze', mult: 3, cost: 200, color: 0xd98a4b },
  { name: 'Gold', mult: 8, cost: 1500, color: 0xffc933 },
  { name: 'Ruby', mult: 20, cost: 10000, color: 0xff4d6d },
  { name: 'Cosmic', mult: 60, cost: 75000, color: 0xa05bff },
];

// The free treadmills sit in the middle, right where new players start
export const TIER_X = [0, -16, 16, -32, 32];
export const TREADMILL = { width: 6, depth: 7 };
export const TREADMILLS = TIERS.flatMap((_, tier) =>
  [12, 21, 30, 39].map((z) => ({ tier, x: TIER_X[tier], z })));

// Distance down the track, and the wins for reaching it
export const GATES = [
  { at: 100, wins: 1 },
  { at: 250, wins: 2 },
  { at: 450, wins: 4 },
  { at: 700, wins: 8 },
  { at: 1000, wins: 16 },
  { at: 1300, wins: 30 },
  { at: 1600, wins: 60 },
  { at: 2000, wins: 120 },
];
// Speed track: outrun a rival who runs at a set speed (metres per second).
// Each one can be beaten once, in order.
export const SPEED_TRACK = { x: 200, halfWidth: 10, startZ: 0, backZ: 12, length: 300 };
export const RIVALS = [
  { speed: 14, points: 100 },
  { speed: 20, points: 250 },
  { speed: 28, points: 600 },
  { speed: 36, points: 1500 },
  { speed: 45, points: 4000 },
  { speed: 55, points: 10000 },
  { speed: 70, points: 30000 },
  { speed: 90, points: 100000 },
];
export const onSpeedTrack = (p) => p.x > 100;

export const FIRST_PLACE_BONUS = 5;
export const TRAIN_PER_SECOND = 4; // speed, and the same amount of points
export const POINTS_PER_WIN = 50;

// How fast you actually move for a given Speed stat
export const runSpeed = (speed) => 10 + 6 * Math.log2(1 + speed / 50);
export const rebirthCost = (rebirths) => 1000 * 3 ** rebirths;
export const gainMultiplier = (rebirths) => 1 + rebirths;

export function treadmillAt(x, z) {
  return TREADMILLS.find((t) =>
    Math.abs(x - t.x) <= TREADMILL.width / 2 && Math.abs(z - t.z) <= TREADMILL.depth / 2);
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Keeps a move inside the gym, or on the track while the gate is open
export function clampMove(from, x, z, gateOpen) {
  if (onSpeedTrack(from)) {
    const { x: middle, halfWidth, startZ, backZ, length } = SPEED_TRACK;
    return {
      x: clamp(x, middle - halfWidth, middle + halfWidth),
      z: clamp(z, startZ - length - 10, backZ),
    };
  }
  const onTrack = from.z < TRACK.startZ;
  const mayEnter = gateOpen && Math.abs(x) <= TRACK.halfWidth;
  if (!onTrack && !mayEnter) z = Math.max(z, TRACK.startZ);
  z = clamp(z, TRACK.startZ - TRACK.length, GYM.maxZ);
  x = z < TRACK.startZ
    ? clamp(x, -TRACK.halfWidth, TRACK.halfWidth)
    : clamp(x, GYM.minX, GYM.maxX);
  return { x, z };
}
