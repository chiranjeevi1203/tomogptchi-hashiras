// Detailed voxel animals: Buffalo, Zebra, Pegasus, Unicorn, Phoenix (+ zookeeper/visitor people).
// Every animal has real cartoon eyes (sclera, coloured iris, pupil, highlight, eyelid, brow, tear)
// so expressions read clearly: happy, love, hungry, tired, sleeping, sad, dirty.
import * as THREE from 'three';

const GEO = new THREE.BoxGeometry(1, 1, 1);
const cache = new Map();
export function mat(color, glow = 0) {
  const key = `${color}|${glow}`;
  if (!cache.has(key)) {
    cache.set(key, new THREE.MeshLambertMaterial({ color, emissive: glow ? new THREE.Color(color) : 0x000000, emissiveIntensity: glow }));
  }
  return cache.get(key);
}
const asMat = (m) => (m && m.isMaterial ? m : mat(m));
export function box(parent, w, h, d, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(GEO, asMat(m));
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

export function shade(hex, amt) {
  const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
}

// ---------------- eyes ----------------
function makeEye(parent, { x, y, z, s, side, yaw, irisMat, lidMat }) {
  const g = group(parent, x, y, z);
  g.rotation.y = side * yaw;
  const fwd = -side; // local x direction that points toward the snout
  box(g, s * 1.22, s * 1.34, 0.03, '#141414', 0, 0, -0.012); // outline
  box(g, s, s * 1.12, 0.045, '#ffffff', 0, 0, 0); // sclera
  const iris = box(g, s * 0.62, s * 0.74, 0.03, irisMat, fwd * s * 0.1, -s * 0.06, 0.03);
  const pupil = box(g, s * 0.34, s * 0.44, 0.03, '#0a0a0a', fwd * s * 0.13, -s * 0.08, 0.045);
  const hl = box(g, s * 0.17, s * 0.17, 0.02, '#ffffff', fwd * s * 0.02, s * 0.14, 0.062);
  const lid = box(g, s * 1.24, 1, 0.07, lidMat, 0, 0, 0.07);
  const lash = box(g, s * 1.26, s * 0.08, 0.08, '#141414', 0, 0, 0.075);
  const brow = box(g, s * 1.15, s * 0.17, 0.07, '#1c1c1c', 0, s * 0.82, 0.04);
  const tear = box(g, s * 0.2, s * 0.32, 0.04, mat('#5ec8ff', 0.3), fwd * -s * 0.3, -s * 0.75, 0.06);
  tear.visible = false;
  const eye = { g, iris, pupil, hl, lid, lash, brow, tear, s, side, fwd, H: s * 1.34 };
  setLid(eye, 0.12);
  return eye;
}
function setLid(e, f) {
  const h = Math.max(0.002, f * e.H);
  e.lid.scale.y = h;
  e.lid.position.y = e.H / 2 - h / 2;
  e.lash.position.y = e.H / 2 - h;
  e.lash.visible = f > 0.25;
}
const EXPR = {
  happy: { lid: 0.12, brow: 0, browY: 0, pupil: 1, look: 0 },
  love: { lid: 0.05, brow: 0.12, browY: 0.12, pupil: 1.3, look: 0 },
  hungry: { lid: 0.22, brow: -0.15, browY: 0.05, pupil: 1, look: -0.12 },
  tired: { lid: 0.58, brow: -0.1, browY: -0.05, pupil: 0.9, look: -0.05 },
  sleep: { lid: 1, brow: 0, browY: -0.08, pupil: 1, look: 0 },
  sad: { lid: 0.35, brow: -0.38, browY: 0.04, pupil: 1.1, look: -0.1, tear: true },
  dirty: { lid: 0.25, brow: 0.25, browY: 0, pupil: 0.9, look: 0 },
  angry: { lid: 0.3, brow: 0.4, browY: -0.06, pupil: 0.8, look: 0 },
};
// Apply an expression to a rig. `blink` closes the lids briefly; `lookX` shifts the pupils.
export function setExpression(rig, expr, blink = false, lookX = 0) {
  const E = EXPR[expr] || EXPR.happy;
  for (const e of rig.eyes) {
    setLid(e, blink ? 1 : E.lid);
    e.brow.rotation.z = e.side * E.brow;
    e.brow.position.y = e.s * (0.82 + E.browY);
    e.pupil.scale.set(e.s * 0.34 * E.pupil, e.s * 0.44 * E.pupil, 0.03);
    e.pupil.position.set(e.fwd * e.s * (0.13 + lookX), -e.s * (0.08 - E.look), 0.045);
    e.iris.position.set(e.fwd * e.s * (0.1 + lookX * 0.8), -e.s * (0.06 - E.look * 0.8), 0.03);
    e.tear.visible = !!E.tear && !blink;
  }
}

// ---------------- shared parts ----------------
function leg(parent, x, y, z, { upper, lower, hoof, w = 0.2, h = 0.9, hoofCol = '#2b2320', feather }) {
  const p = group(parent, x, y, z);
  box(p, w, h * 0.5, w * 1.15, upper, 0, -h * 0.24, 0);
  box(p, w * 0.82, h * 0.42, w * 0.9, lower, 0, -h * 0.66, 0.01);
  if (feather) box(p, w * 1.02, h * 0.12, w * 1.02, feather, 0, -h * 0.83, 0.01);
  box(p, w * 1.04, h * 0.14, w * 1.18, hoof || hoofCol, 0, -h + h * 0.07, 0.03);
  return p;
}
function collar(parent, y, z, w, d) {
  box(parent, w, 0.09, d, '#2a2f45', 0, y, z);
  box(parent, 0.14, 0.14, 0.07, mat('#3cf0ff', 0.9), 0, y - 0.02, z + d / 2 + 0.02);
  box(parent, 0.2, 0.04, 0.04, '#f2c14e', 0, y + 0.07, z + d / 2 + 0.01);
}

// Horse-family body used by zebra, pegasus and unicorn.
function horse(P, opt = {}) {
  const rig = { eyes: [], legs: [], wings: [] };
  const root = new THREE.Group(); rig.root = root;
  const body = group(root); rig.body = body;
  const legH = 0.9, bw = 0.74, bh = 0.7, bl = 1.6, by = legH + bh / 2;
  box(body, bw, bh, bl, P.coat, 0, by, 0);
  box(body, bw * 0.94, bh * 0.92, 0.3, P.coat, 0, by - 0.02, bl / 2 + 0.1); // chest
  box(body, bw * 0.9, 0.14, bl * 0.86, P.coat, 0, by + bh / 2 + 0.06, -0.04); // back roundness
  box(body, bw * 0.96, bh * 0.94, 0.26, P.coat, 0, by + 0.02, -bl / 2 - 0.08); // rump
  box(body, bw * 0.78, 0.1, bl * 0.72, P.belly, 0, by - bh / 2 - 0.03, 0); // belly
  for (const s of [-1, 1]) box(body, 0.04, bh * 0.5, bl * 0.5, P.shadow, s * (bw / 2 + 0.005), by - 0.05, 0); // side shading
  const lx = 0.24, lz = 0.6;
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    rig.legs.push(leg(root, sx * lx, legH, sz * lz, { upper: P.coat, lower: P.legLow || P.coat, hoof: P.hoof, feather: P.feather, w: 0.21, h: legH }));
  }
  // neck
  const neck = group(root, 0, by + 0.2, bl / 2 + 0.05); neck.rotation.x = 0.55; rig.neck = neck;
  box(neck, 0.4, 0.98, 0.48, P.coat, 0, 0.45, 0);
  box(neck, 0.32, 0.6, 0.06, P.belly, 0, 0.32, 0.25); // throat
  collar(neck, 0.18, 0, 0.44, 0.52);
  // mane down the back of the neck
  const maneCols = P.mane;
  for (let i = 0; i < 6; i++) {
    const c = Array.isArray(maneCols) ? maneCols[i % maneCols.length] : maneCols;
    box(neck, 0.16, 0.22, opt.stiffMane ? 0.22 : 0.18, c, 0, 0.12 + i * 0.16, -0.3 - (opt.stiffMane ? 0.02 : 0.03 * Math.sin(i)));
    if (!opt.stiffMane) box(neck, 0.18, 0.12, 0.14, c, (i % 2 ? 1 : -1) * 0.12, 0.1 + i * 0.16, -0.32);
  }
  // head
  const head = group(neck, 0, 0.92, 0.06); head.rotation.x = -0.32; rig.head = head;
  box(head, 0.48, 0.5, 0.54, P.coat, 0, 0.04, 0.04);
  box(head, 0.4, 0.38, 0.44, P.muzzle, 0, -0.06, 0.5);
  box(head, 0.42, 0.08, 0.3, P.coat, 0, 0.13, 0.42); // nose bridge
  for (const s of [-1, 1]) box(head, 0.07, 0.06, 0.02, '#1a1a1a', s * 0.11, 0.0, 0.725); // nostrils
  box(head, 0.28, 0.03, 0.02, '#1a1a1a', 0, -0.16, 0.725); // mouth
  box(head, 0.3, 0.1, 0.36, P.muzzle, 0, -0.22, 0.46); // chin
  for (const s of [-1, 1]) {
    const ear = box(head, 0.12, 0.28, 0.09, P.coat, s * 0.15, 0.4, -0.1, 0, 0, s * -0.18);
    box(head, 0.06, 0.18, 0.02, '#ffb3c1', s * 0.15, 0.38, -0.05, 0, 0, s * -0.18);
    void ear;
    rig.eyes.push(makeEye(head, { x: s * 0.245, y: 0.12, z: 0.12, s: 0.18, side: s, yaw: 1.15, irisMat: P.eye, lidMat: P.coat }));
  }
  const fore = Array.isArray(maneCols) ? maneCols : [maneCols];
  box(head, 0.22, 0.14, 0.2, fore[0], 0, 0.33, 0.1);
  box(head, 0.16, 0.12, 0.14, fore[1 % fore.length], 0.04, 0.27, 0.22);
  // tail
  const tail = group(root, 0, by + 0.22, -bl / 2 - 0.2); rig.tail = tail;
  const tc = P.tail || maneCols;
  for (let i = 0; i < 5; i++) {
    const c = Array.isArray(tc) ? tc[i % tc.length] : tc;
    box(tail, 0.18 - i * 0.01, 0.24, 0.18, c, 0, -0.05 - i * 0.18, -0.08 - i * 0.05);
  }
  rig.headTop = 2.75;
  return rig;
}

