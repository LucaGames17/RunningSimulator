import * as THREE from 'three';
import {
  WORLD, TRACK, FINISH_Z, RACE_LENGTH, RACE_PAD, TREADMILL, TREADMILLS, MAX_TREADMILL, SHOES, PLACES, START_SPEED,
  runSpeed, walkSpeed, treadmillTop, treadmillCost, prizeFor, botsFor, onTreadmill, clampMove,
} from './rules.js';
import { paint, box, label, discard, createRunner } from './models.js';

const $ = (id) => document.getElementById(id);
const format = (n) => (n < 10000 ? String(Math.floor(n))
  : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));

// ---------- Saved progress (kept in this browser) ----------

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
let stats = { speed: START_SPEED, money: 0, treadmill: 1, shoes: 0, round: 1, ...load('runner3-save') };
const mySpeed = () => runSpeed(stats.speed, stats.shoes);

// ---------- Scene ----------

const SKY = 0x8ecbff;
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 150, 420);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a80, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(30, 60, 20);
scene.add(sun);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const white = paint(0xffffff);
const navy = paint(0x24466f);
box(700, 1, 700, paint(0x5fb35c), 0, -1.1, -100, scene);

// Gym. The back wall is far enough behind you to leave room for the camera
const BACK_WALL = WORLD.maxZ + 16;
{
  const width = WORLD.maxX - WORLD.minX + 6;
  box(width, 1, BACK_WALL, paint(0xd9e2ec), 0, -0.5, BACK_WALL / 2, scene);
  box(width + 2, 6, 1, navy, 0, 3, BACK_WALL, scene);
  for (const s of [-1, 1]) box(1, 6, BACK_WALL, navy, s * (width / 2 + 0.5), 3, BACK_WALL / 2, scene);
}
const LEVEL_COLORS = [0x4aa3ff, 0x2fc9a0, 0x7ac943, 0xffc933, 0xff9130, 0xff4d6d, 0xe04fd0, 0xa05bff, 0x5b6cff, 0x35e0ff, 0xffffff, 0xffe14d];
const treadmillPaint = paint(LEVEL_COLORS[0]);
const beltCanvas = document.createElement('canvas');
beltCanvas.width = beltCanvas.height = 64;
const beltCtx = beltCanvas.getContext('2d');
beltCtx.fillStyle = '#262b36';
beltCtx.fillRect(0, 0, 64, 64);
beltCtx.fillStyle = '#515a70';
beltCtx.fillRect(0, 0, 64, 12);
const beltMap = new THREE.CanvasTexture(beltCanvas);
beltMap.wrapS = beltMap.wrapT = THREE.RepeatWrapping;
beltMap.repeat.set(1, 4);
beltMap.colorSpace = THREE.SRGBColorSpace;
{
  const beltPaint = new THREE.MeshLambertMaterial({ map: beltMap });
  for (const { x, z } of TREADMILLS) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    box(TREADMILL.width, 0.3, TREADMILL.depth, treadmillPaint, 0, 0.1, 0, g);
    const belt = new THREE.Mesh(new THREE.PlaneGeometry(TREADMILL.width - 1.4, TREADMILL.depth - 0.4), beltPaint);
    belt.rotation.x = -Math.PI / 2;
    belt.position.y = 0.27;
    g.add(belt);
    for (const s of [-1, 1]) box(0.3, 3, 0.3, treadmillPaint, s * 2.7, 1.6, -3.2, g);
    box(TREADMILL.width, 1, 0.4, treadmillPaint, 0, 3.2, -3.2, g);
    const sign = label(['Treadmill'], 1.1);
    sign.position.set(0, 5, -3.2);
    g.add(sign);
  }
}

