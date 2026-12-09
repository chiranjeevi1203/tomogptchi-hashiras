// TomoGPTchi API server.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.js';
import { credentialSource } from './firebase.js';
import { signup, login, logout, guest, google, requireUser, publicUser } from './auth.js';
import {
  SPECIES, ROLES, STAGES, act, loadPet, serializePet, missionList, claimMission,
  startScheduler, advance, savePet, happiness, stageFor, bumpMission, TIME_SCALE,
} from './game.js';
import { petReply, aiStatus } from './ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '32kb' }));

const MAX_PETS = 8;
const HATCH_COST = 40;
const isHex = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
const petId = (req) => Number(req.params.id);

// ---------- public ----------
app.get('/api/meta', (_req, res) => {
  res.json({ species: SPECIES, roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v.label])),
    stages: STAGES, hatchCost: HATCH_COST, maxPets: MAX_PETS, ai: aiStatus(), timeScale: TIME_SCALE });
});

// The leaderboard reads every pet, so it is cached for 30 seconds.
let board = { at: 0, list: [] };
app.get('/api/leaderboard', async (_req, res) => {
  if (Date.now() - board.at > 30_000) {
    const pets = await store.allPets();
    const owners = new Map();
    await Promise.all([...new Set(pets.map((p) => p.user_id))].map(async (id) => owners.set(id, await store.getUser(id))));
    const now = Date.now();
    const list = pets.map((p) => { advance(p, now); return p; })
      .map((p) => ({ name: p.name, species: (SPECIES[p.species] || SPECIES.buffalo).name, speciesKey: SPECIES[p.species] ? p.species : 'buffalo', color: p.color,
        eye: p.eye || (SPECIES[p.species] || SPECIES.buffalo).eye,
        keeper: owners.get(p.user_id)?.username || 'keeper', happiness: happiness(p), stage: stageFor(p.xp).label, xp: p.xp }))
      .sort((a, b) => b.happiness - a.happiness || b.xp - a.xp)
      .slice(0, 25);
    board = { at: Date.now(), list };
  }
  res.json({ leaderboard: board.list });
});

app.post('/api/auth/signup', signup);
app.post('/api/auth/login', login);
app.post('/api/auth/logout', logout);
app.post('/api/auth/guest', guest); // demo keeper for visitors without Google
app.post('/api/auth/google', google);

// ---------- authed ----------
app.use('/api', requireUser);

app.get('/api/me', async (req, res) => {
  const pets = await store.listPets(req.user.id);
  const since = Number(req.query.since || 0);
  pets.forEach((p) => advance(p));
  await store.savePets(pets);
  const [out, events, missions] = await Promise.all([
    Promise.all(pets.map(serializePet)),
    since ? store.eventsSince(pets, since) : [],   // "while you were away" digest
    missionList(req.user.id),
  ]);
  res.json({ user: publicUser(req.user), pets: out, events, missions });
});

app.post('/api/pets/hatch', async (req, res) => {
  const species = String(req.body?.species || '');
  const sp = SPECIES[species];
  const name = String(req.body?.name || '').trim().slice(0, 18);
  if (!sp) return res.status(400).json({ error: 'Choose an animal to adopt' });
  if (!name) return res.status(400).json({ error: 'Your pet needs a name' });
  const role = ROLES[req.body?.role] ? req.body.role : sp.role;
  const pets = await store.listPets(req.user.id);
  if (pets.length >= MAX_PETS) return res.status(409).json({ error: 'Your Sky Ark is full' });
  const cost = pets.length === 0 ? 0 : HATCH_COST;
  if (req.user.coins < cost) return res.status(402).json({ error: `Adopting needs ${cost} coins. Complete missions and care for your pets to earn more.` });
  const used = new Set(pets.map((p) => p.slot));
  let slot = Number.isInteger(req.body?.slot) && !used.has(req.body.slot) && req.body.slot < MAX_PETS ? req.body.slot : 0;
  while (used.has(slot)) slot++;
  const now = Date.now();
  const pet = await store.createPet({
    user_id: req.user.id, slot, name, species,
    color: isHex(req.body?.color) ? req.body.color : sp.color, eye: isHex(req.body?.eye) ? req.body.eye : sp.eye,
    role, role_notes: String(req.body?.roleNotes || '').slice(0, 500),
    belly: 80, energy: 80, mood: 80, shine: 80, xp: 0, asleep: 0,
    last_tick: now, last_interaction: now, flags: '{}', created_at: now,
  }, { costCoins: cost, event: { kind: 'hatch', message: `${name} the ${sp.name} hatched and moved into its den!`, at: now } });
  res.json({ pet: await serializePet(pet), cost });
});