function wing(parent, side, P, cols) {
  const w = group(parent, side * 0.36, 0, 0);
  const inner = group(w); inner.scale.x = side;
  box(inner, 0.7, 0.12, 0.26, P.coat, 0.35, 0, 0.05);
  for (let i = 0; i < 6; i++) {
    const len = 0.5 + i * 0.07;
    box(inner, 0.15, 0.06, len, cols[Math.min(cols.length - 1, Math.floor(i / 2))], 0.12 + i * 0.13, -0.02, -len / 2 + 0.12);
  }
  for (let i = 0; i < 4; i++) box(inner, 0.17, 0.05, 0.3, cols[cols.length - 1], 0.55 + i * 0.12, -0.05, -0.62 - i * 0.04); // primaries
  box(inner, 0.6, 0.08, 0.22, cols[0], 0.32, 0.04, 0.12); // coverts
  return w;
}

// ---------------- species ----------------
const BUILD = {
  zebra(P) {
    P.coat = mat('#f7f7f2'); P.belly = mat('#ffffff'); P.shadow = mat('#e6e6e0'); P.muzzle = mat('#1d1d24');
    P.mane = [P.paint, '#f7f7f2']; P.tail = ['#f7f7f2', '#f7f7f2', P.paint, P.paint, P.paint];
    P.hoof = '#1d1d24';
    const r = horse(P, { stiffMane: true });
    const S = P.paint, by = 1.25;
    // body stripes (chevrons over the back)
    [-0.68, -0.42, -0.16, 0.1, 0.36, 0.6].forEach((z, i) => {
      const h = 0.62 - (i % 2) * 0.12;
      for (const s of [-1, 1]) box(r.body, 0.02, h, 0.09, S, s * 0.375, by + 0.35 - h / 2, z, (i - 2.5) * 0.06, 0, 0);
      box(r.body, 0.76, 0.02, 0.09, S, 0, by + 0.42, z);
    });
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) box(r.body, 0.02, 0.07, 0.3, S, s * 0.382, by + 0.2 - k * 0.15, -0.88); // rump stripes
    r.legs.forEach((l) => { for (let k = 0; k < 5; k++) box(l, 0.235, 0.045, 0.26, S, 0, -0.1 - k * 0.15, 0.005); });
    for (let k = 0; k < 5; k++) box(r.neck, 0.41, 0.06, 0.49, S, 0, 0.3 + k * 0.15, 0, 0.25, 0, 0);
    for (let k = 0; k < 3; k++) box(r.head, 0.49, 0.04, 0.4, S, 0, 0.18 - k * 0.1 + 0.05, 0.12, 0, 0, 0);
    return r;
  },
  pegasus(P) {
    P.coat = P.paintMat; P.belly = mat(shade(P.paint, 0.04)); P.shadow = mat(shade(P.paint, -0.06)); P.muzzle = mat(shade(P.paint, -0.03));
    P.mane = ['#7fd3ff', '#b6e6ff', '#5bb8f0']; P.tail = ['#7fd3ff', '#b6e6ff', '#5bb8f0', '#b6e6ff'];
    P.hoof = mat('#f2c14e', 0.15); P.feather = mat('#ffffff');
    const r = horse(P);
    const wings = group(r.body, 0, 1.58, 0.35);
    r.wings = [wing(wings, -1, P, [P.paint, '#e8f3ff', '#bfe3ff']), wing(wings, 1, P, [P.paint, '#e8f3ff', '#bfe3ff'])];
    r.wingRest = 0.35;
    return r;
  },
  unicorn(P) {
    P.coat = P.paintMat; P.belly = mat(shade(P.paint, 0.04)); P.shadow = mat(shade(P.paint, -0.06)); P.muzzle = mat(shade(P.paint, -0.02));
    const rainbow = ['#ff6b9d', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#b197fc'];
    P.mane = rainbow; P.tail = rainbow; P.hoof = mat('#c9a7ff'); P.feather = mat('#fff0fb');
    const r = horse(P);
    const horn = group(r.head, 0, 0.36, 0.3); horn.rotation.x = 0.55;
    for (let k = 0; k < 6; k++) {
      const s = 0.15 - k * 0.02;
      box(horn, s, 0.11, s, k % 2 ? mat('#fff3c4', 0.2) : mat('#f2c14e', 0.25), 0, k * 0.1, 0, 0, k * 0.55, 0);
    }
    box(horn, 0.03, 0.06, 0.03, mat('#ffffff', 0.8), 0, 0.62, 0);
    for (const s of [-1, 1]) box(r.body, 0.03, 0.12, 0.12, mat('#ffd6f5', 0.3), s * 0.38, 1.45, -0.55); // cutie sparkles
    return r;
  },
  buffalo(P) {
    const rig = { eyes: [], legs: [], wings: [] };
    const root = new THREE.Group(); rig.root = root;
    const body = group(root); rig.body = body;
    const C = P.paintMat, dark = mat(shade(P.paint, -0.12)), light = mat(shade(P.paint, 0.08));
    const legH = 0.58, by = legH + 0.5;
    box(body, 1.18, 1.0, 1.75, C, 0, by, 0);
    box(body, 1.08, 0.3, 0.8, C, 0, by + 0.62, 0.38); // shoulder hump
    box(body, 1.12, 0.92, 0.32, C, 0, by - 0.02, 0.98); // chest
    box(body, 1.12, 0.95, 0.24, C, 0, by - 0.02, -0.96); // rump
    box(body, 0.96, 0.12, 1.3, dark, 0, by - 0.54, 0); // belly
    box(body, 1.2, 0.5, 0.5, dark, 0, by + 0.1, 0.75); // shaggy front coat
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) box(body, 0.04, 0.12, 0.18, dark, s * 0.6, by + 0.25 - i * 0.18, 0.4 - (i % 2) * 0.3); // fur tufts
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      rig.legs.push(leg(root, sx * 0.38, legH, sz * 0.62, { upper: C, lower: dark, hoof: '#1c1717', w: 0.3, h: legH }));
    }
    rig.neck = group(root, 0, by + 0.05, 0.95);
    collar(rig.neck, 0.05, 0.12, 0.8, 0.4);
    const head = group(rig.neck, 0, -0.02, 0.3); rig.head = head;
    box(head, 0.8, 0.64, 0.58, C, 0, 0.05, 0.12);
    box(head, 0.62, 0.44, 0.4, mat('#8a8e99'), 0, -0.14, 0.5); // muzzle
    box(head, 0.5, 0.08, 0.2, mat('#6c707b'), 0, 0.09, 0.56);
    for (const s of [-1, 1]) box(head, 0.1, 0.08, 0.02, '#141414', s * 0.14, -0.06, 0.705);
    box(head, 0.36, 0.03, 0.02, '#141414', 0, -0.26, 0.705);
    box(head, 0.5, 0.14, 0.12, dark, 0, 0.31, 0.38); // fringe
    // the horn boss and sweeping horns
    const horn = mat('#ebe4d0'), hornD = mat('#bfb49a'), tip = mat('#3a3430');
    box(head, 0.9, 0.2, 0.4, horn, 0, 0.42, 0.02);
    box(head, 0.7, 0.08, 0.3, hornD, 0, 0.52, 0.02);
    for (const s of [-1, 1]) {
      box(head, 0.36, 0.2, 0.3, horn, s * 0.6, 0.36, 0.02, 0, 0, s * -0.4);
      box(head, 0.28, 0.17, 0.24, hornD, s * 0.84, 0.2, 0.06, 0, 0, s * -0.1);
      box(head, 0.16, 0.34, 0.18, horn, s * 0.98, 0.36, 0.1, 0.15, 0, s * 0.2);
      box(head, 0.11, 0.18, 0.12, tip, s * 1.02, 0.6, 0.13, 0.15, 0, s * 0.2);
      box(head, 0.3, 0.14, 0.1, C, s * 0.5, 0.15, -0.1, 0, 0, s * -0.25); // ears
      box(head, 0.2, 0.08, 0.02, '#ffb3c1', s * 0.5, 0.15, -0.045, 0, 0, s * -0.25);
      rig.eyes.push(makeEye(head, { x: s * 0.405, y: 0.1, z: 0.28, s: 0.17, side: s, yaw: 0.85, irisMat: P.eye, lidMat: C }));
    }
    const tail = group(root, 0, by + 0.35, -1.08); rig.tail = tail;
    box(tail, 0.07, 0.7, 0.07, C, 0, -0.35, -0.04);
    box(tail, 0.16, 0.24, 0.16, '#1c1717', 0, -0.78, -0.05);
    rig.headTop = 1.9;
    return rig;
  },
  phoenix(P) {
    const rig = { eyes: [], legs: [], wings: [], biped: true };
    const root = new THREE.Group(); rig.root = root;
    const body = group(root); rig.body = body;
    const C = P.paintMat, orange = mat('#ff8c1a', 0.15), gold = mat('#ffd23f', 0.35), deep = mat(shade(P.paint, -0.15), 0.05);
    for (const s of [-1, 1]) {
      const l = group(root, s * 0.17, 0.62, 0.02);
      box(l, 0.08, 0.55, 0.08, '#d9a017', 0, -0.3, 0);
      box(l, 0.12, 0.12, 0.12, '#d9a017', 0, -0.05, 0);
      for (const t of [-0.08, 0, 0.08]) box(l, 0.04, 0.04, 0.2, '#6b4a12', t, -0.6, 0.08);
      rig.legs.push(l);
    }
    const torso = group(body, 0, 1.0, 0); torso.rotation.x = -0.22;
    box(torso, 0.66, 0.74, 0.86, C, 0, 0, 0);
    box(torso, 0.54, 0.58, 0.2, orange, 0, -0.04, 0.44); // chest
    box(torso, 0.4, 0.3, 0.1, gold, 0, -0.08, 0.54);
    box(torso, 0.6, 0.12, 0.7, deep, 0, 0.4, -0.05);
    rig.neck = group(body, 0, 1.36, 0.32);
    box(rig.neck, 0.38, 0.38, 0.36, C, 0, 0.1, 0);
    collar(rig.neck, 0.0, 0, 0.42, 0.4);
    const head = group(rig.neck, 0, 0.42, 0.06); rig.head = head;
    box(head, 0.48, 0.44, 0.5, C, 0, 0, 0);
    box(head, 0.44, 0.14, 0.3, orange, 0, -0.18, 0.08); // cheeks
    box(head, 0.2, 0.15, 0.26, mat('#ffcf33'), 0, -0.02, 0.36); // beak
    box(head, 0.14, 0.12, 0.08, mat('#c98a00'), 0, -0.09, 0.5);
    box(head, 0.16, 0.06, 0.2, mat('#e0a800'), 0, -0.13, 0.32);
    const crestCols = [mat('#ff4d2e', 0.3), mat('#ff8c1a', 0.4), gold];
    for (let i = 0; i < 4; i++) box(head, 0.08, 0.42 - i * 0.05, 0.09, crestCols[i % 3], 0, 0.36, -0.06 - i * 0.1, -0.35 - i * 0.22, 0, 0);
    for (const s of [-1, 1]) rig.eyes.push(makeEye(head, { x: s * 0.245, y: 0.06, z: 0.08, s: 0.16, side: s, yaw: 1.1, irisMat: P.eye, lidMat: C }));
    const wings = group(body, 0, 1.15, 0.05);
    const cols = [P.paint, '#ff8c1a', '#ffd23f'];
    const fakeP = { coat: C };
    rig.wings = [wing(wings, -1, fakeP, cols), wing(wings, 1, fakeP, cols)];
    rig.wings.forEach((w) => w.children[0].children.forEach((m, i) => { if (i > 6) m.material = mat(m.material.color.getHexString() === 'ffd23f' ? '#ffd23f' : '#' + m.material.color.getHexString(), 0.3); }));
    rig.wingRest = 0.15;
    const tail = group(root, 0, 0.92, -0.42); rig.tail = tail;
    const tc = [C, orange, gold];
    for (let i = -2; i <= 2; i++) {
      const f = group(tail); f.rotation.set(0.45, i * 0.22, 0);
      box(f, 0.11, 0.05, 1.0, tc[0], 0, 0, -0.5);
      box(f, 0.13, 0.05, 0.35, tc[1], 0, 0, -1.12);
      box(f, 0.18, 0.06, 0.16, tc[2], 0, 0, -1.36);
      box(f, 0.08, 0.065, 0.08, mat('#3cf0ff', 0.6), 0, 0.005, -1.36); // eye-spot
    }
    rig.headTop = 2.3;
    rig.fiery = true;
    return rig;
  },
};

