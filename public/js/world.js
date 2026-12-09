// The Sky Ark: a flying zoo-ship above the clouds. Enclosed hull with bulwarks and railings,
// propeller engines, a bow lodge, and a row of fully walled dens (one per pet + spare plots).
import * as THREE from 'three';
import { buildCreature, setExpression, addStageDecor, STAGE_SCALE, box, mat, buildPerson, shade } from './creatures.js';

const rand = (a, b) => a + Math.random() * (b - a);
function rng(seed) { let s = (seed * 9301 + 49297) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---------- layout ----------
export const PLOT = 11;
const PLOT_X = 9.4, ROW = 12.6, WALK = 3.3, HULL = 15.8;
export function plotCenter(slot) {
  const side = slot % 2 === 0 ? -1 : 1, row = Math.floor(slot / 2);
  return { x: side * PLOT_X, z: -row * ROW, side, row };
}

// ---------- den themes per species ----------
export const THEMES = {
  buffalo: { name: 'Savanna Den', ground: ['#d8bf6e', '#cdb35f', '#e0c97c', '#c7ab55'], path: '#b8925a', wall: ['#a0522d', '#8b4423'], cap: '#e8d5b0', fence: 'wood',
    house: '#b5651d', roof: ['#d63c2f', '#f4efe6'], water: '#6f8f4e', waterGlow: 0, food: '#c8d86a', tree: 'acacia', accent: '#f2c14e' },
  zebra: { name: 'Grassland Den', ground: ['#8fd16a', '#84c75f', '#9adb73', '#7cbf57'], path: '#c9b38a', wall: ['#c9c2b8', '#b5aea4'], cap: '#ffffff', fence: 'picket',
    house: '#f4ead8', roof: ['#2f6fd6', '#f4efe6'], water: '#4fc3f7', waterGlow: 0.1, food: '#ff8c1a', tree: 'round', accent: '#2f6fd6' },
  pegasus: { name: 'Cloud Stable', ground: ['#c8ecb4', '#bfe6a8', '#d2f1c0', '#b5df9e'], path: '#e8e2d6', wall: ['#e9eef5', '#d6dde8'], cap: '#ffffff', fence: 'marble',
    house: '#ffffff', roof: ['#5fa8e8', '#f2c14e'], water: '#7fd8ff', waterGlow: 0.15, food: '#f2c14e', tree: 'cloud', accent: '#f2c14e' },
  unicorn: { name: 'Enchanted Glade', ground: ['#b8ecc0', '#c6f2cc', '#acdfb5', '#d3f6d6'], path: '#f6d6ec', wall: ['#e7b8e6', '#d9a3d8'], cap: '#fff0fb', fence: 'pastel',
    house: '#fff4fb', roof: ['#ff7eb6', '#ffffff'], water: '#7ff5e0', waterGlow: 0.25, food: '#c03eff', tree: 'blossom', accent: '#b197fc' },
  phoenix: { name: 'Ember Roost', ground: ['#5b4744', '#6a524e', '#4f3d3a', '#614b47'], path: '#3a2c2a', wall: ['#3d2b29', '#2f2120'], cap: '#6b4a3f', fence: 'iron',
    house: '#5a3d36', roof: ['#ff7b00', '#2a1d1b'], water: '#ff6b1a', waterGlow: 0.9, food: '#ff3d2e', tree: 'ember', accent: '#ff8c1a' },
};

// Collects boxes and emits one InstancedMesh per material (one draw call for many boxes).
class Vox {
  constructor() { this.items = []; }
  add(x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) { this.items.push([x, y, z, w, h, d, c, rx, ry, rz]); }
  build(material, shadows = true) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, Math.max(1, this.items.length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    this.items.forEach(([x, y, z, w, h, d, col, rx, ry, rz], i) => {
      q.setFromEuler(e.set(rx, ry, rz));
      m.compose(p.set(x, y, z), q, s.set(w, h, d)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.set(col));
    });
    mesh.count = this.items.length;
    mesh.castShadow = shadows; mesh.receiveShadow = true;
    return mesh;
  }
}
const LAMBERT = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
const BASIC = () => new THREE.MeshBasicMaterial({ color: 0xffffff });

function signTexture(text, { bg = '#8b5a2b', fg = '#fff4e0', w = 512, h = 128, font = 64, border = '#4a2f1d' } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.08)'; for (let y = 10; y < h; y += 26) g.fillRect(0, y, w, 10);
  g.strokeStyle = border; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
  g.font = `${font}px "Lilita One", "Arial Rounded MT Bold", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = font; while (g.measureText(text).width > w - 50 && size > 20) { size -= 4; g.font = `${size}px "Lilita One", sans-serif`; }
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText(text, w / 2 + 3, h / 2 + 7);
  g.fillStyle = fg; g.fillText(text, w / 2, h / 2 + 3);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
function signMesh(text, w, h, opts) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: signTexture(text, opts), side: THREE.DoubleSide }));
  m.castShadow = true;
  return m;
}
function bubbleSprite(text) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.roundRect(10, 12, 108, 90, 28); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(8, 6, 108, 90, 28); g.fill();
  g.beginPath(); g.moveTo(48, 92); g.lineTo(62, 120); g.lineTo(76, 92); g.fill();
  g.font = text.length > 2 ? 'bold 40px sans-serif' : '58px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#3b3b5c'; g.fillText(text, 62, 52);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.renderOrder = 20;
  return s;
}
const EMOTES = { hungry: '🍎', tired: '🔋', sad: '💧', dirty: '🫧', love: '❤️', sleep: 'Zzz' };

// ---------- particles ----------
class Particles {
  constructor(scene) { this.scene = scene; this.list = []; this.geo = new THREE.BoxGeometry(1, 1, 1); }
  emit(kind, pos, n = 14) {
    const P = {
      hearts: { c: ['#ff4d8d', '#ff85b3'], up: 2.2, sp: 0.8, g: -0.4, s: 0.13, life: 1.4 },
      food: { c: ['#c68b59', '#e6b07a', '#8fc742'], up: 1.6, sp: 1.2, g: -7, s: 0.08, life: 0.9 },
      sparks: { c: ['#ffe14d', '#5ff5ff', '#ffffff'], up: 3, sp: 2, g: -4, s: 0.09, life: 0.8, glow: 1 },
      bubbles: { c: ['#e0fbff', '#9be8ff', '#ffffff'], up: 1.4, sp: 0.9, g: 0.6, s: 0.15, life: 1.6 },
      confetti: { c: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'], up: 5, sp: 3, g: -6, s: 0.12, life: 2.2 },
      dust: { c: ['#e8dcc0', '#d6c7a6'], up: 0.6, sp: 1, g: 0, s: 0.16, life: 0.7 },
      embers: { c: ['#ff7b00', '#ffd23f', '#ff3d2e'], up: 1.6, sp: 0.35, g: 0.3, s: 0.07, life: 1.2, glow: 1 },
      magic: { c: ['#ff9ff3', '#feca57', '#48dbfb', '#ffffff'], up: 1.2, sp: 0.6, g: 0.2, s: 0.07, life: 1.4, glow: 1 },
      water: { c: ['#5ec8ff', '#a8e6ff'], up: 0.5, sp: 0.5, g: -9, s: 0.07, life: 0.8 },
    }[kind] || {};
    for (let i = 0; i < n; i++) {
      const color = P.c[Math.floor(Math.random() * P.c.length)];
      const m = new THREE.Mesh(this.geo, P.glow ? new THREE.MeshBasicMaterial({ color, transparent: true }) : new THREE.MeshLambertMaterial({ color, transparent: true }));
      m.position.copy(pos).add(new THREE.Vector3(rand(-0.3, 0.3), rand(0, 0.3), rand(-0.3, 0.3)));
      m.scale.setScalar(P.s * rand(0.7, 1.3));
      this.scene.add(m);
      this.list.push({ m, v: new THREE.Vector3(rand(-P.sp, P.sp), P.up * rand(0.6, 1.2), rand(-P.sp, P.sp)), g: P.g, life: P.life * rand(0.7, 1.1), max: P.life, spin: rand(-6, 6) });
    }
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]; p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.m); p.m.material.dispose(); this.list.splice(i, 1); continue; }
      p.v.y += p.g * dt; p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * dt;
      p.m.material.opacity = Math.min(1, p.life / (p.max * 0.4));
    }
  }
}

// ---------- props ----------
function tree(v, glow, x, z, kind, r, y = 0.4) {
  if (kind === 'acacia') {
    v.add(x, y + 1.1, z, 0.32, 2.2, 0.32, '#6b4226'); v.add(x + 0.35, y + 1.9, z, 0.7, 0.22, 0.22, '#6b4226', 0, 0, 0.5);
    v.add(x, y + 2.35, z, 3.0, 0.34, 2.4, '#5c9a3a'); v.add(x + 0.3, y + 2.65, z - 0.2, 2.1, 0.3, 1.7, '#6db345'); v.add(x - 0.6, y + 2.6, z + 0.4, 1.0, 0.2, 0.8, '#7cc24f');
  } else if (kind === 'round') {
    v.add(x, y + 0.8, z, 0.4, 1.6, 0.4, '#6b4226');
    v.add(x, y + 2.0, z, 1.9, 1.3, 1.9, '#4fae3b'); v.add(x, y + 2.85, z, 1.2, 0.6, 1.2, '#62c24b'); v.add(x + 0.6, y + 1.9, z + 0.6, 0.9, 0.8, 0.9, '#58b843');
    if (r() < 0.7) { v.add(x + 0.5, y + 2.1, z + 0.97, 0.2, 0.2, 0.08, '#ff4d6d'); v.add(x - 0.6, y + 2.4, z + 0.97, 0.2, 0.2, 0.08, '#ff4d6d'); }
  } else if (kind === 'blossom') {
    v.add(x, y + 0.8, z, 0.35, 1.6, 0.35, '#8d6e63');
    v.add(x, y + 2.0, z, 1.9, 1.2, 1.9, '#ffb3de'); v.add(x, y + 2.8, z, 1.2, 0.6, 1.2, '#ffc9e8'); v.add(x - 0.6, y + 1.8, z + 0.5, 0.9, 0.7, 0.9, '#f7a1d0');
    glow.add(x + 0.4, y + 2.2, z + 0.96, 0.15, 0.15, 0.06, '#fff59d');
  } else if (kind === 'cloud') {
    v.add(x, y + 0.9, z, 0.36, 1.8, 0.36, '#c9b48a');
    v.add(x, y + 2.1, z, 1.8, 1.1, 1.8, '#ffffff'); v.add(x + 0.5, y + 2.6, z, 1.1, 0.8, 1.1, '#f3f8ff'); v.add(x - 0.6, y + 1.9, z + 0.4, 1.0, 0.7, 1.0, '#eef6ff');
  } else if (kind === 'ember') {
    v.add(x, y + 1.0, z, 0.4, 2.0, 0.4, '#2b1d1b'); v.add(x + 0.45, y + 1.6, z, 0.7, 0.2, 0.2, '#2b1d1b'); v.add(x - 0.4, y + 1.3, z + 0.1, 0.6, 0.18, 0.18, '#2b1d1b');
    glow.add(x + 0.75, y + 1.8, z, 0.35, 0.35, 0.35, '#ff7b00'); glow.add(x - 0.65, y + 1.5, z + 0.1, 0.3, 0.3, 0.3, '#ffb703'); glow.add(x, y + 2.15, z, 0.4, 0.4, 0.4, '#ff3d2e');
  }
}
function bush(v, x, z, col, y = 0.4) { v.add(x, y + 0.3, z, 0.8, 0.6, 0.8, col); v.add(x + 0.2, y + 0.65, z - 0.1, 0.45, 0.3, 0.45, shade(col, 0.08)); }
function hay(v, x, z, y = 0.4, ry = 0) {
  v.add(x, y + 0.3, z, 0.95, 0.6, 0.62, '#f2d16b', 0, ry, 0);
  v.add(x, y + 0.3, z, 0.97, 0.06, 0.64, '#c9a13b', 0, ry, 0);
  v.add(x, y + 0.48, z, 0.97, 0.06, 0.64, '#c9a13b', 0, ry, 0);
}

// ---------- den ----------
function buildDen(world, slot, pet) {
  const C = plotCenter(slot);
  const g = new THREE.Group();
  g.position.set(C.x, 0, C.z);
  g.rotation.y = C.side < 0 ? 0 : Math.PI; // local +x always faces the boardwalk (gate side)
  const T = pet ? THEMES[pet.species] || THEMES.buffalo : null;
  const v = new Vox(), glow = new Vox();
  const r = rng(slot * 17 + (pet ? pet.species.length * 7 : 3));
  const H = PLOT / 2; // 5.5
  const Y = 0.4; // den floor height
  const points = {};
  const anim = { swing: null, water: null, holo: null, extra: [] };

  // base slab + floor
  v.add(0, 0.17, 0, PLOT, 0.34, PLOT, T ? T.wall[1] : '#a89a86');
  const pal = T ? T.ground : ['#a9cf8d', '#a0c784', '#b2d698', '#98bd7c'];
  for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) v.add(i + 0.5, Y - 0.03, j + 0.5, 1, 0.08, 1, pal[Math.floor(r() * pal.length)]);

  // perimeter wall (brick courses), stone cap, corner pillars
  const wallCol = T ? T.wall : ['#b07a52', '#9c6a45'];
  const capCol = T ? T.cap : '#e8d5b0';
  const wallH = 0.62, wt = 0.42, wy = Y + wallH / 2 - 0.05;
  for (let k = -5; k <= 5; k++) {
    const t = k * 1.0;
    if (Math.abs(t) > 5.3) continue;
    for (const [x, z, horiz] of [[t, -H + wt / 2, true], [t, H - wt / 2, true], [-H + wt / 2, t, false], [H - wt / 2, t, false]]) {
      if (!horiz && x > 0 && Math.abs(z) < 1.4) continue; // gate gap
      const c = wallCol[(k + 50) % 2];
      if (horiz) { v.add(x, wy, z, 1.0, wallH, wt, c); v.add(x, wy, z + (z > 0 ? wt / 2 : -wt / 2) * 1.01, 0.96, 0.04, 0.02, shade(c, -0.1)); }
      else { v.add(x, wy, z, wt, wallH, 1.0, c); v.add(x + (x > 0 ? wt / 2 : -wt / 2) * 1.01, wy, z, 0.02, 0.04, 0.96, shade(c, -0.1)); }
      if (horiz) v.add(x, Y + wallH - 0.02, z, 1.0, 0.1, wt + 0.12, capCol); else v.add(x, Y + wallH - 0.02, z, wt + 0.12, 0.1, 1.0, capCol);
    }
  }
  for (const [x, z] of [[-H + 0.3, -H + 0.3], [-H + 0.3, H - 0.3], [H - 0.3, -H + 0.3], [H - 0.3, H - 0.3]]) {
    v.add(x, Y + 0.55, z, 0.62, 1.3, 0.62, wallCol[0]); v.add(x, Y + 1.25, z, 0.72, 0.12, 0.72, capCol);
    v.add(x, Y + 1.42, z, 0.3, 0.3, 0.3, '#f2c14e');
  }
  // fence on top of the wall
  const fence = T ? T.fence : 'wood';
  const fy = Y + wallH + 0.05;
  const fenceRun = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), horiz = Math.abs(z1 - z0) < 0.01;
    const step = fence === 'picket' || fence === 'pastel' ? 0.32 : fence === 'iron' ? 0.26 : fence === 'marble' ? 0.45 : 1.0;
    const n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      if (fence === 'wood') { v.add(x, fy + 0.4, z, 0.14, 0.8, 0.14, '#7a4e2d'); }
      else if (fence === 'picket' || fence === 'pastel') { const c = fence === 'pastel' ? (i % 2 ? '#ffc6e7' : '#d7c4ff') : '#ffffff'; v.add(x, fy + 0.3, z, 0.11, 0.6, 0.08, c); v.add(x, fy + 0.64, z, 0.07, 0.08, 0.06, c); }
      else if (fence === 'iron') { v.add(x, fy + 0.45, z, 0.05, 0.9, 0.05, '#2a2a2e'); glow.add(x, fy + 0.93, z, 0.08, 0.08, 0.08, '#ff9f1a'); }
      else if (fence === 'marble') { v.add(x, fy + 0.25, z, 0.16, 0.5, 0.16, '#f4f6fa'); }
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const rail = (y, th, c) => v.add(cx, y, cz, horiz ? len : th, th, horiz ? th : len, c);
    if (fence === 'wood') { rail(fy + 0.62, 0.1, '#8b5a2b'); rail(fy + 0.3, 0.1, '#8b5a2b'); }
    else if (fence === 'picket' || fence === 'pastel') rail(fy + 0.4, 0.06, fence === 'pastel' ? '#ffe3f4' : '#eeeeee');
    else if (fence === 'iron') { rail(fy + 0.82, 0.05, '#2a2a2e'); rail(fy + 0.12, 0.05, '#2a2a2e'); }
    else if (fence === 'marble') rail(fy + 0.55, 0.14, '#ffffff');
  };
  const e = H - wt / 2;
  fenceRun(-e + 0.4, -e, e - 0.4, -e); fenceRun(-e + 0.4, e, e - 0.4, e); fenceRun(-e, -e + 0.4, -e, e - 0.4);
  fenceRun(e, -e + 0.4, e, -1.75); fenceRun(e, 1.75, e, e - 0.4);
  // gold scrollwork on the walkway face
  for (const z of [-3.9, -2.6, 2.6, 3.9]) {
    v.add(H + 0.03, Y + 0.32, z, 0.06, 0.08, 0.6, '#f2c14e'); v.add(H + 0.03, Y + 0.2, z - 0.26, 0.06, 0.28, 0.08, '#f2c14e');
    v.add(H + 0.03, Y + 0.12, z - 0.12, 0.06, 0.08, 0.3, '#f2c14e'); v.add(H + 0.03, Y + 0.44, z + 0.26, 0.06, 0.2, 0.08, '#f2c14e');
  }
  // gate
  for (const s of [-1, 1]) {
    v.add(e, Y + 0.95, s * 1.55, 0.62, 2.1, 0.62, wallCol[0]); v.add(e, Y + 2.05, s * 1.55, 0.74, 0.14, 0.74, capCol);
    v.add(e, Y + 2.25, s * 1.55, 0.34, 0.34, 0.34, '#f2c14e');
    v.add(e - 0.5, Y + 0.5, s * 1.05, 0.08, 0.85, 0.85, '#8b5a2b', 0, s * 0.9, 0); // open gate doors
  }
  v.add(e, Y + 2.5, 0, 0.42, 0.32, 3.7, '#7a4e2d');
  v.add(e, Y + 2.72, 0, 0.5, 0.1, 3.9, '#f2c14e');
  points.signPos = new THREE.Vector3(e + 0.23, Y + 2.52, 0);
  // path from gate
  const pathCol = T ? T.path : '#c9b38a';
  for (let x = 4.6; x > -1.6; x -= 0.75) {
    const z = x > 1.5 ? 0 : (x - 1.5) * 0.9;
    v.add(x, Y + 0.02, z, 0.6, 0.06, 0.6, shade(pathCol, (r() - 0.5) * 0.08));
    v.add(x - 0.35, Y + 0.02, z + 0.4, 0.45, 0.06, 0.45, shade(pathCol, (r() - 0.5) * 0.08));
  }
  v.add(H + 0.6, 0.06, 0, 1.0, 0.12, 2.6, pathCol); // threshold

  if (!T) {
    // ----- spare plot: adoption pad -----
    v.add(0, Y + 0.08, 0, 2.6, 0.16, 2.6, '#d7d0c4'); v.add(0, Y + 0.2, 0, 2.0, 0.1, 2.0, '#efe9df');
    glow.add(0, Y + 0.27, 0, 1.6, 0.03, 0.2, '#3cf0ff'); glow.add(0, Y + 0.27, 0, 0.2, 0.03, 1.6, '#3cf0ff');
    const holo = new THREE.Group();
    const hm = new THREE.MeshBasicMaterial({ color: '#7ff0ff', transparent: true, opacity: 0.55 });
    [[0.6, 0.2], [0.85, 0.25], [0.95, 0.3], [0.85, 0.25], [0.6, 0.2], [0.32, 0.15]].reduce((y, [w, h]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), hm); m.position.y = y + h / 2; holo.add(m); return y + h;
    }, 0);
    holo.position.set(0, Y + 0.9, 0); g.add(holo); anim.holo = holo;
    for (const [x, z] of [[-3.5, -3.6], [-4.1, -2.8], [3.6, 3.8]]) { v.add(x, Y + 0.35, z, 0.7, 0.7, 0.7, '#b8864b'); v.add(x, Y + 0.35, z, 0.72, 0.1, 0.72, '#8b5a2b'); }
    hay(v, -3.6, 3.6); hay(v, -2.6, 3.9, Y, 0.3);
    bush(v, 3.9, -3.8, '#6fbf4a'); bush(v, -4.3, 0.4, '#6fbf4a');
    for (let n = 0; n < 16; n++) v.add(rand(-4.5, 4.5), Y + 0.08, rand(-4.5, 4.5), 0.15, 0.16, 0.15, ['#ff6b6b', '#ffd166', '#ffffff', '#c77dff'][n % 4]);
    points.sign = signMesh('ADOPT A PET', 3.4, 0.62, { bg: '#2f9e44', border: '#1b5e20' });
  } else {
    // ----- shelter -----
    const hx = -3.4, hz = -2.9, hw = 3.0, hd = 3.6, hh = 2.0;
    v.add(hx, Y + 0.08, hz, hw + 0.3, 0.16, hd + 0.3, shade(T.wall[0], -0.05));
    v.add(hx, Y + hh / 2 + 0.1, hz, hw, hh, hd, T.house);
    for (const [cx, cz] of [[hx - hw / 2, hz - hd / 2], [hx + hw / 2, hz - hd / 2], [hx - hw / 2, hz + hd / 2], [hx + hw / 2, hz + hd / 2]]) v.add(cx, Y + hh / 2 + 0.1, cz, 0.22, hh + 0.05, 0.22, shade(T.house, -0.25));
    v.add(hx, Y + 0.25, hz, hw + 0.04, 0.3, hd + 0.04, shade(T.house, -0.15)); // skirting
    v.add(hx + hw / 2 + 0.02, Y + 0.85, hz, 0.06, 1.5, 1.1, '#4a2f1d'); // door
    v.add(hx + hw / 2 + 0.03, Y + 1.65, hz, 0.08, 0.12, 1.3, shade(T.house, -0.3));
    v.add(hx + hw / 2 + 0.05, Y + 0.85, hz + 0.35, 0.04, 0.08, 0.08, '#f2c14e');
    for (const s of [-1, 1]) { // windows on the front face
      v.add(hx + hw / 2 + 0.02, Y + 1.25, hz + s * 1.15, 0.05, 0.55, 0.6, '#9be8ff'); v.add(hx + hw / 2 + 0.04, Y + 1.25, hz + s * 1.15, 0.05, 0.06, 0.66, '#ffffff');
      v.add(hx + hw / 2 + 0.04, Y + 1.25, hz + s * 1.15, 0.05, 0.6, 0.06, '#ffffff');
      v.add(hx + hw / 2 + 0.15, Y + 0.9, hz + s * 1.15, 0.22, 0.16, 0.7, '#8b5a2b');
      for (let f = 0; f < 3; f++) v.add(hx + hw / 2 + 0.16, Y + 1.03, hz + s * 1.15 - 0.22 + f * 0.22, 0.14, 0.14, 0.14, ['#ff4d6d', '#ffd166', '#ff8fab'][f]);
    }
    v.add(hx, Y + 1.25, hz + hd / 2 + 0.02, 0.8, 0.6, 0.05, '#9be8ff'); v.add(hx, Y + 1.25, hz + hd / 2 + 0.04, 0.86, 0.06, 0.05, '#ffffff');
    // striped gable roof (ridge along z)
    for (let k = 0; k < 6; k++) {
      const w = hw + 0.9 - k * 0.62;
      v.add(hx, Y + hh + 0.24 + k * 0.24, hz, w, 0.24, hd + 0.7, T.roof[k % 2]);
    }
    v.add(hx, Y + hh + 1.75, hz, 0.4, 0.14, hd + 0.8, shade(T.roof[0], -0.15));
    v.add(hx - 0.9, Y + hh + 1.2, hz - 1.0, 0.45, 1.1, 0.45, T.wall[0]); v.add(hx - 0.9, Y + hh + 1.78, hz - 1.0, 0.55, 0.1, 0.55, '#555');
    // straw bed + lantern
    v.add(-1.1, Y + 0.07, hz, 1.5, 0.12, 1.4, '#e8c66a'); v.add(-1.1, Y + 0.15, hz, 1.2, 0.06, 1.1, '#f2d98a');
    v.add(hx + hw / 2 + 0.35, Y + 0.7, hz + 0.95, 0.1, 1.4, 0.1, '#333'); glow.add(hx + hw / 2 + 0.35, Y + 1.5, hz + 0.95, 0.26, 0.3, 0.26, '#ffe8a3');
    points.bed = new THREE.Vector3(-1.2, 0, hz);

    // ----- pond / bath -----
    const px = -3.2, pz = 3.0;
    v.add(px, Y + 0.12, pz, 3.4, 0.24, 2.9, '#9a8b7a');
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; v.add(px + Math.cos(a) * 1.6, Y + 0.25, pz + Math.sin(a) * 1.35, 0.5, 0.3, 0.45, k % 2 ? '#b0a090' : '#8f8070'); }
    (T.waterGlow > 0.5 ? glow : v).add(px, Y + 0.22, pz, 2.8, 0.1, 2.3, T.water);
    const water = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.04, 2.3), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18 }));
    water.position.set(px, Y + 0.29, pz); g.add(water); anim.water = water;
    if (pet.species !== 'phoenix') { v.add(px - 0.6, Y + 0.29, pz - 0.4, 0.4, 0.03, 0.4, '#3f9e4d'); v.add(px + 0.5, Y + 0.29, pz + 0.5, 0.35, 0.03, 0.35, '#3f9e4d'); v.add(px + 0.5, Y + 0.33, pz + 0.5, 0.1, 0.08, 0.1, '#ff8fab'); }
    // shower post for cleaning
    v.add(-1.3, Y + 0.95, 4.55, 0.12, 1.9, 0.12, '#8d99ae'); v.add(-1.3, Y + 1.88, 4.3, 0.12, 0.12, 0.5, '#8d99ae'); v.add(-1.3, Y + 1.8, 4.05, 0.3, 0.08, 0.3, '#5c677d');
    points.bath = new THREE.Vector3(-1.3, 0, 3.4);
    points.shower = new THREE.Vector3(-1.3, Y + 1.75, 4.05);

    // ----- feeding trough + hay + water bucket -----
    const tx = 2.6, tz = -4.3;
    for (const s of [-1, 1]) v.add(tx + s * 0.85, Y + 0.2, tz, 0.14, 0.4, 0.7, '#6b4226');
    v.add(tx, Y + 0.48, tz, 2.0, 0.36, 0.8, '#8b5a2b'); v.add(tx, Y + 0.62, tz, 1.8, 0.08, 0.6, T.food);
    for (let k = 0; k < 6; k++) v.add(tx - 0.7 + k * 0.28, Y + 0.7, tz + (k % 2 ? 0.1 : -0.1), 0.16, 0.12, 0.16, shade(T.food, (k % 3 - 1) * 0.1));
    hay(v, 4.3, -4.5, Y); hay(v, 4.3, -3.75, Y); hay(v, 4.3, -4.12, Y + 0.6, 0.1);
    v.add(1.0, Y + 0.25, -4.55, 0.55, 0.5, 0.55, '#5c7cfa'); v.add(1.0, Y + 0.48, -4.55, 0.45, 0.06, 0.45, '#9be8ff'); v.add(1.0, Y + 0.52, -4.55, 0.6, 0.05, 0.06, '#495057');
    points.trough = new THREE.Vector3(tx, 0, tz + 1.1);

    // ----- AI charging pylon -----
    const cx = 2.5, cz = 3.9;
    v.add(cx, Y + 0.05, cz, 1.9, 0.1, 1.9, '#3d4a6b');
    glow.add(cx, Y + 0.11, cz, 1.5, 0.03, 0.12, '#3cf0ff'); glow.add(cx, Y + 0.11, cz, 0.12, 0.03, 1.5, '#3cf0ff');
    for (const [a, b] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) glow.add(cx + a, Y + 0.11, cz + b, 0.16, 0.03, 0.16, '#3cf0ff');
    v.add(4.1, Y + 1.0, 4.4, 0.36, 2.0, 0.36, '#4a5578'); v.add(4.1, Y + 0.15, 4.4, 0.6, 0.3, 0.6, '#3d4a6b');
    v.add(4.1, Y + 2.15, 4.4, 1.1, 0.08, 0.7, '#1d3557', 0.3, 0, 0); glow.add(4.1, Y + 2.2, 4.4, 1.0, 0.02, 0.6, '#4cc9f0', 0.3, 0, 0);
    const orb = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), mat('#3cf0ff', 1)); orb.position.set(4.1, Y + 1.55, 4.15); g.add(orb); anim.extra.push({ obj: orb, type: 'orb' });
    v.add(3.3, Y + 0.08, 4.15, 1.2, 0.06, 0.08, '#222');
    points.pad = new THREE.Vector3(cx, 0, cz);

    // ----- play yard: tyre swing + ball -----
    const sx = 0.7, sz = 2.2;
    for (const s of [-1, 1]) { v.add(sx, Y + 1.25, sz + s * 0.9, 0.18, 2.5, 0.18, '#7a4e2d'); v.add(sx, Y + 0.05, sz + s * 0.9, 0.4, 0.1, 0.4, '#5a3a22'); }
    v.add(sx, Y + 2.45, sz, 0.2, 0.2, 2.1, '#8b5a2b');
    const swing = new THREE.Group(); swing.position.set(sx, Y + 2.4, sz);
    box(swing, 0.04, 1.1, 0.04, '#d9c9a3', 0, -0.55, 0);
    const tyre = new THREE.Group(); tyre.position.y = -1.25; swing.add(tyre);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; box(tyre, 0.22, 0.22, 0.24, '#222', Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0, 0, 0, a); }
    g.add(swing); anim.swing = swing;
    points.play = new THREE.Vector3(1.6, 0, 0.6);

    // ----- trees, bushes, lamp, info board -----
    tree(v, glow, -0.6, -4.5, T.tree, r);
    tree(v, glow, -0.2, 4.6, T.tree, r);
    tree(v, glow, 4.4, -2.0, T.tree, r);
    bush(v, -4.6, 0.6, pet.species === 'phoenix' ? '#4a3330' : pet.species === 'unicorn' ? '#f7a1d0' : '#4f9e3a');
    bush(v, 4.6, 2.1, pet.species === 'phoenix' ? '#4a3330' : '#5aa842');
    v.add(4.5, Y + 1.0, -1.85, 0.12, 2.0, 0.12, '#2d2d2d'); glow.add(4.5, Y + 2.05, -1.85, 0.32, 0.32, 0.32, '#ffe8a3'); v.add(4.5, Y + 2.25, -1.85, 0.42, 0.08, 0.42, '#2d2d2d');

    // ----- species extras -----
    const sp = pet.species;
    if (sp === 'buffalo') {
      for (let k = 0; k < 4; k++) v.add(0.2, Y + 0.3 + k * 0.4, -2.2, 0.9 - k * 0.18, 0.4, 0.9 - k * 0.18, k % 2 ? '#b5651d' : '#a0522d'); // termite mound
      v.add(-0.4, Y + 0.03, 0.9, 1.6, 0.06, 1.2, '#6b4a2b'); // mud wallow
      for (let n = 0; n < 18; n++) v.add(rand(-4.6, 4.6), Y + 0.15, rand(-4.6, 4.6), 0.1, 0.3, 0.1, n % 2 ? '#c2a14a' : '#b08d3a');
    } else if (sp === 'zebra') {
      for (let n = 0; n < 22; n++) { const x = rand(-4.6, 4.6), z = rand(-4.6, 4.6); v.add(x, Y + 0.18, z, 0.1, 0.36, 0.1, '#5fae3a'); v.add(x + 0.08, Y + 0.14, z, 0.08, 0.26, 0.08, '#7cc24f'); }
      for (let n = 0; n < 10; n++) v.add(rand(-4.5, 4.5), Y + 0.1, rand(-4.5, 4.5), 0.14, 0.14, 0.14, '#ffd166');
      v.add(0.2, Y + 0.2, -2.3, 1.6, 0.36, 0.4, '#8b5a2b', 0, 0.4, 0); // log
    } else if (sp === 'pegasus') {
      for (const [x, z] of [[-4.6, -0.8], [0.9, -4.6]]) { v.add(x, Y + 0.9, z, 0.5, 1.8, 0.5, '#f4f6fa'); v.add(x, Y + 1.85, z, 0.7, 0.14, 0.7, '#ffffff'); v.add(x, Y + 0.1, z, 0.7, 0.2, 0.7, '#e3e8ef'); }
      for (let n = 0; n < 6; n++) { const x = rand(-4, 4), z = rand(-4, 4); v.add(x, Y + 0.18, z, 0.7, 0.32, 0.5, '#ffffff'); v.add(x + 0.2, Y + 0.32, z, 0.4, 0.2, 0.35, '#f3f8ff'); }
      v.add(-3.2, Y + 0.55, 3.0, 0.3, 0.8, 0.3, '#f4f6fa'); glow.add(-3.2, Y + 1.0, 3.0, 0.42, 0.12, 0.42, '#bfefff'); // fountain
    } else if (sp === 'unicorn') {
      const rainbow = ['#ff6b9d', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#b197fc'];
      rainbow.forEach((c, i) => { for (let k = 0; k <= 12; k++) { const a = (k / 12) * Math.PI; glow.add(-3.2 + Math.cos(a) * (1.9 - i * 0.14), Y + 0.3 + Math.sin(a) * (1.9 - i * 0.14), 3.0, 0.16, 0.16, 0.16, c); } });
      for (const [x, z, c] of [[0.4, -2.3, '#ff9ff3'], [1.0, -2.6, '#48dbfb'], [-4.5, 0.0, '#feca57']]) { glow.add(x, Y + 0.35, z, 0.25, 0.7, 0.25, c, 0, 0.6, 0.2); glow.add(x + 0.2, Y + 0.22, z + 0.1, 0.18, 0.44, 0.18, c, 0, 0.3, -0.3); }
      for (const [x, z] of [[3.3, -1.0], [-0.9, 0.6]]) { v.add(x, Y + 0.18, z, 0.1, 0.36, 0.1, '#fff8e7'); v.add(x, Y + 0.42, z, 0.36, 0.16, 0.36, '#e63946'); v.add(x + 0.08, Y + 0.51, z, 0.07, 0.02, 0.07, '#ffffff'); }
      for (let n = 0; n < 20; n++) v.add(rand(-4.6, 4.6), Y + 0.09, rand(-4.6, 4.6), 0.14, 0.14, 0.14, ['#ffd6f5', '#d0bfff', '#fff3bf', '#c3fae8'][n % 4]);
    } else if (sp === 'phoenix') {
      for (let n = 0; n < 12; n++) glow.add(rand(-4.5, 4.5), Y + 0.02, rand(-4.5, 4.5), rand(0.4, 1.0), 0.05, 0.1, '#ff7b00', 0, rand(0, 3), 0); // lava cracks
      for (let n = 0; n < 8; n++) { const x = rand(-4.4, 4.4), z = rand(-4.4, 4.4); v.add(x, Y + 0.25, z, 0.55, 0.5, 0.5, '#2e2424'); }
      v.add(0.3, Y + 1.2, -2.4, 0.16, 2.4, 0.16, '#3a2a2a'); v.add(0.3, Y + 2.35, -2.4, 1.4, 0.12, 0.12, '#f2c14e'); // perch
      v.add(-1.4, Y + 0.15, -0.8, 1.2, 0.3, 1.2, '#5a3d36'); glow.add(-1.4, Y + 0.32, -0.8, 0.8, 0.08, 0.8, '#ff9f1a'); // ember nest
    }
  }

  const solid = v.build(LAMBERT());
  g.add(solid);
  if (glow.items.length) g.add(glow.build(BASIC(), false));

  const hit = new THREE.Mesh(new THREE.BoxGeometry(PLOT, 3.4, PLOT), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  hit.position.y = 1.6; hit.userData.slot = slot; if (pet) hit.userData.petId = pet.id;
  g.add(hit);

  if (points.sign) { points.sign.position.set(e + 0.23, Y + 2.52, 0); points.sign.rotation.y = Math.PI / 2; g.add(points.sign); }

  return { group: g, slot, pet: pet ? { id: pet.id, species: pet.species } : null, points, hit, anim, center: C };
}

// ---------- pet actor ----------
const WANDER = [[0.4, 0.2], [1.8, -1.6], [2.0, 1.2], [-0.6, 1.4], [-0.4, -1.3], [3.0, 0.4], [1.0, -0.5], [-1.6, 0.2]];
class PetActor {
  constructor(world, data, den) {
    this.world = world; this.data = data; this.den = den;
    this.rig = buildCreature(data.species, data.color, data.eye);
    this.obj = this.rig.wrap;
    den.group.add(this.obj);
    const w = WANDER[Math.floor(Math.random() * WANDER.length)];
    this.pos = new THREE.Vector3(w[0], 0, w[1]);
    this.yaw = rand(0, 6.28); this.target = null; this.mode = 'idle'; this.modeT = rand(1, 3);
    this.walk = 0; this.nextBlink = rand(2, 5); this.look = 0; this.lookT = 0; this.emoteKey = null; this.emote = null; this.fly = 0;
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.8, 2.6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    this.hit.position.y = 1.3; this.hit.userData.petId = data.id; this.obj.add(this.hit);
    this.ball = new THREE.Group();
    ['#ff595e', '#ffffff', '#1982c4', '#ffca3a'].forEach((c, i) => box(this.ball, 0.42, 0.42, 0.105, c, 0, 0, -0.16 + i * 0.105));
    this.ball.position.set(1.8, 0.62, -1.0); den.group.add(this.ball); this.ballVel = new THREE.Vector3();
    this.sign = null;
    this.scale = STAGE_SCALE[data.stage] || 1; this.scaleCur = this.scale;
    this.apply(data, true);
  }
  apply(data, first = false) {
    const prev = this.data; this.data = data;
    if (first || prev.color !== data.color) this.rig.setColor(data.color);
    if (first || prev.eye !== data.eye) this.rig.setEye(data.eye);
    if (first || prev.stage !== data.stage) { this.scale = STAGE_SCALE[data.stage] || 1; addStageDecor(this.rig, data.stage); }
    if (first || prev.name !== data.name) {
      if (this.sign) this.den.group.remove(this.sign);
      const T = THEMES[data.species];
      this.sign = signMesh(data.name.toUpperCase(), 3.4, 0.62, { bg: shade(T.accent, -0.25), border: shade(T.accent, -0.45) });
      this.sign.position.copy(this.den.points.signPos); this.sign.rotation.y = Math.PI / 2;
      this.den.group.add(this.sign);
    }
    if (data.asleep && this.mode !== 'sleep' && this.mode !== 'toBed') this.goTo(this.den.points.bed, 'toBed');
    if (!data.asleep && (this.mode === 'sleep' || this.mode === 'toBed')) { this.mode = 'idle'; this.modeT = 1; this.world.particles.emit('dust', this.worldPos(0.5), 6); }
  }
  worldPos(y = 1) { return this.obj.localToWorld(new THREE.Vector3(0, y / this.scaleCur, 0)); }
  goTo(p, mode) { this.target = p.clone().add(new THREE.Vector3(rand(-0.25, 0.25), 0, rand(-0.25, 0.25))); this.mode = mode; }
  perform(action) {
    const P = this.den.points;
    this.pending = action;
    if (action === 'feed') this.goTo(P.trough, 'toAct');
    else if (action === 'charge') this.goTo(P.pad, 'toAct');
    else if (action === 'clean') this.goTo(P.bath, 'toAct');
    else if (action === 'play') { this.kick(); this.mode = 'play'; this.modeT = 4.5; this.target = null; }
    else if (action === 'pat') { this.mode = 'happy'; this.modeT = 1.6; this.target = null; this.world.particles.emit('hearts', this.worldPos(2), 10); }
    else if (action === 'evolve') { this.mode = 'evolve'; this.modeT = 2.4; this.scaleCur = this.scale * 0.6; this.world.particles.emit('confetti', this.worldPos(1.8), 70); }
  }
  kick() { const a = rand(0, 6.28); this.ballVel.set(Math.cos(a) * 4, 5, Math.sin(a) * 4); }
  update(dt, t) {
    const R = this.rig, S = this.data.stats;
    const slow = S.energy < 20 ? 0.5 : 1;
    let moving = false;
    this.modeT -= dt;
    if (this.target) {
      const d = this.target.clone().sub(this.pos); d.y = 0;
      const dist = d.length();
      if (dist < 0.15) {
        this.target = null;
        if (this.mode === 'toAct') { this.mode = 'act'; this.modeT = 2.8; this.fx(true); }
        else if (this.mode === 'toBed') this.mode = 'sleep';
        else { this.mode = 'idle'; this.modeT = rand(1.5, 4.5); }
      } else {
        const sp = (this.mode === 'toAct' ? 2.4 : 1.1) * slow;
        this.pos.addScaledVector(d.normalize(), Math.min(dist, sp * dt));
        this.turn(Math.atan2(d.x, d.z), dt); moving = true;
      }
    } else if (this.mode === 'idle' && this.modeT <= 0) {
      if (S.belly < 25 && Math.random() < 0.5) this.goTo(this.den.points.trough, 'wander');
      else if (S.mood < 30 && Math.random() < 0.5) this.goTo(new THREE.Vector3(4.0, 0, rand(-0.6, 0.6)), 'wander'); // waits by the gate
      else { const w = WANDER[Math.floor(Math.random() * WANDER.length)]; this.goTo(new THREE.Vector3(w[0], 0, w[1]), 'wander'); }
    } else if (this.mode === 'play') {
      const d = this.ball.position.clone().sub(this.pos); d.y = 0;
      if (d.length() > 0.8) { this.pos.addScaledVector(d.normalize(), Math.min(d.length(), 3.2 * dt)); this.turn(Math.atan2(d.x, d.z), dt); moving = true; }
      else if (this.ballVel.lengthSq() < 0.5) this.kick();
      if (Math.random() < dt * 2) this.world.particles.emit('hearts', this.worldPos(2), 2);
      if (this.modeT <= 0) { this.mode = 'idle'; this.modeT = 2; }
    } else if (this.mode === 'act') {
      this.fx(false, dt);
      if (this.modeT <= 0) { this.mode = 'idle'; this.modeT = 2; this.pending = null; }
    } else if ((this.mode === 'happy' || this.mode === 'evolve') && this.modeT <= 0) { this.mode = 'idle'; this.modeT = 1; }

    // ball
    const b = this.ball.position;
    if (this.ballVel.lengthSq() > 0.001 || b.y > 0.62) {
      this.ballVel.y -= 14 * dt; b.addScaledVector(this.ballVel, dt);
      if (b.y < 0.62) { b.y = 0.62; this.ballVel.y *= -0.45; this.ballVel.x *= 0.8; this.ballVel.z *= 0.8; if (Math.abs(this.ballVel.y) < 0.6) this.ballVel.y = 0; }
      for (const k of ['x', 'z']) if (Math.abs(b[k]) > 4.4) { b[k] = Math.sign(b[k]) * 4.4; this.ballVel[k] *= -0.7; }
      this.ball.rotation.x += this.ballVel.z * dt * 2; this.ball.rotation.z -= this.ballVel.x * dt * 2;
      if (this.ballVel.lengthSq() < 0.02 && b.y <= 0.63) this.ballVel.set(0, 0, 0);
    }
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -4.3, 4.5); this.pos.z = THREE.MathUtils.clamp(this.pos.z, -4.3, 4.3);

    // pose
    this.scaleCur += (this.scale - this.scaleCur) * Math.min(1, dt * 3);
    this.obj.scale.setScalar(this.scaleCur);
    const sleeping = this.mode === 'sleep';
    this.walk += dt * (moving ? 10 * slow : 0);
    const sw = moving ? Math.sin(this.walk) * 0.55 : 0;
    R.legs.forEach((l, i) => {
      const tgt = sleeping ? (R.biped ? 0 : (i < 2 ? -1.35 : 1.35)) : (R.biped ? sw * (i ? -1 : 1) : sw * ((i === 0 || i === 3) ? 1 : -1));
      l.rotation.x += (tgt - l.rotation.x) * Math.min(1, dt * 12);
    });
    let y = 0.4 + (moving ? Math.abs(Math.sin(this.walk)) * 0.06 : 0);
    if (this.mode === 'happy' || this.mode === 'evolve') { y += Math.abs(Math.sin(t * 9)) * 0.45; this.yaw += dt * (this.mode === 'evolve' ? 8 : 2.5); }
    if (this.mode === 'act' && this.pending === 'clean') this.yaw += dt * 3;
    // phoenix and pegasus sometimes hover
    const flier = R.species === 'phoenix' || R.species === 'pegasus';
    const wantFly = flier && !sleeping && (this.mode === 'play' || this.mode === 'happy' || (moving && R.species === 'phoenix'));
    this.fly += ((wantFly ? 1 : 0) - this.fly) * Math.min(1, dt * 2);
    y += this.fly * (0.6 + Math.sin(t * 3) * 0.15);
    if (sleeping) y = 0.4 - (R.biped ? 0.12 : 0.32);
    this.obj.position.set(this.pos.x, y, this.pos.z);
    this.obj.rotation.y = this.yaw;
    const sad = S.mood < 30 || S.energy < 18;
    const eating = this.mode === 'act' && this.pending === 'feed';
    const hx = sleeping ? 0.45 : eating ? 0.5 + Math.sin(t * 14) * 0.2 : sad ? 0.3 : Math.sin(t * 1.3) * 0.05;
    const H = R.neck || R.head;
    H.userData.base ??= H.rotation.x;
    H.rotation.x += ((H.userData.base + hx) - H.rotation.x) * Math.min(1, dt * 8);
    R.head.rotation.y = moving || sleeping ? 0 : Math.sin(t * 0.7 + this.data.id) * 0.3;
    if (R.tail) R.tail.rotation.y = Math.sin(t * (S.mood > 60 ? 8 : 2.5)) * 0.35;
    R.body.position.y = sleeping ? 0 : Math.sin(t * 2) * 0.015;
    if (R.wings.length) {
      const flap = this.fly > 0.2 || this.mode === 'happy' ? Math.sin(t * 14) * 0.7 : Math.sin(t * 1.5) * 0.05;
      R.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * (-(R.wingRest || 0.3) - flap); w.rotation.y = (i ? 1 : -1) * 0.25; });
    }
    if (R.fiery && Math.random() < dt * 3) this.world.particles.emit('embers', this.worldPos(1.2), 1);
    if (R.species === 'unicorn' && Math.random() < dt * 1.5) this.world.particles.emit('magic', this.worldPos(2.2), 1);

    // eyes
    this.nextBlink -= dt;
    const blink = this.nextBlink < 0 && this.nextBlink > -0.12;
    if (this.nextBlink < -0.12) this.nextBlink = rand(2, 5);
    this.lookT -= dt; if (this.lookT < 0) { this.look = rand(-0.08, 0.08); this.lookT = rand(1, 3); }
    let expr = this.data.expression;
    if (['happy', 'play', 'evolve'].includes(this.mode)) expr = 'love';
    if (sleeping) expr = 'sleep';
    setExpression(R, expr, blink, this.look);

    const want = sleeping ? 'sleep' : (EMOTES[expr] && expr !== 'happy' && this.mode !== 'play' ? expr : null);
    if (want !== this.emoteKey) {
      if (this.emote) this.obj.remove(this.emote);
      this.emote = want ? bubbleSprite(EMOTES[want]) : null;
      if (this.emote) this.obj.add(this.emote);
      this.emoteKey = want;
    }
    if (this.emote) { this.emote.position.set(0, (R.headTop || 2.4) + 0.7 + Math.sin(t * 3) * 0.08, 0.3); this.emote.scale.setScalar(0.85 / this.scaleCur); }
  }
  turn(target, dt) { let d = target - this.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.yaw += d * Math.min(1, dt * 7); }
  fx(start, dt = 0) {
    const P = this.world.particles, p = this.pending;
    const k = start ? 1 : (Math.random() < dt * 6 ? 0.25 : 0);
    if (!k) return;
    const n = (x) => Math.ceil(x * k);
    if (p === 'feed') P.emit('food', this.worldPos(1), n(14));
    if (p === 'charge') P.emit('sparks', this.worldPos(1.2), n(24));
    if (p === 'clean') { P.emit('bubbles', this.worldPos(1.2), n(18)); P.emit('water', this.den.group.localToWorld(this.den.points.shower.clone()), n(10)); }
  }
  dispose() { this.den.group.remove(this.obj); this.den.group.remove(this.ball); if (this.sign) this.den.group.remove(this.sign); }
}

// ---------- people walking the boardwalk ----------
class Walker {
  constructor(world, opts, z0, z1) {
    this.rig = buildPerson(opts); this.obj = this.rig.wrap; world.scene.add(this.obj);
    this.z0 = z0; this.z1 = z1; this.x = rand(-2.2, 2.2); this.z = rand(z1, z0); this.dir = Math.random() < 0.5 ? 1 : -1; this.sp = rand(0.7, 1.2); this.ph = rand(0, 6); this.pause = 0;
  }
  update(dt, t) {
    if (this.pause > 0) { this.pause -= dt; this.rig.legs.forEach((l) => (l.rotation.x = 0)); this.rig.arms.forEach((a) => (a.rotation.x = 0)); this.obj.rotation.y = this.x < 0 ? -Math.PI / 2 : Math.PI / 2; return; }
    this.z += this.dir * this.sp * dt;
    if (this.z > this.z0 || this.z < this.z1) { this.dir *= -1; this.z = THREE.MathUtils.clamp(this.z, this.z1, this.z0); }
    if (Math.random() < dt * 0.08) this.pause = rand(2, 5);
    const s = Math.sin(t * 8 * this.sp + this.ph) * 0.5;
    this.rig.legs.forEach((l, i) => (l.rotation.x = i ? s : -s)); this.rig.arms.forEach((a, i) => (a.rotation.x = i ? -s : s));
    this.obj.position.set(this.x, 0.12, this.z); this.obj.rotation.y = this.dir > 0 ? 0 : Math.PI;
  }
}

// ---------- world ----------
export class World {
  constructor(canvas, cb = {}) {
    this.cb = cb; this.canvas = canvas;
    // Graphics quality adapts to the device: 2 high, 1 medium, 0 low. Weak laptops step down automatically
    // when the frame rate drops, and the choice is remembered for the next visit.
    const saved = ['0', '1', '2'].indexOf(localStorage.getItem('tgt_quality'));
    this.quality = saved >= 0 ? saved : ((navigator.hardwareConcurrency || 8) <= 4 ? 1 : 2);
    this.perf = { frames: 0, since: 0, slow: 0 };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality === 2, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#d4ecff', 90, 260);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 800);
    this.spinners = []; this.dens = {}; this.actors = {}; this.walkers = []; this.slots = 2; this.mode = 'landing';
    this.particles = new Particles(this.scene);

    this.hemi = new THREE.HemisphereLight('#eaf5ff', '#9d8a6a', 1.6); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1d6', 2.4);
    this.sun.castShadow = this.quality > 0; this.sun.shadow.mapSize.set(this.quality === 2 ? 2048 : 1024, this.quality === 2 ? 2048 : 1024); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);

    this.cam = { target: new THREE.Vector3(0, 0, -6), dist: 80, az: -0.6, pol: 0.95 };
    this.goal = { target: this.cam.target.clone(), dist: 80, az: -0.6, pol: 0.95 };
    this.keys = {};

    this.buildClouds();
    this.keeper = buildPerson({ shirt: '#2f9e44', pants: '#c8a26b', hat: 'ranger', backpack: true });
    this.keeper.pos = new THREE.Vector3(0, 0, 8); this.keeper.yaw = Math.PI; this.keeper.walk = 0;
    this.scene.add(this.keeper.wrap); this.keeper.wrap.visible = false;
    this.setSlots(2);
    this.bindInput();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ----- static clouds (they never move; only the ship's fans spin) -----
  buildClouds() {
    const r = rng(42);
    const v = new Vox();
    const puff = (x, y, z, s) => {
      const n = 3 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) v.add(x + (r() - 0.5) * 6 * s, y + r() * 1.5 * s, z + (r() - 0.5) * 4 * s, (3 + r() * 5) * s, (1.4 + r() * 1.6) * s, (3 + r() * 4) * s, r() < 0.3 ? '#eef5ff' : '#ffffff');
    };
    for (let i = 0; i < 70; i++) { // cloud sea far below
      puff((r() - 0.5) * 420, -46 + r() * 6, (r() - 0.5) * 420 - 40, 2.6);
    }
    for (let i = 0; i < 26; i++) { // drifting-looking but static puffs around the ship
      let x = (r() - 0.5) * 260, z = (r() - 0.5) * 260 - 30;
      if (Math.abs(x) < 45 && z > -80 && z < 40) x = Math.sign(x || 1) * (50 + r() * 60);
      puff(x, -22 + r() * 36, z, 1 + r() * 0.8);
    }
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: '#cfe2ff', emissiveIntensity: 0.45 });
    const mesh = v.build(m, false); mesh.receiveShadow = false;
    this.scene.add(mesh);
  }

  // ----- the ship hull, rebuilt when the number of plots changes -----
  buildShip(rows) {
    if (this.ship) { this.scene.remove(this.ship); this.spinners = this.spinners.filter((s) => !s.ship); }
    const ship = new THREE.Group(); this.ship = ship;
    const v = new Vox(), glow = new Vox();
    const zF = 8.5, zB = -(rows - 1) * ROW - 7.5;
    this.bounds = { zF, zB, bowLen: 13 };
    const len = zF - zB, zc = (zF + zB) / 2;
    const NAVY = '#2c3e73', NAVY2 = '#23325e', GOLD = '#f2c14e', RED = '#d1453b';
    // deck tiles
    for (let x = -15; x <= 15; x++) for (let z = Math.ceil(zB); z <= Math.floor(zF); z++) {
      const walk = Math.abs(x) <= 3;
      const c = walk ? ((x + z) % 2 ? '#e6dac5' : '#ddd0b8') : ((x + z) % 2 ? '#8f9bb8' : '#99a5c0');
      v.add(x, -0.06, z, 1, 0.12, 1, c);
    }
    for (const s of [-1, 1]) v.add(s * 3.45, 0.01, zc, 0.22, 0.04, len, '#c2a878'); // walkway border
    // bulwarks along the sides
    for (const s of [-1, 1]) {
      v.add(s * HULL, 0.5, zc, 0.8, 1.1, len, NAVY);
      v.add(s * HULL, 1.1, zc, 1.0, 0.16, len + 0.2, GOLD);
      for (let z = zB + 1; z < zF; z += 2) { v.add(s * (HULL + 0.41), 0.5, z, 0.04, 0.7, 1.4, NAVY2); v.add(s * (HULL - 0.41), 0.5, z, 0.04, 0.5, 1.4, '#34477f'); }
      for (let z = zB; z <= zF; z += 1.5) v.add(s * HULL, 1.55, z, 0.12, 0.8, 0.12, GOLD);
      v.add(s * HULL, 1.95, zc, 0.12, 0.1, len, GOLD); v.add(s * HULL, 1.55, zc, 0.06, 0.06, len, '#d9a83a');
    }
    // stern wall
    v.add(0, 0.5, zB - 0.4, HULL * 2 + 0.8, 1.1, 0.8, NAVY); v.add(0, 1.1, zB - 0.4, HULL * 2 + 1, 0.16, 1.0, GOLD);
    for (let x = -HULL; x <= HULL; x += 1.5) v.add(x, 1.55, zB - 0.4, 0.12, 0.8, 0.12, GOLD);
    v.add(0, 1.95, zB - 0.4, HULL * 2, 0.1, 0.12, GOLD);
    // hull body below deck: stacked bands, narrowing
    const bands = [[0.3, GOLD], [1.0, NAVY], [1.0, NAVY], [0.6, RED], [1.0, NAVY2], [1.0, '#1b2647'], [1.0, '#16203d']];
    let y = -0.12;
    bands.forEach(([h, c], i) => {
      const hw = HULL + 0.4 - i * 1.05;
      v.add(0, y - h / 2, zc - 0.4, hw * 2, h, len + 0.8 - i * 0.6, c);
      if (i === 2) for (let z = zB + 2; z < zF - 1; z += 3) for (const s of [-1, 1]) {
        v.add(s * (hw + 0.02), y - h / 2, z, 0.08, 0.66, 0.66, GOLD); glow.add(s * (hw + 0.05), y - h / 2, z, 0.06, 0.46, 0.46, '#9be8ff');
      }
      y -= h;
    });
    v.add(0, y - 0.6, zc, 3, 1.2, len * 0.8, '#111a33'); // keel
    // bow: tapering prow with lodge and figurehead
    for (let k = 0; k < 13; k++) {
      const z = zF + 0.5 + k, hw = HULL - k * k * 0.085;
      if (hw < 1.5) break;
      for (let x = -Math.floor(hw - 0.6); x <= Math.floor(hw - 0.6); x++) v.add(x, -0.06, z, 1, 0.12, 1, Math.abs(x) <= 3 ? ((x + k) % 2 ? '#e6dac5' : '#ddd0b8') : ((x + k) % 2 ? '#8f9bb8' : '#99a5c0'));
      for (const s of [-1, 1]) {
        v.add(s * hw, 0.5, z, 0.8, 1.1, 1.05, NAVY); v.add(s * hw, 1.1, z, 1.0, 0.16, 1.05, GOLD);
        if (k % 2 === 0) v.add(s * hw, 1.55, z, 0.12, 0.8, 0.12, GOLD);
        v.add(s * hw, 1.95, z, 0.12, 0.1, 1.05, GOLD);
      }
      let yy = -0.12;
      bands.forEach(([h, c], i) => { const w = Math.max(0.5, (hw + 0.4 - i * 1.05) * 2); v.add(0, yy - h / 2, z, w, h, 1.02, c); yy -= h; });
    }
    const tipZ = zF + 13.2;
    v.add(0, 0.6, tipZ, 1.2, 1.4, 1.2, GOLD); glow.add(0, 1.5, tipZ + 0.2, 0.8, 0.8, 0.8, '#ffe066'); // figurehead star
    for (const [x, y2] of [[0, 2.1], [0.55, 1.5], [-0.55, 1.5]]) glow.add(x, y2, tipZ + 0.2, 0.3, 0.3, 0.3, '#fff3bf');
    // lodge on the bow
    const lz = zF + 4.5;
    v.add(0, 1.4, lz, 7.5, 2.8, 4.2, '#fff4e0');
    v.add(0, 0.2, lz, 7.9, 0.4, 4.6, '#c9b38a');
    for (let k = 0; k < 6; k++) v.add(0, 3.0 + k * 0.3, lz, 8.4 - k * 1.3, 0.3, 4.9, k % 2 ? '#ffffff' : '#e63946');
    v.add(0, 0.95, lz - 2.12, 1.4, 1.9, 0.08, '#4a2f1d');
    for (const s of [-1, 1]) { v.add(s * 2.4, 1.7, lz - 2.12, 1.2, 0.9, 0.06, '#9be8ff'); v.add(s * 2.4, 1.7, lz - 2.15, 1.3, 0.08, 0.06, '#ffffff'); v.add(s * 2.4, 1.15, lz - 2.3, 1.4, 0.2, 0.36, '#8b5a2b'); for (let f = 0; f < 4; f++) v.add(s * 2.4 - 0.5 + f * 0.33, 1.32, lz - 2.3, 0.2, 0.2, 0.2, ['#ff4d6d', '#ffd166', '#c77dff', '#ff8fab'][f]); }
    v.add(2.6, 5.2, lz + 1, 0.14, 3.2, 0.14, '#dddddd'); v.add(3.3, 6.3, lz + 1, 1.3, 0.8, 0.06, '#2f9e44');
    v.add(-2.6, 4.9, lz + 1, 0.5, 1.6, 0.5, '#b07a52'); v.add(-2.6, 5.75, lz + 1, 0.65, 0.12, 0.65, '#555');
    const lodgeSign = signMesh('KEEPER LODGE', 4.2, 0.8, { bg: '#e63946', border: '#8b1e1e' });
    lodgeSign.position.set(0, 2.55, lz - 2.2); lodgeSign.rotation.y = Math.PI; ship.add(lodgeSign);
    // entrance arch over the walkway
    for (const s of [-1, 1]) { v.add(s * 3.2, 1.6, zF - 1.2, 0.7, 3.2, 0.7, '#b07a52'); v.add(s * 3.2, 3.3, zF - 1.2, 0.85, 0.2, 0.85, GOLD); }
    v.add(0, 3.55, zF - 1.2, 7.2, 0.6, 0.5, '#7a4e2d');
    const arch = signMesh('TOMOGPTCHI SKY ARK', 6.6, 0.9, { bg: '#2c3e73', fg: '#ffe066', border: '#f2c14e' });
    arch.position.set(0, 3.55, zF - 0.93); ship.add(arch);
    // walkway lamps, benches, planters per row
    for (let row = 0; row < rows; row++) {
      const z = -row * ROW;
      for (const s of [-1, 1]) {
        v.add(s * 3.0, 1.1, z - 3.4, 0.14, 2.2, 0.14, '#2d2d2d'); glow.add(s * 3.0, 2.25, z - 3.4, 0.36, 0.36, 0.36, '#ffe8a3'); v.add(s * 3.0, 2.48, z - 3.4, 0.48, 0.1, 0.48, '#2d2d2d');
        v.add(s * 2.85, 0.32, z + 3.2, 0.5, 0.1, 1.6, '#8b5a2b'); v.add(s * 3.05, 0.55, z + 3.2, 0.1, 0.4, 1.6, '#8b5a2b');
        for (const dz of [-0.7, 0.7]) v.add(s * 2.85, 0.15, z + 3.2 + dz, 0.4, 0.3, 0.1, '#333');
        v.add(s * 3.0, 0.3, z - 5.9, 0.8, 0.6, 0.8, '#b07a52'); v.add(s * 3.0, 0.7, z - 5.9, 0.7, 0.3, 0.7, '#5fae3a'); v.add(s * 3.0, 0.88, z - 5.9, 0.16, 0.16, 0.16, '#ff6b6b');
      }
    }
    // stern fin + rudder
    v.add(0, 3.0, zB - 1.6, 0.5, 5.2, 2.2, NAVY); v.add(0, 5.7, zB - 1.6, 0.55, 0.3, 2.3, GOLD); v.add(0, 3.0, zB - 2.8, 0.55, 4.6, 0.3, RED);
    v.add(0, -4.5, zB - 1.4, 0.5, 3.5, 2.6, NAVY2);

    ship.add(v.build(LAMBERT()));
    ship.add(glow.build(BASIC(), false));

    // engines on outrigger arms
    const engineZ = []; for (let z = zF - 4; z > zB; z -= ROW * 1.5) engineZ.push(z);
    engineZ.push(zB + 3);
    for (const z of engineZ) for (const s of [-1, 1]) {
      const eng = new THREE.Group(); eng.position.set(s * 23.5, -1.2, z); ship.add(eng);
      box(eng, 7, 0.5, 0.7, '#5c677d', -s * 4.1, 0.2, 0); box(eng, 0.4, 2.4, 0.4, '#5c677d', -s * 6.4, 1.0, 0);
      box(eng, 2.4, 2.4, 4.8, '#f4f4f4'); box(eng, 2.9, 1.6, 4.6, '#f4f4f4'); box(eng, 1.6, 2.9, 4.6, '#f4f4f4');
      for (const bz of [-1.3, 1.3]) { box(eng, 3.0, 1.7, 0.5, '#d1453b', 0, 0, bz); box(eng, 1.7, 3.0, 0.5, '#d1453b', 0, 0, bz); }
      box(eng, 1.5, 1.5, 0.7, '#2b2d42', 0, 0, 2.6); box(eng, 0.9, 0.9, 0.4, '#f2c14e', 0, 0, 3.0);
      box(eng, 1.3, 1.3, 0.6, '#2b2d42', 0, 0, -2.6);
      box(eng, 0.25, 1.4, 0.25, '#5c677d', 0, 1.9, 0);
      const prop = new THREE.Group(); prop.position.set(0, 0, -3.0); eng.add(prop);
      box(prop, 0.6, 0.6, 0.4, '#f2c14e');
      for (let b = 0; b < 4; b++) { const bl = new THREE.Group(); bl.rotation.z = (b / 4) * Math.PI * 2; prop.add(bl); box(bl, 0.55, 2.4, 0.12, '#ffd23f', 0, 1.3, 0, 0, 0.25, 0); box(bl, 0.56, 0.5, 0.13, '#d1453b', 0, 2.35, 0, 0, 0.25, 0); }
      const rotor = new THREE.Group(); rotor.position.set(0, 2.65, 0); eng.add(rotor);
      box(rotor, 0.4, 0.3, 0.4, '#2b2d42');
      for (let b = 0; b < 2; b++) { const bl = box(rotor, 5.2, 0.08, 0.5, '#ffd23f'); bl.rotation.y = b * Math.PI / 2; }
      this.spinners.push({ obj: prop, axis: 'z', speed: 12 * s, ship: true }, { obj: rotor, axis: 'y', speed: 7, ship: true });
    }
    // stern propellers
    for (const s of [-1, 1]) {
      const p = new THREE.Group(); p.position.set(s * 6, -2.5, zB - 1.6); ship.add(p);
      box(p, 1.4, 1.4, 1.4, '#2b2d42', 0, 0, 0.6);
      for (let b = 0; b < 3; b++) { const bl = new THREE.Group(); bl.rotation.z = (b / 3) * Math.PI * 2; p.add(bl); box(bl, 0.7, 3.0, 0.15, '#ffd23f', 0, 1.6, 0, 0, 0.3, 0); }
      this.spinners.push({ obj: p, axis: 'z', speed: -9 * s, ship: true });
    }
    // flags on the railings that flutter
    this.flags = [];
    for (let z = zF - 2; z > zB; z -= 9) for (const s of [-1, 1]) {
      const f = new THREE.Group(); f.position.set(s * HULL, 2.0, z); ship.add(f);
      box(f, 0.08, 2.2, 0.08, '#dddddd', 0, 1.1, 0);
      const cloth = box(f, 0.04, 0.6, 1.0, ['#e63946', '#2f9e44', '#f2c14e', '#2f6fd6'][Math.abs(Math.round(z)) % 4], 0, 1.9, -0.5);
      this.flags.push(cloth);
    }
    this.scene.add(ship);

    // visitors on the walkway
    this.walkers.forEach((w) => this.scene.remove(w.obj));
    const shirts = ['#e63946', '#2f6fd6', '#ffb703', '#8338ec', '#06d6a0', '#ff8fab', '#f77f00'];
    this.walkers = Array.from({ length: Math.min(10, 3 + rows * 2) }, (_, i) => new Walker(this, { shirt: shirts[i % shirts.length], pants: i % 2 ? '#3d5a80' : '#6c584c', hair: ['#4a2c17', '#111', '#d4a373', '#8d5524'][i % 4], hat: i % 3 === 0 ? 'cap' : null }, zF - 1, zB + 2));

    // sun follows ship size
    const half = Math.max(30, len / 2 + 12);
    this.sun.position.set(40, 80, zc + 40); this.sun.target.position.set(0, 0, zc);
    Object.assign(this.sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 10, far: 260 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  setSlots(n) {
    n = Math.max(2, Math.min(8, n));
    const rows = Math.ceil(n / 2);
    const rowsChanged = !this.ship || rows !== this.rows;
    this.rows = rows; this.slots = n;
    if (rowsChanged) this.buildShip(rows);
    // drop dens beyond the slot count
    for (const s of Object.keys(this.dens).map(Number)) if (s >= n) { this.removeDen(s); }
  }
  removeDen(slot) {
    const d = this.dens[slot]; if (!d) return;
    if (d.pet && this.actors[d.pet.id]) { this.actors[d.pet.id].dispose(); delete this.actors[d.pet.id]; }
    if (this.previewActor?.den === d) { this.previewActor.dispose(); this.previewActor = null; }
    this.scene.remove(d.group); delete this.dens[slot];
  }
  ensureDen(slot, pet) {
    const d = this.dens[slot];
    const want = pet ? `${pet.id}|${pet.species}` : 'empty';
    if (d && d.key === want) return d;
    this.removeDen(slot);
    const den = buildDen(this, slot, pet); den.key = want;
    this.scene.add(den.group); this.dens[slot] = den;
    return den;
  }

  // Show every pet's den plus two spare plots to adopt into (8 plots maximum).
  setPets(pets) {
    const used = Math.max(pets.length, pets.reduce((m, p) => Math.max(m, p.slot + 1), 0));
    this.setSlots(Math.min(8, used + 2));
    for (let s = 0; s < this.slots; s++) {
      const pet = pets.find((p) => p.slot === s) || null;
      const den = this.ensureDen(s, pet);
      if (pet) {
        if (this.actors[pet.id] && this.actors[pet.id].den !== den) { this.actors[pet.id].dispose(); delete this.actors[pet.id]; }
        if (!this.actors[pet.id]) this.actors[pet.id] = new PetActor(this, pet, den); else this.actors[pet.id].apply(pet);
      }
    }
    for (const id of Object.keys(this.actors)) if (!pets.find((p) => String(p.id) === id)) { this.actors[id].dispose(); delete this.actors[id]; }
  }
  // Preview a den theme on a spare plot (used while choosing an animal).
  previewDen(slot, species, color, eye) {
    if (!species) { const d = this.dens[slot]; if (d?.preview) { this.removeDen(slot); this.ensureDen(slot, null); } return; }
    const fake = { id: 'preview', species, name: 'NEW FRIEND', color: color || '#888888', eye: eye || '#4a2c17', stage: 'sprout', asleep: false, expression: 'love',
      stats: { belly: 90, energy: 90, mood: 90, shine: 90 } };
    this.removeDen(slot); const d = this.ensureDen(slot, fake); d.preview = true;
    this.previewActor = new PetActor(this, fake, d);
    setTimeout(() => this.previewActor?.perform('pat'), 300);
  }
  previewStyle(color, eye) {
    const a = this.previewActor; if (!a) return;
    a.apply({ ...a.data, color, eye });
  }

  perform(id, action) { this.actors[id]?.perform(action); }

  // ----- cameras -----
  setMode(mode) {
    this.mode = mode;
    this.keeper.wrap.visible = mode === 'walk';
    if (mode === 'overview') this.overview();
    if (mode === 'walk') {
      const K = this.keeper;
      if (!K.placed || !this.walkable(K.pos.x, K.pos.z)) { K.pos.set(0, 0, this.bounds.zF - 7); K.yaw = Math.PI; K.placed = true; }
      this.goal.dist = 9; this.goal.pol = 1.12; this.goal.az = this.nearAngle(this.keeper.yaw + Math.PI); }
    this.cb.onMode?.(mode);
  }
  nearAngle(a) { while (a - this.cam.az > Math.PI) a -= Math.PI * 2; while (a - this.cam.az < -Math.PI) a += Math.PI * 2; return a; }
  overview() {
    const zc = (this.bounds.zF + this.bounds.zB) / 2 + 3;
    this.goal.target.set(0, 0, zc); this.goal.dist = 42 + this.rows * 11; this.goal.pol = 0.86; this.goal.az = this.nearAngle(-0.62);
  }
  focusSlot(slot, close = false) {
    const C = plotCenter(slot);
    const narrow = this.canvas.clientWidth < 760;
    this.goal.target.set(C.x * 0.9, 0.5, C.z + (narrow ? 5 : 0.5));
    this.goal.dist = narrow ? 30 : close ? 25 : 26; this.goal.pol = 0.78; this.goal.az = C.side < 0 ? -0.5 : 0.5;
    if (this.mode === 'walk') this.setMode('den'); else this.mode = 'den';
  }
  focusPet(id) { const a = this.actors[id]; if (a) this.focusSlot(a.den.slot); }
  landing() {
    this.mode = 'landing';
    this.cam.target.set(0, 0, -4); this.cam.dist = 120; this.cam.pol = 1.15; this.cam.az = 0.9;
    this.goal.target.set(0, -2, -2); this.goal.dist = 64; this.goal.pol = 1.02; this.goal.az = -0.5;
  }
  // Guided camera tour across the ship; calls onStep(i, caption) for each stop.
  tour(stops, onStep, onDone) {
    this.tourStops = stops; this.tourI = -1; this.tourT = 0; this.tourStep = onStep; this.tourDone = onDone; this.mode = 'tour';
    this.nextTourStop();
  }
  nextTourStop() {
    this.tourI++;
    const s = this.tourStops[this.tourI];
    if (!s) { this.mode = 'overview'; this.overview(); this.tourDone?.(); return; }
    this.goal.target.set(s.x, s.y ?? 0, s.z); this.goal.dist = s.dist; this.goal.pol = s.pol ?? 0.95; this.goal.az = s.az ?? -0.6;
    this.tourT = s.time ?? 4.5;
    this.tourStep?.(this.tourI, s);
  }
  skipTour() { if (this.mode === 'tour') { this.tourStops = []; this.tourI = 0; this.nextTourStop(); } }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, [0.85, 1, 1.6][this.quality]));
    this.renderer.setSize(w, h, false);
    this.vw = w; this.vh = h; this.applyInset();
  }
  // Shift the 3D view so its centre sits in the space left free by side panels (px).
  setInset(left = 0, right = 0) { this.insetGoal = (left - right) / 2; }
  applyInset() {
    const w = this.vw, h = this.vh, s = this.insetCur || 0, full = w + 2 * Math.abs(s);
    this.camera.aspect = full / h;
    if (Math.abs(s) < 0.5) this.camera.clearViewOffset(); else this.camera.setViewOffset(full, h, s > 0 ? 0 : 2 * Math.abs(s), 0, w, h);
    this.camera.updateProjectionMatrix();
  }

  // ----- input -----
  bindInput() {
    const el = this.canvas;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const pointers = new Map(); let down = null, pinch = null;
    const pickAt = (x, y) => {
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const targets = [...Object.values(this.actors).map((a) => a.hit), ...Object.values(this.dens).map((d) => d.hit)];
      const hit = ray.intersectObjects(targets, false)[0];
      return hit ? hit.object.userData : null;
    };
    const deckPoint = (x, y) => {
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const p = new THREE.Vector3();
      return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2), p) ? p : null;
    };
    el.addEventListener('pointerdown', (e) => {
      if (this.mode === 'landing' || this.mode === 'tour') return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: this.goal.dist }; down = null; }
      else down = { x: e.clientX, y: e.clientY, moved: 0, rotate: e.button === 2 || e.shiftKey || this.mode === 'walk' };
    });
    el.addEventListener('pointermove', (e) => {
      if (this.mode === 'landing' || this.mode === 'tour') return;
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        this.goal.dist = THREE.MathUtils.clamp(pinch.dist * pinch.d / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), 6, 140); return;
      }
      if (!down) { const u = pickAt(e.clientX, e.clientY); el.style.cursor = u && (u.petId > 0 || u.slot !== undefined) ? 'pointer' : 'grab'; return; }
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      down.moved += Math.abs(dx) + Math.abs(dy); down.x = e.clientX; down.y = e.clientY;
      if (down.rotate) { this.goal.az -= dx * 0.006; this.goal.pol = THREE.MathUtils.clamp(this.goal.pol - dy * 0.004, 0.35, 1.4); }
      else {
        if (this.mode === 'den') this.mode = 'overview';
        const k = this.cam.dist * 0.0016;
        const fwd = new THREE.Vector3(Math.sin(this.cam.az), 0, Math.cos(this.cam.az)), right = new THREE.Vector3(fwd.z, 0, -fwd.x);
        this.goal.target.addScaledVector(right, dx * k).addScaledVector(fwd, -dy * k);
        this.goal.target.x = THREE.MathUtils.clamp(this.goal.target.x, -40, 40);
        this.goal.target.z = THREE.MathUtils.clamp(this.goal.target.z, this.bounds.zB - 20, this.bounds.zF + 25);
        el.style.cursor = 'grabbing';
      }
    });
    const up = (e) => {
      pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null;
      if (down && down.moved < 8) {
        const u = pickAt(e.clientX, e.clientY);
        if (u?.petId > 0) this.cb.onPetClick?.(u.petId);
        else if (u && u.slot !== undefined && this.mode !== 'walk') this.cb.onSlotClick?.(u.slot);
        else if (this.mode === 'walk') { const p = deckPoint(e.clientX, e.clientY); if (p) this.keeper.goal = p; }
      }
      down = null;
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => {
      if (this.mode === 'landing') return;
      e.preventDefault();
      this.goal.dist = THREE.MathUtils.clamp(this.goal.dist * (1 + Math.sign(e.deltaY) * 0.1), this.mode === 'walk' ? 5 : 10, 140);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (e.target.matches?.('input, textarea, select')) return;
      this.keys[e.key.toLowerCase()] = true;
      if (e.key === 'q' || e.key === 'Q') this.goal.az += 0.3;
      if (e.key === 'e' || e.key === 'E') { if (this.mode === 'walk' && this.near) this.cb.onPetClick?.(this.near); else this.goal.az -= 0.3; }
    });
    window.addEventListener('keyup', (e) => { this.keys[e.key.toLowerCase()] = false; });
  }

  // can the keeper stand here?
  walkable(x, z) {
    const { zF, zB } = this.bounds;
    if (z > zF + 0.4) { const k = z - zF - 0.5; const hw = HULL - k * k * 0.085 - 1.0; if (Math.abs(x) > hw) return false; if (z > zF + 2.1 && z < zF + 7 && Math.abs(x) < 4.2) return false; return z < zF + 12; }
    if (z < zB + 0.3 || Math.abs(x) > HULL - 0.9) return false;
    if (Math.abs(z - (zF - 1.2)) < 0.5 && Math.abs(Math.abs(x) - 3.2) < 0.5) return false;
    for (const d of Object.values(this.dens)) {
      const C = d.center, lx = (x - C.x) * -C.side, lz = z - C.z; // local den coords (gate at +lx)
      if (Math.abs(lx) < 5.7 && Math.abs(lz) < 5.7) {
        const inside = Math.abs(lx) < 4.95 && Math.abs(lz) < 4.95;
        const gate = Math.abs(lz) < 1.05 && lx > 4.0;
        if (!inside && !gate) return false;
        if (d.pet && lx < -1.7 && lz < -0.9 && lz > -4.9) return false; // shelter
        if (d.pet && lx < -1.5 && lz > 1.5) return false; // pond
      }
    }
    return true;
  }
  updateKeeper(dt, t) {
    const K = this.keeper;
    const f = new THREE.Vector3(-Math.sin(this.cam.az), 0, -Math.cos(this.cam.az)), r = new THREE.Vector3(-f.z, 0, f.x);
    const mv = new THREE.Vector3();
    const k = this.keys;
    if (k.w || k.arrowup) mv.add(f); if (k.s || k.arrowdown) mv.sub(f); if (k.d || k.arrowright) mv.add(r); if (k.a || k.arrowleft) mv.sub(r);
    if (mv.lengthSq() > 0) K.goal = null;
    else if (K.goal) { mv.copy(K.goal).sub(K.pos); mv.y = 0; if (mv.length() < 0.2) { K.goal = null; mv.set(0, 0, 0); } }
    let moving = false;
    if (mv.lengthSq() > 0) {
      mv.normalize().multiplyScalar((k.shift ? 6.5 : 4) * dt);
      const nx = K.pos.x + mv.x, nz = K.pos.z + mv.z;
      if (this.walkable(nx, nz)) { K.pos.x = nx; K.pos.z = nz; moving = true; }
      else if (this.walkable(nx, K.pos.z)) { K.pos.x = nx; moving = true; }
      else if (this.walkable(K.pos.x, nz)) { K.pos.z = nz; moving = true; }
      else K.goal = null;
      if (moving) { let d = Math.atan2(mv.x, mv.z) - K.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; K.yaw += d * Math.min(1, dt * 12); }
    }
    K.walk += dt * (moving ? 11 : 0);
    const s = moving ? Math.sin(K.walk) * 0.6 : 0;
    K.legs.forEach((l, i) => (l.rotation.x = i ? s : -s)); K.arms.forEach((a, i) => (a.rotation.x = i ? -s : s));
    // inside a den the floor is raised
    let y = 0.02;
    for (const d of Object.values(this.dens)) { const C = d.center; if (Math.abs(K.pos.x - C.x) < 5 && Math.abs(K.pos.z - C.z) < 5) y = 0.4; }
    K.wrap.position.set(K.pos.x, y, K.pos.z); K.wrap.rotation.y = K.yaw;
    this.goal.target.set(K.pos.x, 1.4, K.pos.z);
    // keep the chase camera out of the bow lodge
    let d = 9; const sp = Math.sin(this.cam.pol), zF = this.bounds.zF;
    while (d > 3.5) { const cx = K.pos.x + d * sp * Math.sin(this.cam.az), cz = K.pos.z + d * sp * Math.cos(this.cam.az); if (cz > zF + 1.6 && cz < zF + 7.6 && Math.abs(cx) < 5) d -= 0.5; else break; }
    this.goal.dist = d;
    // nearest pet
    let best = null, bd = 3.2;
    for (const a of Object.values(this.actors)) { const p = a.obj.getWorldPosition(new THREE.Vector3()); const dd = Math.hypot(p.x - K.pos.x, p.z - K.pos.z); if (dd < bd) { bd = dd; best = a.data.id; } }
    if (best !== this.near) { this.near = best; this.cb.onNear?.(best); }
  }

  mapData() {
    const pets = Object.values(this.actors).map((a) => { const p = a.obj.getWorldPosition(new THREE.Vector3()); return { x: p.x, z: p.z, id: a.data.id, color: a.data.color, expr: a.data.expression }; });
    return { bounds: this.bounds, rows: this.rows, dens: Object.values(this.dens).map((d) => ({ ...d.center, slot: d.slot, species: d.pet?.species, petId: d.pet?.id })), pets,
      cam: { x: this.cam.target.x, z: this.cam.target.z, dist: this.cam.dist }, keeper: this.mode === 'walk' ? { x: this.keeper.pos.x, z: this.keeper.pos.z } : null };
  }

  // Lower the graphics one step (sharpness, then shadows) and remember it for next time.
  setQuality(q) {
    q = Math.max(0, Math.min(2, q));
    if (q === this.quality) return;
    this.quality = q;
    localStorage.setItem('tgt_quality', String(q));
    this.sun.castShadow = q > 0;
    if (q < 2 && this.sun.shadow.map) { this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.resize();
  }
  watchFps() {
    const now = performance.now(), pf = this.perf;
    if (!pf.since || document.hidden || now - pf.last > 2500) { pf.since = now; pf.frames = 0; pf.last = now; return; } // tab was hidden or paused
    pf.last = now; pf.frames++;
    if (now - pf.since < 3000) return;
    const fps = (pf.frames * 1000) / (now - pf.since);
    pf.since = now; pf.frames = 0;
    pf.slow = fps < 32 ? pf.slow + 1 : 0;
    if (pf.slow >= 2 && this.quality > 0) { pf.slow = 0; this.setQuality(this.quality - 1); console.info(`[world] ${Math.round(fps)} fps: graphics quality lowered to ${['low', 'medium', 'high'][this.quality]}`); }
  }

  frame() {
    if (this.paused) { this.clock.getDelta(); this.perf.since = 0; return; }
    this.watchFps();
    const dt = Math.min(0.05, this.clock.getDelta()), t = this.clock.elapsedTime;
    if (this.mode === 'landing') this.goal.az = -0.5 + Math.sin(t * 0.08) * 0.7;
    if (this.mode === 'tour') { this.tourT -= dt; if (this.tourT <= 0) this.nextTourStop(); }
    if (this.mode === 'walk') this.updateKeeper(dt, t);
    const k = Math.min(1, dt * (this.mode === 'walk' ? 6 : 2.2));
    const ig = this.vw < 760 ? 0 : (this.insetGoal || 0);
    if (Math.abs(ig - (this.insetCur || 0)) > 0.5) { this.insetCur = (this.insetCur || 0) + (ig - (this.insetCur || 0)) * k; this.applyInset(); }
    this.cam.target.lerp(this.goal.target, k);
    this.cam.dist += (this.goal.dist - this.cam.dist) * k; this.cam.pol += (this.goal.pol - this.cam.pol) * k; this.cam.az += (this.goal.az - this.cam.az) * k;
    const c = this.cam;
    this.camera.position.set(c.target.x + c.dist * Math.sin(c.pol) * Math.sin(c.az), c.target.y + c.dist * Math.cos(c.pol), c.target.z + c.dist * Math.sin(c.pol) * Math.cos(c.az));
    this.camera.lookAt(c.target);

    for (const s of this.spinners) s.obj.rotation[s.axis] += dt * s.speed;
    this.flags?.forEach((f, i) => { f.rotation.y = Math.sin(t * 4 + i) * 0.25; });
    for (const d of Object.values(this.dens)) {
      const A = d.anim;
      if (A.swing) A.swing.rotation.z = Math.sin(t * 1.6 + d.slot) * 0.18;
      if (A.water) A.water.material.opacity = 0.14 + Math.sin(t * 2 + d.slot) * 0.06;
      if (A.holo) { A.holo.rotation.y += dt; A.holo.position.y = 1.3 + Math.sin(t * 2) * 0.15; }
      A.extra.forEach((x) => { if (x.type === 'orb') { x.obj.rotation.y += dt * 2; x.obj.position.y = 1.95 + Math.sin(t * 3) * 0.08; } });
    }
    for (const a of Object.values(this.actors)) a.update(dt, t);
    this.previewActor?.update(dt, t);
    for (const w of this.walkers) w.update(dt, t);
    this.particles.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.cb.onFrame?.(dt);
  }
}
