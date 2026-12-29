// Game rules used by BOTH the server and the browser. Tweak balance here.

export const GYM = { minX: -42, maxX: 42, minZ: -10, maxZ: 30 };
export const TRACK = { halfWidth: 15, startZ: -10, length: 2020 };

// cost = money you spend to upgrade to it. Upgrades are bought in order.
export const TIERS = [
  { name: 'Starter', mult: 1, cost: 0, color: 0x4aa3ff },
  { name: 'Bronze', mult: 3, cost: 50, color: 0xd98a4b },
  { name: 'Gold', mult: 8, cost: 400, color: 0xffc933 },
  { name: 'Ruby', mult: 12, cost: 2000, color: 0xff4d6d },
  { name: 'Cosmic', mult: 25, cost: 15000, color: 0xa05bff },
];

// Shoes make you run a little faster everywhere. Bought in order.
export const SHOES = [
  { name: 'Old shoes', boost: 0, cost: 0, color: 0x8a8f99 },
  { name: 'Sneakers', boost: 0.03, cost: 30, color: 0xffffff },
  { name: 'Runners', boost: 0.06, cost: 250, color: 0x2fd3ff },
  { name: 'Spikes', boost: 0.1, cost: 1500, color: 0xff7a1a },
  { name: 'Rockets', boost: 0.15, cost: 8000, color: 0xff2fd0 },
];

// One treadmill of each kind. The free one sits in the middle, right where new players start
export const TIER_X = [0, -16, 16, -32, 32];
export const TREADMILL = { width: 6, depth: 7 };
export const TREADMILLS = TIERS.map((_, tier) => ({ tier, x: TIER_X[tier], z: 14 }));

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
// Speed track: beat the time of a rival who runs at a set speed (metres per
// second). Beating one unlocks the next, and they can be raced again for money.
export const SPEED_TRACK = { x: 200, halfWidth: 10, startZ: 0, backZ: 12, length: 300 };
// New players run at 10, so they can beat the first one right away.
export const RIVALS = [
  { speed: 8, money: 5 },
  { speed: 12, money: 10 },
  { speed: 17, money: 25 },
  { speed: 24, money: 60 },
  { speed: 34, money: 150 },
  { speed: 48, money: 500 },
  { speed: 68, money: 2000 },
  { speed: 90, money: 8000 },
];
export const rivalTime = (rival) => SPEED_TRACK.length / rival.speed;
// The faster you run, the more you win
export const runReward = (rival, speed) => Math.floor(rival.money * Math.max(1, speed / rival.speed));
export const onSpeedTrack = (p) => p.x > 100;

export const FIRST_PLACE_BONUS = 5;
export const TRAIN_PER_SECOND = 4;
export const MONEY_PER_WIN = 10;

// How fast you actually move for a given Speed stat
export const runSpeed = (speed) => 10 + 6 * Math.log2(1 + speed / 50);
export const topSpeed = (speed, shoes) => runSpeed(speed) * (1 + SHOES[shoes].boost);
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
