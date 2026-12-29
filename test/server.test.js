import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import WebSocket from 'ws';
import { TREADMILLS, TIERS, SHOES, topSpeed, MONEY_PER_WIN, RACES, runSpeed, placeAtSpeed, raceReward } from '../public/rules.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(t, env = {}) {
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0', ...env }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  const [line] = await once(child.stdout, 'data');
  return String(line).match(/localhost:(\d+)/)[1];
}

async function join(t, port, name, save) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  t.after(() => ws.terminate());
  const p = { ws, x: 0, z: 0, epoch: 0, teleports: 0, stats: null, state: null, results: null };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'welcome' || m.t === 'teleport') Object.assign(p, { x: m.x, z: m.z, epoch: m.epoch });
    if (m.t === 'welcome') p.id = m.id;
    if (m.t === 'teleport') p.teleports++;
    if (m.t === 'stats') p.stats = m;
    if (m.t === 'state') p.state = m;
    if (m.t === 'results') p.results = m;
  });
  p.send = (m) => ws.send(JSON.stringify(m));
  p.move = (x, z) => { p.x = x; p.z = z; p.send({ t: 'move', x, y: 0, z, r: 0, epoch: p.epoch }); };
  // Walk at a legal pace, stopping early if the server teleports us
  p.walk = async (x, z, pace = 9) => {
    const { epoch } = p;
    while (p.epoch === epoch) {
      const d = Math.hypot(x - p.x, z - p.z);
      const step = Math.min(d, pace * 0.05);
      if (d < 0.01) return;
      p.move(p.x + (x - p.x) / d * step, p.z + (z - p.z) / d * step);
      await sleep(50);
    }
  };
  await once(ws, 'open');
  p.send({ t: 'join', name, save });
  while (!p.stats || !p.state) await sleep(10);
  return p;
}

