// The world: sky, stadium, track and gym. Nothing here affects the rules.
import * as THREE from 'three';
import { WORLD, TRACK, FINISH_Z, RACE_LENGTH, RACE_PAD, TREADMILL, TREADMILLS } from './rules.js';
import { paint, add, box, label } from './models.js';

const HORIZON = 0xcfe9ff;
const phone = matchMedia('(pointer: coarse)').matches;

export const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
export const scene = new THREE.Scene();
scene.background = new THREE.Color(HORIZON);
scene.fog = new THREE.Fog(HORIZON, 160, 520);
export const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);

let sharpness = Math.min(devicePixelRatio, phone ? 1.5 : 2);
function resize() {
  renderer.setPixelRatio(sharpness);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- Light and sky ----------

scene.add(new THREE.HemisphereLight(0xe6f3ff, 0x8fa878, 1.7));
const sun = new THREE.DirectionalLight(0xfff0d6, 2.7);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 40, bottom: -34, near: 1, far: 140 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 16), new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false,
}));
{
  const { position } = sky.geometry.attributes;
  const colors = [];
  const low = new THREE.Color(HORIZON);
  const high = new THREE.Color(0x2f86e0);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    color.lerpColors(low, high, Math.min(1, Math.max(0, position.getY(i) / 420)));
    colors.push(color.r, color.g, color.b);
  }
  sky.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}
sky.renderOrder = -1;
scene.add(sky);

const clouds = new THREE.Group();
{
  const puff = new THREE.SphereGeometry(1, 14, 10);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.92, toneMapped: false });
  for (let i = 0; i < 12; i++) {
    const cloud = new THREE.Group();
    for (const [x, y, size] of [[0, 0, 11], [-12, -2, 8], [12, -2, 8.5], [5, 4, 8]]) {
      const mesh = new THREE.Mesh(puff, material);
      mesh.position.set(x, y, 0);
      mesh.scale.set(size * 1.35, size * 0.62, size * 0.8);
      cloud.add(mesh);
    }
    cloud.position.set(-360 + i * 65, 95 + (i * 37) % 60, -330 + ((i * 53) % 90));
    clouds.add(cloud);
  }
}
scene.add(clouds);

// ---------- Textures, drawn in code ----------

function texture(size, base, speckle, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  draw?.(ctx, size);
  for (let i = 0; i < size * size * 0.12; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${speckle})` : `rgba(255,255,255,${speckle})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.6, 1.6);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return map;
}
function floor(width, depth, map, x, y, z, extra) {
  const mesh = add(scene, new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map, roughness: 0.9, ...extra }), x, y, z);
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = false;
  return mesh;
}

const white = paint(0xffffff);
const navy = paint(0x1f3b63);
const steel = paint(0xb9c4d2, { metalness: 0.5, roughness: 0.35 });
const trackEnd = FINISH_Z - 22;
const trackWidth = TRACK.halfWidth * 2;

// ---------- Grass, hills and trees ----------

{
  const grass = texture(256, '#62b04d', 0.06, (ctx, size) => { ctx.fillStyle = '#6cbc56'; ctx.fillRect(0, 0, size, size / 2); });
  grass.repeat.set(45, 45);
  floor(900, 900, grass, 0, -0.12, -100);
  const hill = new THREE.SphereGeometry(1, 28, 14);
  [[-210, -190, 95, 38, 0x5fa650], [-95, -290, 120, 46, 0x559a4b], [70, -310, 130, 40, 0x62ac54], [220, -210, 100, 44, 0x559a4b],
    [230, -40, 80, 26, 0x5fa650], [-230, -30, 85, 28, 0x62ac54]].forEach(([x, z, width, height, color]) => {
    const mesh = new THREE.Mesh(hill, paint(color, { roughness: 1 }));
    mesh.position.set(x, -4, z);
    mesh.scale.set(width, height, width * 0.6);
    scene.add(mesh);
  });
  const count = 90;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.65, 5, 7), paint(0x7a5232), count);
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), paint(0xffffff, { roughness: 1 }), count * 3);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const x = (i % 2 ? 1 : -1) * (42 + Math.random() * 55);
    const z = 40 - (i / count) * 260;
    const size = 0.8 + Math.random() * 0.7;
    trunks.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, 2.2 * size, z));
    color.setHSL(0.27 + Math.random() * 0.07, 0.5, 0.3 + Math.random() * 0.12);
    [[0, 7, 0, 3.4], [1.7, 5.7, 0.8, 2.5], [-1.6, 5.9, -0.6, 2.6]].forEach(([dx, y, dz, r], n) => {
      leaves.setMatrixAt(i * 3 + n, matrix.makeScale(r * size, r * size * 0.92, r * size).setPosition(x + dx * size, y * size, z + dz * size));
      leaves.setColorAt(i * 3 + n, color);
    });
  }
  trunks.frustumCulled = leaves.frustumCulled = false;
  scene.add(trunks, leaves);
}

