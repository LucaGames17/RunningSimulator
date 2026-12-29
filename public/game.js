import * as THREE from 'three';
import {
  GYM, TRACK, TREADMILL, TREADMILLS, RACES, PLACES, SHOES, MAX_TREADMILL,
  topSpeed, treadmillCost, TREADMILL_TOP, maxTraining, prizeFor, onTreadmill, clampGym, clampTrack,
} from './rules.js';
import { paint, box, label, discard, createRunner, createRacer, animateRacer } from './models.js';

const $ = (id) => document.getElementById(id);
const format = (n) => (n < 10000 ? String(Math.floor(n))
  : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));

// ---------- Saved progress (kept in this browser) ----------

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
let stats = { training: 0, money: 0, treadmill: 1, shoes: 0, unlocked: 0, ...load('runner2-save') };
const mySpeed = () => topSpeed(stats.training, stats.shoes);

// ---------- Scene ----------

const SKY = 0xffd9a8;
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 120, 450);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8a70, 2.3));
const sun = new THREE.DirectionalLight(0xfff0d8, 1.8);
sun.position.set(30, 60, 20);
scene.add(sun);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const LONGEST = Math.max(...RACES.map((r) => r.length));
box(1100, 1, LONGEST + 900, paint(0x8fc866), 150, -1.1, -LONGEST / 2, scene);

// Gym
const TIER_COLORS = [0x4aa3ff, 0x2fc9a0, 0x7ac943, 0xffc933, 0xff9130, 0xff4d6d, 0xe04fd0, 0xa05bff, 0x5b6cff, 0x35e0ff, 0xffffff, 0xffe14d];
const treadmillPaint = paint(TIER_COLORS[0]);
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
{
  const width = GYM.maxX - GYM.minX;
  const depth = GYM.maxZ - GYM.minZ;
  const midZ = (GYM.maxZ + GYM.minZ) / 2;
  box(width + 4, 1, depth + 4, paint(0xe9dcc9), 0, -0.5, midZ, scene);
  const wall = paint(0x6a4fa3);
  box(width + 6, 7, 1, wall, 0, 3.5, GYM.maxZ + 2, scene);
  for (const s of [-1, 1]) box(1, 7, depth + 5, wall, s * (GYM.maxX + 2), 3.5, midZ, scene);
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
    for (const s of [-1, 1]) box(0.3, 3, 0.3, treadmillPaint, s * 2.7, 1.6, 3.2, g);
    box(TREADMILL.width, 1, 0.4, treadmillPaint, 0, 3.2, 3.2, g);
  }
}

// Track
const white = paint(0xffffff);
box(TRACK.halfWidth * 2 + 2, 0.1, LONGEST + 60, paint(0xb5523b), TRACK.x, -0.06, -LONGEST / 2, scene);
for (let i = -3; i <= 3; i++) box(0.2, 0.04, LONGEST + 40, white, TRACK.x + i * 5, 0.02, -LONGEST / 2, scene);
box(TRACK.halfWidth * 2, 0.05, 0.8, white, TRACK.x, 0.03, -1.4, scene);
const finish = new THREE.Group();
for (const s of [-1, 1]) box(1, 11, 1, paint(0x2b1d4b), s * 16.5, 5.5, 0, finish);
for (let i = 0; i < 17; i++) for (let j = 0; j < 2; j++) box(2, 1, 0.8, paint((i + j) % 2 ? 0x111111 : 0xffffff), (i - 8) * 2, 10 + j, 0, finish);
const finishSign = label(['FINISH'], 5);
finishSign.position.y = 14.5;
finish.add(finishSign);
finish.position.x = TRACK.x;
scene.add(finish);
{
  const count = 160;
  const trunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 4, 1), paint(0x8a5a35), count);
  const leaves = new THREE.InstancedMesh(new THREE.BoxGeometry(5, 5, 5), paint(0x4f9e45), count);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const x = TRACK.x + (i % 2 ? 1 : -1) * (23 + Math.random() * 35);
    const z = 10 - (i / count) * (LONGEST + 60);
    trunks.setMatrixAt(i, matrix.makeTranslation(x, 1.4, z));
    leaves.setMatrixAt(i, matrix.makeTranslation(x, 5.5, z));
  }
  trunks.frustumCulled = leaves.frustumCulled = false;
  scene.add(trunks, leaves);
}

