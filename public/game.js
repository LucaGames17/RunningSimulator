import * as THREE from 'three';
import {
  GYM, TRACK, TIERS, TIER_X, TREADMILL, TREADMILLS, GATES,
  SHOES, runSpeed, topSpeed, rebirthCost, gainMultiplier, treadmillAt, clampMove,
  SPEED_TRACK, RACES, PACES, PLACES, onSpeedTrack, raceReward,
} from './rules.js';

const $ = (id) => document.getElementById(id);
const format = (n) => (n < 10000 ? String(Math.floor(n))
  : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));

// ---------- Saved progress (kept in this browser) ----------

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
const saved = load('running-sim-save');
let stats = {
  speed: 0, wins: 0, rebirths: 0, level: 0, shoes: 0, pick: 0,
  money: saved?.points ?? 0, // older saves used these names
  unlocked: saved?.rivals ?? 0,
  ...saved,
};

// ---------- Scene ----------

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 120, 420);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xffffff, 0x7a9a70, 2.2));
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

const paint = (color) => new THREE.MeshLambertMaterial({ color });
function box(w, h, d, material, x = 0, y = 0, z = 0, parent = scene) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function label(lines, height, color = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 80 * lines.length;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#14213d';
  ctx.fillStyle = color;
  ctx.font = 'bold 54px system-ui, sans-serif';
  lines.forEach((line, i) => {
    ctx.strokeText(line, 256, 40 + i * 80, 490);
    ctx.fillText(line, 256, 40 + i * 80, 490);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set(height * lines.length * canvas.width / canvas.height, height * lines.length, 1);
  return sprite;
}

function stripes(a, b) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, 64, 12);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// Ground, gym and track
box(700, 1, TRACK.length + 900, paint(0x6cc36a), 0, -1.1, -TRACK.length / 2);
box(GYM.maxX - GYM.minX + 4, 1, GYM.maxZ - GYM.minZ + 2, paint(0xdfe6f2), 0, -0.5, (GYM.maxZ + GYM.minZ) / 2 + 1);
const wall = paint(0x3b5b92);
box(GYM.maxX - GYM.minX + 6, 6, 1, wall, 0, 3, GYM.maxZ + 1.5);
for (const side of [-1, 1]) {
  box(1, 6, GYM.maxZ - GYM.minZ + 3, wall, side * (GYM.maxX + 1.5), 3, (GYM.maxZ + GYM.minZ) / 2 + 0.5);
  box(GYM.maxX - TRACK.halfWidth, 3, 1, wall, side * (GYM.maxX + TRACK.halfWidth + 1) / 2, 1.5, TRACK.startZ - 1);
}

const trackMap = stripes('#c8553d', '#d9694f');
trackMap.repeat.set(1, TRACK.length / 10);
const track = new THREE.Mesh(
  new THREE.PlaneGeometry(TRACK.halfWidth * 2 + 2, TRACK.length + 10),
  new THREE.MeshLambertMaterial({ map: trackMap }));
track.rotation.x = -Math.PI / 2;
track.position.set(0, -0.02, TRACK.startZ - TRACK.length / 2 - 5);
scene.add(track);
const white = paint(0xffffff);
for (let i = -3; i <= 3; i++) box(0.2, 0.04, TRACK.length, white, i * 5, 0, TRACK.startZ - TRACK.length / 2);
box(TRACK.halfWidth * 2, 0.06, 5, paint(0x35c46a), 0, 0.02, -7);

const barrier = box(TRACK.halfWidth * 2, 3, 0.4,
  new THREE.MeshLambertMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.55 }), 0, 1.5, TRACK.startZ - 0.8);

GATES.forEach((gate, i) => {
  const material = paint(new THREE.Color().setHSL(i / GATES.length, 0.8, 0.55));
  const z = TRACK.startZ - gate.at;
  for (const side of [-1, 1]) box(1, 10, 1, material, side * 16, 5, z);
  box(33, 1.6, 1, material, 0, 10, z);
  const sign = label([`${gate.at}m`, `+${gate.wins} wins`], 3);
  sign.position.set(0, 14, z);
  scene.add(sign);
});