// Each test has its own server, so they can run side by side
describe('server', { concurrency: true, timeout: 30000 }, () => {

test('serves the game but nothing outside public', async (t) => {
  const port = await startServer(t);
  const get = (path) => fetch(`http://localhost:${port}${path}`).then((r) => r.status);
  assert.equal(await get('/'), 200);
  assert.equal(await get('/game.js'), 200);
  assert.equal(await get('/vendor/three.module.js'), 200);
  assert.equal(await get('/..%2fserver.js'), 404);
  assert.equal(await get('/%'), 404);
});

test('unlocked treadmills train, locked ones do not', async (t) => {
  const port = await startServer(t);
  const p = await join(t, port, 'Trainer');
  const free = TREADMILLS.find((m) => m.tier === 0);
  const locked = TREADMILLS.find((m) => m.tier === 1);
  await p.walk(locked.x, locked.z);
  await sleep(500);
  assert.equal(p.stats.speed, 0);
  await p.walk(free.x, free.z);
  await sleep(1200);
  assert.ok(p.stats.speed >= 3, `speed was ${p.stats.speed}`);
  assert.equal(p.stats.money, 0, 'training gives speed, not money');
});

test('speed hacks and bad messages are rejected', async (t) => {
  const port = await startServer(t);
  const p = await join(t, port, 'Cheater');
  p.ws.send('null');
  p.ws.send('not json');
  p.send({ t: 'move', x: null, y: 0, z: 5, r: 0, epoch: p.epoch });
  p.move(40, 45);
  await sleep(300);
  assert.equal(p.teleports, 1);
  const seen = p.state.players.find((o) => o.id === p.id);
  assert.ok(Math.abs(seen.x) <= 10 && seen.z === 4);
});

test('a race opens the gate, awards wins, and returns everyone', async (t) => {
  const port = await startServer(t, { WAIT_SECONDS: '2', RACE_SECONDS: '5' });
  const fast = await join(t, port, 'Fast', { speed: 1000 });
  const slow = await join(t, port, 'Slow');
  fast.send({ t: 'goto', place: 'start' });
  slow.send({ t: 'goto', place: 'start' });
  await sleep(300);
  fast.move(fast.x, -14);
  await sleep(200);
  assert.ok(fast.z >= -10, 'barrier should be closed before the race');
  while (fast.state.race.phase !== 'run') await sleep(20);
  await Promise.all([fast.walk(fast.x, -125, runSpeed(1000) * 0.9), slow.walk(slow.x, -30)]);
  while (!fast.results) await sleep(20);
  await sleep(400);
  assert.equal(fast.results.top[0].name, 'Fast');
  assert.equal(fast.stats.wins, 1 + 5);
  assert.equal(fast.stats.money, 6 * MONEY_PER_WIN);
  assert.equal(slow.stats.wins, 0);
  assert.ok(fast.z > 0 && slow.z > 0, 'runners return to the gym');
});

test('rebirth needs enough speed, then resets it', async (t) => {
  const port = await startServer(t);
  const p = await join(t, port, 'Reborn', { speed: 1500, wins: 7 });
  p.send({ t: 'rebirth' });
  p.send({ t: 'rebirth' });
  await sleep(300);
  assert.deepEqual([p.stats.speed, p.stats.wins, p.stats.rebirths], [0, 7, 1]);
});

test('upgrades need enough money, spend them, and unlock the treadmill', async (t) => {
  const port = await startServer(t);
  const poor = await join(t, port, 'Poor', { money: TIERS[1].cost - 1, wins: 500 });
  const rich = await join(t, port, 'Rich', { money: TIERS[1].cost + 50 });
  poor.send({ t: 'upgrade' });
  rich.send({ t: 'upgrade' });
  rich.send({ t: 'upgrade' });
  await sleep(300);
  assert.deepEqual([poor.stats.money, poor.stats.level], [TIERS[1].cost - 1, 0]);
  assert.deepEqual([rich.stats.money, rich.stats.level], [50, 1]);
  const bronze = TREADMILLS.find((m) => m.tier === 1);
  await Promise.all([poor.walk(bronze.x, bronze.z), rich.walk(bronze.x, bronze.z)]);
  await sleep(600);
  assert.equal(poor.stats.speed, 0);
  assert.ok(rich.stats.speed > 0);
});

test('coming 2nd pays half and does not unlock the next race', async (t) => {
  const port = await startServer(t);
  const p = await join(t, port, 'Second', { speed: 1e6, unlocked: 4 });
  p.send({ t: 'goto', place: 'speed' });
  await sleep(300);
  p.send({ t: 'pick', race: 4 });
  await sleep(300);
  await p.walk(p.x, -301, 66); // between the Antelope (60) and the Cheetah (72)
  await sleep(300);
  assert.deepEqual([p.stats.money, p.stats.unlocked], [RACES[4].money / 2, 4]);
});

test('shoes need enough money and are bought one at a time', async (t) => {
  const port = await startServer(t);
  const poor = await join(t, port, 'Poor', { money: SHOES[1].cost - 1 });
  const rich = await join(t, port, 'Rich', { money: SHOES[1].cost + 5 });
  poor.send({ t: 'shoes' });
  rich.send({ t: 'shoes' });
  rich.send({ t: 'shoes' });
  await sleep(300);
  assert.deepEqual([poor.stats.money, poor.stats.shoes], [SHOES[1].cost - 1, 0]);
  assert.deepEqual([rich.stats.money, rich.stats.shoes], [5, 1]);
  assert.equal(rich.state.players.find((p) => p.id === rich.id).shoes, 1);
});

test('each pair of shoes is faster than the last', () => {
  for (let i = 1; i < SHOES.length; i++) assert.ok(topSpeed(100, i) > topSpeed(100, i - 1));
});

test('there are five treadmills, one of each kind', () => {
  assert.deepEqual(TREADMILLS.map((m) => m.tier), [0, 1, 2, 3, 4]);
});

test('a brand-new player comes 2nd in the first race, and 4th pays nothing', () => {
  assert.equal(placeAtSpeed(RACES[0], runSpeed(0)), 2);
  assert.ok(raceReward(RACES[0], 3, 10) > 0);
  assert.equal(raceReward(RACES[0], 4, 10), 0);
  for (const race of RACES) {
    const speeds = race.animals.map((a) => a.speed);
    assert.deepEqual(speeds, [...speeds].sort((x, y) => x - y), 'listed slow, medium, fast');
  }
});

test('1st place pays and unlocks the next race, last place does not', async (t) => {
  // A group race is running at the same time and must not be affected
  const port = await startServer(t, { WAIT_SECONDS: '0.2', RACE_SECONDS: '30' });
  const fast = await join(t, port, 'Fast', { speed: 1e6 });
  const slow = await join(t, port, 'Slow', { unlocked: 5 });
  fast.send({ t: 'goto', place: 'speed' });
  slow.send({ t: 'goto', place: 'speed' });
  await sleep(400);
  assert.ok(fast.x > 100 && slow.x > 100);
  slow.send({ t: 'pick', race: 5 });
  fast.send({ t: 'pick', race: 3 }); // still locked
  await sleep(300);
  assert.deepEqual([slow.stats.pick, fast.stats.pick], [5, 0]);
  await Promise.all([fast.walk(fast.x, -301, runSpeed(1e6) * 0.9), slow.walk(slow.x, -5)]);
  await sleep(2500);
  assert.deepEqual([fast.stats.unlocked, fast.stats.wins], [1, 0]);
  const most = raceReward(RACES[0], 1, runSpeed(1e6));
  assert.ok(fast.stats.money > 2 * RACES[0].money && fast.stats.money <= most, `won ${fast.stats.money}`);
  assert.deepEqual([slow.stats.unlocked, slow.stats.money], [5, 0]);
  assert.ok(fast.z === 8 && slow.z === 8, 'both return to the start');
});

});