// ---------- State ----------

let ws;
let myId = null;
let epoch = 0;
let playerName = '';
let full = false;
let yaw = Math.PI;
let pitch = 0.32;
const runners = new Map();
const me = { x: 0, y: 0, z: 3, r: 0, vy: 0, pace: 0 };
let race = null; // { n, info, goAt, racers }
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

function toast(text) {
  const el = document.createElement('div');
  el.textContent = text;
  $('toasts').append(el);
  setTimeout(() => el.remove(), 2600);
}

// ---------- Racing ----------

function beginRace(n, countdown) {
  endRace();
  const info = RACES[n];
  race = { n, info, goAt: performance.now() + countdown, racers: info.racers.map((r) => createRacer(r, mySpeed())) };
  race.racers.forEach((racer, i) => {
    racer.root.position.set(TRACK.x + TRACK.lanes[i], 0, 0);
    scene.add(racer.root);
  });
  finish.position.z = -info.length - 1;
  yaw = 0;
  me.r = 0;
  showPanel(null);
}

function endRace() {
  race?.racers.forEach((racer) => discard(racer.root));
  race = null;
}

const raceTime = () => Math.max(0, (performance.now() - race.goAt) / 1000);
const racerDistance = (racer) => Math.min(race.info.length + 6, racer.speed * raceTime());

function showResult(m) {
  endRace();
  yaw = Math.PI;
  const info = RACES[m.race];
  $('resultTitle').textContent = `${PLACES[m.place - 1]} place!`;
  $('resultPrize').textContent = `+$${format(m.prize)}`;
  const rows = [...info.racers].reverse().map((r) => ({ name: r.name, seconds: info.length / r.speed }));
  rows.splice(m.place - 1, 0, { name: 'You', seconds: m.seconds, me: true });
  $('resultList').replaceChildren(...rows.map((row, i) => {
    const li = document.createElement('li');
    li.className = row.me ? 'me' : '';
    const right = document.createElement('span');
    right.textContent = `${row.seconds === null ? 'Not finished' : `${row.seconds.toFixed(1)}s`}  $${format(prizeFor(info, i + 1))}`;
    li.append(row.name, right);
    return li;
  }));
  $('resultUnlock').textContent = m.unlocks ? `You unlocked the ${RACES[m.race + 1].name} race!`
    : m.place > 1 ? 'Upgrade your treadmill and train to get a better place' : '';
  $('again').textContent = m.unlocks ? 'Next race' : 'Race again';
  $('again').onclick = () => { showPanel(null); send({ t: 'race', race: m.unlocks ? m.race + 1 : m.race }); };
  showPanel('result');
}

function showPanel(id) {
  $('races').hidden = id !== 'races';
  $('result').hidden = id !== 'result';
  if (id) keys.clear();
}

