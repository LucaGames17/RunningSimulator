// The world: sky, stadium, track and gym. Nothing here affects the rules.
import * as THREE from 'three';
import { WORLD, TRACK, FINISH_Z, RACE_LENGTH, RACE_PAD, TREADMILL, TREADMILLS } from './rules.js';
import { paint, add, box, label } from './models.js';

const HORIZON = 0xcfe9ff;
let world = -1;
const phone = matchMedia('(pointer: coarse)').matches;

export const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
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

const ambient = new THREE.HemisphereLight(0xe6f3ff, 0x8fa878, 1.7);
scene.add(ambient);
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
function paintSky(lowColor, highColor) {
  const { position } = sky.geometry.attributes;
  const colors = [];
  const low = new THREE.Color(lowColor);
  const high = new THREE.Color(highColor);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    color.lerpColors(low, high, Math.min(1, Math.max(0, position.getY(i) / 420)));
    colors.push(color.r, color.g, color.b);
  }
  sky.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.background.set(lowColor);
  scene.fog.color.set(lowColor);
}
sky.renderOrder = -1;
scene.add(sky);

const clouds = new THREE.Group();
const cloudPaint = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.92, toneMapped: false });
{
  const puff = new THREE.SphereGeometry(1, 14, 10);
  for (let i = 0; i < 12; i++) {
    const cloud = new THREE.Group();
    for (const [x, y, size] of [[0, 0, 11], [-12, -2, 8], [12, -2, 8.5], [5, 4, 8]]) {
      const mesh = new THREE.Mesh(puff, cloudPaint);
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

// ---------- Worlds ----------

const ground = floor(900, 900, null, 0, -0.12, -100);
const surface = floor(trackWidth + 3, -trackEnd, null, 0, 0, trackEnd / 2);
const hills = [[-210, -190, 95, 38], [-95, -290, 120, 46], [70, -310, 130, 40], [220, -210, 100, 44], [230, -40, 80, 26], [-230, -30, 85, 28]]
  .map(([x, z, width, height], i) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14), paint(0xffffff, { roughness: 1 }));
    mesh.position.set(x, -4, z);
    mesh.scale.set(width, height, width * 0.6);
    mesh.userData = { shade: 1 - (i % 3) * 0.07, height };
    scene.add(mesh);
    return mesh;
  });

const random = (low, high) => low + Math.random() * (high - low);
// Spots on both sides, outside the stands
const spots = (count, near = 42, far = 97) => Array.from({ length: count }, (_, i) => ({
  x: (i % 2 ? 1 : -1) * random(near, far), z: 40 - (i / count) * 260, size: random(0.8, 1.5), turn: random(0, 6.28),
}));
const placer = new THREE.Object3D();
// items: [x, y, z, [scale x, y, z], [rotation x, y, z], colour]
function scatter(group, geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const tint = new THREE.Color();
  items.forEach(([x, y, z, scale, turn = [0, 0, 0], color = 0xffffff], i) => {
    placer.position.set(x, y, z);
    placer.scale.set(...scale);
    placer.rotation.set(...turn, 'YXZ');
    placer.updateMatrix();
    mesh.setMatrixAt(i, placer.matrix);
    mesh.setColorAt(i, tint.set(color));
  });
  mesh.frustumCulled = false;
  group.add(mesh);
}
const rough = (color) => paint(color, { roughness: 1 });
const glow = (color, extra) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...extra });
const trunk = new THREE.CylinderGeometry(0.45, 0.65, 5, 7);

function stadiumScenery(group) {
  const trees = spots(90);
  scatter(group, trunk, rough(0x7a5232), trees.map(({ x, z, size: s }) => [x, 2.2 * s, z, [s, s, s]]));
  scatter(group, new THREE.IcosahedronGeometry(1, 2), rough(0xffffff), trees.flatMap(({ x, z, size: s }) => {
    const color = new THREE.Color().setHSL(random(0.27, 0.34), 0.5, random(0.3, 0.42));
    return [[0, 7, 0, 3.4], [1.7, 5.7, 0.8, 2.5], [-1.6, 5.9, -0.6, 2.6]].map(([dx, y, dz, r]) =>
      [x + dx * s, y * s, z + dz * s, [r * s, r * s * 0.92, r * s], [0, 0, 0], color]);
  }));
}