// Speed track
{
  const { x, halfWidth, startZ, backZ, length } = SPEED_TRACK;
  const middle = startZ - length / 2;
  box(halfWidth * 2 + 2, 0.1, length + 34, paint(0x3a4a7a), x, -0.06, middle + 1);
  box(halfWidth * 2, 0.06, backZ - startZ, paint(0x35c46a), x, 0.02, (backZ + startZ) / 2);
  for (const lane of [-10, -5, 0, 5, 10]) box(0.2, 0.04, length, white, x + lane, 0.02, middle);
  const post = paint(0xffc933);
  for (let d = 0; d <= length; d += 50) {
    for (const side of [-1, 1]) box(0.8, 5, 0.8, post, x + side * (halfWidth + 1.5), 2.5, startZ - d);
  }
  const finish = startZ - length;
  for (const side of [-1, 1]) box(1, 10, 1, post, x + side * (halfWidth + 1.5), 5, finish);
  box(halfWidth * 2 + 4, 1.6, 1, post, x, 10, finish);
  const sign = label(['FINISH'], 5);
  sign.position.set(x, 14, finish);
  scene.add(sign);
}

// Trees make your speed visible
{
  const count = 260;
  const trunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 4, 1), paint(0x8a5a35), count);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(3.2, 8, 7), paint(0x2f9e55), count);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const x = (i % 2 ? 1 : -1) * (22 + Math.random() * 40);
    const z = -25 - (i / count) * TRACK.length;
    trunks.setMatrixAt(i, matrix.makeTranslation(x, 1.4, z));
    leaves.setMatrixAt(i, matrix.makeTranslation(x, 7, z));
  }
  trunks.frustumCulled = leaves.frustumCulled = false;
  scene.add(trunks, leaves);
}

// Treadmills
const belts = TIERS.map((tier) => {
  const map = stripes('#262b36', '#4a5265');
  map.repeat.set(1, 4);
  return { map, material: new THREE.MeshLambertMaterial({ map }), tier };
});
for (const mill of TREADMILLS) {
  const tier = TIERS[mill.tier];
  const material = paint(tier.color);
  const group = new THREE.Group();
  group.position.set(mill.x, 0, mill.z);
  scene.add(group);
  box(TREADMILL.width, 0.3, TREADMILL.depth, material, 0, 0.1, 0, group);
  const belt = new THREE.Mesh(new THREE.PlaneGeometry(TREADMILL.width - 1.4, TREADMILL.depth - 0.4), belts[mill.tier].material);
  belt.rotation.x = -Math.PI / 2;
  belt.position.y = 0.27;
  group.add(belt);
  for (const side of [-1, 1]) box(0.3, 3, 0.3, material, side * 2.7, 1.6, -3.2, group);
  box(TREADMILL.width, 1, 0.4, material, 0, 3.2, -3.2, group);
}
TIERS.forEach((tier, i) => {
  const sign = label([`${tier.name} x${tier.mult}`, tier.cost ? `$${format(tier.cost)}` : 'Free'], 1.7);
  sign.position.set(TIER_X[i], 7, 8);
  scene.add(sign);
});

// ---------- Runners ----------

const runners = new Map();

function createRunner(id, name) {
  const root = new THREE.Group();
  const shirt = paint(new THREE.Color().setHSL((id * 0.381) % 1, 0.75, 0.52));
  const skin = paint(0xffd2a6);
  const shorts = paint(0x27324d);
  box(1.2, 1.3, 0.7, shirt, 0, 1.95, 0, root);
  box(0.85, 0.85, 0.85, skin, 0, 3.05, 0, root);
  const eyes = paint(0x222222);
  for (const side of [-1, 1]) box(0.12, 0.2, 0.05, eyes, side * 0.2, 3.1, -0.44, root);
  const limb = (x, y, material, length) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    box(0.4, length, 0.45, material, 0, -length / 2, 0, pivot);
    root.add(pivot);
    return pivot;
  };
  const shoe = paint(SHOES[0].color);
  const runner = {
    shoe,
    root, phase: 0, x: 0, y: 0, z: 0, r: 0, target: null,
    legs: [limb(-0.32, 1.3, shorts, 1.3), limb(0.32, 1.3, shorts, 1.3)],
    arms: [limb(-0.82, 2.5, skin, 1.1), limb(0.82, 2.5, skin, 1.1)],
  };
  for (const leg of runner.legs) box(0.5, 0.28, 0.75, shoe, 0, -1.17, -0.12, leg);
  const tag = label([name], 0.9);
  tag.position.y = 4.4;
  root.add(tag);
  scene.add(root);
  return runner;
}