// Track, from the gym door to past the finish
{
  const end = FINISH_Z - 20;
  const width = TRACK.halfWidth * 2;
  box(width + 2, 0.1, -end, paint(0xc8553d), 0, -0.05, end / 2, scene);
  for (let i = -3; i <= 3; i++) box(0.2, 0.04, RACE_LENGTH + 15, white, i * 5, 0.02, (TRACK.startZ + end) / 2 + 2.5, scene);
  box(width, 0.05, 0.7, white, 0, 0.03, TRACK.startZ - 1, scene);
  for (const s of [-1, 1]) box(1, 9, 1, navy, s * 16.5, 4.5, FINISH_Z - 1, scene);
  for (let i = 0; i < 17; i++) {
    for (let j = 0; j < 2; j++) box(2, 1, 0.8, paint((i + j) % 2 ? 0x111111 : 0xffffff), (i - 8) * 2, 8 + j, FINISH_Z - 1, scene);
  }
  const sign = label(['FINISH'], 3.5);
  sign.position.set(0, 11.5, FINISH_Z - 1);
  scene.add(sign);
  for (let d = 25; d < RACE_LENGTH; d += 25) {
    const marker = label([`${d}m`], 1.6);
    marker.position.set(TRACK.halfWidth + 2.5, 2, TRACK.startZ - d);
    scene.add(marker);
  }
}

// Stands full of fans
{
  const fans = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1.3, 0.9), new THREE.MeshLambertMaterial(), 420);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (const s of [-1, 1]) {
    for (let row = 0; row < 3; row++) box(3, 1.5 * (row + 1), RACE_LENGTH, paint(0xaab6c4), s * (21 + row * 3), 0.75 * (row + 1), TRACK.startZ - RACE_LENGTH / 2, scene);
  }
  for (let i = 0; i < fans.count; i++) {
    const row = i % 3;
    const side = i % 2 ? 1 : -1;
    fans.setMatrixAt(i, matrix.makeTranslation(side * (21 + row * 3), 1.5 * (row + 1) + 0.6, TRACK.startZ - 1 - Math.floor(i / 6) * 1.4 - Math.random() * 0.4));
    fans.setColorAt(i, color.setHSL(Math.random(), 0.7, 0.6));
  }
  fans.frustumCulled = false;
  scene.add(fans);
}

// The rectangle you walk into to race
const padPaint = new THREE.MeshBasicMaterial({ color: 0x35ff7a, transparent: true, opacity: 0.85 });
const raceSign = label(['RACE', 'Walk in to start'], 1.5, '#b9ffc0');
{
  const { x, z, width, depth } = RACE_PAD;
  box(width, 0.08, depth, padPaint, x, 0.06, z, scene);
  for (const s of [-1, 1]) {
    box(width, 0.12, 0.3, white, x, 0.08, z + s * depth / 2, scene);
    box(0.3, 0.12, depth, white, x + s * width / 2, 0.08, z, scene);
  }
  raceSign.position.set(x, 5.5, z);
  scene.add(raceSign);
}

// ---------- State ----------

let ws;
let myId = null;
let epoch = 0;
let playerName = '';
let full = false;
let yaw = 0;
let pitch = 0.32;
const runners = new Map();
const me = { x: 0, y: 0, z: 22, r: 0, vy: 0, pace: 0 };
let race = null; // { goAt, bots: [{ runner, speed }] }
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

function toast(text) {
  const el = document.createElement('div');
  el.textContent = text;
  $('toasts').append(el);
  setTimeout(() => el.remove(), 2600);
}

// ---------- Racing ----------

function beginRace({ round, bots, countdown }) {
  endRace();
  race = {
    round,
    goAt: performance.now() + countdown,
    bots: bots.map(({ name, speed }, i) => {
      const runner = createRunner(i * 3 + round + 1, [name, `${speed.toFixed(1)} m/s`], speed > mySpeed() ? '#ffb3a8' : '#b9ffc0');
      Object.assign(runner, { x: TRACK.botLanes[i], z: TRACK.startZ });
      scene.add(runner.root);
      return { runner, speed };
    }),
  };
  yaw = 0;
  me.r = 0;
}

function endRace() {
  race?.bots.forEach(({ runner }) => discard(runner.root));
  race = null;
}

const raceTime = () => Math.max(0, (performance.now() - race.goAt) / 1000);

