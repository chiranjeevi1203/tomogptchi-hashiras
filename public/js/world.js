// The 3D sky sanctuary: floating voxel islands, one den per pet, a boardwalk, clouds, rotors, birds.
import * as THREE from 'three';
import { buildCreature, setExpression, addStageDecor, STAGE_SCALE, box, mat } from './creatures.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// deterministic pseudo-random so islands look the same on every visit
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const BIOMES = {
  savanna: { top: ['#d2bb5c', '#c9b053', '#dcc66a', '#bfa64b'], dirt: '#a0693d', rock: '#7d5a44', roof: '#d9534f', wall: '#f0d9a8', fence: '#8b5a2b' },
  meadow: { top: ['#7ccf4a', '#86d957', '#6fc043', '#92e05f'], dirt: '#94603a', rock: '#6f5141', roof: '#5b7fd6', wall: '#fff1d6', fence: '#a0663a' },
  forest: { top: ['#4f9e3a', '#5aa842', '#468f33', '#62b049'], dirt: '#7a5233', rock: '#5c4636', roof: '#8e5bd6', wall: '#e8d2b0', fence: '#6b4426' },
  lagoon: { top: ['#9ed36a', '#a8dc74', '#93c862', '#b3e07e'], dirt: '#a07a4a', rock: '#7b6650', roof: '#06a3b5', wall: '#fff6e0', fence: '#9c6b3f' },
  tundra: { top: ['#eef6ff', '#e2efff', '#f7fbff', '#d9e9fa'], dirt: '#9fb3c8', rock: '#6d7f94', roof: '#3a86ff', wall: '#ffffff', fence: '#7a8fa6' },
  volcano: { top: ['#5a4a4a', '#4d3f3f', '#655353', '#584545'], dirt: '#3d2f2f', rock: '#2e2424', roof: '#ff7b00', wall: '#8a7070', fence: '#3a2a2a' },
  empty: { top: ['#a8c98a', '#9fbf82', '#b2d396'], dirt: '#9a7a5a', rock: '#7d6a58', roof: '#aaa', wall: '#ddd', fence: '#8b5a2b' },
  hub: { top: ['#e2d3b8', '#d9c9ac', '#ead9bd'], dirt: '#a5835e', rock: '#806650', roof: '#ef476f', wall: '#fff4e0', fence: '#8b5a2b' },
};

const ISLAND = 13; // tiles per side
const HALF = ISLAND / 2;

export function slotPosition(slot) {
  const col = slot % 2, row = Math.floor(slot / 2);
  return new THREE.Vector3(col === 0 ? -11 : 11, 0, -row * 15);
}

// Collects many boxes and emits one InstancedMesh (one draw call per island).
class VoxBatch {
  constructor() { this.items = []; }
  add(x, y, z, w, h, d, color) { this.items.push([x, y, z, w, h, d, color]); }
  build(material, shadows = true) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, this.items.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    this.items.forEach(([x, y, z, w, h, d, color], i) => {
      m.compose(p.set(x, y, z), q, s.set(w, h, d)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.set(color));
    });
    mesh.castShadow = shadows; mesh.receiveShadow = true;
    return mesh;
  }
}

function textSign(text, w = 2.2, h = 0.7) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#9a6a43'; g.fillRect(0, 0, 256, 80);
  g.fillStyle = '#b67f55'; for (let y = 6; y < 80; y += 18) g.fillRect(0, y, 256, 8);
  g.strokeStyle = '#5e3b2c'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 72);
  g.font = '40px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#3b2416'; g.fillText(text, 129, 44); g.fillStyle = '#fff4e0'; g.fillText(text, 128, 41);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  return mesh;
}

function emojiSprite(text, size = 0.8) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(4, 4, 56, 48, 14); g.fill();
  g.beginPath(); g.moveTo(24, 50); g.lineTo(32, 62); g.lineTo(40, 50); g.fill();
  g.font = text.length > 2 ? 'bold 22px sans-serif' : '32px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#334'; g.fillText(text, 32, 29);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(size, size, size); s.renderOrder = 10;
  return s;
}
const EMOTES = { hungry: '🍪', tired: '🔋', sad: '💧', dirty: '🫧', love: '❤️', sleep: 'Zzz' };

// ---------------- particles ----------------
class Particles {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.geo = new THREE.BoxGeometry(1, 1, 1);
  }
  emit(kind, pos, n = 14) {
    const presets = {
      hearts: { colors: ['#ff4d8d', '#ff85b3'], up: 2.2, spread: 0.8, g: -0.5, size: 0.14, life: 1.4 },
      crumbs: { colors: ['#c68b59', '#e6b07a', '#8b5a2b'], up: 1.8, spread: 1.4, g: -7, size: 0.08, life: 0.9 },
      sparks: { colors: ['#ffe14d', '#5ff5ff', '#ffffff'], up: 3, spread: 2.2, g: -4, size: 0.09, life: 0.8, glow: true },
      bubbles: { colors: ['#e0fbff', '#9be8ff', '#ffffff'], up: 1.4, spread: 0.9, g: 0.6, size: 0.16, life: 1.6 },
      confetti: { colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'], up: 5, spread: 3, g: -6, size: 0.12, life: 2.2 },
      dust: { colors: ['#e8dcc0', '#d6c7a6'], up: 0.6, spread: 1, g: 0, size: 0.18, life: 0.7 },
      smoke: { colors: ['#6b6b6b', '#8a8a8a', '#555'], up: 1.2, spread: 0.3, g: 0.4, size: 0.3, life: 2.6 },
    };
    const p = presets[kind] || presets.sparks;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.geo, p.glow ? new THREE.MeshBasicMaterial({ color: pick(p.colors), transparent: true })
        : new THREE.MeshLambertMaterial({ color: pick(p.colors), transparent: true }));
      m.position.copy(pos).add(new THREE.Vector3(rand(-0.3, 0.3), rand(0, 0.3), rand(-0.3, 0.3)));
      m.scale.setScalar(p.size * rand(0.7, 1.3));
      this.scene.add(m);
      this.list.push({ m, v: new THREE.Vector3(rand(-p.spread, p.spread), p.up * rand(0.6, 1.2), rand(-p.spread, p.spread)), g: p.g, life: p.life * rand(0.7, 1.1), max: p.life, spin: rand(-6, 6) });
    }
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.m); p.m.material.dispose(); this.list.splice(i, 1); continue; }
      p.v.y += p.g * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * dt;
      p.m.material.opacity = Math.min(1, p.life / (p.max * 0.4));
    }
  }
}

