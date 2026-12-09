// TomoGPTchi API server.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { signup, login, logout, guest, google, requireUser, publicUser } from './auth.js';
import {
  SPECIES, ROLES, STAGES, act, loadPet, serializePet, missionList, claimMission,
  startScheduler, advance, savePet, happiness, stageFor, bumpMission, logEvent, TIME_SCALE,
} from './game.js';
import { petReply, aiStatus } from './ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '32kb' }));

const MAX_PETS = 8;
const HATCH_COST = 40;
const isHex = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

// ---------- public ----------
app.get('/api/meta', (_req, res) => {
  res.json({ species: SPECIES, roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v.label])),
    stages: STAGES, hatchCost: HATCH_COST, maxPets: MAX_PETS, ai: aiStatus(), timeScale: TIME_SCALE });
});

app.get('/api/leaderboard', (_req, res) => {
  const rows = db.prepare('SELECT p.*, u.username FROM pets p JOIN users u ON u.id = p.user_id').all();
  const now = Date.now();
  const list = rows.map((p) => { advance(p, now); return p; })
    .map((p) => ({ name: p.name, species: (SPECIES[p.species] || SPECIES.buffalo).name, speciesKey: SPECIES[p.species] ? p.species : 'buffalo', color: p.color,
      eye: p.eye || (SPECIES[p.species] || SPECIES.buffalo).eye,
      keeper: p.username, happiness: happiness(p), stage: stageFor(p.xp).label, xp: p.xp }))
    .sort((a, b) => b.happiness - a.happiness || b.xp - a.xp)
    .slice(0, 25);
  res.json({ leaderboard: list });
});

app.post('/api/auth/signup', signup);
app.post('/api/auth/login', login);
app.post('/api/auth/logout', logout);
// Temporary stand-in for Google sign-in: creates a demo keeper account with its own session.
app.post('/api/auth/guest', guest);
app.post('/api/auth/google', google);

// ---------- authed ----------
app.use('/api', requireUser);

app.get('/api/me', (req, res) => {
  const pets = db.prepare('SELECT * FROM pets WHERE user_id = ? ORDER BY slot').all(req.user.id);
  const since = Number(req.query.since || 0);
  const out = pets.map((p) => { advance(p); savePet(p); return serializePet(p); });
  // "While you were away" digest: events since the client's last visit.
  const events = since
    ? db.prepare(`SELECT e.*, p.name AS pet_name FROM events e JOIN pets p ON p.id = e.pet_id
        WHERE p.user_id = ? AND e.at > ? ORDER BY e.at DESC LIMIT 20`).all(req.user.id, since)
    : [];
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: publicUser(user), pets: out, events, missions: missionList(req.user.id) });
});

