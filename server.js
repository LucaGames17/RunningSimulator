import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  TIERS, SHOES, GATES, TRACK, FIRST_PLACE_BONUS, TRAIN_PER_SECOND, MONEY_PER_WIN,
  SPEED_TRACK, RACES, PLACES, onSpeedTrack, placeAtSpeed, raceReward,
  topSpeed, rebirthCost, gainMultiplier, treadmillAt, clampMove,
} from './public/rules.js';

const PORT = process.env.PORT || 3000;
const WAIT_SECONDS = Number(process.env.WAIT_SECONDS) || 25;
const RACE_SECONDS = Number(process.env.RACE_SECONDS) || 20;
const MAX_PLAYERS = 40;
const TICK_MS = 80;

// ---------- Web pages ----------

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const VENDOR = path.join(ROOT, 'node_modules', 'three', 'build');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  try {
    let url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') url = '/index.html';
    const vendor = url.startsWith('/vendor/');
    const base = vendor ? VENDOR : PUBLIC;
    const file = path.join(base, vendor ? url.slice('/vendor'.length) : url);
    const type = TYPES[path.extname(file)];
    if (!file.startsWith(base + path.sep) || !type) throw new Error('not found');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
});

// ---------- Game ----------

const players = new Map();
let nextId = 1;
const race = { phase: 'wait', endsAt: Date.now() + WAIT_SECONDS * 1000 };

const send = (p, msg) => {
  if (p.ws.readyState === 1) p.ws.send(JSON.stringify(msg));
};
const broadcast = (msg) => {
  const text = JSON.stringify(msg);
  for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(text);
};
const savedNumber = (n, max) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0);

// Epoch lets us ignore moves the browser sent before it heard about a teleport
function teleport(p, x, z) {
  p.x = x;
  p.z = z;
  p.epoch++;
  p.trialAt = 0;
  send(p, { t: 'teleport', x, z, epoch: p.epoch });
}

const sendStats = (p) => {
  p.dirty = false;
  send(p, {
    t: 'stats', speed: Math.floor(p.speed), money: Math.floor(p.money),
    wins: p.wins, rebirths: p.rebirths, level: p.level, shoes: p.shoes, unlocked: p.unlocked, pick: p.pick,
  });
};

function addWins(p, wins) {
  p.wins += wins;
  p.money += wins * MONEY_PER_WIN;
  p.dirty = true;
}

function move(p, m) {
  if (m.epoch !== p.epoch) return;
  if (![m.x, m.y, m.z, m.r].every(Number.isFinite)) return;
  const now = Date.now();
  const top = topSpeed(p.speed, p.shoes) * 1.15;
  // Distance allowance builds up over time, with a little slack for lag
  p.allowance = Math.min(top * 0.8, p.allowance + top * (now - p.movedAt) / 1000);
  p.movedAt = now;
  const to = clampMove(p, m.x, m.z, race.phase === 'run');
  const dist = Math.hypot(to.x - p.x, to.z - p.z);
  if (dist > p.allowance + 0.5) return teleport(p, p.x, p.z);
  p.allowance = Math.max(0, p.allowance - dist);
  p.x = to.x;
  p.z = to.z;
  p.y = Math.min(6, Math.max(0, m.y));
  p.r = m.r;
  if (Math.hypot(to.x - m.x, to.z - m.z) > 0.5) teleport(p, p.x, p.z);

  if (onSpeedTrack(p)) return runTrial(p, now);
  if (race.phase !== 'run') return;
  p.best = Math.max(p.best, TRACK.startZ - p.z);
  while (p.gate < GATES.length && p.best >= GATES[p.gate].at) {
    addWins(p, GATES[p.gate].wins);
    send(p, { t: 'toast', text: `${GATES[p.gate].at}m! +${GATES[p.gate].wins} wins, +$${GATES[p.gate].wins * MONEY_PER_WIN}` });
    p.gate++;
  }
}