// ---------------- island ----------------
function buildIsland(world, center, biome, opts = {}) {
  const B = BIOMES[biome];
  const group = new THREE.Group();
  group.position.copy(center);
  const solid = new VoxBatch(), glow = new VoxBatch();
  const r = rng(opts.seed || 7);
  const size = opts.size || ISLAND;
  const half = size / 2;
  const inside = (i, j, rad) => { const dx = i + 0.5 - half, dz = j + 0.5 - half; return Math.max(Math.abs(dx), Math.abs(dz)) * 0.7 + Math.hypot(dx, dz) * 0.3 < rad; };

  // top layer
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
    if (!inside(i, j, half)) continue;
    solid.add(i + 0.5 - half, -0.25, j + 0.5 - half, 1, 0.5, 1, B.top[Math.floor(r() * B.top.length)]);
  }
  // underside: shrinking layers of dirt then rock
  for (let k = 1; k <= 7; k++) {
    const rad = half - k * 0.85 + r() * 0.4;
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      if (!inside(i, j, rad) || r() < 0.06 * k) continue;
      const col = k <= 1 ? B.dirt : k <= 3 ? (r() < 0.5 ? B.dirt : B.rock) : B.rock;
      solid.add(i + 0.5 - half, -0.5 - k + 0.5 - 0.5, j + 0.5 - half, 1, 1, 1, col);
    }
  }
  // hanging roots / crystals
  for (let n = 0; n < 6; n++) {
    const x = Math.floor(r() * 6) - 3 + 0.5, z = Math.floor(r() * 6) - 3 + 0.5;
    const len = 2 + Math.floor(r() * 4);
    for (let k = 0; k < len; k++) solid.add(x, -8 - k, z, 0.6 - k * 0.08, 1, 0.6 - k * 0.08, B.rock);
  }
  // grass edge drips
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
    if (inside(i, j, half) && !inside(i, j, half - 1) && r() < 0.35) solid.add(i + 0.5 - half, -0.75, j + 0.5 - half, 1.02, 0.5, 1.02, B.top[0]);
  }

  const points = {};
  const gateSide = center.x < 0 ? 1 : -1; // gate faces the boardwalk at x=0

  if (biome === 'hub') {
    buildHub(solid, glow, B, group, world);
  } else if (biome === 'empty') {
    // a quiet unclaimed island with a hatch pedestal
    solid.add(0, 0.3, 0, 2, 0.6, 2, '#b8a88a');
    solid.add(0, 0.7, 0, 1.4, 0.2, 1.4, '#d8c8a8');
    for (let n = 0; n < 5; n++) { const a = r() * 6.28, d = 3 + r() * 2; addTree(solid, Math.cos(a) * d, Math.sin(a) * d, 'meadow', r); }
    const egg = new THREE.Group();
    const cols = ['#ffffff', '#ffe8a3', '#ffd166'];
    [[0.6, 0.2], [0.8, 0.25], [0.9, 0.3], [0.8, 0.25], [0.55, 0.2], [0.3, 0.15]].reduce((y, [w, h], i) => {
      box(egg, w, h, w, mat(cols[i % 3], 0.35), 0, y + h / 2, 0); return y + h;
    }, 0);
    egg.position.set(0, 1.0, 0);
    group.add(egg);
    points.egg = egg;
    const sign = textSign('HATCH HERE', 2.4, 0.7);
    sign.position.set(gateSide * (half - 1.2), 1.6, 0); sign.rotation.y = gateSide * Math.PI / 2;
    group.add(sign);
    solid.add(gateSide * (half - 1.2), 0.6, 0, 0.15, 1.2, 0.15, '#6b4426');
  } else {
    buildDen(solid, glow, B, biome, r, half, gateSide, points);
  }

  const lambert = new THREE.MeshLambertMaterial({ color: 0xffffff });
  group.add(solid.build(lambert));
  if (glow.items.length) group.add(glow.build(new THREE.MeshBasicMaterial({ color: 0xffffff }), false));

  // sky-lift rotor under the island
  const rotor = new THREE.Group();
  rotor.position.set(0, -6.5, 0);
  box(rotor, 0.8, 1.6, 0.8, '#5c677d', 0, 0.8, 0);
  for (let b = 0; b < 3; b++) {
    const blade = box(rotor, 5.5, 0.12, 0.7, '#e9ecef', 0, 0, 0);
    blade.rotation.y = (b / 3) * Math.PI;
    blade.castShadow = false;
  }
  box(rotor, 0.5, 0.5, 0.5, '#ffd166', 0, -0.1, 0);
  group.add(rotor);

  // tethered balloons
  const balloons = [];
  const corners = [[-half + 1, -half + 1], [half - 1, half - 1]];
  corners.forEach(([x, z], idx) => {
    const bal = new THREE.Group();
    const colors = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#f78c6b'];
    const c1 = colors[(Math.abs(center.z) + idx * 2) % colors.length], c2 = colors[(Math.abs(center.z) + idx * 2 + 1) % colors.length];
    [[0.9, 0.5], [1.3, 0.6], [1.4, 0.6], [1.2, 0.5], [0.7, 0.35]].reduce((y, [w, h], i) => {
      box(bal, w, h, w, i % 2 ? c1 : c2, 0, y + h / 2, 0); return y + h;
    }, 0);
    box(bal, 0.4, 0.3, 0.4, '#8b5a2b', 0, -0.9, 0);
    const rope = box(bal, 0.03, 4, 0.03, '#ddd', 0, -2.5, 0); rope.castShadow = false;
    bal.position.set(x, 5.5 + idx, z);
    bal.userData.phase = r() * 6;
    group.add(bal); balloons.push(bal);
  });

  // invisible click volume
  const hit = new THREE.Mesh(new THREE.BoxGeometry(size, 3, size), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  hit.position.y = 1;
  group.add(hit);

  return { group, rotor, balloons, points, hit, gateSide, biome };
}

