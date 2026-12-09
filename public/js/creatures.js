// Voxel robot pets, built from boxes. Every pet has an LCD "face screen" whose pixel-art
// expression reflects its state (happy, hungry, tired, sad, sleeping...).
import * as THREE from 'three';

const shared = new Map();
export function mat(color, glow = 0) {
  const key = `${color}|${glow}`;
  if (!shared.has(key)) {
    shared.set(key, new THREE.MeshLambertMaterial({
      color, emissive: glow ? new THREE.Color(color) : new THREE.Color(0), emissiveIntensity: glow,
    }));
  }
  return shared.get(key);
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
export function box(parent, w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(boxGeo, typeof material === 'string' || typeof material === 'number' ? mat(material) : material);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
}

// ---------------- face screen ----------------
const FACE_COLORS = { happy: '#5ff5ff', love: '#ff7ad9', sad: '#6fa8ff', hungry: '#ffb347', tired: '#c9b6ff', sleep: '#7f8cff', dirty: '#b5e36b', angry: '#ff5d5d' };
export function drawFace(canvas, expr, blink = false) {
  const g = canvas.getContext('2d');
  const W = 16, H = 12;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#10162b'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1b2547'; for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1); // scanlines
  const c = FACE_COLORS[expr] || FACE_COLORS.happy;
  g.fillStyle = c;
  const px = (x, y, w = 1, h = 1) => g.fillRect(x, y, w, h);
  const eyes = (fn) => { fn(3); fn(10); };
  if (blink && expr !== 'sleep') { eyes((x) => px(x, 4, 3, 1)); }
  else switch (expr) {
    case 'love':
      eyes((x) => { px(x, 3); px(x + 2, 3); px(x - 0, 4, 3); px(x + 1, 5); });
      px(5, 8, 6, 1); px(6, 9, 4, 1); break;
    case 'sad':
      eyes((x) => { px(x, 4, 3, 2); });
      g.fillStyle = '#9fd0ff'; px(3, 6); px(3, 7); g.fillStyle = c;
      px(6, 9, 4, 1); px(5, 10); px(10, 10); break;
    case 'hungry':
      eyes((x) => { px(x, 3, 3, 3); g.fillStyle = '#10162b'; px(x + 1, 4); g.fillStyle = c; });
      px(6, 8, 4, 1); px(6, 10, 4, 1); px(5, 9); px(10, 9); g.fillStyle = '#7fd8ff'; px(9, 11); g.fillStyle = c; break;
    case 'tired':
      eyes((x) => { px(x, 5, 3, 1); px(x, 4, 3, 1); g.fillStyle = '#10162b'; px(x, 4, 3, 1); g.fillStyle = c; px(x, 5, 3, 1); });
      px(6, 9); px(7, 10); px(8, 9); px(9, 10); break;
    case 'sleep':
      eyes((x) => { px(x, 5); px(x + 1, 6); px(x + 2, 5); });
      px(7, 9, 2, 1); break;
    case 'dirty':
      eyes((x) => px(x, 3, 3, 3));
      px(6, 9, 4, 1); g.fillStyle = '#6b5b3e'; px(1, 1, 2, 1); px(13, 8, 2, 2); px(12, 1); g.fillStyle = c; break;
    case 'angry':
      eyes((x) => px(x, 4, 3, 2)); px(3, 3); px(12, 3); px(6, 9, 4, 1); break;
    default: // happy
      eyes((x) => { px(x, 3, 3, 3); g.fillStyle = '#ffffff'; px(x, 3); g.fillStyle = c; });
      px(5, 8); px(10, 8); px(6, 9, 4, 1); break;
  }
}

function faceScreen(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = 16; canvas.height = 12;
  drawFace(canvas, 'happy');
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  mesh.userData.canvas = canvas; mesh.userData.tex = tex; mesh.userData.expr = 'happy';
  return mesh;
}
export function setExpression(face, expr, blink = false) {
  const key = expr + (blink ? '-b' : '');
  if (face.userData.key === key) return;
  face.userData.key = key; face.userData.expr = expr;
  drawFace(face.userData.canvas, expr, blink);
  face.userData.tex.needsUpdate = true;
}

// ---------------- builders ----------------
const METAL = '#8d99ae', DARK = '#2b2d42', GLOW = '#00f5d4', WHITE = '#f1f1f1';

function legRig(parent, x, y, z, w, h, color, footColor = DARK) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  box(pivot, w, h, w, color, 0, -h / 2, 0);
  box(pivot, w * 1.15, h * 0.18, w * 1.25, footColor, 0, -h + h * 0.09, 0.02);
  box(pivot, w * 1.05, w * 0.35, w * 1.05, METAL, 0, -h * 0.45, 0); // knee joint
  parent.add(pivot);
  return pivot;
}

