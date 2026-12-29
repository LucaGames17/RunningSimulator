import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import WebSocket from 'ws';
import {
  TREADMILLS, RACE_PAD, FINISH_Z, SHOES, ROUNDS, MAX_TREADMILL, START_SPEED,
  treadmillTop, treadmillCost, trainPerSecond, runSpeed, botsFor, placeAtSpeed, prizeFor,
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
  // Walk into the rectangle, then wait for the countdown
  p.startRace = async () => {
    await p.run(RACE_PAD.x, RACE_PAD.z, 8);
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

  test('training stops at the top speed of the treadmill until you upgrade it', async (t) => {
    const port = await startServer(t);
    const near = treadmillTop(1) - 0.05;
    const [p, idle] = await Promise.all([join(t, port, 'P', { speed: near, money: treadmillCost(1) }), join(t, port, 'Idle')]);
    await p.run(TREADMILLS[0].x, TREADMILLS[0].z, 8);
    await sleep(1200);
    assert.equal(p.stats.speed, treadmillTop(1));
    p.send({ t: 'treadmill' });
    await sleep(700);
    assert.ok(p.stats.speed > treadmillTop(1));
    assert.equal(idle.stats.speed, START_SPEED);
  });

  test('speed hacks, early starts and bad messages are rejected', async (t) => {
    const port = await startServer(t);
    const p = await join(t, port, 'Cheater', { speed: 9999, money: -5, treadmill: 999, shoes: 1.5, round: 'x' });
    assert.deepEqual([p.stats.speed, p.stats.money, p.stats.treadmill, p.stats.shoes, p.stats.round],
      [treadmillTop(MAX_TREADMILL), 0, MAX_TREADMILL, 1, 1]);
    p.ws.send('null');
    p.ws.send('not json');
    p.move(RACE_PAD.x, RACE_PAD.z); // jumps straight to the rectangle
    await sleep(200);
    assert.equal(p.teleports, 1);
    assert.equal(p.race, null);
    await p.run(RACE_PAD.x, RACE_PAD.z, 8);
    while (!p.race) await sleep(10);
    const { z } = p;
    p.move(p.x, z - 5); // before GO
    await sleep(200);
    assert.equal(p.state.players[0].z, z);
  });

  // The last round is quickest to run, and has the smallest gaps between runners
  const lastRound = { treadmill: ROUNDS, speed: treadmillTop(ROUNDS), round: ROUNDS };
  const race = async (t, save, pace) => {
    const p = await join(t, await startServer(t), 'Racer', save);
    await p.startRace();
    assert.equal(p.race.bots.length, 5);
    if (pace) await p.run(p.x, FINISH_Z, pace);
    while (!p.result) await sleep(20);
    await sleep(100);
    return p;
  };

  test('without the upgrade you come 4th, even if you claim to be faster', async (t) => {
    const p = await race(t, lastRound, lastRound.speed * 1.13);
    assert.deepEqual([p.result.place, p.stats.money], [4, prizeFor(ROUNDS, 4)]);
    assert.ok(p.z > RACE_PAD.z + RACE_PAD.depth, 'back outside the rectangle');
  });

  test('with the upgrade you come 1st', async (t) => {
    const speed = treadmillTop(MAX_TREADMILL);
    const p = await race(t, { ...lastRound, treadmill: MAX_TREADMILL, speed }, speed);
    assert.deepEqual([p.result.place, p.stats.money, p.stats.round], [1, prizeFor(ROUNDS, 1), ROUNDS]);
  });

  test('coming 1st opens the next round', async (t) => {
    const p = await race(t, { treadmill: 12, speed: treadmillTop(12), round: 5 }, 22);
    assert.deepEqual([p.result.place, p.result.nextRound, p.stats.round], [1, true, 6]);
  });

  test('not finishing counts as last', async (t) => {
    const p = await race(t, lastRound, null);
    assert.deepEqual([p.result.place, p.result.seconds, p.stats.money], [6, null, prizeFor(ROUNDS, 6)]);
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

  test('every round has slower and faster bots, and one upgrade gets you to 1st', () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const bots = botsFor(round);
      assert.equal(new Set(bots.map((b) => b.name)).size, 5);
      assert.equal(placeAtSpeed(bots, treadmillTop(round)), 4);
      assert.equal(placeAtSpeed(bots, treadmillTop(round + 1)), 1);
      for (let place = 2; place <= 6; place++) assert.ok(prizeFor(round, place) < prizeFor(round, place - 1));
      assert.ok(trainPerSecond(round + 1) > trainPerSecond(round));
      const races = treadmillCost(round) / prizeFor(round, 4);
      assert.ok(races > 2 && races < 7, `${races} races to afford upgrade ${round}`);
    }
    for (let i = 1; i < SHOES.length; i++) assert.ok(runSpeed(10, i) > runSpeed(10, i - 1));
  });
});