function addTree(b, x, z, biome, r) {
  if (biome === 'savanna') { // flat-top acacia
    b.add(x, 1.2, z, 0.35, 2.4, 0.35, '#6b4226');
    b.add(x, 2.5, z, 3.0, 0.4, 2.4, '#5c9a3a'); b.add(x + 0.3, 2.85, z - 0.2, 2.0, 0.35, 1.6, '#6db345');
  } else if (biome === 'forest') { // pine
    b.add(x, 0.6, z, 0.4, 1.2, 0.4, '#5b3a22');
    [[2.0, 1.3], [1.5, 2.0], [1.0, 2.7], [0.5, 3.3]].forEach(([w, y]) => b.add(x, y, z, w, 0.7, w, r() < 0.5 ? '#2f7d32' : '#3a8f3d'));
  } else if (biome === 'tundra') { // snowy pine
    b.add(x, 0.6, z, 0.4, 1.2, 0.4, '#5b3a22');
    [[1.8, 1.3], [1.3, 2.0], [0.8, 2.6]].forEach(([w, y]) => { b.add(x, y, z, w, 0.6, w, '#3d7a5a'); b.add(x, y + 0.32, z, w * 0.8, 0.12, w * 0.8, '#ffffff'); });
  } else if (biome === 'volcano') { // charred stump with glow
    b.add(x, 0.8, z, 0.5, 1.6, 0.5, '#2b2020'); b.add(x + 0.4, 1.4, z, 0.6, 0.2, 0.2, '#2b2020');
  } else if (biome === 'lagoon') { // palm
    for (let k = 0; k < 5; k++) b.add(x + k * 0.12, 0.4 + k * 0.6, z, 0.32, 0.6, 0.32, k % 2 ? '#8b6a43' : '#a07d52');
    const tx = x + 0.6, ty = 3.3;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dz]) => b.add(tx + dx * 0.8, ty - 0.15, z + dz * 0.8, dx ? 1.6 : 0.45, 0.2, dz ? 1.6 : 0.45, '#3fa34d'));
    b.add(tx, ty, z, 0.6, 0.3, 0.6, '#3fa34d');
  } else { // round voxel tree
    b.add(x, 0.8, z, 0.4, 1.6, 0.4, '#6b4226');
    b.add(x, 2.1, z, 1.8, 1.3, 1.8, '#5fbf3f'); b.add(x, 2.9, z, 1.1, 0.6, 1.1, '#73d14f');
    if (r() < 0.5) b.add(x + 0.5, 2.3, z + 0.92, 0.25, 0.25, 0.1, '#ff4d6d');
  }
}

function buildDen(solid, glow, B, biome, r, half, gateSide, points) {
  // fence ring with a gate facing the boardwalk
  const f = half - 1; // 5.5 for a 13-tile island
  const steps = Math.round(f * 2);
  for (let n = 0; n <= steps; n++) {
    const t = -f + n;
    const sides = [[t, -f, 'x'], [t, f, 'x'], [-f, t, 'z'], [f, t, 'z']];
    for (const [x, z, axis] of sides) {
      if (Math.abs(x - gateSide * f) < 0.01 && axis === 'z' && Math.abs(z) < 1.6) continue; // gate opening
      if (n % 2 === 0) { solid.add(x, 0.55, z, 0.22, 1.1, 0.22, B.fence); solid.add(x, 1.15, z, 0.3, 0.12, 0.3, '#ffd166'); }
      if (n === steps) continue;
      const [rx, rz, w, d] = axis === 'x' ? [x + 0.5, z, 1, 0.1] : [x, z + 0.5, 0.1, 1];
      solid.add(rx, 0.75, rz, w, 0.12, d, B.fence);
      solid.add(rx, 0.4, rz, w, 0.12, d, B.fence);
    }
  }
  // gate posts + arch
  for (const s of [-1, 1]) solid.add(gateSide * f, 1.1, s * 1.7, 0.35, 2.2, 0.35, B.fence);
  solid.add(gateSide * f, 2.3, 0, 0.35, 0.3, 3.8, B.fence);
  points.signPos = new THREE.Vector3(gateSide * (f + 0.25), 2.85, 0);

  // hut in the back corner
  const hx = -gateSide * (f - 2.2), hz = -f + 2.2;
  solid.add(hx, 1.0, hz, 3.0, 2.0, 2.6, B.wall);
  solid.add(hx, 0.15, hz, 3.2, 0.3, 2.8, '#9a8b7a');
  for (let k = 0; k < 4; k++) solid.add(hx, 2.15 + k * 0.32, hz, 3.6 - k * 0.85, 0.32, 3.2, k % 2 ? B.roof : shadeHex(B.roof));
  solid.add(hx, 0.75, hz + 1.31, 0.9, 1.4, 0.06, '#4a2f1d'); // door
  solid.add(hx + 0.95, 1.3, hz + 1.31, 0.5, 0.5, 0.06, '#9be8ff'); // window
  solid.add(hx - 0.95, 1.3, hz + 1.31, 0.5, 0.5, 0.06, '#9be8ff');
  points.bed = new THREE.Vector3(hx, 0, hz + 2.0);

  // feeding trough
  const tx = gateSide * 2.5, tz = f - 1.6;
  solid.add(tx, 0.3, tz, 1.8, 0.6, 0.8, '#8b5a2b');
  solid.add(tx, 0.62, tz, 1.5, 0.1, 0.55, '#e9c46a');
  for (let k = 0; k < 4; k++) solid.add(tx - 0.5 + k * 0.33, 0.72, tz, 0.15, 0.12, 0.15, '#c0c0c0'); // bolt biscuits
  points.trough = new THREE.Vector3(tx, 0, tz - 1.1);

  // solar charging pad
  const px = -gateSide * 2.4, pz = f - 2.0;
  solid.add(px, 0.06, pz, 1.8, 0.12, 1.8, '#4a4e69');
  glow.add(px, 0.14, pz, 1.4, 0.04, 1.4, '#3cf0ff');
  solid.add(px + 0.9, 0.8, pz - 0.9, 0.15, 1.6, 0.15, '#4a4e69');
  solid.add(px + 0.9, 1.65, pz - 0.9, 0.9, 0.08, 0.6, '#1d3557');
  glow.add(px + 0.9, 1.7, pz - 0.9, 0.8, 0.02, 0.5, '#4cc9f0');
  points.pad = new THREE.Vector3(px, 0, pz);

  // pond / bath
  const wx = gateSide * 2.6, wz = -f + 2.4;
  const wcol = biome === 'volcano' ? '#ff6b1a' : biome === 'tundra' ? '#bde0fe' : '#4cc9f0';
  solid.add(wx, 0.05, wz, 2.6, 0.12, 2.0, '#9a8b7a');
  (biome === 'volcano' ? glow : solid).add(wx, 0.08, wz, 2.2, 0.1, 1.6, wcol);
  points.bath = new THREE.Vector3(wx, 0, wz + 1.4);

  // biome props
  const spots = [[-f + 1.3, 0.3], [-f + 1.4, f - 1.3], [f - 1.3, -0.2], [0.4, -f + 1.2]];
  spots.forEach(([x, z]) => { if (Math.abs(x - hx) + Math.abs(z - hz) > 3 && r() < 0.85) addTree(solid, x * (gateSide > 0 ? -1 : 1), z, biome, r); });
  for (let n = 0; n < 14; n++) {
    const x = (r() - 0.5) * (f * 2 - 1), z = (r() - 0.5) * (f * 2 - 1);
    if (biome === 'meadow' || biome === 'lagoon') solid.add(x, 0.12, z, 0.18, 0.24, 0.18, pick(['#ff595e', '#ffca3a', '#ffffff', '#c77dff']));
    else if (biome === 'tundra') solid.add(x, 0.15, z, 0.5, 0.3, 0.5, '#ffffff');
    else if (biome === 'volcano') { if (n % 3 === 0) glow.add(x, 0.03, z, 0.4, 0.06, 0.4, '#ff8c1a'); else solid.add(x, 0.2, z, 0.45, 0.4, 0.45, '#2e2424'); }
    else if (biome === 'forest') solid.add(x, 0.15, z, 0.3, 0.3, 0.3, pick(['#d62828', '#f4a261', '#7a5233']));
    else solid.add(x, 0.12, z, 0.4, 0.24, 0.4, pick(['#a08453', '#b89a64']));
  }
  // toy box + tyre swing post (play area)
  solid.add(0.5, 0.3, -1.5, 0.6, 0.6, 0.6, '#ffd166');
  solid.add(-gateSide * 0.5, 0.15, 2.2, 0.9, 0.3, 0.9, '#264653');
  points.play = new THREE.Vector3(0, 0, 0.5);
}