app.patch('/api/pets/:id', async (req, res) => {
  const p = await loadPet(req.user.id, petId(req));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  if (typeof req.body.name === 'string' && req.body.name.trim()) p.name = req.body.name.trim().slice(0, 18);
  if (isHex(req.body.color)) p.color = req.body.color;
  if (isHex(req.body.eye)) p.eye = req.body.eye;
  if (ROLES[req.body.role]) p.role = req.body.role;
  if (typeof req.body.roleNotes === 'string') p.role_notes = req.body.roleNotes.slice(0, 500);
  await savePet(p);
  res.json({ pet: await serializePet(p) });
});

app.delete('/api/pets/:id', async (req, res) => {
  const p = await store.getPet(petId(req));
  if (!p || p.user_id !== req.user.id) return res.json({ ok: false });
  await store.deletePet(p.id);
  res.json({ ok: true });
});

app.post('/api/pets/:id/action', async (req, res) => {
  const r = await act(req.user.id, petId(req), String(req.body?.action || ''));
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json({ ...r, user: publicUser(await store.getUser(req.user.id)) });
});

app.get('/api/pets/:id/events', async (req, res) => {
  const p = await loadPet(req.user.id, petId(req));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  res.json({ events: await store.petEvents(p.id, 15) });
});

app.get('/api/pets/:id/chat', async (req, res) => {
  const p = await loadPet(req.user.id, petId(req));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  const rows = await store.chatHistory(p.id, 40);
  res.json({ messages: rows.map(({ role, content, at }) => ({ role, content, at })) });
});

const chatBusy = new Set();
app.post('/api/pets/:id/chat', async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Say something!' });
  const p = await loadPet(req.user.id, petId(req));
  if (!p) return res.status(404).json({ error: 'Pet not found' });
  if (chatBusy.has(p.id)) return res.status(429).json({ error: `${p.name} is still thinking...` });
  chatBusy.add(p.id);
  try {
    const history = (await store.chatHistory(p.id, 16)).map(({ role, content }) => ({ role, content }));
    const pet = await serializePet(p);
    const { reply, offline } = await petReply(pet, req.user.display_name || req.user.username, history, text);
    const now = Date.now();
    await store.addChats(p.id, [{ role: 'user', content: text, at: now }, { role: 'assistant', content: reply, at: now + 1 }]);
    // Talking to a pet counts as company.
    p.mood = Math.min(100, p.mood + 2); p.last_interaction = now; p.xp += 3;
    await Promise.all([savePet(p), bumpMission(req.user.id, 'chat')]);
    res.json({ reply, offline: !!offline, pet: await serializePet(p) });
  } finally {
    chatBusy.delete(p.id);
  }
});

app.get('/api/missions', async (req, res) => res.json({ missions: await missionList(req.user.id) }));
app.post('/api/missions/:key/claim', async (req, res) => {
  const r = await claimMission(req.user.id, req.params.key);
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json({ ...r, user: publicUser(await store.getUser(req.user.id)), missions: await missionList(req.user.id) });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
// Database or other server errors: answer with JSON the page can show.
app.use('/api', (err, _req, res, _next) => {
  console.error('[api]', err?.code || '', err?.message || err);
  res.status(500).json({ error: 'The Sky Ark hit turbulence. Please try again.' });
});

// ---------- static frontend ----------
app.use('/vendor/three', express.static(path.join(here, '..', 'node_modules', 'three', 'build')));
app.use('/vendor/three-addons', express.static(path.join(here, '..', 'node_modules', 'three', 'examples', 'jsm')));
app.use(express.static(path.join(here, '..', 'public')));

const PORT = Number(process.env.PORT || 3000);
startScheduler();
app.listen(PORT, () => {
  const ai = aiStatus();
  console.log(`TomoGPTchi running at http://localhost:${PORT}  (AI: ${ai.enabled ? ai.model : 'offline replies'}, time scale x${TIME_SCALE}, Firestore via ${credentialSource}${process.env.FIRESTORE_PREFIX ? `, prefix ${process.env.FIRESTORE_PREFIX}` : ''})`);
});