const toSpeedTrack = (p) => teleport(p, SPEED_TRACK.x + 1.5 + Math.random() * 2, 8);

// Choose which unlocked animal race to run
function pickRace(p, n) {
  if (p.trialAt || !Number.isInteger(n) || n < 0 || n > p.unlocked) return;
  p.pick = n;
  p.dirty = true;
}

// The unlocked race that should pay this player the most
function suggestRace(p) {
  const top = topSpeed(p.speed, p.shoes);
  const pay = RACES.slice(0, p.unlocked + 1).map((r) => raceReward(r, placeAtSpeed(r, top), top));
  pickRace(p, pay.indexOf(Math.max(...pay)));
}

// Average speed since the start, which decides the finishing place
const trialSpeed = (p, now) => SPEED_TRACK.length / Math.max(0.001, (now - p.trialAt) / 1000);

function finishTrial(p, now) {
  const race = RACES[p.pick];
  const speed = trialSpeed(p, now);
  const place = placeAtSpeed(race, speed);
  const reward = raceReward(race, place, Math.min(speed, topSpeed(p.speed, p.shoes)));
  p.money += reward;
  p.dirty = true;
  toSpeedTrack(p);
  send(p, { t: 'trial', running: false });
  send(p, { t: 'toast', text: `${PLACES[place - 1]} place! ${reward ? `+$${reward}` : 'No money this time'}` });
  if (place === 1 && p.pick === p.unlocked && RACES[p.pick + 1]) {
    p.unlocked++;
    send(p, { t: 'toast', text: `${RACES[p.unlocked].name} race unlocked!` });
    suggestRace(p);
  }
}

// Called on every move: crossing the start line starts the clock
function runTrial(p, now) {
  const dist = SPEED_TRACK.startZ - p.z;
  if (!p.trialAt) {
    if (dist <= 0) return;
    p.trialAt = now;
    send(p, { t: 'trial', running: true });
  } else if (dist < 0) {
    p.trialAt = 0;
    send(p, { t: 'trial', running: false });
  } else if (dist >= SPEED_TRACK.length) finishTrial(p, now);
}

function rebirth(p) {
  if (p.speed < rebirthCost(p.rebirths)) return;
  p.speed = 0;
  p.rebirths++;
  sendStats(p);
  send(p, { t: 'toast', text: `Rebirth! Training is now x${gainMultiplier(p.rebirths)}` });
}

function upgrade(p) {
  const next = TIERS[p.level + 1];
  if (!next || p.money < next.cost) return;
  p.money -= next.cost;
  p.level++;
  sendStats(p);
  send(p, { t: 'toast', text: `${next.name} treadmill unlocked! x${next.mult} training` });
}

function buyShoes(p) {
  const next = SHOES[p.shoes + 1];
  if (!next || p.money < next.cost) return;
  p.money -= next.cost;
  p.shoes++;
  sendStats(p);
  send(p, { t: 'toast', text: `${next.name}! You run ${Math.round(next.boost * 100)}% faster` });
}

function goTo(p, place) {
  if (race.phase === 'run' && p.z < TRACK.startZ && !onSpeedTrack(p)) return;
  send(p, { t: 'trial', running: false });
  const x = (Math.random() - 0.5) * 20;
  if (place === 'start') teleport(p, x, -7);
  else if (place === 'gym') teleport(p, x, 4);
  else if (place === 'speed') {
    toSpeedTrack(p);
    suggestRace(p);
  }
}

function startRace() {
  race.phase = 'run';
  race.endsAt = Date.now() + RACE_SECONDS * 1000;
  for (const p of players.values()) {
    p.gate = 0;
    p.best = 0;
  }
}