function shadeHex(hex) {
  const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s, hsl.l * 0.8); return '#' + c.getHexString();
}

function buildHub(solid, glow, B, group, world) {
  // Keeper's lodge
  solid.add(0, 1.6, -2, 6, 3.2, 4, B.wall);
  for (let k = 0; k < 4; k++) solid.add(0, 3.4 + k * 0.4, -2, 6.6 - k * 1.5, 0.4, 4.6, k % 2 ? B.roof : shadeHex(B.roof));
  solid.add(0, 1.0, 0.02, 1.4, 2.0, 0.08, '#4a2f1d');
  for (const s of [-1, 1]) { solid.add(s * 2, 1.9, 0.02, 0.9, 0.9, 0.08, '#9be8ff'); solid.add(s * 2, 1.9, 0.06, 1.0, 0.1, 0.05, '#fff'); }
  solid.add(2.6, 5.5, -3.2, 0.12, 3, 0.12, '#ddd');
  solid.add(3.2, 6.6, -3.2, 1.1, 0.7, 0.06, '#06d6a0');
  // hatchery nest
  solid.add(-3.6, 0.25, 3, 2.4, 0.5, 2.4, '#a0693d'); solid.add(-3.6, 0.55, 3, 2.0, 0.15, 2.0, '#e9c46a');
  [['#ff6b6b', -4.1, 2.7], ['#7ae582', -3.2, 3.3], ['#9be8ff', -3.6, 2.5]].forEach(([c, x, z]) => { solid.add(x, 0.85, z, 0.45, 0.55, 0.45, c); solid.add(x, 1.18, z, 0.3, 0.15, 0.3, c); });
  // lamp posts
  for (const [x, z] of [[-5, -0.5], [5, -0.5], [-2, 5.2], [2, 5.2]]) { solid.add(x, 1.2, z, 0.18, 2.4, 0.18, '#3a3a3a'); glow.add(x, 2.5, z, 0.4, 0.4, 0.4, '#ffe8a3'); }
  // flowers
  for (let n = 0; n < 20; n++) solid.add(rand(-5.5, 5.5), 0.12, rand(1.5, 5.5), 0.18, 0.24, 0.18, pick(['#ff595e', '#ffca3a', '#ffffff', '#c77dff']));
  const sign = textSign('KEEPER LODGE', 3.2, 0.8);
  sign.position.set(0, 3.0, 0.08);
  group.add(sign);
  // windmill propeller on the roof
  const mill = new THREE.Group(); mill.position.set(-2.2, 5.2, -0.2);
  box(mill, 0.3, 0.3, 0.4, '#5c677d', 0, 0, 0);
  for (let b = 0; b < 4; b++) { const bl = box(mill, 0.3, 2.2, 0.06, '#ffd166', 0, 0, 0.22); bl.rotation.z = (b / 4) * Math.PI; }
  group.add(mill);
  world.spinners.push({ obj: mill, axis: 'z', speed: 2 });
}