export const SPECIES_LIST = ['buffalo', 'zebra', 'pegasus', 'unicorn', 'phoenix'];

export function buildCreature(species, color, eyeColor) {
  const P = { paint: color, paintMat: new THREE.MeshLambertMaterial({ color }), eye: new THREE.MeshLambertMaterial({ color: eyeColor || '#4a2c17' }) };
  if (species === 'phoenix') { P.paintMat.emissive = new THREE.Color(color); P.paintMat.emissiveIntensity = 0.12; }
  const rig = (BUILD[species] || BUILD.buffalo)(P);
  rig.species = species;
  rig.paintMat = P.paintMat; rig.eyeMat = P.eye;
  rig.setColor = (c) => { P.paintMat.color.set(c); if (species === 'phoenix') P.paintMat.emissive.set(c); };
  rig.setEye = (c) => P.eye.color.set(c);
  rig.wrap = new THREE.Group();
  rig.wrap.add(rig.root);
  setExpression(rig, 'happy');
  return rig;
}

// Accessories that appear as a pet grows up.
export function addStageDecor(rig, stage) {
  if (rig.decor) { rig.decor.forEach((d) => d.parent.remove(d)); }
  rig.decor = [];
  const top = rig.species === 'buffalo' ? 0.5 : rig.species === 'phoenix' ? 0.3 : 0.45;
  if ((stage === 'adult' || stage === 'legend') && !rig.biped) {
    const blanket = group(rig.body, 0, rig.species === 'buffalo' ? 1.62 : 1.62, rig.species === 'buffalo' ? -0.1 : 0);
    const big = rig.species === 'buffalo' ? 1.24 : 0.8;
    box(blanket, big, 0.06, 0.8, stage === 'legend' ? '#7b2cbf' : '#c0392b', 0, 0, 0);
    box(blanket, big + 0.02, 0.07, 0.08, '#f2c14e', 0, 0, 0.4); box(blanket, big + 0.02, 0.07, 0.08, '#f2c14e', 0, 0, -0.4);
    for (const s of [-1, 1]) box(blanket, 0.04, 0.4, 0.8, stage === 'legend' ? '#7b2cbf' : '#c0392b', s * (big / 2 + 0.02), -0.2, 0);
    rig.decor.push(blanket);
  }
  if (stage === 'adult' && rig.biped) {
    const pend = group(rig.neck, 0, -0.1, 0.24);
    box(pend, 0.2, 0.2, 0.05, mat('#f2c14e', 0.3)); box(pend, 0.1, 0.1, 0.06, mat('#3cf0ff', 0.8));
    rig.decor.push(pend);
  }
  if (stage === 'junior') {
    const bow = group(rig.head, 0, top, -0.1);
    box(bow, 0.14, 0.1, 0.1, '#ff4d6d'); box(bow, 0.12, 0.16, 0.08, '#ff4d6d', -0.12, 0, 0); box(bow, 0.12, 0.16, 0.08, '#ff4d6d', 0.12, 0, 0);
    rig.decor.push(bow);
  }
  if (stage === 'legend') {
    const crown = group(rig.head, 0, top + 0.04, -0.05);
    const g = mat('#ffd23f', 0.45);
    box(crown, 0.42, 0.1, 0.42, g);
    for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17], [0, 0.19], [0, -0.19]]) box(crown, 0.08, 0.16, 0.08, g, x, 0.12, z);
    box(crown, 0.08, 0.08, 0.05, mat('#e63946', 0.6), 0, 0.04, 0.22);
    rig.decor.push(crown);
  }
}