app.post('/api/pets/hatch', (req, res) => {
  const species = String(req.body?.species || '');
  const sp = SPECIES[species];
  const name = String(req.body?.name || '').trim().slice(0, 18);
  if (!sp) return res.status(400).json({ error: 'Choose an animal to adopt' });
  if (!name) return res.status(400).json({ error: 'Your pet needs a name' });
  const role = ROLES[req.body?.role] ? req.body.role : sp.role;
  const pets = db.prepare('SELECT slot FROM pets WHERE user_id = ?').all(req.user.id);
  if (pets.length >= MAX_PETS) return res.status(409).json({ error: 'Your Sky Ark is full' });
  const cost = pets.length === 0 ? 0 : HATCH_COST;
  const user = db.prepare('SELECT coins FROM users WHERE id = ?').get(req.user.id);
  if (user.coins < cost) return res.status(402).json({ error: `Adopting needs ${cost} coins. Complete missions and care for your pets to earn more.` });
  const used = new Set(pets.map((p) => p.slot));
  let slot = Number.isInteger(req.body?.slot) && !used.has(req.body.slot) && req.body.slot < MAX_PETS ? req.body.slot : 0;
  while (used.has(slot)) slot++;
  const color = isHex(req.body?.color) ? req.body.color : sp.color;
  const eye = isHex(req.body?.eye) ? req.body.eye : sp.eye;
  const now = Date.now();
  const info = db.prepare(`INSERT INTO pets (user_id, slot, name, species, color, eye, role, role_notes, last_tick, last_interaction, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(req.user.id, slot, name, species, color, eye, role, String(req.body?.roleNotes || '').slice(0, 500), now, now, now);
  db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').run(cost, req.user.id);
  logEvent(Number(info.lastInsertRowid), 'hatch', `${name} the ${sp.name} hatched and moved into its den!`);
  const p = loadPet(req.user.id, info.lastInsertRowid);
  res.json({ pet: serializePet(p), cost });
});

app.patch('/api/pets/:id', (req, res) => {
  const p = loadPet(req.user.id, Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  if (typeof req.body.name === 'string' && req.body.name.trim()) p.name = req.body.name.trim().slice(0, 18);
  if (isHex(req.body.color)) p.color = req.body.color;
  if (isHex(req.body.eye)) p.eye = req.body.eye;
  if (ROLES[req.body.role]) p.role = req.body.role;
  if (typeof req.body.roleNotes === 'string') p.role_notes = req.body.roleNotes.slice(0, 500);
  savePet(p);
  res.json({ pet: serializePet(p) });
});

app.delete('/api/pets/:id', (req, res) => {
  const info = db.prepare('DELETE FROM pets WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: info.changes > 0 });
});

app.post('/api/pets/:id/action', (req, res) => {
  const r = act(req.user.id, Number(req.params.id), String(req.body?.action || ''));
  if (r.error) return res.status(r.status).json({ error: r.error });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ ...r, user: publicUser(user) });
});

app.get('/api/pets/:id/events', (req, res) => {
  const p = loadPet(req.user.id, Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  res.json({ events: db.prepare('SELECT kind, message, at FROM events WHERE pet_id = ? ORDER BY at DESC LIMIT 15').all(p.id) });
});

app.get('/api/pets/:id/chat', (req, res) => {
  const p = loadPet(req.user.id, Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  const rows = db.prepare('SELECT role, content, at FROM chats WHERE pet_id = ? ORDER BY id DESC LIMIT 40').all(p.id).reverse();
  res.json({ messages: rows });
});

const chatBusy = new Set();
app.post('/api/pets/:id/chat', async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Say something!' });
  const p = loadPet(req.user.id, Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  if (chatBusy.has(p.id)) return res.status(429).json({ error: `${p.name} is still thinking...` });
  chatBusy.add(p.id);
  try {
    const history = db.prepare('SELECT role, content FROM chats WHERE pet_id = ? ORDER BY id DESC LIMIT 16').all(p.id).reverse();
    const pet = serializePet(p);
    const { reply, offline } = await petReply(pet, req.user.username, history, text);
    const now = Date.now();
    db.prepare('INSERT INTO chats (pet_id, role, content, at) VALUES (?, ?, ?, ?)').run(p.id, 'user', text, now);
    db.prepare('INSERT INTO chats (pet_id, role, content, at) VALUES (?, ?, ?, ?)').run(p.id, 'assistant', reply, now + 1);
    // Talking to a pet counts as company.
    p.mood = Math.min(100, p.mood + 2); p.last_interaction = now; p.xp += 3; savePet(p);
    bumpMission(req.user.id, 'chat');
    res.json({ reply, offline: !!offline, pet: serializePet(p) });
  } finally {
    chatBusy.delete(p.id);
  }
});

app.get('/api/missions', (req, res) => res.json({ missions: missionList(req.user.id) }));
app.post('/api/missions/:key/claim', (req, res) => {
  const r = claimMission(req.user.id, req.params.key);
  if (r.error) return res.status(r.status).json({ error: r.error });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ ...r, user: publicUser(user), missions: missionList(req.user.id) });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- static frontend ----------
app.use('/vendor/three', express.static(path.join(here, '..', 'node_modules', 'three', 'build')));
app.use('/vendor/three-addons', express.static(path.join(here, '..', 'node_modules', 'three', 'examples', 'jsm')));
app.use(express.static(path.join(here, '..', 'public')));

const PORT = Number(process.env.PORT || 3000);
startScheduler();
app.listen(PORT, () => {
  const ai = aiStatus();
  console.log(`TomoGPTchi running at http://localhost:${PORT}  (AI: ${ai.enabled ? ai.model : 'offline replies'}, time scale x${TIME_SCALE})`);
});