// ---------- Track ----------

{
  const rubber = texture(256, '#c44b32', 0.1);
  rubber.repeat.set(6, 30);
  floor(trackWidth + 3, -trackEnd, rubber, 0, 0, trackEnd / 2);
  const line = (w, d, x, z) => { box(w, 0.02, d, white, x, 0.015, z, scene).castShadow = false; };
  for (let i = -3; i <= 3; i++) line(0.18, RACE_LENGTH + 14, i * 5, TRACK.startZ - RACE_LENGTH / 2 - 5);
  line(trackWidth, 0.5, 0, TRACK.startZ - 1);
  for (const s of [-1, 1]) box(0.4, 0.35, -trackEnd, white, s * (TRACK.halfWidth + 1.7), 0.15, trackEnd / 2, scene);

  // Lane numbers painted on the ground
  for (let lane = 0; lane < 6; lane++) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    Object.assign(ctx, { fillStyle: '#fff', font: '900 120px system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle' });
    ctx.fillText(lane + 1, 64, 70);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    floor(2.4, 2.8, map, -12.5 + lane * 5, 0.03, TRACK.startZ - 4, { transparent: true });
  }

  // Finish line and arch
  const checks = texture(64, '#ffffff', 0, (ctx) => { ctx.fillStyle = '#15171c'; ctx.fillRect(0, 0, 32, 32); ctx.fillRect(32, 32, 32, 32); });
  checks.magFilter = THREE.NearestFilter;
  checks.repeat.set(15, 1);
  floor(trackWidth, 2, checks, 0, 0.035, FINISH_Z - 1);
  for (const s of [-1, 1]) {
    add(scene, new THREE.CylinderGeometry(0.55, 0.7, 11, 18), navy, s * 17, 5.5, FINISH_Z - 1);
    add(scene, new THREE.SphereGeometry(0.85, 18, 12), paint(0xffc933, { metalness: 0.6, roughness: 0.25 }), s * 17, 11.4, FINISH_Z - 1);
  }
  const banner = document.createElement('canvas');
  banner.width = 1024;
  banner.height = 96;
  const ctx = banner.getContext('2d');
  ctx.fillStyle = '#e2483d';
  ctx.fillRect(0, 0, 1024, 96);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#15171c' : '#ffffff';
      ctx.fillRect(i * 24, j * 24, 24, 24);
      ctx.fillRect(1000 - i * 24, j * 24, 24, 24);
    }
  }
  Object.assign(ctx, { fillStyle: '#fff', font: '900 76px system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle' });
  ctx.fillText('FINISH', 512, 52);
  const bannerMap = new THREE.CanvasTexture(banner);
  bannerMap.colorSpace = THREE.SRGBColorSpace;
  box(33, 3.1, 0.5, new THREE.MeshStandardMaterial({ map: bannerMap, roughness: 0.6 }), 0, 9.2, FINISH_Z - 1, scene);
  for (let d = 25; d < RACE_LENGTH; d += 25) {
    const marker = label([`${d}m`], 1.4);
    marker.position.set(TRACK.halfWidth + 2.6, 2.2, TRACK.startZ - d);
    scene.add(marker);
  }
}

// ---------- Stands, fans and floodlights ----------

