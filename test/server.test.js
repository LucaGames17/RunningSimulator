import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import WebSocket from 'ws';
import {
  TREADMILLS, SHOES, RACES, RACERS, MAX_TREADMILL, TREADMILL_TOP, maxTraining, treadmillCost, trainPerSecond, topSpeed, prizeFor, placeAtSpeed, START_SPEED,
} from '../public/rules.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(t) {
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  const [line] = await once(child.stdout, 'data');
  return String(line).match(/localhost:(\d+)/)[1];
}

async function join(t, port, name, save) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  t.after(() => ws.terminate());
  const p = { ws, x: 0, z: 0, epoch: 0, teleports: 0, stats: null, state: null, race: null, result: null };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'welcome' || m.t === 'teleport') Object.assign(p, { x: m.x, z: m.z, epoch: m.epoch });
    if (m.t === 'welcome') p.id = m.id;
    if (m.t === 'teleport') p.teleports++;
    if (['stats', 'state', 'race', 'result'].includes(m.t)) p[m.t] = m;
  });
  p.send = (m) => ws.send(JSON.stringify(m));
  p.move = (x, z) => { p.x = x; p.z = z; p.send({ t: 'move', x, y: 0, z, r: 0, epoch: p.epoch }); };
  // Runs at a set pace by the clock, stopping if the server teleports us
  p.run = async (x, z, pace) => {
    const { epoch, x: x0, z: z0 } = p;
    const total = Math.hypot(x - x0, z - z0);
    const start = Date.now();
    while (p.epoch === epoch) {
      const part = Math.min(1, (Date.now() - start) / 1000 * pace / total);
      p.move(x0 + (x - x0) * part, z0 + (z - z0) * part);
      if (part === 1) return;
      await sleep(30);
    }
  };
  p.startRace = async (n) => {
    p.send({ t: 'race', race: n });
    while (!p.race) await sleep(10);
    await sleep(p.race.countdown + 20);
  };
  await once(ws, 'open');
  p.send({ t: 'join', name, save });
  while (!p.stats || !p.state) await sleep(10);
  return p;
}