function discard(root) {
  scene.remove(root);
  root.traverse((o) => {
    if (o.isMesh) o.geometry.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
}

function removeRunner(id) {
  const runner = runners.get(id);
  discard(runner.root);
  runners.delete(id);
}

function poseRunner(runner, pace, dt) {
  const floor = treadmillAt(runner.x, runner.z) ? 0.27 : 0;
  runner.root.position.set(runner.x, runner.y + floor, runner.z);
  runner.root.rotation.y = runner.r;
  runner.phase += dt * Math.min(26, 6 + pace * 0.35);
  const swing = pace > 0.5 ? Math.sin(runner.phase) * Math.min(1.1, 0.5 + pace * 0.02) : 0;
  runner.legs[0].rotation.x = runner.arms[1].rotation.x = swing;
  runner.legs[1].rotation.x = runner.arms[0].rotation.x = -swing;
}

// ---------- Animals ----------
// They only exist in your own browser; the server keeps the real time

function createAnimal(animal, pace) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(animal.size);
  root.add(body);
  const color = paint(animal.color);
  const accent = paint(animal.accent);
  const has = (part) => animal.parts.includes(part);
  const neck = animal.neck ?? 0;
  const both = (make) => [-1, 1].forEach(make);

  box(1.1, 1, 2.2, color, 0, 1.5, 0, body);
  if (neck) box(0.5, neck + 0.8, 0.5, color, 0, 2 + neck / 2, -1.05, body);
  const head = new THREE.Group();
  head.position.set(0, 2.1 + neck, -1.4);
  body.add(head);
  box(0.8, 0.8, 0.8, color, 0, 0, 0, head);
  box(0.45, 0.35, 0.35, accent, 0, -0.15, -0.5, head);
  const eye = paint(0x111111);
  both((s) => box(0.06, 0.16, 0.16, eye, s * 0.42, 0.12, -0.2, head));

  if (has('ears')) both((s) => box(0.22, 0.35, 0.12, accent, s * 0.28, 0.5, 0.1, head));
  if (has('bigEars')) both((s) => box(0.15, 1, 0.8, accent, s * 0.55, 0, 0.35, head));
  if (has('horns')) both((s) => { box(0.1, 0.8, 0.1, accent, s * 0.25, 0.7, 0.1, head).rotation.z = -s * 0.35; });
  if (has('horn')) box(0.12, 0.9, 0.12, accent, 0, 0.8, -0.25, head).rotation.x = -0.35;
  if (has('trunk')) box(0.25, 1.1, 0.25, color, 0, -0.75, -0.55, head);
  if (has('mane')) box(1.3, 1.35, 0.45, accent, 0, 0, 0.35, head);
  if (has('shell')) box(1.5, 0.8, 2, accent, 0, 2, 0.1, body);
  if (has('wool')) box(1.5, 1.3, 2.4, accent, 0, 1.7, 0.1, body);
  if (has('stripes')) for (const z of [-0.7, -0.1, 0.5]) box(1.14, 1.04, 0.16, accent, 0, 1.5, z, body);
  if (has('tail')) box(0.18, 0.18, 0.9, accent, 0, 1.8, 1.45, body).rotation.x = 0.5;
  const wings = has('wings') ? [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.5, 2, 0);
    box(1.8, 0.1, 1.1, accent, s * 0.9, 0, 0, pivot);
    body.add(pivot);
    return pivot;
  }) : [];
  const legs = [[-0.36, -0.8], [0.36, -0.8], [-0.36, 0.8], [0.36, 0.8]].map(([x, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.05, z);
    box(0.32, 1.05, 0.32, color, 0, -0.52, 0, pivot);
    body.add(pivot);
    return pivot;
  });
  const tag = label([animal.name, `${pace}, ${animal.speed} m/s`], 0.75);
  tag.position.y = (3 + neck) * animal.size + 1.2;
  root.add(tag);
  scene.add(root);
  return { root, legs, wings, speed: animal.speed, phase: 0 };
}