const crowd = [new THREE.Group(), new THREE.Group()]; // the two halves bounce in turn
{
  const middle = TRACK.startZ - RACE_LENGTH / 2;
  const concrete = paint(0xc3ccd6, { roughness: 0.95 });
  const roof = paint(0xf4f7fb, { roughness: 0.5 });
  for (const s of [-1, 1]) {
    for (let row = 0; row < 4; row++) {
      const height = 1.4 * (row + 1);
      box(2.6, height, RACE_LENGTH, concrete, s * (21 + row * 2.6), height / 2, middle, scene);
    }
    box(0.4, 1.3, RACE_LENGTH, paint(0x2768d8), s * 19.4, 0.65, middle, scene);
    box(0.5, 13, RACE_LENGTH, navy, s * 31, 6.5, middle, scene);
    const cover = box(12.5, 0.4, RACE_LENGTH + 2, roof, s * 26, 13, middle, scene);
    cover.rotation.z = s * 0.1;
    cover.castShadow = false; // keeps the fans and track bright
    for (let i = 0; i <= 5; i++) add(scene, new THREE.CylinderGeometry(0.18, 0.18, 12.4, 10), steel, s * 20.4, 6.2, middle - 48 + i * 19.2);
  }
  const perHalf = 280;
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const skins = [0xf6cfa8, 0xe0a878, 0xb97a4b, 0x8a5533];
  crowd.forEach((group, half) => {
    const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.42, 0.6, 3, 8), paint(0xffffff), perHalf);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8), paint(0xffffff), perHalf);
    for (let i = 0; i < perHalf; i++) {
      const row = i % 4;
      const side = Math.floor(i / 4) % 2 ? 1 : -1;
      const x = side * (21 + row * 2.6);
      const y = 1.4 * (row + 1);
      const z = TRACK.startZ - 1.5 - Math.floor(i / 8) * 2.8 - half * 1.4 - Math.random() * 0.35;
      bodies.setMatrixAt(i, matrix.makeTranslation(x, y + 0.65, z));
      heads.setMatrixAt(i, matrix.makeTranslation(x, y + 1.6, z));
      bodies.setColorAt(i, color.setHSL(Math.random(), 0.75, 0.55));
      heads.setColorAt(i, color.set(skins[(i * 7) % 4]));
    }
    bodies.frustumCulled = heads.frustumCulled = false;
    group.add(bodies, heads);
    scene.add(group);
  });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfffbe6, toneMapped: false });
  for (const x of [-36, 36]) {
    for (const z of [TRACK.startZ - 4, FINISH_Z + 4]) {
      add(scene, new THREE.CylinderGeometry(0.4, 0.6, 26, 10), steel, x, 13, z);
      const panel = new THREE.Group();
      panel.position.set(x, 27, z);
      panel.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      box(7, 4, 0.5, navy, 0, 0, 0, panel);
      for (let i = 0; i < 8; i++) add(panel, new THREE.CircleGeometry(0.65, 16), lamp, -2.4 + (i % 4) * 1.6, i < 4 ? 0.9 : -0.9, 0.27);
      scene.add(panel);
    }
  }
}

// ---------- Gym ----------