// Each test has its own server, so they can run side by side
describe('game', { concurrency: true, timeout: 30000 }, () => {
  test('serves the game but nothing outside public', async (t) => {
    const port = await startServer(t);
    const get = (path) => fetch(`http://localhost:${port}${path}`).then((r) => r.status);
    for (const path of ['/', '/game.js', '/models.js', '/vendor/three.module.js']) assert.equal(await get(path), 200);
    assert.equal(await get('/..%2fserver.js'), 404);
    assert.equal(await get('/%'), 404);
  });

  test('the treadmill makes you faster, and a better one works quicker', async (t) => {
    const port = await startServer(t);
    const [a, b, idle] = await Promise.all([join(t, port, 'A'), join(t, port, 'B', { treadmill: 4 }), join(t, port, 'Idle')]);
    const mill = TREADMILLS[0];
    await Promise.all([a.run(mill.x, mill.z, 9), b.run(mill.x, mill.z, 9)]);
    const before = [a.stats.training, b.stats.training];
    await sleep(1500);
    const gained = [a.stats.training - before[0], b.stats.training - before[1]];
    assert.ok(gained[0] > 3 && gained[1] > gained[0] * 3, `gained ${gained}`);
    assert.equal(idle.stats.training, 0);
  });

  test('speed hacks, early starts and bad messages are rejected', async (t) => {
    const port = await startServer(t);
    const p = await join(t, port, 'Cheater', { training: 'lots', money: -5, treadmill: 999, shoes: 1.5 });
    assert.deepEqual([p.stats.training, p.stats.money, p.stats.treadmill, p.stats.shoes], [0, 0, MAX_TREADMILL, 1]);
    p.ws.send('null');
    p.ws.send('not json');
    p.move(30, 25);
    await sleep(200);
    assert.equal(p.teleports, 1);
    p.send({ t: 'race', race: 3 }); // locked
    p.send({ t: 'race', race: 'x' });
    await sleep(200);
    assert.equal(p.race, null);
    p.send({ t: 'race', race: 0 });
    await sleep(300);
    p.move(p.x, -5); // before GO
    await sleep(200);
    assert.equal(p.state.players[0].z, 0);
  });

  test('the treadmill stops at its top speed until you upgrade it', async (t) => {
    const port = await startServer(t);
    const p = await join(t, port, 'Maxed', { training: maxTraining(1) - 1, money: treadmillCost(1) });
    await p.run(TREADMILLS[0].x, TREADMILLS[0].z, 9);
    await sleep(1000);
    assert.equal(p.stats.training, maxTraining(1));
    p.send({ t: 'treadmill' });
    await sleep(700);
    assert.ok(p.stats.training > maxTraining(1));
  });

  test('1st place needs an upgraded treadmill, and unlocks the next race', async (t) => {
    const port = await startServer(t);
    const [level1, level2] = await Promise.all([1, 2].map((n) => join(t, port, `L${n}`, { treadmill: n, training: maxTraining(n) })));
    // Level 1 claims to be faster than it can be
    await Promise.all([[level1, 15.9], [level2, 17.9]].map(async ([p, pace]) => {
      await p.startRace(0);
      await p.run(p.x, -RACES[0].length, pace);
    }));
    await sleep(200);
    assert.deepEqual([level1.result.place, level1.stats.money, level1.stats.unlocked], [2, prizeFor(RACES[0], 2), 0]);
    assert.deepEqual([level2.result.place, level2.stats.money, level2.stats.unlocked], [1, RACES[0].prize, 1]);
    assert.ok(level2.x < 100, 'back in the gym');
  });

  test('a middle place pays less and unlocks nothing', async (t) => {
    const port = await startServer(t);
    const p = await join(t, port, 'Third', { training: 1e6, unlocked: 4 });
    await p.startRace(4);
    await p.run(p.x, -RACES[4].length, 70); // between the Cheetah (64) and the Car (76)
    await sleep(200);
    assert.deepEqual([p.result.place, p.stats.money, p.stats.unlocked], [3, prizeFor(RACES[4], 3), 4]);
  });

  test('not finishing counts as last', async (t) => {
    const port = await startServer(t);
    const p = await join(t, port, 'Last', { unlocked: 5 });
    await p.startRace(5);
    while (!p.result) await sleep(100);
    assert.deepEqual([p.result.place, p.result.seconds], [6, null]);
    assert.equal(p.stats.money, prizeFor(RACES[5], 6));
  });

  test('upgrades and shoes need enough money', async (t) => {
    const port = await startServer(t);
    const price = treadmillCost(1) + SHOES[1].cost;
    const [poor, rich] = await Promise.all([
      join(t, port, 'Poor', { money: treadmillCost(1) - 1 }), join(t, port, 'Rich', { money: price + 3 })]);
    for (const p of [poor, rich]) for (const item of ['treadmill', 'shoes', 'treadmill', 'shoes']) p.send({ t: item });
    await sleep(300);
    assert.deepEqual([poor.stats.money, poor.stats.treadmill, poor.stats.shoes], [treadmillCost(1) - 1, 1, 0]);
    assert.deepEqual([rich.stats.money, rich.stats.treadmill, rich.stats.shoes], [3, 2, 1]);
  });

  test('the balance makes sense', () => {
    const speeds = RACERS.map((r) => r.speed);
    assert.deepEqual(speeds, [...speeds].sort((a, b) => a - b));
    // A new player has things both slower and faster than them
    assert.equal(placeAtSpeed(RACES[0], topSpeed(0, 0)), 3);
    for (const race of RACES) {
      assert.equal(race.racers.length, 5);
      for (let place = 2; place <= 6; place++) assert.ok(prizeFor(race, place) <= prizeFor(race, place - 1));
    }
    for (let i = 1; i < SHOES.length; i++) assert.ok(topSpeed(100, i) > topSpeed(100, i - 1));
    for (let level = 2; level <= MAX_TREADMILL; level++) assert.ok(trainPerSecond(level) > trainPerSecond(level - 1));
    // When you unlock a race there are slower and faster CPUs; two upgrades later you come 1st
    RACES.forEach((race, n) => {
      const speeds = [TREADMILL_TOP[2 * n - 1] ?? START_SPEED, TREADMILL_TOP[2 * n], TREADMILL_TOP[2 * n + 1]];
      const places = speeds.map((speed) => placeAtSpeed(race, speed));
      assert.ok(places[0] > places[1] && places[1] > places[2] && places[2] === 1 && places[0] < 6, `${race.name}: ${places}`);
    });
  });
});