function showResult(m) {
  endRace();
  keys.clear();
  $('resultTitle').textContent = `${PLACES[m.place - 1]} place!`;
  $('resultPrize').textContent = `+$${format(m.prize)}`;
  const rows = [...m.bots].reverse().map((b) => ({ name: b.name, seconds: RACE_LENGTH / b.speed }));
  rows.splice(m.place - 1, 0, { name: 'You', seconds: m.seconds, me: true });
  $('resultList').replaceChildren(...rows.map((row, i) => {
    const li = document.createElement('li');
    li.className = row.me ? 'me' : '';
    const right = document.createElement('span');
    right.textContent = `${row.seconds === null ? 'Not finished' : `${row.seconds.toFixed(2)}s`}  $${format(prizeFor(m.round, i + 1))}`;
    li.append(row.name, right);
    return li;
  }));
  $('resultUnlock').textContent = m.nextRound ? `Round ${m.round + 1} unlocked: faster bots, bigger prizes!`
    : m.place > 1 ? 'Upgrade your treadmill and train to come 1st' : 'You beat the fastest bots in the game!';
  $('result').hidden = false;
  $('closeResult').focus();
}

// ---------- Connection ----------

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => send({ t: 'join', name: playerName, save: stats });
  ws.onmessage = (event) => handle(JSON.parse(event.data));
  ws.onclose = () => {
    myId = null;
    endRace();
    for (const [id, runner] of runners) { discard(runner.root); runners.delete(id); }
    $('count').textContent = '';
    $('banner').textContent = full ? 'Server is full, retrying...' : 'Connecting...';
    full = false;
    setTimeout(connect, 2000);
  };
}

function handle(m) {
  if (m.t === 'welcome') {
    myId = m.id;
    epoch = m.epoch;
    Object.assign(me, { x: m.x, y: 0, z: m.z, vy: 0 });
  } else if (m.t === 'teleport') {
    epoch = m.epoch;
    me.x = m.x;
    me.z = m.z;
  } else if (m.t === 'stats') {
    const { t, ...rest } = m;
    stats = rest;
    store('runner3-save', stats);
    showStats();
  } else if (m.t === 'race') beginRace(m);
  else if (m.t === 'result') showResult(m);
  else if (m.t === 'toast') toast(m.text);
  else if (m.t === 'full') full = true;
  else if (m.t === 'state') {
    const seen = new Set();
    for (const p of m.players) {
      seen.add(p.id);
      let runner = runners.get(p.id);
      if (!runner) {
        runner = Object.assign(createRunner(p.id, [p.name]), { x: p.x, y: p.y, z: p.z, r: p.r });
        scene.add(runner.root);
        runners.set(p.id, runner);
      }
      runner.target = p;
      runner.shoe.color.set(SHOES[p.shoes].color);
    }
    for (const [id, runner] of runners) if (!seen.has(id)) { discard(runner.root); runners.delete(id); }
    showBoard(m.players);
  }
}

// ---------- HUD ----------

function fillButton(button, title, detail) {
  const small = document.createElement('small');
  small.textContent = detail;
  button.replaceChildren(title, small);
}

function showStats() {
  $('money').textContent = `$${format(stats.money)}`;
  $('speed').textContent = `${mySpeed().toFixed(1)} m/s`;
  $('round').textContent = `Round ${stats.round}, 1st wins $${format(prizeFor(stats.round, 1))}`;
  treadmillPaint.color.set(LEVEL_COLORS[stats.treadmill - 1]);
  const maxed = stats.treadmill >= MAX_TREADMILL;
  const cost = treadmillCost(stats.treadmill);
  const top = (level) => treadmillTop(level).toFixed(1);
  $('treadmill').disabled = maxed || stats.money < cost;
  fillButton($('treadmill'), maxed ? 'Best treadmill' : `Upgrade treadmill $${format(cost)}`,
    maxed ? `Trains up to ${top(stats.treadmill)} m/s` : `Trains up to ${top(stats.treadmill + 1)} m/s, now ${top(stats.treadmill)}`);
  const next = SHOES[stats.shoes + 1];
  $('shoes').disabled = !next || stats.money < next.cost;
  fillButton($('shoes'), next ? `${next.name} $${format(next.cost)}` : 'Best shoes',
    next ? `Run ${Math.round(next.boost * 100)}% faster` : SHOES[stats.shoes].name);
}