// ---------------- pet actor ----------------
class PetActor {
  constructor(world, data, island) {
    this.world = world; this.data = data; this.island = island;
    this.rig = buildCreature(data.species, data.color);
    this.obj = this.rig.wrap;
    island.group.add(this.obj);
    this.pos = new THREE.Vector3(rand(-2, 2), 0, rand(-1, 2));
    this.obj.position.copy(this.pos);
    this.yaw = rand(0, 6.28);
    this.target = null; this.mode = 'idle'; this.modeT = rand(1, 3); this.walkPhase = 0;
    this.scale = STAGE_SCALE[data.stage] || 1; this.scaleCur = this.scale;
    this.nextBlink = rand(2, 5);
    this.emote = null; this.emoteKey = null;
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(2, 2.6, 2.4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    this.hit.position.y = 1.2; this.hit.userData.petId = data.id;
    this.obj.add(this.hit);
    // a ball to play with
    this.ball = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshLambertMaterial({ color: '#ff595e' }));
    box(this.ball, 1.02, 0.3, 1.02, '#ffffff');
    this.ball.castShadow = true; this.ball.position.set(1.5, 0.2, 1.5);
    island.group.add(this.ball); this.ballVel = new THREE.Vector3();
    this.sign = null;
    this.apply(data, true);
  }
  apply(data, first = false) {
    const prev = this.data; this.data = data;
    if (first || prev.color !== data.color) this.rig.setColor(data.color);
    if (first || prev.stage !== data.stage) {
      this.scale = STAGE_SCALE[data.stage] || 1;
      addStageDecor(this.rig, data.stage);
    }
    if (first || prev.name !== data.name) {
      if (this.sign) this.island.group.remove(this.sign);
      this.sign = textSign(data.name.toUpperCase(), 2.6, 0.75);
      const sp = this.island.points.signPos;
      this.sign.position.copy(sp); this.sign.rotation.y = this.island.gateSide * Math.PI / 2;
      this.island.group.add(this.sign);
    }
    if (data.asleep && this.mode !== 'sleep' && this.mode !== 'toBed') this.goTo(this.island.points.bed, 'toBed');
    if (!data.asleep && (this.mode === 'sleep' || this.mode === 'toBed')) { this.mode = 'idle'; this.modeT = 1; this.world.particles.emit('dust', this.worldPos(), 6); }
  }
  worldPos(y = 1) { return this.obj.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, y * this.scaleCur, 0)); }
  goTo(p, mode) { this.target = p.clone().add(new THREE.Vector3(rand(-0.3, 0.3), 0, rand(-0.3, 0.3))); this.mode = mode; }
  perform(action) {
    const P = this.island.points;
    this.pending = action;
    if (action === 'feed') this.goTo(P.trough, 'toAct');
    else if (action === 'charge') this.goTo(P.pad, 'toAct');
    else if (action === 'clean') this.goTo(P.bath, 'toAct');
    else if (action === 'play') { this.kickBall(); this.mode = 'play'; this.modeT = 4; }
    else if (action === 'pat') { this.mode = 'happy'; this.modeT = 1.6; this.world.particles.emit('hearts', this.worldPos(1.6), 10); }
    else if (action === 'nap') { /* handled via apply(asleep) */ }
    else if (action === 'evolve') { this.mode = 'evolve'; this.modeT = 2.4; this.scaleCur = this.scale * 0.5; this.world.particles.emit('confetti', this.worldPos(1.5), 60); }
  }
  kickBall() {
    const a = rand(0, 6.28);
    this.ballVel.set(Math.cos(a) * 4, 5, Math.sin(a) * 4);
  }
  update(dt, t) {
    const R = this.rig;
    const speedMul = this.data.stats.energy < 20 ? 0.5 : 1;
    let moving = false;
    this.modeT -= dt;

    if (this.target) {
      const d = this.target.clone().sub(this.pos); d.y = 0;
      const dist = d.length();
      if (dist < 0.15) {
        this.target = null;
        if (this.mode === 'toAct') { this.mode = 'act'; this.modeT = 2.6; this.actFx(true); }
        else if (this.mode === 'toBed') { this.mode = 'sleep'; }
        else { this.mode = 'idle'; this.modeT = rand(1.5, 4); }
      } else {
        const sp = (this.mode === 'toAct' ? 2.2 : 1.1) * speedMul;
        this.pos.addScaledVector(d.normalize(), Math.min(dist, sp * dt));
        this.turnTo(Math.atan2(d.x, d.z), dt);
        moving = true;
      }
    } else if (this.mode === 'idle' && this.modeT <= 0) {
      const s = this.data;
      if (s.stats.belly < 25 && Math.random() < 0.5) this.goTo(this.island.points.trough, 'wander');
      else if (s.stats.mood < 30 && Math.random() < 0.5) this.goTo(new THREE.Vector3(this.island.gateSide * 3.8, 0, rand(-1, 1)), 'wander'); // waits at the gate
      else this.goTo(new THREE.Vector3(rand(-3.5, 3.5), 0, rand(-2.5, 3.5)), 'wander');
    } else if (this.mode === 'play') {
      const b = this.ball.position;
      const d = b.clone().sub(this.pos); d.y = 0;
      if (d.length() > 0.6) { this.pos.addScaledVector(d.normalize(), Math.min(d.length(), 3 * dt)); this.turnTo(Math.atan2(d.x, d.z), dt); moving = true; }
      else if (this.ballVel.lengthSq() < 0.5) this.kickBall();
      if (Math.random() < dt * 2) this.world.particles.emit('hearts', this.worldPos(1.4), 2);
      if (this.modeT <= 0) { this.mode = 'idle'; this.modeT = 2; }
    } else if (this.mode === 'act') {
      this.actFx(false, dt);
      if (this.modeT <= 0) { this.mode = 'idle'; this.modeT = 2; this.pending = null; }
    } else if ((this.mode === 'happy' || this.mode === 'evolve') && this.modeT <= 0) { this.mode = 'idle'; this.modeT = 1; }

    // ball physics
    if (this.ballVel.lengthSq() > 0.001 || this.ball.position.y > 0.2) {
      this.ballVel.y -= 14 * dt;
      this.ball.position.addScaledVector(this.ballVel, dt);
      if (this.ball.position.y < 0.2) { this.ball.position.y = 0.2; this.ballVel.y *= -0.45; this.ballVel.x *= 0.8; this.ballVel.z *= 0.8; if (Math.abs(this.ballVel.y) < 0.6) this.ballVel.y = 0; }
      for (const k of ['x', 'z']) if (Math.abs(this.ball.position[k]) > 4.6) { this.ball.position[k] = Math.sign(this.ball.position[k]) * 4.6; this.ballVel[k] *= -0.7; }
      this.ball.rotation.x += this.ballVel.z * dt * 2; this.ball.rotation.z -= this.ballVel.x * dt * 2;
      if (this.ballVel.lengthSq() < 0.02 && this.ball.position.y <= 0.21) this.ballVel.set(0, 0, 0);
    }

    // keep inside fence
    this.pos.x = Math.max(-4.6, Math.min(4.6, this.pos.x)); this.pos.z = Math.max(-4.6, Math.min(4.6, this.pos.z));

    // pose
    this.scaleCur += (this.scale - this.scaleCur) * Math.min(1, dt * 3);
    this.obj.scale.setScalar(this.scaleCur);
    const sleeping = this.mode === 'sleep';
    this.walkPhase += dt * (moving ? 11 * speedMul : 0);
    const swing = moving ? Math.sin(this.walkPhase) * 0.6 : 0;
    R.legs.forEach((l, i) => {
      const target = sleeping ? (i < 2 || R.biped ? -1.3 : 1.3) : swing * (i % 2 === (i < 2 ? 0 : 1) ? 1 : -1);
      l.rotation.x += (target - l.rotation.x) * Math.min(1, dt * 12);
    });
    let y = moving ? Math.abs(Math.sin(this.walkPhase)) * 0.08 : 0;
    if (this.mode === 'happy' || this.mode === 'evolve') { y = Math.abs(Math.sin(t * 9)) * 0.5; this.yaw += dt * (this.mode === 'evolve' ? 8 : 3); }
    if (this.mode === 'act' && this.pending === 'clean') this.yaw += dt * 4;
    if (sleeping) y = -0.25 * (R.biped ? 0.5 : 1);
    this.obj.position.set(this.pos.x, y, this.pos.z);
    this.obj.rotation.y = this.yaw;
    const sad = this.data.stats.mood < 30 || this.data.stats.energy < 18;
    const eating = this.mode === 'act' && this.pending === 'feed';
    const headX = sleeping ? 0.35 : eating ? 0.35 + Math.sin(t * 14) * 0.2 : sad ? 0.25 : Math.sin(t * 1.3) * 0.06;
    R.head.rotation.x += (headX - R.head.rotation.x) * Math.min(1, dt * 8);
    R.head.rotation.y = moving || sleeping ? 0 : Math.sin(t * 0.7 + this.data.id) * 0.35;
    R.tail.rotation.y = Math.sin(t * (this.data.stats.mood > 60 ? 9 : 3)) * 0.4;
    R.body.position.y = sleeping ? 0 : Math.sin(t * 2) * 0.02;
    if (R.wings) R.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * (moving || this.mode === 'happy' ? 0.3 + Math.sin(t * 18) * 0.4 : 0.05); });

    // face
    this.nextBlink -= dt;
    const blink = this.nextBlink < 0 && this.nextBlink > -0.13;
    if (this.nextBlink < -0.13) this.nextBlink = rand(2, 5);
    let expr = this.data.expression;
    if (this.mode === 'happy' || this.mode === 'play' || this.mode === 'evolve') expr = 'love';
    if (sleeping) expr = 'sleep';
    setExpression(R.face, expr, blink);

    // emote bubble
    const want = sleeping ? 'sleep' : (EMOTES[expr] && expr !== 'happy' && this.mode !== 'play' ? expr : null);
    if (want !== this.emoteKey) {
      if (this.emote) this.obj.remove(this.emote);
      this.emote = want ? emojiSprite(EMOTES[want], 0.9) : null;
      if (this.emote) this.obj.add(this.emote);
      this.emoteKey = want;
    }
    if (this.emote) {
      const top = R.biped ? 2.3 : 2.4;
      this.emote.position.set(0, top + Math.sin(t * 3) * 0.1, 0);
      this.emote.scale.setScalar((0.9 + Math.sin(t * 4) * 0.05) / this.scaleCur);
    }
  }
  turnTo(target, dt) {
    let d = target - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * Math.min(1, dt * 7);
  }
  actFx(start, dt = 0) {
    const p = this.pending;
    const P = this.world.particles;
    if (start) {
      if (p === 'feed') P.emit('crumbs', this.worldPos(0.8), 14);
      if (p === 'charge') P.emit('sparks', this.worldPos(0.8), 24);
      if (p === 'clean') P.emit('bubbles', this.worldPos(0.8), 18);
      this.turnTo(this.yaw, 0);
    } else if (Math.random() < dt * 6) {
      if (p === 'feed') P.emit('crumbs', this.worldPos(0.9), 3);
      if (p === 'charge') P.emit('sparks', this.worldPos(1), 4);
      if (p === 'clean') P.emit('bubbles', this.worldPos(1), 3);
    }
  }
  dispose() { this.island.group.remove(this.obj); this.island.group.remove(this.ball); if (this.sign) this.island.group.remove(this.sign); }
}