const BACK_WALL = WORLD.maxZ + 16; // far enough behind you to leave room for the camera
export const LEVEL_COLORS = [0x3d9bff, 0x22c79a, 0x7ac943, 0xffc02e, 0xff8a24, 0xff4564, 0xe04fd0, 0x9a55ff, 0x5b6cff, 0x35d8ff, 0xf2f5fa, 0xffe14d];
export const treadmillPaint = paint(LEVEL_COLORS[0], { metalness: 0.25, roughness: 0.3 });
const beltMap = texture(128, '#23272f', 0.05, (ctx, size) => { ctx.fillStyle = '#4b5568'; ctx.fillRect(0, 0, size, 12); });
beltMap.repeat.set(1, 4);
{
  const width = WORLD.maxX - WORLD.minX + 6;
  const tiles = texture(256, '#dfe6ee', 0.02, (ctx, size) => {
    ctx.fillStyle = '#d3dce6';
    ctx.fillRect(0, 0, size / 2, size / 2);
    ctx.fillRect(size / 2, size / 2, size / 2, size / 2);
    ctx.strokeStyle = '#bcc8d4';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size / 2, size / 2);
    ctx.strokeRect(size / 2, size / 2, size / 2, size / 2);
  });
  tiles.repeat.set(width / 6, BACK_WALL / 6);
  floor(width, BACK_WALL, tiles, 0, 0.01, BACK_WALL / 2, { roughness: 0.45 });
  const mat = paint(0x2c3547, { roughness: 0.95 });
  const glass = paint(0xaadcff, { roughness: 0.08, metalness: 0.4, emissive: 0x3a7fb5, emissiveIntensity: 0.35 });
  const stripe = paint(0xffc02e);
  box(width + 2, 7, 1, navy, 0, 3.5, BACK_WALL, scene);
  for (const s of [-1, 1]) {
    const x = s * (width / 2 + 0.5);
    box(1, 7, BACK_WALL, navy, x, 3.5, BACK_WALL / 2, scene).castShadow = false;
    box(0.2, 0.35, BACK_WALL, stripe, x - s * 0.55, 1.2, BACK_WALL / 2, scene);
    for (let z = 5; z < BACK_WALL - 3; z += 8) box(0.2, 3.2, 5.6, glass, x - s * 0.55, 4, z, scene);
    box(9.5, 0.06, 19, mat, s * 10, 0.04, 11, scene).castShadow = false;

    // Weights rack, just for looks
    const rack = new THREE.Group();
    rack.position.set(s * 20.5, 0, 24);
    for (const y of [0.9, 1.9]) {
      box(0.9, 0.12, 7, steel, 0, y, 0, rack);
      for (let i = 0; i < 5; i++) {
        const bell = new THREE.Group();
        bell.position.set(0, y + 0.35, -2.7 + i * 1.35);
        add(bell, new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8), steel).rotation.z = Math.PI / 2;
        for (const e of [-0.4, 0.4]) add(bell, new THREE.CylinderGeometry(0.28, 0.28, 0.28, 14), paint(LEVEL_COLORS[i]), e, 0, 0).rotation.z = Math.PI / 2;
        rack.add(bell);
      }
    }
    for (const z of [-3.3, 3.3]) box(0.9, 2, 0.15, steel, 0, 1, z, rack);
    scene.add(rack);
  }

  const beltPaint = new THREE.MeshStandardMaterial({ map: beltMap, roughness: 0.85 });
  const black = paint(0x171a21, { roughness: 0.4 });
  const screen = new THREE.MeshBasicMaterial({ color: 0x7dffb0, toneMapped: false });
  for (const { x, z } of TREADMILLS) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    box(TREADMILL.width - 0.6, 0.2, TREADMILL.depth, black, 0, 0.12, 0, g);
    const belt = add(g, new THREE.PlaneGeometry(TREADMILL.width - 1.8, TREADMILL.depth - 0.5), beltPaint, 0, 0.25, 0);
    belt.rotation.x = -Math.PI / 2;
    for (const s of [-1, 1]) {
      box(0.65, 0.34, TREADMILL.depth, treadmillPaint, s * 2.5, 0.2, 0, g);
      const post = add(g, new THREE.CylinderGeometry(0.14, 0.17, 2.9, 12), steel, s * 2.5, 1.6, -3);
      post.rotation.x = -0.08;
      const rail = add(g, new THREE.CapsuleGeometry(0.12, 2.5, 4, 10), black, s * 2.5, 2.15, -1.8);
      rail.rotation.x = Math.PI / 2;
    }
    const consoleBox = box(5.4, 0.95, 0.4, treadmillPaint, 0, 3.1, -3.15, g);
    consoleBox.rotation.x = -0.35;
    const display = box(2.6, 0.6, 0.05, black, 0, 3.17, -2.93, g);
    display.rotation.x = -0.35;
    const bars = new THREE.Group();
    bars.position.set(0, 3.18, -2.89);
    bars.rotation.x = -0.35;
    [0.12, 0.2, 0.3, 0.24, 0.38, 0.32, 0.44].forEach((h, i) => { box(0.2, h, 0.02, screen, -0.95 + i * 0.32, h / 2 - 0.22, 0, bars).castShadow = false; });
    g.add(bars);
    const sign = label(['Treadmill'], 1);
    sign.position.set(0, 4.7, -3.2);
    g.add(sign);
  }
}

// ---------- The rectangle you walk into to race ----------