function quad(P, o) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const by = o.legH + o.bodyH / 2;
  box(body, o.bodyW, o.bodyH, o.bodyL, P.body, 0, by, 0);
  box(body, o.bodyW * 0.8, o.bodyH * 0.25, o.bodyL * 0.6, P.belly, 0, by - o.bodyH * 0.45, 0); // belly plate
  box(body, o.bodyW * 1.02, 0.08, o.bodyL * 0.9, P.trim, 0, by + o.bodyH * 0.1, 0); // seam line
  // rivets
  for (const sx of [-1, 1]) for (const sz of [-0.3, 0, 0.3]) box(body, 0.06, 0.06, 0.06, METAL, sx * (o.bodyW / 2 + 0.03), by + o.bodyH * 0.25, sz * o.bodyL);
  const legs = [];
  const lx = o.bodyW / 2 - o.legW / 2 - 0.02, lz = o.bodyL / 2 - o.legW / 2 - 0.05;
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) legs.push(legRig(root, sx * lx, o.legH, sz * lz, o.legW, o.legH, P.legs));
  const head = new THREE.Group();
  head.position.set(0, o.headY ?? by + o.bodyH * 0.35, o.headZ ?? o.bodyL / 2 + o.headL * 0.35);
  root.add(head);
  box(head, o.headW, o.headH, o.headL, P.body, 0, 0, 0);
  const face = faceScreen(o.headW * 0.78, o.headH * 0.62);
  face.position.set(0, o.faceY ?? o.headH * 0.05, o.headL / 2 + 0.011);
  head.add(face);
  box(head, o.headW * 0.86, o.headH * 0.72, 0.04, DARK, 0, face.position.y, o.headL / 2 - 0.005); // bezel
  const tail = new THREE.Group();
  tail.position.set(0, by + o.bodyH * 0.2, -o.bodyL / 2);
  root.add(tail);
  return { root, body, legs, head, face, tail, by };
}

