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
    strokeStyle: '#12263f', fillStyle: color, font: 'bold 54px system-ui, sans-serif',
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

// lines: the text above their head
export function createRunner(id, lines, textColor) {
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
  const tag = label(lines, 0.85, textColor);
  tag.position.y = 4.1 + lines.length * 0.42;
  root.add(tag);
  return { root, legs, arms, shoe, phase: 0, x: 0, y: 0, z: 0, r: 0 };
}