let trialAt = null;
let animals = [];
let animalsFor = -1;
const LANES = [-7.5, -2.5, 7.5];
const animalDistance = (animal) => (trialAt === null ? 0
  : Math.min(SPEED_TRACK.length, animal.speed * (performance.now() - trialAt) / 1000));

function moveAnimals(dt) {
  if (animalsFor !== stats.pick) {
    animals.forEach((a) => discard(a.root));
    animals = RACES[stats.pick].animals.map((a, i) => createAnimal(a, PACES[i]));
    animalsFor = stats.pick;
  }
  animals.forEach((animal, i) => {
    const dist = animalDistance(animal);
    animal.root.visible = onSpeedTrack(me);
    animal.root.position.set(SPEED_TRACK.x + LANES[i], 0, SPEED_TRACK.startZ - 1.5 - dist);
    animal.phase += dt * Math.min(26, 6 + animal.speed * 0.35);
    const running = dist > 0 && dist < SPEED_TRACK.length;
    const swing = running ? Math.sin(animal.phase) * 0.8 : 0;
    animal.legs.forEach((leg, n) => { leg.rotation.x = n === 0 || n === 3 ? swing : -swing; });
    animal.wings.forEach((wing, n) => { wing.rotation.z = (n ? 1 : -1) * (0.3 + swing * 0.6); });
  });
}

// ---------- Connection ----------

let ws;
let myId = null;
let epoch = 0;
let playerName = '';
let race = { phase: 'wait', endsAt: 0 };
let full = false;
const me = { x: 0, y: 0, z: 4, r: 0, vy: 0, pace: 0 };

const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

function toast(text) {
  const el = document.createElement('div');
  el.textContent = text;
  $('toasts').append(el);
  setTimeout(() => el.remove(), 2600);
}

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => send({ t: 'join', name: playerName, save: stats });
  ws.onmessage = (event) => handle(JSON.parse(event.data));
  ws.onclose = () => {
    myId = null;
    for (const id of [...runners.keys()]) removeRunner(id);
    $('race').textContent = full ? 'Server is full, retrying...' : 'Connecting...';
    full = false;
    setTimeout(connect, 2000);
  };
}

function handle(m) {
  if (m.t === 'welcome') {
    myId = m.id;
    trialAt = null;
    epoch = m.epoch;
    Object.assign(me, { x: m.x, y: 0, z: m.z, vy: 0 });
  } else if (m.t === 'teleport') {
    epoch = m.epoch;
    me.x = m.x;
    me.z = m.z;
  } else if (m.t === 'stats') {
    stats = { speed: m.speed, money: m.money, wins: m.wins, rebirths: m.rebirths, level: m.level, shoes: m.shoes, unlocked: m.unlocked, pick: m.pick };
    store('running-sim-save', stats);
    showStats();
  } else if (m.t === 'trial') trialAt = m.running ? performance.now() : null;
  else if (m.t === 'toast') toast(m.text);
  else if (m.t === 'full') full = true;
  else if (m.t === 'results') {
    const [first] = m.top;
    toast(`${first.name} ran the furthest: ${first.dist}m${m.bonus ? ` (+${m.bonus} wins)` : ''}`);
  } else if (m.t === 'state') {
    race = { phase: m.race.phase, endsAt: performance.now() + m.race.left };
    const seen = new Set();
    for (const p of m.players) {
      seen.add(p.id);
      let runner = runners.get(p.id);
      if (!runner) {
        runner = createRunner(p.id, p.name);
        Object.assign(runner, { x: p.x, y: p.y, z: p.z, r: p.r });
        runners.set(p.id, runner);
      }
      runner.target = p;
      runner.shoe.color.set(SHOES[p.shoes].color);
    }
    for (const id of [...runners.keys()]) if (!seen.has(id)) removeRunner(id);
    showBoard(m.players);
  }
}

