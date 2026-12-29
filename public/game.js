import {
  WORLDS, TRACK, FINISH_Z, RACE_LENGTH, SHOES, PLACES, START_SPEED,
  runSpeed, walkSpeed, treadmillCost, trainPerSecond, botsFor, prizeFor, rebirthBonus, FINAL_WORLD, onTreadmill, clampMove,
} from './rules.js';
import { discard, createRunner, poseRunner } from './models.js';
import { renderer, scene, camera, treadmillPaint, LEVEL_COLORS, updateScene, throwConfetti, showWorld, WORLD_COLORS } from './scene.js';

const $ = (id) => document.getElementById(id);
const format = (n) => (n < 10000 ? String(Math.floor(n)) : n >= 1e15 ? n.toExponential(1)
  : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));

// ---------- Saved progress (kept in this browser) ----------

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
let stats = { speed: START_SPEED, money: 0, treadmill: 1, shoes: 0, world: 0, rebirths: 0, ...load('runner3-save') };
const mySpeed = () => runSpeed(stats.speed, stats.shoes);

// ---------- State ----------

let ws;
let myId = null;
let epoch = 0;
let playerName = '';
let full = false;
let yaw = 0;
let pitch = 0.28;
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

function beginRace({ bots, countdown }) {
  endRace();
  $('worldPanel').hidden = true;
  $('rebirthPanel').hidden = true;
  race = {
    goAt: performance.now() + countdown,
    bots: bots.map(({ name, speed }, i) => {
      const runner = createRunner(i * 4 + stats.world + 2, [name, `${speed.toFixed(1)} m/s`], speed > mySpeed() ? '#ffb3a8' : '#b9ffc0');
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
    right.textContent = `${row.seconds === null ? 'Not finished' : `${row.seconds.toFixed(2)}s`}  $${format(prizeFor(i + 1, m.world, stats.rebirths))}`;
    li.append(row.name, right);
    return li;
  }));
  $('resultUnlock').textContent = m.place > 1 ? 'Train more or upgrade your treadmill to come 1st' : '';
  $('result').hidden = false;
  if (m.place === 1) throwConfetti(me.x, me.z);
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
  else if (m.t === 'reborn') {
    yaw = 0;
    toast(`Reborn! Training and prizes x${m.bonus}`);
    throwConfetti(me.x, me.z);
  }
  else if (m.t === 'full') full = true;
  else if (m.t === 'state') {
    const seen = new Set();
    for (const p of m.players) {
      if (p.id !== myId && p.world !== stats.world) continue; // they're in another world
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

const gain = (level) => Number(trainPerSecond(level, stats.world, stats.rebirths).toFixed(2));

let unlockedBefore = null;
function showWorlds() {
  showWorld(stats.world);
  const unlocked = WORLDS.filter((w) => mySpeed() >= w.speed).length;
  if (unlockedBefore !== null && unlocked > unlockedBefore) toast(`${WORLDS[unlocked - 1].name} world unlocked!`);
  unlockedBefore = unlocked;
  const next = WORLDS[unlocked];
  fillButton($('worlds'), 'Worlds', next ? `${next.name} at ${next.speed} m/s` : 'All unlocked');
}

function openWorlds() {
  keys.clear();
  $('worldSpeed').textContent = `You run ${mySpeed().toFixed(1)} m/s`;
  $('worldList').replaceChildren(...WORLDS.map((world, n) => {
    const button = document.createElement('button');
    const right = document.createElement('b');
    const locked = mySpeed() < world.speed;
    button.disabled = locked || n === stats.world;
    button.style.backgroundColor = WORLD_COLORS[n];
    right.textContent = locked ? `Reach ${world.speed} m/s` : n === stats.world ? 'You are here' : 'Go';
    const bots = botsFor(n);
    fillButton(button, world.name, `Bots run ${Math.floor(bots[0].speed)} to ${Math.ceil(bots[4].speed)} m/s, `
      + `1st wins $${format(prizeFor(1, n, stats.rebirths))}, training x${world.train}`);
    button.prepend(right);
    button.onclick = () => { $('worldPanel').hidden = true; yaw = 0; send({ t: 'world', world: n }); };
    return button;
  }));
  $('worldPanel').hidden = false;
}

const canRebirth = () => stats.world === FINAL_WORLD;
function openRebirth() {
  keys.clear();
  const { name, speed } = WORLDS[FINAL_WORLD];
  $('rebirthGain').textContent = `Training and prizes x${rebirthBonus(stats.rebirths + 1)} forever (now x${rebirthBonus(stats.rebirths)})`;
  $('rebirthNeed').textContent = canRebirth() ? `You made it to ${name}!`
    : mySpeed() >= speed ? `${name} is unlocked. Travel there from the Worlds menu first.`
      : `Get to ${name} first. It unlocks at ${speed} m/s, and you run ${mySpeed().toFixed(1)} m/s.`;
  $('doRebirth').disabled = !canRebirth();
  $('rebirthPanel').hidden = false;
}

function showStats() {
  showWorlds();
  $('rebirth').classList.toggle('ready', canRebirth());
  fillButton($('rebirth'), stats.rebirths ? `Rebirth (${stats.rebirths} so far)` : 'Rebirth',
    canRebirth() ? 'Ready!' : `Get to ${WORLDS[FINAL_WORLD].name}`);
  $('money').textContent = `$${format(stats.money)}`;
  $('speed').textContent = `${mySpeed().toFixed(1)} m/s`;
  $('prize').textContent = `${WORLDS[stats.world].name}, 1st wins $${format(prizeFor(1, stats.world, stats.rebirths))}`;
  treadmillPaint.color.set(LEVEL_COLORS[(stats.treadmill - 1) % LEVEL_COLORS.length]);
  const cost = treadmillCost(stats.treadmill);
  $('treadmill').disabled = stats.money < cost;
  fillButton($('treadmill'), `Upgrade treadmill $${format(cost)}`,
    `Level ${stats.treadmill + 1}: +${gain(stats.treadmill + 1)} m/s every second`);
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
    li.append(p.rebirths ? `★${p.rebirths} ${p.name}` : p.name, right);
    return li;
  }));
}