// ---------------- world ----------------
export class World {
  constructor(canvas, cb = {}) {
    this.cb = cb;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.pixel = true;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#cfe8ff', 70, 190);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 600);
    this.spinners = []; this.islands = {}; this.actors = {}; this.clouds = []; this.birds = [];
    this.particles = new Particles(this.scene);

    this.hemi = new THREE.HemisphereLight('#e8f4ff', '#a88d6a', 1.7);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.2);
    this.sun.position.set(40, 70, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 200 });
    this.sun.shadow.bias = -0.0008;
    this.sun.target.position.set(0, 0, -18);
    this.scene.add(this.sun, this.sun.target);

    // camera rig
    this.cam = { target: new THREE.Vector3(0, 0, -14), dist: 70, az: -0.55, pol: 0.95 };
    this.camGoal = { target: this.cam.target.clone(), dist: 70, az: -0.55, pol: 0.95 };

    this.buildStatic();
    for (let s = 0; s < 8; s++) this.setIsland(s, null);
    this.applyTimeOfDay();
    this.bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  buildStatic() {
    // hub island
    const hub = buildIsland(this, new THREE.Vector3(0, 0, 18), 'hub', { seed: 99, size: 15 });
    this.scene.add(hub.group); this.hub = hub;
    // boardwalk
    const walk = new VoxBatch();
    for (let z = 10; z >= -54; z -= 1) {
      walk.add(0, -0.1, z, 3, 0.2, 0.9, z % 2 ? '#b07a4f' : '#c08a5c');
      if (z % 3 === 0) for (const s of [-1, 1]) { walk.add(s * 1.6, 0.5, z, 0.18, 1.2, 0.18, '#7a4e2d'); }
      for (const s of [-1, 1]) walk.add(s * 1.6, 1.0, z, 0.08, 0.08, 1, '#e9d8a6');
      if (z % 9 === 0) walk.add(0, -0.4, z, 1.2, 0.5, 0.6, '#8b5a2b');
    }
    // bridges to each den
    for (let s = 0; s < 8; s++) {
      const p = slotPosition(s); const dir = Math.sign(p.x);
      for (let x = 1.8; x < Math.abs(p.x) - HALF + 0.8; x += 0.9) {
        walk.add(dir * x, -0.05, p.z, 0.8, 0.15, 2.4, x % 1.8 < 0.9 ? '#b07a4f' : '#c08a5c');
        walk.add(dir * x, 0.8, p.z - 1.2, 0.8, 0.06, 0.06, '#e9d8a6'); walk.add(dir * x, 0.8, p.z + 1.2, 0.8, 0.06, 0.06, '#e9d8a6');
      }
    }
    // lanterns along the walk
    this.lanterns = new VoxBatch();
    for (let z = 6; z >= -52; z -= 6) for (const s of [-1, 1]) { walk.add(s * 1.6, 1.4, z, 0.12, 0.8, 0.12, '#3a3a3a'); this.lanterns.add(s * 1.6, 1.9, z, 0.35, 0.35, 0.35, '#ffe8a3'); }
    this.scene.add(walk.build(new THREE.MeshLambertMaterial({ color: 0xffffff })));
    this.lanternMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.scene.add(this.lanterns.build(this.lanternMat, false));

    // big engine propellers on the sanctuary's flanks
    for (const [x, z] of [[-22, 8], [22, 8], [-22, -38], [22, -38]]) {
      const eng = new THREE.Group(); eng.position.set(x, -2, z);
      box(eng, 2.2, 2.2, 4, '#f1f1f1', 0, 0, 0); box(eng, 2.4, 0.5, 4.1, '#e5484d', 0, 0.4, 0);
      box(eng, 1.2, 1.2, 0.6, '#3a3a3a', 0, 0, 2.2);
      const prop = new THREE.Group(); prop.position.set(0, 0, 2.6);
      for (let b = 0; b < 3; b++) { const bl = box(prop, 0.5, 4.2, 0.12, '#ffd166', 0, 0, 0); bl.rotation.z = (b / 3) * Math.PI; }
      eng.add(prop);
      box(eng, Math.abs(x) - 12, 0.4, 0.4, '#5c677d', -Math.sign(x) * ((Math.abs(x) - 12) / 2 + 1), 0.5, 0);
      this.scene.add(eng);
      this.spinners.push({ obj: prop, axis: 'z', speed: 14 });
    }

    // clouds
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#c8dcff', emissiveIntensity: 0.35, transparent: true, opacity: 0.95 });
    for (let i = 0; i < 46; i++) {
      const c = new THREE.Group();
      const n = 3 + Math.floor(rand(0, 4));
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cloudMat);
        m.scale.set(rand(3, 8), rand(1.2, 2.5), rand(3, 6));
        m.position.set(rand(-4, 4), rand(0, 1), rand(-2, 2));
        c.add(m);
      }
      const below = i < 30;
      c.position.set(rand(-140, 140), below ? rand(-40, -14) : rand(8, 30), rand(-140, 80));
      c.userData.speed = rand(0.6, 2.2);
      this.scene.add(c); this.clouds.push(c);
    }

    // birds
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Group();
      box(b, 0.4, 0.3, 0.8, '#f1f1f1', 0, 0, 0); box(b, 0.2, 0.2, 0.2, '#ffb703', 0, 0, 0.5);
      const wings = [];
      for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * 0.2, 0.1, 0); box(w, 0.9, 0.06, 0.4, '#dfe7ef', s * 0.45, 0, 0); b.add(w); wings.push(w); }
      b.userData = { wings, r: rand(25, 45), h: rand(6, 14), sp: rand(0.15, 0.3) * (i % 2 ? 1 : -1), ph: rand(0, 6), cz: rand(-30, 0) };
      this.scene.add(b); this.birds.push(b);
    }
  }

  setIsland(slot, pet) {
    const biome = pet ? (pet.biome || 'meadow') : 'empty';
    const old = this.islands[slot];
    if (old && old.biome === biome) return old;
    if (old) { this.scene.remove(old.group); if (this.actors[old.petId]) { this.actors[old.petId].dispose(); delete this.actors[old.petId]; } }
    const isl = buildIsland(this, slotPosition(slot), biome, { seed: slot * 31 + 5 });
    isl.slot = slot;
    isl.hit.userData.slot = slot;
    this.scene.add(isl.group);
    this.islands[slot] = isl;
    return isl;
  }

  setPets(pets) {
    const seen = new Set();
    for (const p of pets) {
      seen.add(p.id);
      const isl = this.setIsland(p.slot, p);
      isl.petId = p.id;
      isl.hit.userData.petId = p.id;
      if (this.actors[p.id] && this.actors[p.id].island !== isl) { this.actors[p.id].dispose(); delete this.actors[p.id]; }
      if (!this.actors[p.id]) this.actors[p.id] = new PetActor(this, p, isl);
      else this.actors[p.id].apply(p);
    }
    for (const id of Object.keys(this.actors)) {
      if (!seen.has(Number(id))) {
        const a = this.actors[id]; const slot = a.island.slot;
        a.dispose(); delete this.actors[id];
        this.islands[slot].petId = null; this.setIsland(slot, null);
      }
    }
    for (let s = 0; s < 8; s++) if (!pets.find((p) => p.slot === s)) { const isl = this.setIsland(s, null); isl.petId = null; isl.hit.userData.petId = undefined; }
  }

  perform(petId, action) { this.actors[petId]?.perform(action); }

  focusPet(id) {
    const a = this.actors[id]; if (!a) return;
    const p = slotPosition(a.island.slot);
    const narrow = window.innerWidth < 700;
    this.camGoal.target.set(p.x + (narrow ? 0 : 2.5), 0, p.z + (narrow ? 4 : 0));
    this.camGoal.dist = 24; this.camGoal.pol = 0.9;
    this.camGoal.az = p.x < 0 ? -0.5 : 0.5;
  }
  focusSlot(slot) { const p = slotPosition(slot); this.camGoal.target.set(p.x, 0, p.z); this.camGoal.dist = 30; }
  overview() { this.camGoal.target.set(0, 0, -14); this.camGoal.dist = 78; this.camGoal.pol = 0.95; this.camGoal.az = -0.55; }
  flyTo(x, z) { this.camGoal.target.set(x, 0, z); }
  intro() {
    this.cam.target.set(0, 30, 120); this.cam.dist = 160; this.cam.pol = 1.3; this.cam.az = 0.2;
    this.camGoal.target.set(0, 0, 6); this.camGoal.dist = 62; this.camGoal.pol = 1.08; this.camGoal.az = -0.35;
    this.introSpin = true;
  }
  endIntro() { this.introSpin = false; this.overview(); }

  setPixel(on) {
    this.pixel = on;
    document.body.classList.toggle('pixel', on);
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const ratio = this.pixel ? Math.max(0.33, Math.min(0.5, 640 / Math.max(w, h) * 1.2)) : Math.min(window.devicePixelRatio, 1.75);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applyTimeOfDay() {
    const h = new Date().getHours();
    const phase = h >= 7 && h < 17 ? 'day' : (h >= 17 && h < 20) || (h >= 5 && h < 7) ? 'dusk' : 'night';
    document.body.classList.remove('day', 'dusk', 'night'); document.body.classList.add(phase);
    const cfg = {
      day: { fog: '#cfe8ff', sun: 2.2, hemi: 1.7, sunCol: '#fff3dc', lantern: '#ffe8a3' },
      dusk: { fog: '#e7b4a4', sun: 1.5, hemi: 1.3, sunCol: '#ffb37a', lantern: '#ffd27a' },
      night: { fog: '#33407a', sun: 0.6, hemi: 0.9, sunCol: '#9db4ff', lantern: '#fff2a8' },
    }[phase];
    this.scene.fog.color.set(cfg.fog); this.sun.intensity = cfg.sun; this.sun.color.set(cfg.sunCol); this.hemi.intensity = cfg.hemi;
    this.phase = phase;
  }

  bindInput() {
    const el = this.canvas;
    const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
    let down = null, pinch = null; const pointers = new Map();
    const pickAt = (x, y) => {
      ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const targets = [...Object.values(this.actors).map((a) => a.hit), ...Object.values(this.islands).map((i) => i.hit)];
      const hit = ray.intersectObjects(targets, false)[0];
      return hit ? hit.object.userData : null;
    };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: this.camGoal.dist }; down = null; }
      else down = { x: e.clientX, y: e.clientY, moved: 0, rotate: e.button === 2 || e.shiftKey };
    });
    el.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        this.camGoal.dist = THREE.MathUtils.clamp(pinch.dist * pinch.d / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), 12, 110);
        return;
      }
      if (!down) {
        const u = pickAt(e.clientX, e.clientY);
        el.style.cursor = u && (u.petId || u.slot !== undefined) ? 'pointer' : 'grab';
        return;
      }
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      down.moved += Math.abs(dx) + Math.abs(dy); down.x = e.clientX; down.y = e.clientY;
      if (down.rotate) { this.camGoal.az -= dx * 0.005; this.camGoal.pol = THREE.MathUtils.clamp(this.camGoal.pol - dy * 0.004, 0.45, 1.3); }
      else {
        const k = this.cam.dist * 0.0016;
        const fwd = new THREE.Vector3(Math.sin(this.cam.az), 0, Math.cos(this.cam.az));
        const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
        this.camGoal.target.addScaledVector(right, dx * k).addScaledVector(fwd, -dy * k);
        this.camGoal.target.x = THREE.MathUtils.clamp(this.camGoal.target.x, -40, 40);
        this.camGoal.target.z = THREE.MathUtils.clamp(this.camGoal.target.z, -70, 40);
        el.style.cursor = 'grabbing';
      }
    });
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (down && down.moved < 8) {
        const u = pickAt(e.clientX, e.clientY);
        if (u?.petId) this.cb.onPetClick?.(u.petId);
        else if (u && u.slot !== undefined) this.cb.onSlotClick?.(u.slot);
      }
      down = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.camGoal.dist = THREE.MathUtils.clamp(this.camGoal.dist * (1 + Math.sign(e.deltaY) * 0.1), 12, 110); }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea, select')) return;
      if (e.key === 'q') this.camGoal.az += 0.3;
      if (e.key === 'e') this.camGoal.az -= 0.3;
    });
  }

  mapData() {
    return {
      islands: Object.values(this.islands).map((i) => ({ x: i.group.position.x, z: i.group.position.z, biome: i.biome, petId: i.petId, slot: i.slot })),
      hub: { x: 0, z: 18 },
      cam: { x: this.cam.target.x, z: this.cam.target.z, dist: this.cam.dist, az: this.cam.az },
      pets: Object.values(this.actors).map((a) => { const p = a.obj.getWorldPosition(new THREE.Vector3()); return { x: p.x, z: p.z, color: a.data.color, expr: a.data.expression, id: a.data.id }; }),
    };
  }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    // camera easing
    const k = Math.min(1, dt * 2.4);
    this.cam.target.lerp(this.camGoal.target, k);
    this.cam.dist += (this.camGoal.dist - this.cam.dist) * k;
    this.cam.pol += (this.camGoal.pol - this.cam.pol) * k;
    this.cam.az += (this.camGoal.az - this.cam.az) * k;
    if (this.introSpin) this.camGoal.az = -0.35 + Math.sin(t * 0.15) * 0.4;
    const c = this.cam;
    this.camera.position.set(
      c.target.x + c.dist * Math.sin(c.pol) * Math.sin(c.az),
      c.target.y + c.dist * Math.cos(c.pol),
      c.target.z + c.dist * Math.sin(c.pol) * Math.cos(c.az),
    );
    this.camera.lookAt(c.target);

    // whole sanctuary gently bobs like it's flying
    const bob = Math.sin(t * 0.6) * 0.25;
    for (const isl of [...Object.values(this.islands), this.hub]) {
      isl.group.position.y = bob + Math.sin(t * 0.8 + isl.group.position.z * 0.1) * 0.15;
      isl.rotor.rotation.y += dt * 9;
      isl.balloons.forEach((b) => { b.position.y = 5.5 + Math.sin(t * 1.2 + b.userData.phase) * 0.35; b.rotation.y = Math.sin(t * 0.5 + b.userData.phase) * 0.3; });
      if (isl.points.egg) { isl.points.egg.rotation.y += dt; isl.points.egg.position.y = 1.0 + Math.sin(t * 2) * 0.15; }
    }
    for (const s of this.spinners) s.obj.rotation[s.axis] += dt * s.speed;
    for (const cl of this.clouds) { cl.position.x += cl.userData.speed * dt; if (cl.position.x > 150) cl.position.x = -150; }
    for (const b of this.birds) {
      const u = b.userData; const a = t * u.sp + u.ph;
      b.position.set(Math.cos(a) * u.r, u.h + Math.sin(t * 2 + u.ph) * 0.5, u.cz + Math.sin(a) * u.r);
      b.rotation.y = a * Math.sign(-u.sp) + (u.sp > 0 ? Math.PI : 0);
      b.lookAt(Math.cos(a + u.sp * 0.1) * u.r, b.position.y, u.cz + Math.sin(a + u.sp * 0.1) * u.r);
      u.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * Math.sin(t * 12 + u.ph) * 0.6; });
    }
    for (const a of Object.values(this.actors)) a.update(dt, t);
    this.particles.update(dt);
    if (t - (this.lastTod || 0) > 60) { this.lastTod = t; this.applyTimeOfDay(); }
    this.renderer.render(this.scene, this.camera);
    this.cb.onFrame?.(dt);
  }
}
