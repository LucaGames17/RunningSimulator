// Building blocks and the runners
import * as THREE from 'three';

export const paint = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

export function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
export const box = (w, h, d, material, x, y, z, parent) => add(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z);
const capsule = (radius, length) => new THREE.CapsuleGeometry(radius, length, 6, 14);
const ball = (radius) => new THREE.SphereGeometry(radius, 22, 16);

export function label(lines, height, color = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 80 * lines.length;
  const ctx = canvas.getContext('2d');
  Object.assign(ctx, {
    textAlign: 'center', textBaseline: 'middle', lineWidth: 9, lineJoin: 'round',
    strokeStyle: '#0f1d33', fillStyle: color, font: '800 52px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif',
  });
  lines.forEach((line, i) => {
    ctx.strokeText(line, 256, 40 + i * 80, 490);
    ctx.fillText(line, 256, 40 + i * 80, 490);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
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

const SKINS = [0xf6cfa8, 0xe0a878, 0xb97a4b, 0x8a5533, 0xffdcc0];
const HAIR = [0x3b2314, 0x17120f, 0xc98d3a, 0x7a3b1d, 0x2b2b33];

// A limb with a joint in the middle: hip and knee, or shoulder and elbow
function limb(parent, x, y, radius, upper, lower, upperPaint, lowerPaint) {
  const top = new THREE.Group();
  top.position.set(x, y, 0);
  parent.add(top);
  add(top, capsule(radius, upper - radius), upperPaint, 0, -upper / 2, 0);
  const joint = new THREE.Group();
  joint.position.y = -upper;
  top.add(joint);
  add(joint, capsule(radius * 0.82, lower - radius), lowerPaint, 0, -lower / 2, 0);
  return { top, joint };
}

// lines: the text above their head
export function createRunner(id, lines, textColor) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans forward when running
  root.add(body);
  const hue = (id * 0.381) % 1;
  const shirt = paint(new THREE.Color().setHSL(hue, 0.8, 0.5));
  const trim = paint(0xffffff);
  const shorts = paint(new THREE.Color().setHSL(hue, 0.55, 0.2));
  const skin = paint(SKINS[id % SKINS.length]);
  const hair = paint(HAIR[(id * 3) % HAIR.length], { roughness: 0.9 });
  const dark = paint(0x1b1b22, { roughness: 0.3 });
  const shoe = paint(0x8a8f99, { roughness: 0.45 });

  const chest = add(body, capsule(0.46, 0.62), shirt, 0, 2.08, 0);
  chest.scale.set(1.12, 1, 0.74);
  add(body, capsule(0.42, 0.12), shorts, 0, 1.5, 0).scale.set(1.12, 1, 0.8);
  box(0.62, 0.42, 0.03, trim, 0, 2.2, 0.35, body);
  box(0.62, 0.42, 0.03, trim, 0, 2.2, -0.35, body);
  add(body, new THREE.CylinderGeometry(0.16, 0.18, 0.3, 14), skin, 0, 2.8, 0);

  const head = new THREE.Group();
  head.position.y = 3.25;
  body.add(head);
  add(head, ball(0.44), skin).scale.set(0.95, 1.06, 0.98);
  const cap = add(head, new THREE.SphereGeometry(0.48, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, 0.06, 0.05);
  cap.rotation.x = 0.35;
  if (id % 3 === 1) add(head, ball(0.2), hair, 0, 0.2, 0.52); // a bun
  if (id % 3 === 2) add(head, new THREE.TorusGeometry(0.455, 0.05, 8, 26), trim, 0, 0.14, 0).rotation.x = Math.PI / 2; // a sweatband
  for (const s of [-1, 1]) {
    add(head, ball(0.065), dark, s * 0.16, 0.04, -0.41).scale.set(1, 1.35, 0.6);
    add(head, ball(0.09), skin, s * 0.43, 0, 0);
  }
  const smile = add(head, new THREE.TorusGeometry(0.12, 0.025, 6, 14, Math.PI), dark, 0, -0.13, -0.4);
  smile.rotation.z = Math.PI;

  const legs = [-0.25, 0.25].map((x) => limb(body, x, 1.42, 0.2, 0.68, 0.62, shorts, skin));
  const arms = [-0.63, 0.63].map((x) => limb(body, x, 2.5, 0.145, 0.55, 0.5, shirt, skin));
  for (const { joint } of legs) {
    const foot = add(joint, capsule(0.15, 0.34), shoe, 0, -0.58, -0.12);
    foot.rotation.x = Math.PI / 2;
    box(0.27, 0.07, 0.62, trim, 0, -0.7, -0.12, joint);
  }
  for (const { joint } of arms) add(joint, ball(0.15), skin, 0, -0.52, 0);

  const tag = label(lines, 0.8, textColor);
  tag.position.y = 4 + lines.length * 0.4;
  root.add(tag);
  return { root, body, legs, arms, shoe, phase: id, x: 0, y: 0, z: 0, r: 0 };
}

export function poseRunner(runner, pace, dt, lift = 0) {
  const { root, body, legs, arms } = runner;
  runner.phase += dt * Math.min(24, 7 + pace * 0.35);
  const effort = pace > 0.5 ? Math.min(1, 0.45 + pace * 0.02) : 0;
  const wave = runner.phase;
  root.position.set(runner.x, runner.y + lift, runner.z);
  root.rotation.y = runner.r;
  body.position.y = effort ? Math.abs(Math.cos(wave)) * 0.16 * effort : Math.sin(wave * 0.3) * 0.015;
  body.rotation.x = -0.2 * effort;
  [0, Math.PI].forEach((offset, i) => {
    const swing = Math.sin(wave + offset) * effort;
    legs[i].top.rotation.x = swing * 1.05 + 0.15 * effort;
    legs[i].joint.rotation.x = -(0.15 + Math.max(0, Math.cos(wave + offset)) * 1.7) * effort;
    arms[i].top.rotation.x = -swing * 1.0;
    arms[i].top.rotation.z = (i ? 1 : -1) * 0.1;
    arms[i].joint.rotation.x = 0.12 + 1.45 * effort;
  });
}
