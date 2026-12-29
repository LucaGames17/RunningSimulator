import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  SHOES, WORLDS, START_SPEED, SAFETY_CAP, RACE_LENGTH, TRACK, FINISH_Z,
  runSpeed, walkSpeed, trainPerSecond, treadmillCost,
  rebirthBonus, rebirthSpeed, botsFor, placeAtSpeed, prizeFor, onTreadmill, onRacePad, clampMove,
} from './public/rules.js';

const PORT = process.env.PORT || 3000;
const COUNTDOWN_MS = 3000;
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

// ---------- Players ----------

const players = new Map();
let nextId = 1;

const send = (p, msg) => {
  if (p.ws.readyState === 1) p.ws.send(JSON.stringify(msg));
};
const speedOf = (p) => runSpeed(p.speed, p.shoes);

function sendStats(p) {
  p.dirty = false;
  send(p, {
    t: 'stats', speed: p.speed, money: p.money,
    treadmill: p.treadmill, shoes: p.shoes, world: p.world, rebirths: p.rebirths,
  });
}

// The epoch lets us ignore moves the browser sent before it heard about a teleport
function teleport(p, x, z) {
  p.x = x;
  p.z = z;
  p.epoch++;
  p.allowance = 1;
  p.movedAt = Date.now();
  send(p, { t: 'teleport', x, z, epoch: p.epoch });
}

function backToGym(p) {
  p.bots = null;
  teleport(p, (Math.random() - 0.5) * 6, 0);
}

function move(p, m) {
  if (m.epoch !== p.epoch || ![m.x, m.y, m.z, m.r].every(Number.isFinite)) return;
  const now = Date.now();
  if (p.bots && now < p.goAt) return;
  const top = (p.bots ? speedOf(p) : walkSpeed(p.speed, p.shoes)) * 1.15;
  // How far you may have moved builds up over time, with some slack for lag
  p.allowance = Math.min(top * 0.8, p.allowance + top * (now - p.movedAt) / 1000);
  p.movedAt = now;
  const to = clampMove(Boolean(p.bots), m.x, m.z);
  const dist = Math.hypot(to.x - p.x, to.z - p.z);
  if (dist > p.allowance + 0.5) return teleport(p, p.x, p.z);
  p.allowance = Math.max(0, p.allowance - dist);
  Object.assign(p, { x: to.x, z: to.z, y: Math.min(6, Math.max(0, m.y)), r: m.r });
  if (p.bots && p.z <= FINISH_Z) finishRace(p, now);
  else if (!p.bots && onRacePad(p.x, p.z)) startRace(p);
}

// ---------- The race ----------

function startRace(p) {
  p.bots = botsFor(p.world);
  teleport(p, TRACK.playerLane, TRACK.startZ);
  p.goAt = Date.now() + COUNTDOWN_MS;
  p.movedAt = p.goAt;
  p.allowance = 1 + speedOf(p) * 0.1; // very fast runners cover a lot of ground between messages
  p.pingAt = Date.now();
  p.ws.ping(); // measures lag, so a slow connection doesn't cost you places
  send(p, { t: 'race', bots: p.bots, countdown: COUNTDOWN_MS });
}

// Time lost between frames and messages. Fast races last under half a second, so it
// would cost you places. Your speed is still capped at your real speed in finishRace.
const TIMING_SLACK_MS = 100;
const raceSeconds = (p, now) => Math.max(0.001, (now - p.goAt - p.lag - TIMING_SLACK_MS) / 1000);

function finishRace(p, now) {
  const { bots } = p;
  const finished = p.z <= FINISH_Z;
  const speed = Math.min(speedOf(p), RACE_LENGTH / raceSeconds(p, now));
  const place = finished ? placeAtSpeed(bots, speed) : bots.length + 1;
  const prize = prizeFor(place, p.world, p.rebirths);
  p.money += prize;
  sendStats(p);
  backToGym(p);
  send(p, { t: 'result', bots, world: p.world, place, prize, seconds: finished ? RACE_LENGTH / speed : null });
}

// ---------- Worlds ----------

function visitWorld(p, n) {
  if (p.bots || n === p.world || !WORLDS[n] || speedOf(p) < WORLDS[n].speed) return;
  p.world = n;
  sendStats(p);
  teleport(p, (Math.random() - 0.5) * 6, 22);
}