// ---------- HUD ----------

function showStats() {
  $('speed').textContent = format(stats.speed);
  $('money').textContent = `$${format(stats.money)}`;
  $('wins').textContent = format(stats.wins);
  $('rebirths').textContent = stats.rebirths;
  const next = TIERS[stats.level + 1];
  $('upgrade').disabled = !next || stats.money < next.cost;
  $('upgrade').textContent = next ? `Upgrade to ${next.name} ($${format(next.cost)})` : 'Best treadmill unlocked';
  const shoes = SHOES[stats.shoes + 1];
  $('shoes').disabled = !shoes || stats.money < shoes.cost;
  $('shoes').textContent = shoes
    ? `${shoes.name} +${Math.round(shoes.boost * 100)}% ($${format(shoes.cost)})` : 'Best shoes owned';
  const cost = rebirthCost(stats.rebirths);
  $('rebirth').disabled = stats.speed < cost;
  $('rebirth').textContent = `Rebirth (${format(cost)} speed)`;
  $('rebirth').title = `Resets speed. Training becomes x${gainMultiplier(stats.rebirths + 1)}.`;
}

let boardAt = 0;
function showBoard(list) {
  if (performance.now() - boardAt < 500) return;
  boardAt = performance.now();
  const rows = [...list].sort((a, b) => b.wins - a.wins || b.speed - a.speed).slice(0, 8).map((p) => {
    const li = document.createElement('li');
    const score = document.createElement('span');
    score.textContent = `${format(p.wins)} wins`;
    li.append(p.name, score);
    return li;
  });
  $('board').replaceChildren(...rows);
}

function showSpeedTrack() {
  const animalRace = RACES[stats.pick];
  $('picker').hidden = trialAt !== null;
  $('easier').disabled = stats.pick === 0;
  $('harder').disabled = stats.pick >= stats.unlocked;
  $('race').className = trialAt === null ? '' : 'go';
  if (trialAt === null) {
    const mine = Math.floor(topSpeed(stats.speed, stats.shoes) * 10) / 10;
    const pay = [1, 2, 3].map((place) => `${PLACES[place - 1]} $${format(raceReward(animalRace, place, mine))}`);
    $('race').textContent = `${animalRace.name} race (${stats.pick + 1} of ${RACES.length})`;
    $('hint').textContent = `You run ${mine} m/s\n${pay.join('  ')}`;
  } else {
    const dist = Math.max(0, SPEED_TRACK.startZ - me.z);
    const ahead = animals.filter((a) => animalDistance(a) > dist).length;
    $('race').textContent = `${PLACES[ahead]} place - ${Math.floor(dist)}m of ${SPEED_TRACK.length}m`;
    $('hint').textContent = '';
  }
  $('hint').hidden = !$('hint').textContent;
}

function showRace() {
  if (onSpeedTrack(me)) return showSpeedTrack();
  $('picker').hidden = true;
  const left = Math.max(0, Math.ceil((race.endsAt - performance.now()) / 1000));
  const running = race.phase === 'run';
  $('race').className = running ? 'go' : '';
  const dist = Math.floor(TRACK.startZ - me.z);
  $('race').textContent = running
    ? (dist > 0 ? `${dist}m - ${left}s left` : `GO! Race is open - ${left}s left`)
    : `Next race in ${left}s`;
  barrier.visible = !running;

  const mill = treadmillAt(me.x, me.z);
  let hint = '';
  if (mill) {
    const tier = TIERS[mill.tier];
    hint = mill.tier <= stats.level
      ? `Training x${tier.mult * gainMultiplier(stats.rebirths)}`
      : `${tier.name} is locked. Your next upgrade is ${TIERS[stats.level + 1].name}`;
  } else if (me.z > TRACK.startZ) {
    if (running) hint = 'Run down the red track! Each gate gives wins';
    else hint = me.z < -4 ? 'Get ready, the barrier drops when the timer hits 0' : 'Stand on a treadmill to train';
  }
  $('hint').textContent = hint;
  $('hint').hidden = !hint;
}