const padGlow = new THREE.MeshBasicMaterial({ color: 0x2dff7c, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
const fade = document.createElement('canvas');
fade.width = 1;
fade.height = 64;
{
  const ctx = fade.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1, 64);
}
const curtain = new THREE.MeshBasicMaterial({
  color: 0x2dff7c, map: new THREE.CanvasTexture(fade), transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
});
const pad = new THREE.Group();
{
  const { x, z, width, depth } = RACE_PAD;
  pad.position.set(x, 0, z);
  const base = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), padGlow);
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.05;
  pad.add(base);
  for (const s of [-1, 1]) {
    box(width + 0.3, 0.1, 0.3, white, 0, 0.06, s * depth / 2, pad);
    box(0.3, 0.1, depth, white, s * width / 2, 0.06, 0, pad);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(width, 2.6), curtain);
    front.position.set(0, 1.3, s * depth / 2);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(depth, 2.6), curtain);
    side.position.set(s * width / 2, 1.3, 0);
    side.rotation.y = Math.PI / 2;
    pad.add(front, side);
  }
  const sign = label(['RACE', 'Walk in to start'], 1.4, '#c4ffd6');
  sign.position.y = 5.4;
  pad.add(sign);
  scene.add(pad);
}

// ---------- Confetti ----------

const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.34),
  new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), 180);
const bits = Array.from({ length: confetti.count }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), spin: Math.random() * 6 }));
bits.forEach((_, i) => confetti.setColorAt(i, new THREE.Color().setHSL((i * 0.17) % 1, 0.9, 0.58)));
confetti.frustumCulled = false;
confetti.visible = false;
scene.add(confetti);
let confettiLeft = 0;
export function throwConfetti(x, z) {
  confettiLeft = 4;
  confetti.visible = true;
  for (const bit of bits) {
    bit.p.set(x + (Math.random() - 0.5) * 3, 3, z - 2);
    bit.v.set((Math.random() - 0.5) * 15, 9 + Math.random() * 10, (Math.random() - 0.5) * 11);
  }
}

// ---------- Every frame ----------

const helper = new THREE.Object3D();
let time = 0;
let slow = 0;
let watched = 0;

// If the device can't keep up, draw less detail
function keepSmooth(dt) {
  if (document.hidden || dt <= 0) return;
  watched += dt;
  if (dt > 1 / 38) slow += dt;
  if (watched < 3) return;
  if (slow > watched * 0.6) {
    if (sharpness > 1) { sharpness = 1; resize(); } else sun.castShadow = false;
  }
  watched = slow = 0;
}

export function updateScene(dt, focus, racing, treadmillLevel) {
  time += dt;
  keepSmooth(dt);
  beltMap.offset.y = (beltMap.offset.y + dt * Math.min(6, 1 + treadmillLevel * 0.35)) % 1;
  sky.position.copy(camera.position);
  clouds.position.x = Math.sin(time * 0.01) * 60;
  sun.target.position.set(focus.x, 0, focus.z - 8);
  sun.position.set(focus.x + 24, 52, focus.z + 22);
  crowd.forEach((group, i) => { group.position.y = Math.abs(Math.sin(time * (racing ? 7 : 2) + i * 1.6)) * (racing ? 0.45 : 0.08); });
  pad.visible = !racing;
  padGlow.opacity = 0.5 + Math.sin(time * 3) * 0.15;
  curtain.opacity = 0.55 + Math.sin(time * 3) * 0.15;
  if (confettiLeft > 0) {
    confettiLeft -= dt;
    confetti.visible = confettiLeft > 0;
    bits.forEach((bit, i) => {
      bit.v.y -= 14 * dt;
      bit.v.multiplyScalar(1 - 1.1 * dt);
      bit.p.addScaledVector(bit.v, dt);
      bit.p.y = Math.max(0.05, bit.p.y);
      helper.position.copy(bit.p);
      helper.rotation.set(time * 4 + bit.spin, bit.spin * 3 + time * 2, bit.spin);
      helper.updateMatrix();
      confetti.setMatrixAt(i, helper.matrix);
    });
    confetti.instanceMatrix.needsUpdate = true;
  }
  // Stay inside the gym walls
  camera.position.x = Math.max(WORLD.minX - 2, Math.min(WORLD.maxX + 2, camera.position.x));
  camera.position.z = Math.min(BACK_WALL - 1.5, camera.position.z);
}