// ---------- Rebirths ----------

function rebirth(p) {
  if (p.bots || p.rebirths >= SAFETY_CAP || speedOf(p) < rebirthSpeed(p.rebirths)) return;
  Object.assign(p, { speed: START_SPEED, money: 0, treadmill: 1, shoes: 0, world: 0, rebirths: p.rebirths + 1 });
  sendStats(p);
  teleport(p, (Math.random() - 0.5) * 6, 22);
  send(p, { t: 'reborn', bonus: rebirthBonus(p.rebirths) });
}

// ---------- Shop ----------

function buyTreadmill(p) {
  const cost = treadmillCost(p.treadmill);
  if (p.treadmill >= SAFETY_CAP || p.money < cost) return;
  p.money -= cost;
  p.treadmill++;
  sendStats(p);
  send(p, { t: 'toast', text: `Treadmill level ${p.treadmill}! +${Number(trainPerSecond(p.treadmill, p.world, p.rebirths).toFixed(2))} m/s every second` });
}

function buyShoes(p) {
  const next = SHOES[p.shoes + 1];
  if (!next || p.money < next.cost) return;
  p.money -= next.cost;
  p.shoes++;
  sendStats(p);
  send(p, { t: 'toast', text: `${next.name}! You run ${Math.round(next.boost * 100)}% faster` });
}

// ---------- Main loop ----------

let last = Date.now();
let ticks = 0;
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(1, (now - last) / 1000);
  last = now;
  ticks++;
  const round = (n) => Math.round(n * 100) / 100;
  for (const p of players.values()) {
    p.isTraining = !p.bots && onTreadmill(p.x, p.z);
    if (p.isTraining) {
      p.speed += trainPerSecond(p.treadmill, p.world, p.rebirths) * dt;
      p.dirty = true;
    }
    // Everyone has had time to finish, so stop waiting
    if (p.bots && raceSeconds(p, now) > RACE_LENGTH / Math.min(p.bots[0].speed, speedOf(p)) + 3) finishRace(p, now);
    if (p.dirty && ticks % 3 === 0) sendStats(p);
  }
  const text = JSON.stringify({
    t: 'state',
    players: [...players.values()].map((p) => ({
      id: p.id, name: p.name, x: round(p.x), y: round(p.y), z: round(p.z), r: round(p.r),
      speed: round(speedOf(p)), shoes: p.shoes, isTraining: p.isTraining, world: p.world, rebirths: p.rebirths,
    })),
  });
  for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(text);
}, TICK_MS);

// ---------- Connections ----------

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
const saved = (n, min, max) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min);
const savedInt = (n, min, max) => Math.floor(saved(n, min, max));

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
    id, ws, name, x: (Math.random() - 0.5) * 6, y: 0, z: 22, r: 0,
    speed: saved(save.speed, START_SPEED, 1e12),
    money: savedInt(save.money, 0, 1e60),
    treadmill: savedInt(save.treadmill, 1, SAFETY_CAP),
    shoes: savedInt(save.shoes, 0, SHOES.length - 1),
    world: savedInt(save.world, 0, WORLDS.length - 1),
    rebirths: savedInt(save.rebirths, 0, SAFETY_CAP),
    bots: null, goAt: 0, lag: 0, pingAt: 0,
    epoch: 0, allowance: 5, movedAt: Date.now(), isTraining: false, dirty: false,
  };
  if (speedOf(p) < WORLDS[p.world].speed) p.world = 0;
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
  ws.on('pong', () => {
    ws.alive = true;
    if (player?.pingAt) {
      player.lag = Math.min(300, Date.now() - player.pingAt);
      player.pingAt = 0;
    }
  });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    if (budget-- <= 0) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!player) {
      if (m.t === 'join') player = join(ws, m);
    } else if (m.t === 'move') move(player, m);
    else if (m.t === 'world') visitWorld(player, m.world);
    else if (m.t === 'rebirth') rebirth(player);
    else if (m.t === 'leave') { if (player.bots) backToGym(player); }
    else if (m.t === 'treadmill') buyTreadmill(player);
    else if (m.t === 'shoes') buyShoes(player);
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