const BUILDERS = {
  bolthorn(P) { // robo-rhino
    const r = quad(P, { bodyW: 1.1, bodyH: 0.8, bodyL: 1.45, legH: 0.38, legW: 0.3, headW: 0.8, headH: 0.65, headL: 0.6, headY: 0.85 });
    box(r.head, 0.18, 0.38, 0.18, mat('#ffd60a', 0.5), 0, 0.38, 0.22).rotation.x = 0.3; // lightning horn
    box(r.head, 0.12, 0.2, 0.12, mat('#ffd60a', 0.5), 0, 0.42, -0.05);
    for (const s of [-1, 1]) box(r.head, 0.12, 0.22, 0.1, P.trim, s * 0.42, 0.32, -0.1); // ears
    box(r.body, 0.9, 0.18, 1.0, P.trim, 0, r.by + 0.48, -0.05); // armor plate
    box(r.tail, 0.08, 0.08, 0.3, METAL, 0, 0, -0.15);
    return r;
  },
  stripewatt(P) { // robo-zebra
    const r = quad(P, { bodyW: 0.72, bodyH: 0.62, bodyL: 1.3, legH: 0.7, legW: 0.18, headW: 0.48, headH: 0.5, headL: 0.66, headY: 1.55, headZ: 0.78 });
    box(r.body, 0.3, 0.5, 0.3, P.body, 0, 1.25, 0.6).rotation.x = -0.5; // neck
    for (let i = 0; i < 5; i++) box(r.body, 0.1, 0.14, 0.12, mat(GLOW, 0.8), 0, 1.25 + i * 0.1, 0.45 + i * 0.07); // mane
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) box(r.body, 0.02, 0.5, 0.08, mat(GLOW, 0.8), s * 0.37, 1.0, i * 0.22); // neon stripes
    for (const s of [-1, 1]) box(r.head, 0.08, 0.26, 0.08, P.trim, s * 0.16, 0.35, -0.2);
    box(r.tail, 0.06, 0.4, 0.06, DARK, 0, -0.15, -0.05);
    box(r.tail, 0.1, 0.1, 0.1, mat(GLOW, 0.8), 0, -0.38, -0.05);
    return r;
  },
  hootbyte(P) { // robo-owl (biped)
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    box(body, 0.9, 0.85, 0.75, P.body, 0, 0.72, 0);
    box(body, 0.6, 0.5, 0.05, P.belly, 0, 0.62, 0.38);
    for (let i = 0; i < 3; i++) box(body, 0.5, 0.04, 0.06, P.trim, 0, 0.5 + i * 0.12, 0.4);
    const legs = [legRig(root, -0.22, 0.3, 0, 0.14, 0.3, METAL, '#ffb703'), legRig(root, 0.22, 0.3, 0, 0.14, 0.3, METAL, '#ffb703')];
    const head = new THREE.Group(); head.position.set(0, 1.4, 0.02); root.add(head);
    box(head, 0.95, 0.6, 0.7, P.body, 0, 0, 0);
    const face = faceScreen(0.78, 0.42); face.position.set(0, 0, 0.361); head.add(face);
    box(head, 0.86, 0.5, 0.04, DARK, 0, 0, 0.345);
    box(head, 0.12, 0.14, 0.1, '#ffb703', 0, -0.3, 0.38); // beak
    for (const s of [-1, 1]) box(head, 0.16, 0.22, 0.16, P.trim, s * 0.36, 0.38, 0).rotation.z = s * -0.3; // ear tufts
    box(head, 0.04, 0.35, 0.04, METAL, 0, 0.45, -0.1);
    box(head, 0.12, 0.12, 0.12, mat('#ff4d6d', 0.9), 0, 0.66, -0.1); // radar bulb
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Group(); w.position.set(s * 0.47, 0.95, 0); body.add(w);
      box(w, 0.12, 0.6, 0.55, P.trim, s * 0.04, -0.25, 0);
      for (let i = 0; i < 3; i++) box(w, 0.13, 0.04, 0.5, mat(GLOW, 0.6), s * 0.05, -0.15 - i * 0.14, 0);
      wings.push(w);
    }
    const tail = new THREE.Group(); tail.position.set(0, 0.45, -0.38); root.add(tail);
    box(tail, 0.4, 0.1, 0.25, P.trim, 0, 0, -0.1);
    return { root, body, legs, head, face, tail, wings, by: 0.72, biped: true };
  },
  wattamus(P) { // robo-hippo
    const r = quad(P, { bodyW: 1.25, bodyH: 0.85, bodyL: 1.55, legH: 0.28, legW: 0.34, headW: 0.95, headH: 0.6, headL: 0.75, headY: 0.75 });
    box(r.head, 1.0, 0.3, 0.3, P.trim, 0, -0.22, 0.32); // wide snout
    for (const s of [-1, 1]) { box(r.head, 0.08, 0.14, 0.06, WHITE, s * 0.3, -0.05, 0.47); box(r.head, 0.14, 0.14, 0.1, P.trim, s * 0.36, 0.36, -0.2); }
    box(r.body, 0.55, 0.35, 0.5, DARK, 0, r.by + 0.58, -0.2); // battery pack
    box(r.body, 0.15, 0.1, 0.15, mat('#80ff72', 0.9), 0.15, r.by + 0.8, -0.2);
    box(r.body, 0.15, 0.1, 0.15, mat('#ff595e', 0.9), -0.15, r.by + 0.8, -0.2);
    box(r.tail, 0.1, 0.1, 0.2, METAL, 0, 0, -0.1);
    return r;
  },
  longcoil(P) { // robo-giraffe
    const r = quad(P, { bodyW: 0.7, bodyH: 0.6, bodyL: 1.1, legH: 0.95, legW: 0.17, headW: 0.42, headH: 0.42, headL: 0.6, headY: 2.55, headZ: 0.62 });
    for (let i = 0; i < 9; i++) { // coil neck
      box(r.body, i % 2 ? 0.22 : 0.28, 0.13, i % 2 ? 0.22 : 0.28, i % 2 ? METAL : P.body, 0, 1.6 + i * 0.12, 0.42 + i * 0.012);
    }
    for (const [x, y, z] of [[-0.36, 1.35, 0.2], [0.36, 1.25, -0.25], [-0.36, 1.2, -0.3], [0.36, 1.4, 0.25]]) box(r.body, 0.02, 0.16, 0.18, P.trim, x, y, z);
    box(r.body, 0.36, 0.12, 0.5, P.trim, 0, 1.6, -0.1);
    for (const s of [-1, 1]) { box(r.head, 0.06, 0.24, 0.06, METAL, s * 0.12, 0.3, -0.15); box(r.head, 0.1, 0.1, 0.1, mat(GLOW, 0.9), s * 0.12, 0.45, -0.15); }
    box(r.tail, 0.05, 0.45, 0.05, METAL, 0, -0.2, 0);
    return r;
  },
  snapgear(P) { // robo-croc
    const r = quad(P, { bodyW: 0.85, bodyH: 0.45, bodyL: 1.6, legH: 0.22, legW: 0.22, headW: 0.62, headH: 0.36, headL: 0.95, headY: 0.48, headZ: 1.15, faceY: 0.05 });
    r.face.position.set(0, 0.2, -0.1); r.face.rotation.x = -Math.PI / 2 + 0.6; // face looks up from top of head
    for (let i = 0; i < 6; i++) box(r.head, 0.06, 0.08, 0.06, WHITE, (i % 2 ? 1 : -1) * 0.25, -0.18, 0.4 - i * 0.12); // teeth
    for (let i = 0; i < 5; i++) { // gear spikes
      const g = box(r.body, 0.08, 0.18, 0.18, P.trim, 0, 0.8, 0.55 - i * 0.28); g.rotation.x = Math.PI / 4;
    }
    for (let i = 0; i < 4; i++) box(r.tail, 0.5 - i * 0.1, 0.32 - i * 0.05, 0.3, i % 2 ? P.trim : P.body, 0, -0.05 - i * 0.02, -0.15 - i * 0.28);
    return r;
  },
  frostpaw(P) { // robo-bear cub
    const r = quad(P, { bodyW: 1.0, bodyH: 0.85, bodyL: 1.15, legH: 0.35, legW: 0.3, headW: 0.85, headH: 0.75, headL: 0.65, headY: 1.25, headZ: 0.55 });
    for (const s of [-1, 1]) { box(r.head, 0.22, 0.22, 0.12, P.trim, s * 0.33, 0.46, -0.05); box(r.head, 0.1, 0.1, 0.13, '#bde0fe', s * 0.33, 0.46, -0.05); }
    box(r.body, 0.5, 0.45, 0.05, mat('#7ae7ff', 0.7), 0, r.by + 0.05, 0.585); // ice core
    box(r.head, 0.24, 0.16, 0.1, P.trim, 0, -0.32, 0.36);
    box(r.tail, 0.2, 0.2, 0.15, P.trim, 0, 0, -0.05);
    return r;
  },
  emberfox(P) { // robo-fox
    const r = quad(P, { bodyW: 0.62, bodyH: 0.55, bodyL: 1.2, legH: 0.48, legW: 0.16, headW: 0.62, headH: 0.52, headL: 0.55, headY: 1.15, headZ: 0.68 });
    for (const s of [-1, 1]) { const e = box(r.head, 0.18, 0.34, 0.1, P.trim, s * 0.2, 0.4, -0.05); e.rotation.z = s * -0.25; box(r.head, 0.08, 0.18, 0.11, mat('#ff9e00', 0.7), s * 0.2, 0.38, -0.04).rotation.z = s * -0.25; }
    box(r.head, 0.3, 0.2, 0.25, WHITE, 0, -0.18, 0.32);
    for (let i = 0; i < 4; i++) box(r.tail, 0.32 - i * 0.03, 0.3, 0.26, i === 3 ? mat('#ffd166', 0.9) : mat('#ff7b00', 0.4 + i * 0.1), 0, 0.1 + i * 0.12, -0.1 - i * 0.22);
    return r;
  },
};