let boardAt = 0;
function showBoard(list) {
  if (performance.now() - boardAt < 500) return;
  boardAt = performance.now();
  $('board').replaceChildren(...[...list].sort((a, b) => b.speed - a.speed).slice(0, 8).map((p) => {
    const li = document.createElement('li');
    const right = document.createElement('span');
    right.textContent = `${p.speed.toFixed(1)} m/s`;
    li.append(p.name, right);
    return li;
  }));
}

function showBanner() {
  for (const id of ['treadmill', 'shoes']) $(id).hidden = Boolean(race);
  $('leave').hidden = !race;
  raceSign.visible = !race;
  let text;
  let count = '';
  if (race) {
    const wait = (race.goAt - performance.now()) / 1000;
    const dist = TRACK.startZ - me.z;
    const place = race.bots.filter((b) => Math.min(RACE_LENGTH + 5, b.speed * raceTime()) > dist).length;
    count = wait > 0 ? String(Math.ceil(wait)) : wait > -0.8 ? 'GO!' : '';
    text = wait > 0 ? 'Get ready!' : `${PLACES[place]} place, ${Math.floor(dist)} of ${RACE_LENGTH}m`;
  } else if (stats.speed >= treadmillTop(stats.treadmill) - 0.001) {
    text = stats.treadmill < MAX_TREADMILL ? 'Treadmill maxed! Win money to upgrade' : 'You are at top speed!';
  } else text = onTreadmill(me.x, me.z) ? 'Training! Stay here to get faster' : 'Step on a treadmill to train';
  $('count').textContent = count;
  $('banner').textContent = text;
}

// ---------- Input ----------

const keys = new Set();
const busy = () => !$('join').hidden || !$('result').hidden;
const jump = () => { if (me.y === 0) me.vy = 13; };
addEventListener('keydown', (e) => {
  if (busy()) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.code === 'Space') jump();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
const look = { id: null, x: 0, y: 0 };
const view = $('view');
view.addEventListener('pointerdown', (e) => {
  view.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch' && e.clientX < innerWidth / 2 && stick.id === null) {
    Object.assign(stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
    $('stick').hidden = false;
    $('stick').style.left = `${e.clientX}px`;
    $('stick').style.top = `${e.clientY}px`;
    $('stick').firstElementChild.style.transform = '';
  } else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
});
view.addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) {
    const dx = e.clientX - stick.x0;
    const dy = e.clientY - stick.y0;
    const scale = 1 / Math.max(50, Math.hypot(dx, dy));
    stick.x = dx * scale;
    stick.y = dy * scale;
    $('stick').firstElementChild.style.transform = `translate(${stick.x * 45}px, ${stick.y * 45}px)`;
  } else if (e.pointerId === look.id) {
    yaw -= (e.clientX - look.x) * 0.005;
    pitch = Math.min(1.2, Math.max(0.08, pitch + (e.clientY - look.y) * 0.004));
    look.x = e.clientX;
    look.y = e.clientY;
  }
});
const release = (e) => {
  if (e.pointerId === stick.id) {
    Object.assign(stick, { id: null, x: 0, y: 0 });
    $('stick').hidden = true;
  } else if (e.pointerId === look.id) look.id = null;
};
view.addEventListener('pointerup', release);
view.addEventListener('pointercancel', release);

const button = (id, action) => $(id).addEventListener('click', (e) => {
  action();
  e.currentTarget.blur(); // so Space jumps instead of pressing the button again
});
button('closeResult', () => { $('result').hidden = true; });
button('treadmill', () => send({ t: 'treadmill' }));
button('shoes', () => send({ t: 'shoes' }));
button('leave', () => { endRace(); send({ t: 'leave' }); });
button('jump', jump);

const savedName = load('runner3-name');
if (typeof savedName === 'string') $('name').value = savedName;
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  playerName = $('name').value.trim();
  store('runner3-name', playerName);
  $('name').blur();
  $('join').hidden = true;
  $('hud').hidden = false;
  showStats();
  connect();
});

// ---------- Main loop ----------