export const STAGE_SCALE = { sprout: 0.72, junior: 0.86, adult: 1.0, legend: 1.12 };

// ---------------- people ----------------
export function buildPerson({ shirt = '#3a7d44', pants = '#c8a26b', skin = '#f1c27d', hair = '#4a2c17', hat = null, backpack = false } = {}) {
  const rig = { legs: [], arms: [] };
  const root = new THREE.Group(); rig.root = root;
  for (const s of [-1, 1]) {
    const l = group(root, s * 0.11, 0.62, 0);
    box(l, 0.17, 0.5, 0.18, pants, 0, -0.25, 0);
    box(l, 0.19, 0.12, 0.26, '#5a3a22', 0, -0.56, 0.03);
    rig.legs.push(l);
  }
  const body = group(root, 0, 0.62, 0); rig.body = body;
  box(body, 0.42, 0.5, 0.26, shirt, 0, 0.26, 0);
  box(body, 0.44, 0.07, 0.28, '#5a3a22', 0, 0.03, 0); // belt
  box(body, 0.08, 0.08, 0.02, '#f2c14e', 0, 0.03, 0.15);
  box(body, 0.1, 0.12, 0.02, shade(shirt, 0.15), 0.12, 0.38, 0.135); // pocket
  if (backpack) { box(body, 0.32, 0.36, 0.16, '#a0522d', 0, 0.28, -0.21); box(body, 0.34, 0.08, 0.18, '#7a3e1f', 0, 0.42, -0.21); }
  for (const s of [-1, 1]) {
    const a = group(body, s * 0.27, 0.46, 0);
    box(a, 0.13, 0.42, 0.15, shirt, 0, -0.18, 0);
    box(a, 0.12, 0.12, 0.13, skin, 0, -0.43, 0);
    rig.arms.push(a);
  }
  const head = group(body, 0, 0.52, 0); rig.head = head;
  box(head, 0.34, 0.34, 0.32, skin, 0, 0.17, 0);
  box(head, 0.36, 0.1, 0.34, hair, 0, 0.32, -0.01);
  box(head, 0.36, 0.22, 0.08, hair, 0, 0.2, -0.15);
  for (const s of [-1, 1]) { box(head, 0.06, 0.08, 0.02, '#1a1a1a', s * 0.08, 0.19, 0.165); box(head, 0.025, 0.025, 0.01, '#ffffff', s * 0.08 - 0.015, 0.21, 0.172); }
  box(head, 0.1, 0.03, 0.02, '#a0522d', 0, 0.09, 0.165);
  if (hat === 'ranger') {
    box(head, 0.52, 0.05, 0.5, '#6b8e23', 0, 0.37, 0.02);
    box(head, 0.36, 0.16, 0.34, '#7a9e2f', 0, 0.45, 0);
    box(head, 0.37, 0.04, 0.35, '#4b3621', 0, 0.39, 0);
  } else if (hat === 'cap') {
    box(head, 0.36, 0.12, 0.34, shirt, 0, 0.38, 0); box(head, 0.3, 0.04, 0.18, shirt, 0, 0.33, 0.22);
  }
  rig.wrap = new THREE.Group(); rig.wrap.add(root);
  return rig;
}