export function buildCreature(species, color) {
  const P = { body: new THREE.MeshLambertMaterial({ color }), belly: mat(shade(color, 0.15)), trim: mat(shade(color, -0.18)), legs: mat(METAL) };
  const rig = (BUILDERS[species] || BUILDERS.bolthorn)(P);
  rig.paint = P.body;
  rig.setColor = (c) => { P.body.color.set(c); P.belly = mat(shade(c, 0.15)); };
  const wrap = new THREE.Group();
  wrap.add(rig.root);
  rig.wrap = wrap;
  return rig;
}

// Accessories added on evolution.
export function addStageDecor(rig, stage) {
  if (rig.decor) { rig.head.remove(rig.decor); rig.decor = null; }
  const d = new THREE.Group();
  const top = new THREE.Box3().setFromObject(rig.head).max.y - rig.head.getWorldPosition(new THREE.Vector3()).y;
  if (stage === 'junior') {
    box(d, 0.04, 0.22, 0.04, METAL, 0.2, top + 0.1, 0);
    box(d, 0.1, 0.1, 0.1, mat('#ffd166', 0.9), 0.2, top + 0.25, 0);
  } else if (stage === 'adult') {
    box(d, 0.5, 0.06, 0.5, mat('#ffd166', 0.3), 0, top + 0.03, 0);
    box(d, 0.3, 0.2, 0.3, mat('#ef476f', 0.2), 0, top + 0.16, 0);
  } else if (stage === 'legend') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      box(d, 0.09, 0.22, 0.09, mat('#ffd60a', 0.8), Math.cos(a) * 0.22, top + 0.12, Math.sin(a) * 0.22);
    }
    box(d, 0.5, 0.07, 0.5, mat('#ffd60a', 0.6), 0, top + 0.03, 0);
    box(d, 0.08, 0.08, 0.08, mat('#ff4dff', 1), 0, top + 0.18, 0.22);
  }
  rig.head.add(d);
  rig.decor = d;
}