function endRace() {
  race.phase = 'wait';
  race.endsAt = Date.now() + WAIT_SECONDS * 1000;
  const runners = [...players.values()].filter((p) => p.best > 1).sort((a, b) => b.best - a.best);
  if (runners.length > 1) {
    addWins(runners[0], FIRST_PLACE_BONUS);
  }
  if (runners.length) {
    broadcast({
      t: 'results',
      bonus: runners.length > 1 ? FIRST_PLACE_BONUS : 0,
      top: runners.slice(0, 5).map((p) => ({ name: p.name, dist: Math.floor(p.best) })),
    });
  }
  for (const p of players.values()) {
    if (p.z < TRACK.startZ && !onSpeedTrack(p)) teleport(p, (Math.random() - 0.5) * 20, 4);
  }
}

let last = Date.now();
let ticks = 0;
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(1, (now - last) / 1000);
  last = now;
  if (now >= race.endsAt) race.phase === 'wait' ? startRace() : endRace();

  for (const p of players.values()) {
    const mill = treadmillAt(p.x, p.z);
    p.training = Boolean(mill) && mill.tier <= p.level;
    if (p.training) {
      p.speed += TRAIN_PER_SECOND * TIERS[mill.tier].mult * gainMultiplier(p.rebirths) * dt;
      p.dirty = true;
    }
    // Every animal has finished, so this player is last
    if (p.trialAt && trialSpeed(p, now) < RACES[p.pick].animals[0].speed) finishTrial(p, now);
    if (p.dirty && ticks % 3 === 0) sendStats(p);
  }
  ticks++;

  const round = (n) => Math.round(n * 100) / 100;
  broadcast({
    t: 'state',
    race: { phase: race.phase, left: Math.max(0, race.endsAt - now) },
    players: [...players.values()].map((p) => ({
      id: p.id, name: p.name, x: round(p.x), y: round(p.y), z: round(p.z), r: round(p.r),
      speed: Math.floor(p.speed), wins: p.wins, training: p.training, shoes: p.shoes,
    })),
  });
}, TICK_MS);

// ---------- Connections ----------

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });

function join(ws, m) {
  if (players.size >= MAX_PLAYERS) {
    ws.send(JSON.stringify({ t: 'full' }));
    ws.close();
    return null;
  }
  const id = nextId++;
  const name = String(m.name ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 16) || `Runner ${id}`;
  const save = m.save && typeof m.save === 'object' ? m.save : {};
  const p = {
    id, ws, name,
    x: (Math.random() - 0.5) * 20, y: 0, z: 4, r: 0,
    speed: savedNumber(save.speed, 1e12),
    money: savedNumber(save.money, 1e12),
    level: savedNumber(save.level, TIERS.length - 1),
    shoes: savedNumber(save.shoes, SHOES.length - 1),
    unlocked: savedNumber(save.unlocked, RACES.length - 1),
    wins: savedNumber(save.wins, 1e9),
    rebirths: savedNumber(save.rebirths, 100),
    epoch: 0, allowance: 5, movedAt: Date.now(),
    gate: 0, best: 0, trialAt: 0, pick: 0, training: false, dirty: false,
  };
  players.set(id, p);
  send(p, { t: 'welcome', id, x: p.x, z: p.z, epoch: p.epoch });
  sendStats(p);
  return p;
}

wss.on('connection', (ws) => {
  let player = null;
  let budget = 60;
  const refill = setInterval(() => { budget = 60; }, 1000);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    if (budget-- <= 0) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!player) {
      if (m.t === 'join') player = join(ws, m);
    } else if (m.t === 'move') move(player, m);
    else if (m.t === 'rebirth') rebirth(player);
    else if (m.t === 'upgrade') upgrade(player);
    else if (m.t === 'shoes') buyShoes(player);
    else if (m.t === 'pick') pickRace(player, m.race);
    else if (m.t === 'goto') goTo(player, m.place);
  });
  ws.on('close', () => {
    clearInterval(refill);
    if (player) players.delete(player.id);
  });
});

// Drop connections that vanished without saying goodbye
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 20000);

server.listen(PORT, '0.0.0.0', () => console.log(`Running Simulator on http://localhost:${server.address().port}`));