function openRaces() {
  const speed = mySpeed();
  $('mySpeed').textContent = `You run ${speed.toFixed(1)} m/s`;
  $('raceList').replaceChildren(...RACES.map((info, n) => {
    const button = document.createElement('button');
    const prize = document.createElement('b');
    const small = document.createElement('small');
    button.disabled = n > stats.unlocked;
    prize.textContent = `1st wins $${format(info.prize)}`;
    small.textContent = button.disabled ? `Come 1st in ${RACES[n - 1].name} to unlock`
      : [['Slower', false], ['Faster', true]].map(([word, faster]) => {
        const names = info.racers.filter((r) => (r.speed > speed) === faster).map((r) => r.name);
        return `${word} than you: ${names.join(', ') || 'nobody'}`;
      }).join('\n');
    button.append(info.name, prize, small);
    button.onclick = () => { showPanel(null); send({ t: 'race', race: n }); };
    return button;
  }));
  showPanel('races');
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
    store('runner2-save', stats);
    showStats();
  } else if (m.t === 'race') beginRace(m.race, m.countdown);
  else if (m.t === 'result') showResult(m);
  else if (m.t === 'toast') toast(m.text);
  else if (m.t === 'full') full = true;
  else if (m.t === 'state') {
    const seen = new Set();
    for (const p of m.players) {
      seen.add(p.id);
      let runner = runners.get(p.id);
      if (!runner) {
        runner = Object.assign(createRunner(p.id, p.name), { x: p.x, y: p.y, z: p.z, r: p.r });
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
  treadmillPaint.color.set(TIER_COLORS[stats.treadmill - 1]);
  const maxed = stats.treadmill >= MAX_TREADMILL;
  const cost = treadmillCost(stats.treadmill);
  $('treadmill').disabled = maxed || stats.money < cost;
  fillButton($('treadmill'), maxed ? 'Best treadmill' : `Upgrade treadmill $${format(cost)}`,
    maxed ? `Level ${stats.treadmill}` : `Top speed ${TREADMILL_TOP[stats.treadmill - 1]} to ${TREADMILL_TOP[stats.treadmill]} m/s`);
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
  for (const id of ['race', 'treadmill', 'shoes']) $(id).hidden = Boolean(race);
  $('leave').hidden = !race;
  if (race) {
    const wait = (race.goAt - performance.now()) / 1000;
    $('count').textContent = wait > 0 ? Math.ceil(wait) : wait > -0.8 ? 'GO!' : '';
    const place = race.racers.filter((r) => racerDistance(r) > -me.z).length;
    $('banner').textContent = wait > 0 ? `${race.info.name} race: get ready!`
      : `${PLACES[place]} place, ${Math.floor(-me.z)} of ${race.info.length}m`;
  } else {
    $('count').textContent = '';
    $('banner').textContent = stats.training >= maxTraining(stats.treadmill)
      ? (stats.treadmill < MAX_TREADMILL ? 'Maxed out! Race to buy an upgrade' : 'You are at top speed!')
      : onTreadmill(me.x, me.z) ? 'Training! Stay here to get faster' : 'Step on a treadmill to train';
  }
}

// ---------- Input ----------

const keys = new Set();
const busy = () => !$('join').hidden || !$('races').hidden || !$('result').hidden;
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
button('race', openRaces);
button('closeRaces', () => showPanel(null));
button('closeResult', () => showPanel(null));
button('treadmill', () => send({ t: 'treadmill' }));
button('shoes', () => send({ t: 'shoes' }));
button('leave', () => { endRace(); yaw = Math.PI; send({ t: 'gym' }); });
button('jump', jump);

const savedName = load('runner2-name');
if (typeof savedName === 'string') $('name').value = savedName;
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  playerName = $('name').value.trim();
  store('runner2-name', playerName);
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
    const pace = race ? mySpeed() : Math.min(mySpeed(), 18); // full speed is too much indoors
    const dx = (ix * Math.cos(yaw) + iz * Math.sin(yaw)) * pace * dt;
    const dz = (-ix * Math.sin(yaw) + iz * Math.cos(yaw)) * pace * dt;
    const to = race ? clampTrack(race.info, me.x + dx, me.z + dz) : clampGym(me.x + dx, me.z + dz);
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
    const atFinish = Boolean(race) && me.z <= -race.info.length;
    if (now - sentAt > 60 || (atFinish && !finishSent)) {
      sentAt = now;
      finishSent = atFinish;
      send({ t: 'move', x: me.x, y: me.y, z: me.z, r: me.r, epoch });
    }
    showBanner();
  }

  if (race) {
    for (const racer of race.racers) {
      const dist = racerDistance(racer);
      racer.root.position.z = -dist;
      animateRacer(racer, dist > 0 && dist < race.info.length + 6, dt);
    }
  }

  const ease = 1 - Math.exp(-12 * dt);
  for (const [id, runner] of runners) {
    const { target } = runner;
    let pace;
    if (id === myId) {
      if (target.isTraining && !me.pace && !race) me.r = turnTowards(me.r, Math.PI, ease);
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
      runner.r = turnTowards(runner.r, target.isTraining && pace < 1 ? Math.PI : target.r, ease);
    }
    if (target.isTraining) pace = Math.max(pace, target.speed);
    poseRunner(runner, pace, dt);
  }
  beltMap.offset.y = (beltMap.offset.y - dt * (1 + stats.treadmill * 0.35)) % 1;

  const distance = 13;
  camera.position.set(
    me.x + Math.sin(yaw) * Math.cos(pitch) * distance,
    2.5 + me.y * 0.5 + Math.sin(pitch) * distance,
    me.z + Math.cos(yaw) * Math.cos(pitch) * distance);
  camera.lookAt(me.x, 2.8 + me.y * 0.5, me.z);
  const fov = 65 + Math.min(30, Math.max(0, me.pace - 15) * 0.35);
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});