// ---------- Input ----------

const keys = new Set();
const typing = () => !$('join').hidden;
const jump = () => { if (me.y === 0) me.vy = 13; };
addEventListener('keydown', (e) => {
  if (typing()) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.code === 'Space') jump();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

let yaw = 0;
let pitch = 0.32;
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
const faceTrack = (place) => { yaw = 0; me.r = 0; send({ t: 'goto', place }); };
button('toGym', () => { faceTrack('gym'); yaw = Math.PI; });
button('toStart', () => faceTrack('start'));
button('rebirth', () => send({ t: 'rebirth' }));
button('toSpeed', () => faceTrack('speed'));
button('easier', () => send({ t: 'pick', race: stats.pick - 1 }));
button('harder', () => send({ t: 'pick', race: stats.pick + 1 }));
button('upgrade', () => send({ t: 'upgrade' }));
button('shoes', () => send({ t: 'shoes' }));
button('jump', jump);

const savedName = load('running-sim-name');
if (typeof savedName === 'string') $('name').value = savedName;
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  playerName = $('name').value.trim();
  store('running-sim-name', playerName);
  $('name').blur();
  $('join').hidden = true;
  $('hud').hidden = false;
  yaw = Math.PI; // face the treadmills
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
  if (size > 0.1) {
    const top = topSpeed(stats.speed, stats.shoes);
    const pace = me.z < 0 ? top : Math.min(top, 22); // full speed would be uncontrollable indoors
    const dx = (ix * Math.cos(yaw) + iz * Math.sin(yaw)) * pace * dt;
    const dz = (-ix * Math.sin(yaw) + iz * Math.cos(yaw)) * pace * dt;
    const to = clampMove(me, me.x + dx, me.z + dz, race.phase === 'run');
    me.x = to.x;
    me.z = to.z;
    me.r = Math.atan2(-dx, -dz);
    me.pace = pace * Math.min(1, size);
  }
  me.vy -= 35 * dt;
  me.y = Math.max(0, me.y + me.vy * dt);
  if (me.y === 0) me.vy = 0;
}

let lastFrame = performance.now();
let sentAt = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (myId !== null) {
    moveMe(dt);
    if (now - sentAt > 60) {
      sentAt = now;
      send({ t: 'move', x: me.x, y: me.y, z: me.z, r: me.r, epoch });
    }
    showRace();
  }
  moveAnimals(dt);

  for (const [id, runner] of runners) {
    const target = runner.target;
    let pace;
    if (id === myId) {
      Object.assign(runner, { x: me.x, y: me.y, z: me.z, r: me.r });
      pace = me.pace;
      if (target.training && !pace) runner.r = me.r = 0;
    } else {
      const ease = 1 - Math.exp(-12 * dt);
      const dx = target.x - runner.x;
      const dz = target.z - runner.z;
      pace = Math.hypot(dx, dz) * 12;
      const jumped = Math.hypot(dx, dz) > 60;
      runner.x += dx * (jumped ? 1 : ease);
      runner.z += dz * (jumped ? 1 : ease);
      runner.y += (target.y - runner.y) * ease;
      const turn = target.training && pace < 1 ? 0 : target.r;
      runner.r += Math.atan2(Math.sin(turn - runner.r), Math.cos(turn - runner.r)) * ease;
    }
    if (target.training) pace = Math.max(pace, runSpeed(target.speed));
    poseRunner(runner, pace, dt);
  }
  for (const belt of belts) belt.map.offset.y = (belt.map.offset.y + dt * (1 + belt.tier.mult ** 0.4)) % 1;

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
