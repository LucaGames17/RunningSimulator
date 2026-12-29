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
// Animal races on the speed track. Speeds are metres per second, listed slow,
// medium, fast. Coming 1st unlocks the next race. New players run at 10.
export const SPEED_TRACK = { x: 200, halfWidth: 10, startZ: 0, backZ: 12, length: 300 };
// New players run at 10, so they can beat the first one right away.
export const RACES = [
  { name: 'Farm', money: 10, animals: [
    { name: 'Turtle', speed: 6, size: 0.7, color: 0x6fae4e, accent: 0x3f6b35, parts: ['shell'] },
    { name: 'Pig', speed: 8, size: 0.8, color: 0xf7a1b5, accent: 0xe07c95, parts: ['ears'] },
    { name: 'Sheep', speed: 12, size: 0.9, color: 0x4a4038, accent: 0xf5f1e6, parts: ['wool', 'ears'] },
  ] },
  { name: 'Backyard', money: 30, animals: [
    { name: 'Cat', speed: 12, size: 0.6, color: 0xf0983e, accent: 0xffffff, parts: ['ears', 'tail'] },
    { name: 'Dog', speed: 15, size: 0.8, color: 0x9a6a3c, accent: 0x5b3b1f, parts: ['ears', 'tail'] },
    { name: 'Goat', speed: 18, size: 0.9, color: 0xe8e2d5, accent: 0x7a6a55, parts: ['horns', 'tail'] },
  ] },
  { name: 'Forest', money: 100, animals: [
    { name: 'Bear', speed: 19, size: 1.3, color: 0x5a3a22, accent: 0x3d2615, parts: ['ears'] },
    { name: 'Fox', speed: 24, size: 0.7, color: 0xe8641b, accent: 0xffffff, parts: ['ears', 'tail'] },
    { name: 'Deer', speed: 29, size: 1, neck: 0.7, color: 0xb07a45, accent: 0x6b4a2a, parts: ['horns', 'tail'] },
  ] },
  { name: 'Savanna', money: 400, animals: [
    { name: 'Elephant', speed: 30, size: 1.6, color: 0x8d96a3, accent: 0x757e8b, parts: ['trunk', 'bigEars'] },
    { name: 'Zebra', speed: 38, size: 1.1, neck: 0.6, color: 0xffffff, accent: 0x1c1c1c, parts: ['stripes', 'ears', 'tail'] },
    { name: 'Lion', speed: 46, size: 1.1, color: 0xe0a84a, accent: 0x9a5a1e, parts: ['mane', 'tail'] },
  ] },
  { name: 'Sprinters', money: 2000, animals: [
    { name: 'Horse', speed: 48, size: 1.2, neck: 0.8, color: 0x7a4a26, accent: 0x2b1a0e, parts: ['ears', 'tail'] },
    { name: 'Antelope', speed: 60, size: 1, neck: 0.6, color: 0xc98a4b, accent: 0x3a2a1a, parts: ['horns', 'tail'] },
    { name: 'Cheetah', speed: 72, size: 0.9, color: 0xf2c14e, accent: 0x33240f, parts: ['stripes', 'ears', 'tail'] },
  ] },
  { name: 'Legends', money: 8000, animals: [
    { name: 'Unicorn', speed: 70, size: 1.2, neck: 0.8, color: 0xffffff, accent: 0xff7ad9, parts: ['horn', 'tail'] },
    { name: 'Griffin', speed: 80, size: 1.2, neck: 0.4, color: 0xd9a441, accent: 0xffffff, parts: ['wings', 'tail'] },
    { name: 'Dragon', speed: 90, size: 1.5, neck: 0.8, color: 0xd32f2f, accent: 0xff9800, parts: ['wings', 'horns', 'tail'] },
  ] },
];
export const PACES = ['slow', 'medium', 'fast'];
export const PLACES = ['1st', '2nd', '3rd', '4th'];
export const PLACE_SHARE = [1, 0.5, 0.2, 0]; // how much of the race money each place gets

export const placeAtSpeed = (race, speed) => 1 + race.animals.filter((a) => a.speed > speed).length;
// Winning by more pays more
export const raceReward = (race, place, speed) => Math.floor(
  race.money * PLACE_SHARE[place - 1] * (place === 1 ? Math.max(1, speed / race.animals.at(-1).speed) : 1));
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