function moveMe(dt) {
  const held = (...codes) => codes.some((c) => keys.has(c));
  let ix = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + stick.x;
  let iz = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp') + stick.y;
  const size = Math.hypot(ix, iz);
  if (size > 1) { ix /= size; iz /= size; }
  me.pace = 0;
  const waiting = race && performance.now() < race.goAt;
  if (size > 0.1 && !waiting && !busy()) {
    const pace = race ? mySpeed() : walkSpeed(stats.speed, stats.shoes);
    const dx = (ix * Math.cos(yaw) + iz * Math.sin(yaw)) * pace * dt;
    const dz = (-ix * Math.sin(yaw) + iz * Math.cos(yaw)) * pace * dt;
    const to = clampMove(Boolean(race), me.x + dx, me.z + dz);
    Object.assign(me, to);
    me.r = Math.atan2(-dx, -dz);
    me.pace = pace * Math.min(1, size);
  }
  me.vy -= 35 * dt;
  me.y = Math.max(0, me.y + me.vy * dt);
  if (me.y === 0) me.vy = 0;
}

function poseRunner(runner, pace, dt) {
  runner.root.position.set(runner.x, runner.y + (onTreadmill(runner.x, runner.z) ? 0.27 : 0), runner.z);
  runner.root.rotation.y = runner.r;
  runner.phase += dt * Math.min(26, 6 + pace * 0.35);
  const swing = pace > 0.5 ? Math.sin(runner.phase) * Math.min(1.1, 0.5 + pace * 0.02) : 0;
  runner.legs[0].rotation.x = runner.arms[1].rotation.x = swing;
  runner.legs[1].rotation.x = runner.arms[0].rotation.x = -swing;
}

const turnTowards = (from, to, ease) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * ease;

let lastFrame = performance.now();
let sentAt = 0;
let finishSent = false;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (myId !== null) {
    moveMe(dt);
    const atFinish = Boolean(race) && me.z <= FINISH_Z;
    if (now - sentAt > 60 || (atFinish && !finishSent)) {
      sentAt = now;
      finishSent = atFinish;
      send({ t: 'move', x: me.x, y: me.y, z: me.z, r: me.r, epoch });
    }
    showBanner();
  }

  if (race) {
    for (const { runner, speed } of race.bots) {
      const dist = speed * raceTime();
      runner.z = TRACK.startZ - Math.min(RACE_LENGTH + 5, dist);
      poseRunner(runner, dist > 0 && dist < RACE_LENGTH + 5 ? speed * 3 : 0, dt);
    }
  }

  const ease = 1 - Math.exp(-12 * dt);
  for (const [id, runner] of runners) {
    const { target } = runner;
    let pace;
    if (id === myId) {
      if (target.isTraining && !me.pace && !race) me.r = turnTowards(me.r, 0, ease);
      Object.assign(runner, { x: me.x, y: me.y, z: me.z, r: me.r });
      pace = me.pace;
    } else {
      const dx = target.x - runner.x;
      const dz = target.z - runner.z;
      const far = Math.hypot(dx, dz) > 60;
      pace = far ? 0 : Math.hypot(dx, dz) * 12;
      runner.x += dx * (far ? 1 : ease);
      runner.z += dz * (far ? 1 : ease);
      runner.y += (target.y - runner.y) * ease;
      runner.r = turnTowards(runner.r, target.isTraining && pace < 1 ? 0 : target.r, ease);
    }
    if (target.isTraining) pace = Math.max(pace, target.speed);
    poseRunner(runner, pace * 3, dt);
  }
  beltMap.offset.y = (beltMap.offset.y + dt * (1 + stats.treadmill * 0.35)) % 1;

  const distance = 13;
  camera.position.set(
    me.x + Math.sin(yaw) * Math.cos(pitch) * distance,
    2.5 + me.y * 0.5 + Math.sin(pitch) * distance,
    me.z + Math.cos(yaw) * Math.cos(pitch) * distance);
  // Stay inside the gym walls
  camera.position.x = Math.max(WORLD.minX - 2, Math.min(WORLD.maxX + 2, camera.position.x));
  camera.position.z = Math.min(BACK_WALL - 1.5, camera.position.z);
  camera.lookAt(me.x, 2.8 + me.y * 0.5, me.z);
  const fov = 65 + Math.min(30, race ? Math.max(0, me.pace - 5) * 1.4 : 0);
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});