function beachScenery(group) {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 500), paint(0x1fb6d9, { roughness: 0.15, metalness: 0.1 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.05, -412);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(1400, 5), glow(0xffffff));
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0, -0.02, -161);
  group.add(sea, foam);
  const palms = spots(60);
  scatter(group, new THREE.CylinderGeometry(0.28, 0.5, 10, 8), rough(0xa9794a), palms.map(({ x, z, size: s, turn }) => [x, 4.8 * s, z, [s, s, s], [0.08, turn, 0]]));
  scatter(group, new THREE.SphereGeometry(1, 10, 6), rough(0xffffff), palms.flatMap(({ x, z, size: s, turn }) => Array.from({ length: 7 }, (_, i) => {
    const angle = turn + i * 0.9;
    return [x + Math.sin(angle) * 2.5 * s, 9.3 * s, z + Math.cos(angle) * 2.5 * s, [0.6 * s, 0.14 * s, 3 * s], [0.38, angle, 0], i % 2 ? 0x3faa4a : 0x58c458];
  })));
  const umbrellas = spots(34, 38, 60);
  scatter(group, new THREE.CylinderGeometry(0.08, 0.08, 4, 6), rough(0xffffff), umbrellas.map(({ x, z }) => [x + 4, 2, z + 3, [1, 1, 1]]));
  scatter(group, new THREE.ConeGeometry(2.6, 1.1, 10), rough(0xffffff), umbrellas.map(({ x, z }, i) => [x + 4, 4.2, z + 3, [1, 1, 1], [0, 0, 0], [0xff5b5b, 0xffd23f, 0x3dc1ff, 0xff8ad1][i % 4]]));
}

function snowScenery(group) {
  const trees = spots(100);
  scatter(group, trunk, rough(0x5b3d28), trees.map(({ x, z, size: s }) => [x, 1.2 * s, z, [s, s * 0.6, s]]));
  const tiers = [[3.6, 4.2, 4], [2.8, 6.8, 3.6], [1.9, 9.2, 3.2]];
  scatter(group, new THREE.ConeGeometry(1, 1, 10), rough(0x2f6b52), trees.flatMap(({ x, z, size: s }) => tiers.map(([r, y, h]) => [x, y * s, z, [r * s, h * s, r * s]])));
  scatter(group, new THREE.ConeGeometry(1, 1, 10), rough(0xffffff), trees.flatMap(({ x, z, size: s }) => tiers.map(([r, y, h]) => [x, (y + h * 0.27) * s, z, [r * 0.62 * s, h * 0.56 * s, r * 0.62 * s]])));
  const snowmen = spots(16, 38, 48);
  scatter(group, new THREE.SphereGeometry(1, 16, 12), rough(0xffffff), snowmen.flatMap(({ x, z }) => [[1.3, 1], [0.95, 2.7], [0.65, 4]].map(([r, y]) => [x, y, z, [r, r, r]])));
  scatter(group, new THREE.ConeGeometry(0.14, 0.9, 8), rough(0xff8a24), snowmen.map(({ x, z }) => [x, 4, z + 0.9, [1, 1, 1], [1.57, 0, 0]]));
}

function volcanoScenery(group) {
  for (const [x, z, size] of [[-60, -330, 150], [190, -300, 100], [-250, -200, 95]]) {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.16, size, size * 1.05, 26), rough(0x3a2a2c));
    cone.position.set(x, size * 0.45, z);
    const lava = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.165, size * 0.23, size * 0.09, 26), glow(0xff6a1a, { fog: false }));
    lava.position.set(x, size * 0.94, z);
    group.add(cone, lava);
  }
  const rocks = spots(110, 38, 100);
  scatter(group, new THREE.DodecahedronGeometry(1.8, 0), rough(0xffffff), rocks.map(({ x, z, size: s, turn }) => [x, 0.8 * s, z, [s, s * random(0.8, 2.2), s], [turn, turn, 0], turn > 3 ? 0x4a3a3c : 0x33282c]));
  const pools = spots(36, 42, 85);
  scatter(group, new THREE.CylinderGeometry(3, 3, 0.1, 20), glow(0xff7a1f), pools.map(({ x, z, size: s }) => [x, -0.05, z, [s * 1.5, 1, s]]));
  scatter(group, new THREE.CylinderGeometry(3.6, 3.9, 0.1, 20), rough(0x1d1517), pools.map(({ x, z, size: s }) => [x, -0.08, z, [s * 1.5, 1, s]]));
}

function spaceScenery(group) {
  for (const [x, y, z, size, color] of [[-230, 150, -400, 62, 0xff9a5c], [210, 190, -430, 40, 0x6fb7ff], [60, 260, -480, 18, 0xe0d2ff]]) {
    const planet = new THREE.Mesh(new THREE.SphereGeometry(size, 36, 24), paint(color, { fog: false, emissive: color, emissiveIntensity: 0.25 }));
    planet.position.set(x, y, z);
    group.add(planet);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(78, 108, 60), glow(0xffd9b0, { fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }));
  ring.position.set(-230, 150, -400);
  ring.rotation.set(1.25, 0.35, 0);
  group.add(ring);
  const stars = [];
  for (let i = 0; i < 1100; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(620);
    stars.push(v.x, Math.abs(v.y), v.z);
  }
  const sprinkle = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  group.add(new THREE.Points(sprinkle, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, toneMapped: false })));
  const craters = spots(50, 40, 100);
  scatter(group, new THREE.TorusGeometry(3, 0.7, 8, 22), rough(0x8d88a8), craters.map(({ x, z, size: s }) => [x, -0.1, z, [s, s, s], [1.57, 0, 0]]));
  const crystals = spots(70, 38, 90);
  scatter(group, new THREE.OctahedronGeometry(1.3, 0), paint(0xffffff, { roughness: 0.15, emissive: 0x5a35ff, emissiveIntensity: 0.5 }),
    crystals.map(({ x, z, size: s, turn }) => [x + 3, 1.6 * s, z, [s * 0.8, s * 2.2, s * 0.8], [0.15, turn, 0], turn > 3 ? 0x6ff0ff : 0xd08bff]));
}

