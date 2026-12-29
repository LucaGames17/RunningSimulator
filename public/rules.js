// Game rules used by BOTH the server and the browser. Change the balance here.

// ---------- Getting faster ----------

// Training adds up on the treadmill; this turns it into metres per second
export const START_SPEED = 10;
export const baseSpeed = (training) => START_SPEED + 6 * Math.log2(1 + training / 50);
export const topSpeed = (training, shoes) => baseSpeed(training) * (1 + SHOES[shoes].boost);

export const MAX_TREADMILL = 12;
export const trainPerSecond = (level) => 4 * 1.8 ** (level - 1);
export const treadmillCost = (level) => Math.round(25 * 2.1 ** (level - 1)); // from this level to the next

export const SHOES = [
  { name: 'Old shoes', boost: 0, cost: 0, color: 0x8a8f99 },
  { name: 'Sneakers', boost: 0.04, cost: 40, color: 0xffffff },
  { name: 'Runners', boost: 0.08, cost: 300, color: 0x2fd3ff },
  { name: 'Spikes', boost: 0.13, cost: 2000, color: 0xff7a1a },
  { name: 'Hover shoes', boost: 0.18, cost: 9000, color: 0x7cff4f },
  { name: 'Rocket shoes', boost: 0.25, cost: 40000, color: 0xff2fd0 },
];

// ---------- Races ----------

// Everything you can race, slowest first (metres per second)
export const RACERS = [
  { name: 'Snail', speed: 5 }, { name: 'Turtle', speed: 7 }, { name: 'Pig', speed: 9 },
  { name: 'Dog', speed: 13 }, { name: 'Skateboard', speed: 17 }, { name: 'Fox', speed: 22 },
  { name: 'Bicycle', speed: 28 }, { name: 'Horse', speed: 35 }, { name: 'Lion', speed: 44 },
  { name: 'Motorbike', speed: 54 }, { name: 'Cheetah', speed: 64 }, { name: 'Car', speed: 76 },
  { name: 'Train', speed: 90 }, { name: 'Plane', speed: 105 }, { name: 'Rocket', speed: 120 },
];

// Each race has five racers. Coming 1st unlocks the next race.
export const RACES = [
  { name: 'Backyard', length: 200, prize: 12 },
  { name: 'Street', length: 250, prize: 40 },
  { name: 'Country', length: 350, prize: 150 },
  { name: 'Safari', length: 500, prize: 600 },
  { name: 'Highway', length: 700, prize: 2500 },
  { name: 'Sky', length: 900, prize: 10000 },
].map((race, i) => ({ ...race, racers: RACERS.slice(i * 2, i * 2 + 5) }));

export const PLACES = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const PLACE_SHARE = [1, 0.6, 0.4, 0.2, 0.1, 0.05];
export const prizeFor = (race, place) => Math.max(1, Math.floor(race.prize * PLACE_SHARE[place - 1]));
export const placeAtSpeed = (race, speed) => 1 + race.racers.filter((r) => r.speed > speed).length;

// ---------- The world ----------

export const GYM = { minX: -34, maxX: 34, minZ: -8, maxZ: 26 };
export const TREADMILL = { width: 6, depth: 7 };
export const TREADMILLS = [0, -12, 12, -24, 24].map((x) => ({ x, z: 14 }));
export const onTreadmill = (x, z) => TREADMILLS.some((t) =>
  Math.abs(x - t.x) <= TREADMILL.width / 2 && Math.abs(z - t.z) <= TREADMILL.depth / 2);

// The track is far off to the side. Runners go towards -z from z = 0.
export const TRACK = { x: 300, halfWidth: 15, playerLane: -2.5, lanes: [-12.5, -7.5, 2.5, 7.5, 12.5] };

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const clampGym = (x, z) => ({ x: clamp(x, GYM.minX, GYM.maxX), z: clamp(z, GYM.minZ, GYM.maxZ) });
export const clampTrack = (race, x, z) => ({
  x: clamp(x, TRACK.x - TRACK.halfWidth, TRACK.x + TRACK.halfWidth),
  z: clamp(z, -race.length, 0),
});