function showBanner() {
  for (const id of ['treadmill', 'shoes', 'worlds', 'rebirth']) $(id).hidden = Boolean(race);
  $('leave').hidden = !race;
  let text;
  let count = '';
  if (race) {
    const wait = (race.goAt - performance.now()) / 1000;
    const dist = TRACK.startZ - me.z;
    const place = race.bots.filter((b) => Math.min(RACE_LENGTH + 5, b.speed * raceTime()) > dist).length;
    count = wait > 0 ? String(Math.ceil(wait)) : wait > -0.8 ? 'GO!' : '';
    text = wait > 0 ? 'Get ready!' : `${PLACES[place]} place, ${Math.floor(dist)} of ${RACE_LENGTH}m`;
  } else text = onTreadmill(me.x, me.z) ? `Training! +${gain(stats.treadmill)} m/s every second` : 'Step on a treadmill to train';
  $('count').textContent = count;
  $('banner').textContent = text;
}

// ---------- Input ----------

const keys = new Set();
const busy = () => !$('join').hidden || !$('result').hidden || !$('worldPanel').hidden || !$('rebirthPanel').hidden;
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
button('worlds', openWorlds);
button('rebirth', openRebirth);
button('closeRebirth', () => { $('rebirthPanel').hidden = true; });
button('doRebirth', () => { $('rebirthPanel').hidden = true; send({ t: 'rebirth' }); });
button('closeWorlds', () => { $('worldPanel').hidden = true; });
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

const liftAt = (runner) => (onTreadmill(runner.x, runner.z) ? 0.25 : 0);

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
    poseRunner(runner, pace * 3, dt, liftAt(runner));
  }
  const distance = 12;
  camera.position.set(
    me.x + Math.sin(yaw) * Math.cos(pitch) * distance,
    2.5 + me.y * 0.5 + Math.sin(pitch) * distance,
    me.z + Math.cos(yaw) * Math.cos(pitch) * distance);
  updateScene(dt, me, Boolean(race), stats.treadmill);
  camera.lookAt(me.x, 2.8 + me.y * 0.5, me.z);
  const fov = 62 + Math.min(30, race ? Math.max(0, me.pace - 5) * 1.4 : 0);
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});