// ground and track: base colour, second stripe. bits: drifting snow, embers or dust
const THEMES = [
  { sky: [HORIZON, 0x2f86e0], ambient: [0xe6f3ff, 0x8fa878, 1.7], sun: [0xfff0d6, 2.7], ground: ['#62b04d', '#6cbc56'], track: '#c44b32', hills: 0x5fa650, clouds: 0xffffff, build: stadiumScenery },
  { sky: [0xd8f6ff, 0x18a5e8], ambient: [0xf2fbff, 0xe0c890, 1.8], sun: [0xfff0c8, 2.9], ground: ['#efd9a0', '#ead298'], track: '#ef8354', hills: 0x4fb06a, hillHeight: 0.3, clouds: 0xffffff, build: beachScenery },
  { sky: [0xe6f0fa, 0x7fb2e0], ambient: [0xf0f6ff, 0xbfd0e4, 1.7], sun: [0xf4f8ff, 2.1], ground: ['#eef4fb', '#e4edf7'], track: '#3f7fc4', hills: 0xf2f7ff, clouds: 0xf4f8ff, bits: { color: 0xffffff, size: 0.3, speed: -7 }, build: snowScenery },
  { sky: [0x8a3a26, 0x1f1018], ambient: [0xffb48a, 0x5a2a20, 1.5], sun: [0xffb070, 2.4], ground: ['#4a3a38', '#443432'], track: '#6b2f2a', hills: 0x3f2e30, clouds: 0x4a3034, bits: { color: 0xffa040, size: 0.26, speed: 5 }, build: volcanoScenery },
  { sky: [0x2a1f55, 0x05040f], ambient: [0xcabfff, 0x57508a, 1.7], sun: [0xe8e4ff, 2.5], ground: ['#79749a', '#737093'], track: '#4b36a8', hills: 0x6a6590, clouds: null, bits: { color: 0xbfa8ff, size: 0.18, speed: 0.8 }, build: spaceScenery },
];
export const WORLD_COLORS = ['#3f8f3a', '#d9883a', '#4d8fc9', '#a83a24', '#5a3fc0'];

const BIT_COUNT = 700;
const dot = document.createElement('canvas');
dot.width = dot.height = 32;
{
  const ctx = dot.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.arc(16, 16, 15, 0, Math.PI * 2);
  ctx.fill();
}
const drifting = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: BIT_COUNT * 3 }, (_, i) => random(0, [90, 34, 110][i % 3])), 3)),
  new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
drifting.frustumCulled = false;
scene.add(drifting);

export function showWorld(n) {
  if (n === world) return;
  world = n;
  const theme = THEMES[n];
  paintSky(...theme.sky);
  ambient.color.set(theme.ambient[0]);
  ambient.groundColor.set(theme.ambient[1]);
  ambient.intensity = theme.ambient[2];
  sun.color.set(theme.sun[0]);
  sun.intensity = theme.sun[1];
  if (!theme.scenery) {
    theme.scenery = new THREE.Group();
    theme.build(theme.scenery);
    scene.add(theme.scenery);
    theme.groundMap = texture(256, theme.ground[0], 0.06, (ctx, size) => { ctx.fillStyle = theme.ground[1]; ctx.fillRect(0, 0, size, size / 2); });
    theme.groundMap.repeat.set(45, 45);
    theme.trackMap = texture(256, theme.track, 0.1);
    theme.trackMap.repeat.set(6, 30);
  }
  THEMES.forEach((t) => { if (t.scenery) t.scenery.visible = t === theme; });
  for (const [mesh, map] of [[ground, theme.groundMap], [surface, theme.trackMap]]) {
    mesh.material.map = map;
    mesh.material.needsUpdate = true;
  }
  hills.forEach((hill) => {
    hill.material.color.set(theme.hills).multiplyScalar(hill.userData.shade);
    hill.scale.y = hill.userData.height * (theme.hillHeight ?? 1);
  });
  clouds.visible = theme.clouds !== null;
  if (clouds.visible) cloudPaint.color.set(theme.clouds);
  drifting.visible = Boolean(theme.bits);
  if (theme.bits) {
    drifting.material.color.set(theme.bits.color);
    drifting.material.size = theme.bits.size;
  }
}

// ---------- Track ----------

{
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

showWorld(0);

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
  if (drifting.visible) {
    drifting.position.set(focus.x - 45, 0, focus.z - 80);
    const { position } = drifting.geometry.attributes;
    const { speed } = THEMES[world].bits;
    for (let i = 0; i < BIT_COUNT; i++) {
      position.setY(i, (position.getY(i) + speed * dt * (0.7 + (i % 5) * 0.15) + 34) % 34);
      position.setX(i, (position.getX(i) + Math.sin(time + i) * dt + 90) % 90);
    }
    position.needsUpdate = true;
  }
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
