import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import WebSocket from 'ws';
import {
  WORLDS, TREADMILLS, RACE_PAD, FINISH_Z, SHOES, SAFETY_CAP, START_SPEED,
  botSpeed, treadmillCost, trainPerSecond, runSpeed, botsFor, placeAtSpeed, prizeFor,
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
    for (const path of ['/', '/game.js', '/models.js', '/scene.js', '/vendor/three.module.js']) assert.equal(await get(path), 200);
    assert.equal(await get('/..%2fserver.js'), 404);
    assert.equal(await get('/%'), 404);
  });

  test('training never stops making you faster, and upgrades speed it up', async (t) => {
    const port = await startServer(t);
    const [a, b, idle] = await Promise.all([
      join(t, port, 'A', { speed: 500 }), join(t, port, 'B', { speed: 500, treadmill: 10 }), join(t, port, 'Idle')]);
    await Promise.all([a, b].map((p) => p.run(TREADMILLS[0].x, TREADMILLS[0].z, 8)));
    const before = [a.stats.speed, b.stats.speed];
    await sleep(2000);
    const gained = [a.stats.speed - before[0], b.stats.speed - before[1]];
    assert.ok(gained[0] > 0.1 && gained[1] > gained[0] * 8, `gained ${gained}`); // level 10 is ten times as good
    assert.equal(idle.stats.speed, START_SPEED);
  });

  test('speed hacks, early starts and bad messages are rejected', async (t) => {
    const port = await startServer(t);
    const p = await join(t, port, 'Cheater', { speed: 1e99, money: -5, treadmill: 9999, shoes: 1.5, round: 'x' });
    assert.deepEqual([p.stats.speed, p.stats.money, p.stats.treadmill, p.stats.shoes, p.stats.round],
      [1e12, 0, SAFETY_CAP, 1, 1]);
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

  // A late round is quick to run, and has the smallest gaps between runners
  const ROUND = 6;
  const late = { speed: botSpeed(ROUND), round: ROUND };
  const race = async (t, save, pace) => {
    const p = await join(t, await startServer(t), 'Racer', save);
    await p.startRace();
    assert.equal(p.race.bots.length, 5);
    if (pace) await p.run(p.x, FINISH_Z, pace);
    while (!p.result) await sleep(20);
    await sleep(100);
    return p;
  };

  test('with too little training you come 4th, even if you claim to be faster', async (t) => {
    const p = await race(t, late, late.speed * 1.13);
    assert.deepEqual([p.result.place, p.stats.money], [4, prizeFor(ROUND, 4)]);
    assert.ok(p.z > RACE_PAD.z + RACE_PAD.depth, 'back outside the rectangle');
  });

  test('train more and you come 1st, which opens the next round', async (t) => {
    const speed = botSpeed(ROUND + 1);
    const p = await race(t, { ...late, speed }, speed);
    assert.deepEqual([p.result.place, p.result.nextRound, p.stats.money, p.stats.round], [1, true, prizeFor(ROUND, 1), ROUND + 1]);
  });

  test('racing still works at a huge speed', async (t) => {
    const p = await race(t, { speed: 400, round: 22 }, 400);
    assert.equal(p.result.place, 1);
    assert.equal(p.teleports, 2, 'only to the start line and back');
  });

  test('not finishing counts as last', async (t) => {
    const p = await race(t, late, null);
    assert.deepEqual([p.result.place, p.result.seconds, p.stats.money], [6, null, prizeFor(ROUND, 6)]);
  });

  test('someone slower than every bot is last, but still gets to finish', async (t) => {
    assert.equal(placeAtSpeed(botsFor(1), START_SPEED), 6); // like a brand-new player
    const p = await race(t, { speed: 14, round: ROUND }, 14);
    assert.equal(p.result.place, 6);
    assert.ok(p.result.seconds > 7, `took ${p.result.seconds}`);
  });

  test('worlds unlock at their speed, and pay and train more', async (t) => {
    const port = await startServer(t);
    const beach = WORLDS[1].speed;
    const [slow, fast, liar] = await Promise.all([
      join(t, port, 'Slow', { speed: beach - 0.1 }), join(t, port, 'Fast', { speed: beach, treadmill: 10 }),
      join(t, port, 'Liar', { speed: beach, world: 4 })]);
    assert.equal(liar.stats.world, 0);
    for (const p of [slow, fast]) for (const world of [99, -1, 'x', 2, 1]) p.send({ t: 'world', world });
    await sleep(300);
    assert.deepEqual([slow.stats.world, fast.stats.world], [0, 1]);
    assert.equal(fast.state.players.find((p) => p.id === fast.id).world, 1);
    await fast.run(TREADMILLS[0].x, TREADMILLS[0].z, 8);
    const before = fast.stats.speed;
    await sleep(2000);
    const gained = fast.stats.speed - before; // about 3 in the Beach, 2 in the Stadium
    assert.ok(gained > 2.5 && gained < 3.5, `gained ${gained}`);
  });

  test('every bot in a world is faster than the speed that unlocks it', () => {
    WORLDS.forEach((world, w) => {
      for (const bot of botsFor(1, w)) assert.ok(bot.speed > world.speed * 1.04, `${bot.speed} in ${world.name}`);
      if (w) for (const key of ['speed', 'bots', 'train', 'prize']) assert.ok(world[key] > WORLDS[w - 1][key]);
    });
  });

  test('winning your way to the next world pays for a few upgrades', () => {
    let money = 0;
    let level = 1;
    for (let w = 0; w < WORLDS.length - 1; w++) {
      const before = level;
      for (let round = 1; botSpeed(round, w) < WORLDS[w + 1].speed; round++) money += prizeFor(round, 1, w);
      while (money >= treadmillCost(level)) money -= treadmillCost(level++);
      assert.ok(level - before >= 1 && level - before <= 4, `${WORLDS[w].name}: level ${before} to ${level}`);
    }
  });

  test('worlds have their own rounds, bots and prizes', async (t) => {
    const speed = botSpeed(2, 2); // enough to win round 1 in Snow
    const p = await race(t, { speed, world: 2, round: 9 }, speed);
    assert.deepEqual(p.result.bots, botsFor(1, 2));
    assert.deepEqual([p.result.place, p.result.world, p.stats.money], [1, 2, WORLDS[2].prize]);
    assert.deepEqual(p.stats.rounds, [9, 1, 2, 1, 1]);
  });

  test('being just faster than the best bot wins, even in the fastest world', async (t) => {
    const speed = botsFor(1, 4)[4].speed * 1.01;
    const p = await race(t, { speed, world: 4 }, speed);
    assert.equal(p.result.place, 1);
  });

  test('you arrive in a new world in last place', async (t) => {
    const p = await race(t, { speed: WORLDS[2].speed, world: 2 }, WORLDS[2].speed);
    assert.equal(p.result.place, 6);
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

  test('every round has slower and faster bots, and training a bit more gets you to 1st', () => {
    for (let round = 1; round <= 60; round++) {
      const bots = botsFor(round);
      assert.equal(new Set(bots.map((b) => b.name)).size, 5);
      assert.equal(placeAtSpeed(bots, botSpeed(round)), 4);
      assert.equal(placeAtSpeed(bots, botSpeed(round + 1)), 1);
      for (let place = 2; place <= 6; place++) assert.ok(prizeFor(round, place) < prizeFor(round, place - 1));
      assert.ok(trainPerSecond(round + 1) > trainPerSecond(round));
    }
    for (let i = 1; i < SHOES.length; i++) assert.ok(runSpeed(10, i) > runSpeed(10, i - 1));
  });
});