// ---------------- portraits ----------------
let snap = null;
const portraitCache = new Map();
export function portrait(species, color, eye, expr = 'happy', size = 128) {
  const key = `${species}|${color}|${eye}|${expr}|${size}`;
  if (portraitCache.has(key)) return portraitCache.get(key);
  if (!snap) {
    const c = document.createElement('canvas');
    const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.0));
    const d = new THREE.DirectionalLight(0xffffff, 1.8); d.position.set(3, 4, 5); scene.add(d);
    snap = { r, scene, cam: new THREE.PerspectiveCamera(28, 1, 0.1, 60) };
  }
  snap.r.setSize(size, size, false);
  const rig = buildCreature(species, color, eye);
  setExpression(rig, expr);
  rig.wrap.rotation.y = 0.75;
  snap.scene.add(rig.wrap);
  const bb = new THREE.Box3().setFromObject(rig.wrap);
  const ctr = bb.getCenter(new THREE.Vector3()); const sz = bb.getSize(new THREE.Vector3());
  const r = Math.max(sz.x, sz.y, sz.z);
  snap.cam.position.set(ctr.x + r * 0.55, ctr.y + r * 0.35, ctr.z + r * 2.1);
  snap.cam.lookAt(ctr.x, ctr.y, ctr.z);
  snap.r.render(snap.scene, snap.cam);
  const url = snap.r.domElement.toDataURL();
  snap.scene.remove(rig.wrap);
  portraitCache.set(key, url);
  return url;
}
// Head-and-shoulders avatar for the chat screen.
export function avatar(species, color, eye, expr = 'happy', size = 96) {
  const key = `av|${species}|${color}|${eye}|${expr}|${size}`;
  if (portraitCache.has(key)) return portraitCache.get(key);
  portrait(species, color, eye, expr, 8); // make sure the renderer exists
  snap.r.setSize(size, size, false);
  const rig = buildCreature(species, color, eye);
  setExpression(rig, expr);
  rig.wrap.rotation.y = 0.55;
  snap.scene.add(rig.wrap);
  rig.wrap.updateMatrixWorld(true);
  const hp = rig.head.getWorldPosition(new THREE.Vector3());
  snap.cam.position.set(hp.x + 0.9, hp.y + 0.35, hp.z + 1.9);
  snap.cam.lookAt(hp.x, hp.y - 0.05, hp.z);
  snap.r.render(snap.scene, snap.cam);
  const url = snap.r.domElement.toDataURL();
  snap.scene.remove(rig.wrap);
  portraitCache.set(key, url);
  return url;
}
