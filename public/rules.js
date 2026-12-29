// Game rules used by BOTH the server and the browser. Change the balance here.
// All speeds are metres per second.

// ---------- Worlds ----------

// Reach the speed to unlock the world. The bots and prizes in a world never change:
//   bots  = typical bot speed. The slowest is 0.8 of this, which is
//           still faster than the unlock speed, so you always arrive in last place.
//   train = multiplies what the treadmill gives you there
//   prize = money for coming 1st
export const WORLDS = [
  { name: 'Stadium', speed: 0, bots: 27, train: 1, prize: 10 },
  { name: 'Beach', speed: 25, bots: 68, train: 1.5, prize: 40 },
  { name: 'Snow', speed: 60, bots: 158, train: 2, prize: 150 },
  { name: 'Volcano', speed: 120, bots: 315, train: 3, prize: 500 },
  { name: 'Space', speed: 250, bots: 660, train: 5, prize: 2000 },
];

// ---------- Rebirths ----------

// Start again from nothing, but train faster and win more forever.
// Each rebirth adds another 50%, and needs twice the speed of the one before.
export const rebirthBonus = (rebirths) => 1 + 0.5 * rebirths;
export const rebirthSpeed = (rebirths) => 50 * 2 ** rebirths; // to do the next one

// ---------- Getting faster ----------

export const START_SPEED = 5;
// There is no top speed: keep training and you keep getting faster.
// Metres per second gained for every second on the treadmill: 0.06 per level,
// so level 2 is twice as good as level 1.
export const trainPerSecond = (level, world = 0, rebirths = 0) => 0.06 * level * WORLDS[world].train * rebirthBonus(rebirths);
export const treadmillCost = (level) => Math.round(24 * 1.7 ** (level - 1)); // to the next level

// Shoes only help slightly; the treadmill matters most
export const SHOES = [
  { name: 'Old shoes', boost: 0, cost: 0, color: 0x8a8f99 },
  { name: 'Sneakers', boost: 0.02, cost: 30, color: 0xffffff },
  { name: 'Runners', boost: 0.04, cost: 120, color: 0x2fd3ff },
  { name: 'Spikes', boost: 0.06, cost: 500, color: 0xff7a1a },
  { name: 'Hover shoes', boost: 0.08, cost: 2000, color: 0x7cff4f },
  { name: 'Rocket shoes', boost: 0.1, cost: 6000, color: 0xff2fd0 },
];
export const runSpeed = (speed, shoes) => speed * (1 + SHOES[shoes].boost);
// Getting around the gym is quicker, so walking to the track isn't a chore
export const walkSpeed = (speed, shoes) => Math.min(14, Math.max(8, runSpeed(speed, shoes)));

// ---------- The 100m race ----------

export const RACE_LENGTH = 100;
// Only here to keep saved numbers sane; nobody should ever get this far
export const SAFETY_CAP = 200;
const BOT_NAMES = ['Tom', 'Mia', 'Leo', 'Zoe', 'Max', 'Ava', 'Sam', 'Ivy', 'Kai', 'Eva', 'Ben', 'Lily', 'Finn', 'Ruby', 'Jake'];
const BOT_PACE = [0.8, 0.92, 1.04, 1.07, 1.1];
export const botsFor = (world) => BOT_PACE.map((pace, i) => ({
  name: BOT_NAMES[(world * 5 + 5 + i * 4) % BOT_NAMES.length],
  speed: Math.round(WORLDS[world].bots * pace * 100) / 100,
}));

export const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const PLACE_SHARE = [1, 0.6, 0.4, 0.25, 0.15, 0.1];
export const prizeFor = (place, world, rebirths = 0) => Math.round(
  Math.round(WORLDS[world].prize * PLACE_SHARE[place - 1]) * rebirthBonus(rebirths));
export const placeAtSpeed = (bots, speed) => 1 + bots.filter((b) => b.speed > speed).length;

// ---------- The world (the track runs towards -z) ----------

export const WORLD = { minX: -20, maxX: 20, minZ: -17, maxZ: 28 };
export const TREADMILL = { width: 6, depth: 7 };
export const TREADMILLS = [[-10, 16], [10, 16], [-10, 6], [10, 6]].map(([x, z]) => ({ x, z }));
export const RACE_PAD = { x: 0, z: -11, width: 14, depth: 6 };
export const TRACK = { startZ: -20, halfWidth: 15, playerLane: -2.5, botLanes: [2.5, -12.5, 12.5, -7.5, 7.5] };
export const FINISH_Z = TRACK.startZ - RACE_LENGTH;

const inside = (area, x, z) => Math.abs(x - area.x) <= area.width / 2 && Math.abs(z - area.z) <= area.depth / 2;
export const onTreadmill = (x, z) => TREADMILLS.some((t) => inside({ ...t, ...TREADMILL }, x, z));
export const onRacePad = (x, z) => inside(RACE_PAD, x, z);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const clampMove = (racing, x, z) => (racing
  ? { x: clamp(x, -TRACK.halfWidth, TRACK.halfWidth), z: clamp(z, FINISH_Z, TRACK.startZ) }
  : { x: clamp(x, WORLD.minX, WORLD.maxX), z: clamp(z, WORLD.minZ, WORLD.maxZ) });