export const STAGE_SCALE = { sprout: 1.05, junior: 1.25, adult: 1.45, legend: 1.6 };

// ---------------- 2D pixel eggs ----------------
const EGG_STYLES = {
  ember: { base: '#d8432b', light: '#ff8a3d', dark: '#7a1d10', spot: '#ffd166', pattern: 'cracks' },
  moss: { base: '#58b947', light: '#9be564', dark: '#2a6b25', spot: '#f7f7f7', pattern: 'drips' },
  frost: { base: '#7ec8e3', light: '#d6f3ff', dark: '#3a7ca5', spot: '#ffffff', pattern: 'flakes' },
};
export function drawEgg(canvas, type, crack = 0) {
  const s = EGG_STYLES[type];
  const g = canvas.getContext('2d');
  const W = 24, H = 30;
  canvas.width = W; canvas.height = H;
  g.clearRect(0, 0, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = (x + 0.5 - W / 2) / (W / 2 - 1.5), ny = (y + 0.5 - H * 0.56) / (H * 0.44);
    const r = nx * nx * (ny < 0 ? 1.35 + ny * 0.35 : 1) + ny * ny;
    if (r > 1) continue;
    let col = s.base;
    if (r > 0.82) col = s.dark;
    else if (nx < -0.25 && ny < -0.2 && r < 0.55) col = s.light;
    if (s.pattern === 'cracks' && ((x * 7 + y * 3) % 23 === 0 || (y > 14 && (x + y) % 11 === 0))) col = s.spot;
    if (s.pattern === 'drips' && y < 11 + ((x * 5) % 4) && r < 0.82) col = s.light;
    if (s.pattern === 'drips' && ((x === 8 && y === 6) || (x === 14 && y === 9) || (x === 11 && y === 4))) col = s.spot;
    if (s.pattern === 'flakes' && ((x % 6 === 3 && y % 7 === 4) || (x % 6 === 2 && y % 7 === 4) || (x % 6 === 3 && y % 7 === 3))) col = s.spot;
    g.fillStyle = col; g.fillRect(x, y, 1, 1);
  }
  if (crack > 0) {
    g.fillStyle = '#1a1a1a';
    const pts = [[4, 13], [6, 15], [8, 12], [10, 15], [12, 12], [14, 15], [16, 12], [18, 15], [20, 13]];
    pts.slice(0, Math.ceil(pts.length * crack)).forEach(([x, y]) => g.fillRect(x, y, 2, 1));
  }
}

// ---------------- portraits ----------------
let snapRenderer, snapScene, snapCam;
const portraitCache = new Map();
export function portrait(species, color, expr = 'happy', size = 96) {
  const key = `${species}|${color}|${expr}|${size}`;
  if (portraitCache.has(key)) return portraitCache.get(key);
  if (!snapRenderer) {
    const c = document.createElement('canvas');
    snapRenderer = new THREE.WebGLRenderer({ canvas: c, antialias: false, alpha: true, preserveDrawingBuffer: true });
    snapScene = new THREE.Scene();
    snapScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.2));
    const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(2, 3, 4); snapScene.add(d);
    snapCam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  }
  snapRenderer.setSize(size, size, false);
  const rig = buildCreature(species, color);
  setExpression(rig.face, expr);
  snapScene.add(rig.wrap);
  const bb = new THREE.Box3().setFromObject(rig.wrap);
  const ctr = bb.getCenter(new THREE.Vector3()); const sz = bb.getSize(new THREE.Vector3()).length();
  rig.wrap.rotation.y = 0.6;
  snapCam.position.set(ctr.x + sz * 0.9, ctr.y + sz * 0.35, ctr.z + sz * 1.6);
  snapCam.lookAt(ctr.x, ctr.y + sz * 0.05, ctr.z);
  snapRenderer.render(snapScene, snapCam);
  const url = snapRenderer.domElement.toDataURL();
  snapScene.remove(rig.wrap);
  portraitCache.set(key, url);
  return url;
}
