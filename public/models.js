// Everything on screen is built from simple shapes here
import * as THREE from 'three';

export const paint = (color) => new THREE.MeshLambertMaterial({ color });

export function box(w, h, d, material, x, y, z, parent) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function label(lines, height, color = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 80 * lines.length;
  const ctx = canvas.getContext('2d');
  Object.assign(ctx, {
    textAlign: 'center', textBaseline: 'middle', lineWidth: 10, lineJoin: 'round',
    strokeStyle: '#2b1d4b', fillStyle: color, font: 'bold 54px system-ui, sans-serif',
  });
  lines.forEach((line, i) => {
    ctx.strokeText(line, 256, 40 + i * 80, 490);
    ctx.fillText(line, 256, 40 + i * 80, 490);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set(height * 6.4, height * lines.length, 1);
  return sprite;
}

export function discard(root) {
  root.removeFromParent();
  root.traverse((o) => {
    if (o.isMesh) o.geometry.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
}

const limb = (parent, x, y, z, w, length, material) => {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  box(w, length, w, material, 0, -length / 2, 0, pivot);
  parent.add(pivot);
  return pivot;
};

export function createRunner(id, name) {
  const root = new THREE.Group();
  const shirt = paint(new THREE.Color().setHSL((id * 0.381) % 1, 0.75, 0.52));
  const skin = paint(0xffd2a6);
  const shorts = paint(0x27324d);
  const shoe = paint(0x8a8f99);
  box(1.2, 1.3, 0.7, shirt, 0, 1.95, 0, root);
  box(0.85, 0.85, 0.85, skin, 0, 3.05, 0, root);
  box(0.95, 0.25, 0.95, paint(0x4a2f1b), 0, 3.5, 0, root);
  const eye = paint(0x222222);
  for (const s of [-1, 1]) box(0.12, 0.2, 0.05, eye, s * 0.2, 3.1, -0.44, root);
  const legs = [-0.32, 0.32].map((x) => limb(root, x, 1.3, 0, 0.42, 1.3, shorts));
  const arms = [-0.82, 0.82].map((x) => limb(root, x, 2.5, 0, 0.4, 1.1, skin));
  for (const leg of legs) box(0.5, 0.28, 0.75, shoe, 0, -1.17, -0.12, leg);
  const tag = label([name], 0.9);
  tag.position.y = 4.5;
  root.add(tag);
  return { root, legs, arms, shoe, phase: 0, x: 0, y: 0, z: 0, r: 0 };
}

// ---------- Things to race ----------

function animal({ color, accent, size = 1, neck = 0, parts = '' }) {
  const g = new THREE.Group();
  const skin = paint(color);
  const extra = paint(accent);
  const black = paint(0x111111);
  box(1.1, 1, 2.2, skin, 0, 1.5, 0, g);
  if (neck) box(0.5, neck + 0.8, 0.5, skin, 0, 2 + neck / 2, -1.05, g);
  const head = new THREE.Group();
  head.position.set(0, 2.1 + neck, -1.4);
  g.add(head);
  box(0.8, 0.8, 0.8, skin, 0, 0, 0, head);
  box(0.45, 0.35, 0.35, extra, 0, -0.15, -0.5, head);
  for (const s of [-1, 1]) {
    box(0.06, 0.16, 0.16, black, s * 0.42, 0.12, -0.2, head);
    if (parts.includes('ears')) box(0.22, 0.35, 0.12, extra, s * 0.28, 0.5, 0.1, head);
  }
  if (parts.includes('mane')) box(1.3, 1.35, 0.45, extra, 0, 0, 0.35, head);
  if (parts.includes('shell')) box(1.5, 0.8, 2, extra, 0, 2, 0.1, g);
  if (parts.includes('stripes')) for (const z of [-0.7, -0.1, 0.5]) box(1.14, 1.04, 0.16, extra, 0, 1.5, z, g);
  if (parts.includes('tail')) box(0.18, 0.18, 0.9, extra, 0, 1.8, 1.45, g).rotation.x = 0.5;
  const legs = [[-1, -1], [1, 1], [1, -1], [-1, 1]].map(([x, z]) => limb(g, x * 0.36, 1.05, z * 0.8, 0.32, 1.05, skin));
  g.scale.setScalar(size);
  return { g, legs, height: (3 + neck) * size };
}

// boxes: [width, height, depth, colour, x, y, z]   wheels: [x, z, radius]
function machine(boxes, wheels, height) {
  const g = new THREE.Group();
  for (const [w, h, d, color, x, y, z] of boxes) box(w, h, d, paint(color), x, y, z, g);
  const rubber = paint(0x1b1b1f);
  const hub = paint(0xd5d8de);
  const spinning = wheels.map(([x, z, r]) => {
    const wheel = new THREE.Group();
    wheel.position.set(x, r, z);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.25, 14), rubber);
    tyre.rotation.z = Math.PI / 2;
    wheel.add(tyre);
    box(0.3, r * 1.3, r * 0.3, hub, 0, 0, 0, wheel);
    g.add(wheel);
    return wheel;
  });
  return { g, wheels: spinning, height };
}
const rider = (y, z, color) => [
  [0.8, 1, 0.5, color, 0, y + 0.5, z], [0.6, 0.6, 0.6, 0xffd2a6, 0, y + 1.3, z], [0.7, 0.3, 0.7, 0x222222, 0, y + 1.65, z],
];
const fourWheels = (x, z, r) => [[-x, -z, r], [x, -z, r], [-x, z, r], [x, z, r]];

const MODELS = {
  Snail: () => machine([
    [0.7, 0.4, 2, 0xd9b38c, 0, 0.2, 0], [0.8, 1.1, 1.1, 0xa0522d, 0, 0.9, 0.2], [0.84, 0.5, 0.5, 0xe08a4f, 0, 0.9, 0.2],
    [0.1, 0.6, 0.1, 0xd9b38c, -0.2, 0.7, -0.9], [0.1, 0.6, 0.1, 0xd9b38c, 0.2, 0.7, -0.9]], [], 1.6),
  Turtle: () => animal({ color: 0x6fae4e, accent: 0x3f6b35, size: 0.7, parts: 'shell' }),
  Pig: () => animal({ color: 0xf7a1b5, accent: 0xe07c95, size: 0.8, parts: 'ears' }),
  Dog: () => animal({ color: 0x9a6a3c, accent: 0x5b3b1f, size: 0.8, parts: 'ears tail' }),
  Skateboard: () => machine([[0.8, 0.12, 2.2, 0xff4d6d, 0, 0.5, 0], [0.5, 0.9, 0.4, 0x27324d, 0, 1, 0],
    ...rider(1.4, 0, 0xffc933)], fourWheels(0.35, 0.75, 0.22), 3.4),
  Fox: () => animal({ color: 0xe8641b, accent: 0xffffff, size: 0.75, parts: 'ears tail' }),
  Bicycle: () => machine([[0.12, 0.12, 1.6, 0x2fb5ff, 0, 1.1, 0], [0.12, 0.9, 0.12, 0x2fb5ff, 0, 1.2, -0.8],
    [0.9, 0.1, 0.1, 0x222222, 0, 1.7, -0.8], ...rider(1.4, 0.3, 0x4cc96a)], [[0, -0.9, 0.65], [0, 0.9, 0.65]], 3.5),
  Horse: () => animal({ color: 0x7a4a26, accent: 0x2b1a0e, size: 1.2, neck: 0.8, parts: 'ears tail' }),
  Lion: () => animal({ color: 0xe0a84a, accent: 0x9a5a1e, size: 1.1, parts: 'mane tail' }),
  Motorbike: () => machine([[0.6, 0.7, 1.7, 0xd32f2f, 0, 1.1, 0], [1, 0.12, 0.12, 0x222222, 0, 1.7, -0.7],
    [0.3, 0.3, 0.2, 0xfff3b0, 0, 1.4, -0.95], ...rider(1.4, 0.35, 0x222222)], [[0, -1.1, 0.7], [0, 1.1, 0.7]], 3.5),
  Cheetah: () => animal({ color: 0xf2c14e, accent: 0x33240f, size: 0.95, parts: 'stripes ears tail' }),
  Car: () => machine([[2.4, 0.8, 4.6, 0x2768d8, 0, 0.95, 0], [2, 0.8, 2.2, 0xbfe6ff, 0, 1.7, 0.2],
    [2.1, 0.15, 2.3, 0x2768d8, 0, 2.15, 0.2], [2.4, 0.15, 0.6, 0x222222, 0, 1.6, 2.2]], fourWheels(1.2, 1.4, 0.55), 2.4),
  Train: () => machine([[2.4, 2, 5.5, 0x1c8f47, 0, 1.7, 0.4], [2.6, 1.4, 1.8, 0x14633a, 0, 3.2, 2.2],
    [0.6, 1.2, 0.6, 0x222222, 0, 3.2, -1.6], [2.5, 0.5, 0.5, 0xd32f2f, 0, 0.7, -2.6]],
  [...fourWheels(1.25, 1.8, 0.6), [-1.25, 0, 0.6], [1.25, 0, 0.6]], 4.2),
  Plane: () => machine([[1.4, 1.4, 5.5, 0xf4f6fa, 0, 2, 0], [6.5, 0.18, 1.5, 0xe2483d, 0, 2, 0.1], [2.8, 0.15, 0.8, 0xe2483d, 0, 2.3, 2.4],
    [0.15, 1.4, 0.9, 0xe2483d, 0, 3.1, 2.4], [1, 0.5, 0.7, 0x8fd3ff, 0, 2.6, -1.8]], [[-0.8, -1, 0.4], [0.8, -1, 0.4], [0, 2, 0.35]], 4),
  Rocket: () => {
    const model = machine([[1.4, 1.4, 4.4, 0xf4f6fa, 0, 1.9, 0], [1.44, 1.44, 0.5, 0xd32f2f, 0, 1.9, -1], [3.2, 0.15, 1.1, 0xd32f2f, 0, 1.9, 1.8],
      [0.15, 3.2, 1.1, 0xd32f2f, 0, 1.9, 1.8], [0.9, 0.9, 1.4, 0xffb020, 0, 1.9, 2.8], [0.5, 0.5, 2.4, 0xfff3b0, 0, 1.9, 3.1]], [], 3.7);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 4, 1, false, Math.PI / 4), paint(0xd32f2f));
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 1.9, -3);
    model.g.add(nose);
    return model;
  },
};

export function createRacer({ name, speed }, mySpeed) {
  const { g, legs = [], wheels = [], height } = MODELS[name]();
  const root = new THREE.Group();
  root.add(g);
  const tag = label([name, `${speed} m/s`, speed > mySpeed ? 'Faster' : 'Slower'], 0.75, speed > mySpeed ? '#ffb3a8' : '#b9ffc0');
  tag.position.y = height + 1.5;
  root.add(tag);
  return { root, legs, wheels, speed, phase: 0 };
}

export function animateRacer(racer, moving, dt) {
  racer.phase += dt * Math.min(26, 6 + racer.speed * 0.35);
  const swing = moving ? Math.sin(racer.phase) * 0.8 : 0;
  racer.legs.forEach((leg, i) => { leg.rotation.x = i < 2 ? swing : -swing; });
  if (moving) for (const wheel of racer.wheels) wheel.rotation.x -= dt * Math.min(20, racer.speed);
}
