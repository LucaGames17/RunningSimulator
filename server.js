import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  SHOES, RACES, TRACK, TREADMILL_TOP, MAX_TREADMILL, topSpeed, trainPerSecond, maxTraining, treadmillCost,
  placeAtSpeed, prizeFor, onTreadmill, clampGym, clampTrack,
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
const speedOf = (p) => topSpeed(p.training, p.shoes);

function sendStats(p) {
  p.dirty = false;
  send(p, {
    t: 'stats', training: p.training, money: p.money,
    treadmill: p.treadmill, shoes: p.shoes, unlocked: p.unlocked,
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

function toGym(p) {
  p.race = null;
  teleport(p, (Math.random() - 0.5) * 12, 3);
}

function move(p, m) {
  if (m.epoch !== p.epoch || ![m.x, m.y, m.z, m.r].every(Number.isFinite)) return;
  const now = Date.now();
  if (p.race && now < p.goAt) return;
  const top = speedOf(p) * 1.15;
  // How far you may have moved builds up over time, with some slack for lag
  p.allowance = Math.min(top * 0.8, p.allowance + top * (now - p.movedAt) / 1000);
  p.movedAt = now;
  const to = p.race ? clampTrack(p.race, m.x, m.z) : clampGym(m.x, m.z);
  const dist = Math.hypot(to.x - p.x, to.z - p.z);
  if (dist > p.allowance + 0.5) return teleport(p, p.x, p.z);
  p.allowance = Math.max(0, p.allowance - dist);
  Object.assign(p, { x: to.x, z: to.z, y: Math.min(6, Math.max(0, m.y)), r: m.r });
  if (p.race && p.z <= -p.race.length) finishRace(p, now);
}

// ---------- Races ----------

function startRace(p, n) {
  if (p.race || !Number.isInteger(n) || n < 0 || n > p.unlocked) return;
  p.race = RACES[n];
  teleport(p, TRACK.x + TRACK.playerLane, 0);
  p.goAt = Date.now() + COUNTDOWN_MS;
  p.movedAt = p.goAt;
  p.pingAt = Date.now();
  p.ws.ping(); // measures lag, so a slow connection doesn't cost you places
  send(p, { t: 'race', race: n, countdown: COUNTDOWN_MS });
}

const raceSeconds = (p, now) => Math.max(0.001, (now - p.goAt - p.lag) / 1000);

function finishRace(p, now) {
  const { race } = p;
  const n = RACES.indexOf(race);
  const finished = p.z <= -race.length;
  const speed = Math.min(speedOf(p), race.length / raceSeconds(p, now));
  const place = finished ? placeAtSpeed(race, speed) : race.racers.length + 1;
  const prize = prizeFor(race, place);
  p.money += prize;
  const unlocks = place === 1 && n === p.unlocked && n + 1 < RACES.length;
  if (unlocks) p.unlocked++;
  sendStats(p);
  toGym(p);
  send(p, {
    t: 'result', race: n, place, prize, unlocks,
    seconds: finished ? race.length / speed : null,
  });
}

// ---------- Shop ----------

function buyTreadmill(p) {
  const cost = treadmillCost(p.treadmill);
  if (p.treadmill >= MAX_TREADMILL || p.money < cost) return;
  p.money -= cost;
  p.treadmill++;
  sendStats(p);
  send(p, { t: 'toast', text: `Treadmill level ${p.treadmill}! It can take you to ${TREADMILL_TOP[p.treadmill - 1]} m/s` });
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
    p.isTraining = !p.race && onTreadmill(p.x, p.z);
    const limit = maxTraining(p.treadmill);
    if (p.isTraining && p.training < limit) {
      p.training = Math.min(limit, p.training + trainPerSecond(p.treadmill) * dt);
      p.dirty = true;
    }
    // Everything else has finished, so stop waiting
    if (p.race && raceSeconds(p, now) > p.race.length / p.race.racers[0].speed + 1) finishRace(p, now);
    if (p.dirty && ticks % 3 === 0) sendStats(p);
  }
  const text = JSON.stringify({
    t: 'state',
    players: [...players.values()].map((p) => ({
      id: p.id, name: p.name, x: round(p.x), y: round(p.y), z: round(p.z), r: round(p.r),
      speed: round(speedOf(p)), shoes: p.shoes, isTraining: p.isTraining,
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
    id, ws, name, x: (Math.random() - 0.5) * 12, y: 0, z: 3, r: 0,
    training: saved(save.training, 0, 1e12),
    money: savedInt(save.money, 0, 1e12),
    treadmill: savedInt(save.treadmill, 1, MAX_TREADMILL),
    shoes: savedInt(save.shoes, 0, SHOES.length - 1),
    unlocked: savedInt(save.unlocked, 0, RACES.length - 1),
    race: null, goAt: 0, lag: 0, pingAt: 0,
    epoch: 0, allowance: 5, movedAt: Date.now(), isTraining: false, dirty: false,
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
    else if (m.t === 'race') startRace(player, m.race);
    else if (m.t === 'gym') toGym(player);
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
