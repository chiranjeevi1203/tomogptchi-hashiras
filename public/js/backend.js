// Browser-side game backend for the free Firebase (Spark) plan.
// The game rules run here and all state lives in Cloud Firestore; firestore.rules make sure each keeper
// can only read and write their own Sky Ark. main.js talks to this through api('/path'), the same calls
// the Express server in server/ answers, so the site can move back to a server (for the AI chat) later.
//
// Firestore layout
//   users/{uid}                           keeper profile, coins, keeper_xp
//   users/{uid}/missions/{YYYY-MM-DD}     { feed: { progress, claimed }, ... }
//   users/{uid}/pets/{petId}              pet state (stats, last_tick, flags ...)
//   users/{uid}/pets/{petId}/care|chats|events
//   board/{petId}                         public leaderboard entry (no private notes or chats)
import { fb, friendlyAuthError } from './firebase.js';

// ---------------- game data (mirrors server/game.js) ----------------
export const SPECIES = {
  buffalo: { name: 'Buffalo', kind: 'sky buffalo', biome: 'savanna', role: 'work', food: 'a fresh bale of golden grass',
    blurb: 'Strong, steady and stubborn about deadlines. Carries your workload so you don\'t have to.', color: '#5d6170', eye: '#7a4a1e' },
  zebra: { name: 'Zebra', kind: 'sky zebra', biome: 'grassland', role: 'planner', food: 'a bunch of crunchy carrots',
    blurb: 'Every stripe is a time-block. Keeps your day organised and on track.', color: '#1d1d24', eye: '#4a2c17' },
  pegasus: { name: 'Pegasus', kind: 'winged pegasus', biome: 'cloud', role: 'study', food: 'a bucket of golden oats',
    blurb: 'Flies through knowledge. Explains, quizzes and keeps your study sessions soaring.', color: '#f4f6fb', eye: '#2f80ed' },
  unicorn: { name: 'Unicorn', kind: 'rainbow unicorn', biome: 'enchanted', role: 'wellness', food: 'a basket of rainbow berries',
    blurb: 'Gentle magic for your wellbeing: breaks, water, sleep and kind words.', color: '#fdeefe', eye: '#8e44ad' },
  phoenix: { name: 'Phoenix', kind: 'fire phoenix', biome: 'volcanic', role: 'coach', food: 'a handful of spicy ember-seeds',
    blurb: 'Rises from every setback. Your habit and goals coach that never gives up on you.', color: '#e63946', eye: '#f4b400' },
};
const speciesOf = (k) => SPECIES[k] || SPECIES.buffalo;
const ROLES = { companion: 'Best Buddy', coach: 'Goals Coach', planner: 'Daily Planner', work: 'Work Buddy', study: 'Study Coach', wellness: 'Wellness Pal', custom: 'Custom' };
const STAGES = [
  { key: 'sprout', label: 'Sprout', xp: 0 }, { key: 'junior', label: 'Junior', xp: 120 },
  { key: 'adult', label: 'Adult', xp: 360 }, { key: 'legend', label: 'Legend', xp: 800 },
];
const MISSIONS = [
  { key: 'feed', text: 'Feed your pets 3 times', goal: 3, reward: 15 },
  { key: 'play', text: 'Play with pets 3 times', goal: 3, reward: 15 },
  { key: 'clean', text: 'Give 2 pond baths', goal: 2, reward: 10 },
  { key: 'chat', text: 'Send 5 chat messages', goal: 5, reward: 20 },
  { key: 'charge', text: 'Charge a pet 2 times', goal: 2, reward: 10 },
];
const MAX_PETS = 8, HATCH_COST = 40, COOLDOWN_MS = 8000;
const HOUR = 3600_000;
const clamp = (v) => Math.max(0, Math.min(100, v));
const isHex = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
const today = () => new Date().toISOString().slice(0, 10);

function fail(status, message) { const e = new Error(message); e.status = status; throw e; }
const stageFor = (xp) => STAGES.reduce((s, st) => (xp >= st.xp ? st : s), STAGES[0]);
const happiness = (p) => Math.round(p.mood * 0.4 + p.belly * 0.2 + p.energy * 0.2 + p.shine * 0.2);
function expression(p) {
  if (p.asleep) return 'sleep';
  if (p.belly < 25) return 'hungry';
  if (p.energy < 18) return 'tired';
  if (p.mood < 30) return 'sad';
  if (p.shine < 20) return 'dirty';
  if (p.mood > 80) return 'love';
  return 'happy';
}

// Catch a pet's stats up from last_tick to now, so pets get hungry, tired and lonely in real time,
// including all the time the keeper was logged out. Threshold crossings become diary events.
function advance(pet, now = Date.now()) {
  const dtH = Math.max(0, (now - pet.last_tick) / HOUR);
  if (dtH <= 0) return pet;
  const flags = JSON.parse(pet.flags || '{}');
  const before = { belly: pet.belly, energy: pet.energy, mood: pet.mood, shine: pet.shine };
  const lonelyH = (now - pet.last_interaction) / HOUR;
  let remaining = dtH;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.25);
    remaining -= step;
    if (pet.asleep) {
      pet.energy = clamp(pet.energy + 14 * step); pet.belly = clamp(pet.belly - 3 * step);
      if (pet.energy >= 100) pet.asleep = 0;
    } else {
      pet.energy = clamp(pet.energy - 4 * step); pet.belly = clamp(pet.belly - 6 * step);
    }
    pet.shine = clamp(pet.shine - 2.5 * step);
    let moodDrop = 2.5;
    if (pet.belly < 30) moodDrop += 4;
    if (pet.energy < 20) moodDrop += 3;
    if (pet.shine < 25) moodDrop += 2;
    if (lonelyH > 6) moodDrop += 3;
    pet.mood = clamp(pet.mood - moodDrop * step);
  }
  const ev = (kind, message) => (pet._events ||= []).push({ kind, message, at: now });
  for (const [stat, thr, kind, msg] of [
    ['belly', 30, 'hungry', `${pet.name}'s tummy started rumbling.`],
    ['energy', 20, 'tired', `${pet.name}'s battery dropped into the red.`],
    ['mood', 30, 'sad', `${pet.name} felt gloomy and sat by the fence.`],
    ['shine', 25, 'dirty', `${pet.name} got covered in cloud dust.`],
  ]) if (before[stat] >= thr && pet[stat] < thr) ev(kind, msg);
  if (lonelyH > 6 && !flags.lonelyLogged) { ev('lonely', `${pet.name} waited at the gate for you.`); flags.lonelyLogged = true; }
  pet.flags = JSON.stringify(flags);
  pet.last_tick = now;
  return pet;
}

const ACTIONS = {
  feed: (p) => {
    if (p.asleep) return 'zzz';
    if (p.belly > 95) { p.mood = clamp(p.mood - 4); return `${p.name} is stuffed and pushes the food away.`; }
    p.belly = clamp(p.belly + 28); p.mood = clamp(p.mood + 6); p.shine = clamp(p.shine - 4);
    return `${p.name} munches ${speciesOf(p.species).food}!`;
  },
  charge: (p) => {
    if (p.energy > 95) return `${p.name}'s battery is already full.`;
    p.energy = clamp(p.energy + 32); p.mood = clamp(p.mood + 3);
    return `${p.name} recharges its AI-core collar at the sun pylon. Bzzzt!`;
  },
  play: (p) => {
    if (p.asleep) return 'zzz';
    if (p.energy < 12) return `${p.name} is too tired to play. Charge it first!`;
    p.mood = clamp(p.mood + 24); p.energy = clamp(p.energy - 12); p.belly = clamp(p.belly - 8); p.shine = clamp(p.shine - 6);
    return `${p.name} zooms around the den chasing the ball!`;
  },
  clean: (p) => { p.shine = clamp(p.shine + 35); p.mood = clamp(p.mood + 4); return `${p.name} splashes in the pond and comes out sparkling.`; },
  nap: (p) => { p.asleep = p.asleep ? 0 : 1; return p.asleep ? `${p.name} curls up for a power nap.` : `${p.name} wakes up and gives a big stretch.`; },
  pat: (p) => {
    if (p.asleep) { p.asleep = 0; return `${p.name} wakes up to your voice!`; }
    p.mood = clamp(p.mood + 8); return `${p.name} nuzzles your hand happily.`;
  },
};

// Simple built-in replies until the AI brain is connected.
function offlineReply(pet, text) {
  const t = text.toLowerCase(), name = pet.name;
  if (pet.asleep) return `*zzz...* ${name} mumbles something about clouds and rolls over. (Wake me with a pat!)`;
  if (pet.stats.belly < 30) return `*tummy rumbles* ${name} can't think on an empty stomach. Feed me first? 🍎`;
  if (pet.stats.energy < 20) return `*yawn*... ${name}'s collar is low on power... charge me before big talks.`;
  if (/sad|tired|stress|anxious|down/.test(t)) return "Come sit by my fence. Deep breath in, out. You're doing better than you think. 💙";
  if (/plan|today|todo|schedule|routine/.test(t)) return 'Let\'s plan: 1) pick your top task, 2) do 25 focused minutes, 3) take a short break with me. What\'s task #1?';
  if (/work|meeting|email|deadline|task/.test(t)) return 'Work mode on! Tell me the deadline and the next tiny step, and I\'ll keep you honest. 💼';
  if (/study|exam|quiz|learn|explain/.test(t)) return 'Study time! Try 25 minutes on one topic, then tell me the 3 things you learned and I\'ll cheer you on. 📚';
  if (/goal|habit|streak/.test(t)) return 'Small steps win! Pick one tiny habit for today and check in with me tonight. 🔥';
  if (/hi|hello|hey/.test(t)) return `Hi keeper! ${name} is feeling ${pet.personality.vibe} today.`;
  return `${name} tilts its head thoughtfully. (My AI brain is coming soon. For now I can cheer you on, help you plan, and keep you company!)`;
}

// ---------------- Firestore access ----------------
let ctx;
async function c() {
  ctx ??= await fb();
  await ctx.authReady;
  return ctx;
}
async function me() {
  const C = await c();
  const u = C.auth.currentUser;
  if (!u) fail(401, 'Please log in');
  return { C, F: C.F, db: C.db, uid: u.uid, authUser: u };
}
const userRef = (F, db, uid) => F.doc(db, 'users', uid);
const petsCol = (F, db, uid) => F.collection(db, 'users', uid, 'pets');
const petRef = (F, db, uid, id) => F.doc(db, 'users', uid, 'pets', id);
const sub = (F, db, uid, id, name) => F.collection(db, 'users', uid, 'pets', id, name);
const missionRef = (F, db, uid) => F.doc(db, 'users', uid, 'missions', today());

function publicUser(uid, u) {
  return { id: uid, username: u.username, displayName: u.display_name || u.username.split('_')[0],
    photoUrl: u.photo_url || null, google: !u.anon, coins: u.coins, keeperXp: u.keeper_xp };
}

// Creates the keeper profile on first sign-in; refreshes name and photo from Google afterwards.
async function ensureUser(demoName) {
  const { F, db, uid, authUser } = await me();
  const ref = userRef(F, db, uid);
  const snap = await F.getDoc(ref);
  const name = String(authUser.displayName || demoName || 'Keeper').slice(0, 40);
  const profile = { display_name: name, photo_url: authUser.photoURL || null, anon: authUser.isAnonymous };
  if (!snap.exists()) {
    const base = name.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'Keeper';
    const user = { username: `${base}_${1000 + Math.floor(Math.random() * 9000)}`, coins: 60, keeper_xp: 0, created_at: Date.now(), ...profile };
    await F.setDoc(ref, user);
    return user;
  }
  const user = snap.data();
  if (!authUser.isAnonymous && (user.display_name !== name || user.photo_url !== profile.photo_url)) {
    await F.updateDoc(ref, { display_name: name, photo_url: profile.photo_url });
    Object.assign(user, profile);
  }
  return user;
}
async function getUser() {
  const { F, db, uid } = await me();
  const snap = await F.getDoc(userRef(F, db, uid));
  return snap.exists() ? snap.data() : ensureUser();
}

const PET_FIELDS = ['slot', 'name', 'species', 'color', 'eye', 'role', 'role_notes', 'belly', 'energy', 'mood', 'shine', 'xp', 'asleep',
  'last_tick', 'last_interaction', 'flags', 'created_at'];
function boardEntry(uid, keeper, p) {
  return { uid, keeper, name: p.name, species: p.species, color: p.color, eye: p.eye, xp: p.xp, belly: p.belly, energy: p.energy,
    mood: p.mood, shine: p.shine, asleep: p.asleep, last_tick: p.last_tick, last_interaction: p.last_interaction, updated_at: Date.now() };
}
// Queues a pet's state, its new diary events and its public leaderboard entry on a write batch.
function queueSave(batch, F, db, uid, user, p) {
  const data = {};
  for (const k of PET_FIELDS) data[k] = p[k];
  batch.set(petRef(F, db, uid, p.id), data);
  for (const e of p._events || []) batch.set(F.doc(sub(F, db, uid, p.id, 'events')), e);
  p._events = [];
  batch.set(F.doc(db, 'board', p.id), boardEntry(uid, (user.display_name || user.username).split(' ')[0].slice(0, 20), p));
}
async function savePet(p, user) {
  const { F, db, uid } = await me();
  const batch = F.writeBatch(db);
  queueSave(batch, F, db, uid, user || await getUser(), p);
  await batch.commit();
}
async function loadPet(id) {
  const { F, db, uid } = await me();
  const snap = await F.getDoc(petRef(F, db, uid, String(id)));
  if (!snap.exists()) return null;
  const p = { id: snap.id, ...snap.data() };
  advance(p);
  return p;
}
async function listPets() {
  const { F, db, uid } = await me();
  const snap = await F.getDocs(petsCol(F, db, uid));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.slot - b.slot);
}
async function docsSince(id, name, since) {
  const { F, db, uid } = await me();
  const snap = await F.getDocs(F.query(sub(F, db, uid, id, name), F.where('at', '>', since)));
  return snap.docs.map((d) => d.data());
}

async function personality(p) {
  const since = Date.now() - 48 * HOUR;
  const [care, chatRows] = await Promise.all([docsSince(p.id, 'care', since), docsSince(p.id, 'chats', since)]);
  const c = {};
  for (const r of care) c[r.action] = (c[r.action] || 0) + 1;
  const total = care.length, chats = chatRows.filter((m) => m.role === 'user').length;
  const lonelyH = (Date.now() - p.last_interaction) / HOUR;
  const traits = [];
  if ((c.play || 0) >= 3 && p.mood > 60) traits.push('Bouncy');
  if ((c.feed || 0) >= 4) traits.push('Foodie');
  if (chats >= 6) traits.push('Chatty');
  if ((c.clean || 0) >= 2 && p.shine > 70) traits.push('Polished');
  if (p.mood > 75 && total >= 5) traits.push('Sunny');
  if (lonelyH > 6 || total === 0) traits.push('Clingy');
  if (p.mood < 35) traits.push('Grumpy');
  if (p.energy < 25) traits.push('Sleepy');
  if (p.belly < 25) traits.push('Hangry');
  if (!traits.length) traits.push('Curious');
  const vibe = p.mood > 70 ? 'thriving' : p.mood > 45 ? 'okay' : p.mood > 25 ? 'down' : 'miserable';
  return { traits: traits.slice(0, 4), careScore: Math.min(100, total * 8 + chats * 3), vibe, recent: c, chats, lonelyHours: Math.round(lonelyH * 10) / 10 };
}

async function serializePet(p) {
  const st = stageFor(p.xp), next = STAGES[STAGES.findIndex((s) => s.key === st.key) + 1];
  const sp = speciesOf(p.species);
  return {
    id: p.id, slot: p.slot, name: p.name, species: SPECIES[p.species] ? p.species : 'buffalo', speciesName: sp.name,
    kind: sp.kind, biome: sp.biome, color: p.color, eye: p.eye || sp.eye,
    role: p.role, roleLabel: ROLES[p.role], roleNotes: p.role_notes,
    stats: { belly: Math.round(p.belly), energy: Math.round(p.energy), mood: Math.round(p.mood), shine: Math.round(p.shine) },
    happiness: happiness(p), asleep: !!p.asleep, xp: p.xp,
    stage: st.key, stageLabel: st.label, nextStageXp: next ? next.xp : null, stageXp: st.xp,
    expression: expression(p), personality: await personality(p),
    createdAt: p.created_at, lastInteraction: p.last_interaction,
  };
}

async function bumpMission(key) {
  if (!MISSIONS.find((m) => m.key === key)) return;
  const { F, db, uid } = await me();
  await F.setDoc(missionRef(F, db, uid), { [key]: { progress: F.increment(1) } }, { merge: true });
}
async function missionList() {
  const { F, db, uid } = await me();
  const byKey = (await F.getDoc(missionRef(F, db, uid))).data() || {};
  return MISSIONS.map((m) => ({ ...m, progress: Math.min(m.goal, byKey[m.key]?.progress || 0), claimed: !!byKey[m.key]?.claimed }));
}
const addToUser = async (coins, xp) => { const { F, db, uid } = await me(); await F.updateDoc(userRef(F, db, uid), { coins: F.increment(coins), keeper_xp: F.increment(xp) }); };

// ---------------- route handlers (same paths and replies as the Express API) ----------------
const routes = {
  'GET /meta': async () => ({ species: SPECIES, roles: ROLES, stages: STAGES, hatchCost: HATCH_COST, maxPets: MAX_PETS,
    ai: { enabled: false, model: null }, timeScale: 1 }),

  'POST /auth/google': async () => ({ user: publicUser((await me()).uid, await ensureUser()) }),
  'POST /auth/guest': async (_m, body) => {
    const { signInDemo } = await import('./firebase.js');
    await signInDemo();
    return { user: publicUser((await me()).uid, await ensureUser(String(body?.name || '').trim() || 'Keeper')) };
  },
  'POST /auth/logout': async () => ({ ok: true }),

  'GET /me': async (_m, _b, q) => {
    const { F, db, uid } = await me();
    const user = await getUser();
    const pets = await listPets();
    pets.forEach((p) => advance(p));
    const since = Number(q.get('since') || 0);
    if (pets.length) { const batch = F.writeBatch(db); pets.forEach((p) => queueSave(batch, F, db, uid, user, p)); await batch.commit(); }
    const events = !since ? [] : (await Promise.all(pets.map(async (p) => {
      const snap = await F.getDocs(F.query(sub(F, db, uid, p.id, 'events'), F.where('at', '>', since), F.orderBy('at', 'desc'), F.limit(20)));
      return snap.docs.map((d) => ({ ...d.data(), pet_id: p.id, pet_name: p.name }));
    }))).flat().sort((a, b) => b.at - a.at).slice(0, 20);
    return { user: publicUser(uid, user), pets: await Promise.all(pets.map(serializePet)), events, missions: await missionList() };
  },

  'POST /pets/hatch': async (_m, body) => {
    const { F, db, uid } = await me();
    const species = String(body?.species || ''), sp = SPECIES[species];
    const name = String(body?.name || '').trim().slice(0, 18);
    if (!sp) fail(400, 'Choose an animal to adopt');
    if (!name) fail(400, 'Your pet needs a name');
    const pets = await listPets();
    if (pets.length >= MAX_PETS) fail(409, 'Your Sky Ark is full');
    const cost = pets.length === 0 ? 0 : HATCH_COST;
    const user = await getUser();
    if (user.coins < cost) fail(402, `Adopting needs ${cost} coins. Complete missions and care for your pets to earn more.`);
    const used = new Set(pets.map((p) => p.slot));
    let slot = Number.isInteger(body?.slot) && !used.has(body.slot) && body.slot < MAX_PETS ? body.slot : 0;
    while (used.has(slot)) slot++;
    const now = Date.now();
    const ref = F.doc(petsCol(F, db, uid));
    const p = { id: ref.id, slot, name, species, color: isHex(body?.color) ? body.color : sp.color, eye: isHex(body?.eye) ? body.eye : sp.eye,
      role: ROLES[body?.role] ? body.role : sp.role, role_notes: String(body?.roleNotes || '').slice(0, 500),
      belly: 80, energy: 80, mood: 80, shine: 80, xp: 0, asleep: 0, last_tick: now, last_interaction: now, flags: '{}', created_at: now,
      _events: [{ kind: 'hatch', message: `${name} the ${sp.name} hatched and moved into its den!`, at: now }] };
    const batch = F.writeBatch(db);
    queueSave(batch, F, db, uid, user, p);
    if (cost) batch.update(userRef(F, db, uid), { coins: F.increment(-cost) });
    await batch.commit();
    return { pet: await serializePet(p), cost };
  },

  'PATCH /pets/:id': async (id, body) => {
    const p = await loadPet(id);
    if (!p) fail(404, 'Pet not found');
    if (typeof body.name === 'string' && body.name.trim()) p.name = body.name.trim().slice(0, 18);
    if (isHex(body.color)) p.color = body.color;
    if (isHex(body.eye)) p.eye = body.eye;
    if (ROLES[body.role]) p.role = body.role;
    if (typeof body.roleNotes === 'string') p.role_notes = body.roleNotes.slice(0, 500);
    await savePet(p);
    return { pet: await serializePet(p) };
  },

  'DELETE /pets/:id': async (id) => {
    const { F, db, uid } = await me();
    for (const name of ['care', 'chats', 'events']) {
      const snap = await F.getDocs(sub(F, db, uid, id, name));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = F.writeBatch(db);
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    const batch = F.writeBatch(db);
    batch.delete(petRef(F, db, uid, id));
    batch.delete(F.doc(db, 'board', id));
    await batch.commit();
    return { ok: true };
  },

  'POST /pets/:id/action': async (id, body) => {
    const action = String(body?.action || ''), fn = ACTIONS[action];
    if (!fn) fail(400, 'Unknown action');
    const p = await loadPet(id);
    if (!p) fail(404, 'Pet not found');
    const flags = JSON.parse(p.flags || '{}');
    if (flags.lastAct?.[action] && action !== 'nap' && Date.now() - flags.lastAct[action] < COOLDOWN_MS) fail(429, `${p.name} needs a moment before you ${action} again.`);
    const prevStage = stageFor(p.xp).key;
    let message = fn(p);
    if (message === 'zzz') fail(409, `${p.name} is asleep. Wake it with a pat or the Nap button.`);
    const now = Date.now();
    p.xp += action === 'nap' ? 2 : 12;
    p.last_interaction = now;
    flags.lonelyLogged = false; flags.lastAct = { ...flags.lastAct, [action]: now }; p.flags = JSON.stringify(flags);
    const st = stageFor(p.xp);
    let evolved = null;
    if (st.key !== prevStage) {
      evolved = st.label;
      (p._events ||= []).push({ kind: 'evolve', message: `${p.name} evolved into a ${st.label}!`, at: now });
      message += ` ✨ ${p.name} evolved into a ${st.label}!`;
    }
    const { F, db, uid } = await me();
    await Promise.all([savePet(p), F.addDoc(sub(F, db, uid, p.id, 'care'), { action, at: now }), addToUser(3, 5), bumpMission(action)]);
    return { pet: await serializePet(p), message, evolved, user: publicUser(uid, await getUser()) };
  },

  'GET /pets/:id/events': async (id) => {
    const { F, db, uid } = await me();
    const snap = await F.getDocs(F.query(sub(F, db, uid, id, 'events'), F.orderBy('at', 'desc'), F.limit(15)));
    return { events: snap.docs.map((d) => d.data()) };
  },

  'GET /pets/:id/chat': async (id) => {
    const { F, db, uid } = await me();
    const snap = await F.getDocs(F.query(sub(F, db, uid, id, 'chats'), F.orderBy('at', 'desc'), F.limit(40)));
    return { messages: snap.docs.map((d) => d.data()).reverse() };
  },

  'POST /pets/:id/chat': async (id, body) => {
    const text = String(body?.text || '').trim().slice(0, 1000);
    if (!text) fail(400, 'Say something!');
    const p = await loadPet(id);
    if (!p) fail(404, 'Pet not found');
    const reply = offlineReply(await serializePet(p), text);
    const now = Date.now();
    const { F, db, uid } = await me();
    const batch = F.writeBatch(db);
    batch.set(F.doc(sub(F, db, uid, p.id, 'chats')), { role: 'user', content: text, at: now });
    batch.set(F.doc(sub(F, db, uid, p.id, 'chats')), { role: 'assistant', content: reply, at: now + 1 });
    await batch.commit();
    p.mood = Math.min(100, p.mood + 2); p.last_interaction = now; p.xp += 3;
    await Promise.all([savePet(p), bumpMission('chat')]);
    return { reply, offline: true, pet: await serializePet(p) };
  },

  'GET /missions': async () => ({ missions: await missionList() }),
  'POST /missions/:id/claim': async (key) => {
    const m = MISSIONS.find((x) => x.key === key);
    if (!m) fail(404, 'No such mission');
    const { F, db, uid } = await me();
    const ref = missionRef(F, db, uid);
    const r = await F.runTransaction(db, async (tx) => {
      const cur = (await tx.get(ref)).data()?.[key] || {};
      if (cur.claimed) return { error: 'Already claimed' };
      if ((cur.progress || 0) < m.goal) return { error: 'Not finished yet' };
      tx.set(ref, { [key]: { claimed: true } }, { merge: true });
      tx.update(userRef(F, db, uid), { coins: F.increment(m.reward), keeper_xp: F.increment(20) });
      return { ok: true, reward: m.reward };
    });
    if (r.error) fail(409, r.error);
    return { ...r, user: publicUser(uid, await getUser()), missions: await missionList() };
  },

  // Public: happiest pets across all keepers, caught up to now.
  'GET /leaderboard': async () => {
    const { F, db } = await fb();
    const snap = await F.getDocs(F.query(F.collection(db, 'board'), F.orderBy('updated_at', 'desc'), F.limit(300)));
    const now = Date.now();
    const list = snap.docs.map((d) => {
      const p = advance({ ...d.data() }, now);
      const sp = speciesOf(p.species);
      return { name: p.name, species: sp.name, speciesKey: SPECIES[p.species] ? p.species : 'buffalo', color: p.color, eye: p.eye || sp.eye,
        keeper: p.keeper || 'keeper', happiness: happiness(p), stage: stageFor(p.xp).label, xp: p.xp };
    }).sort((a, b) => b.happiness - a.happiness || b.xp - a.xp).slice(0, 25);
    return { leaderboard: list };
  },
};

export async function handle(path, method = 'GET', body = {}) {
  const [p, qs] = path.split('?');
  const q = new URLSearchParams(qs || '');
  const parts = p.split('/').filter(Boolean);
  let key = `${method} /${parts.join('/')}`, id;
  if (!routes[key] && parts[0] === 'pets' && parts[1]) { id = decodeURIComponent(parts[1]); key = `${method} /pets/:id${parts[2] ? `/${parts[2]}` : ''}`; }
  if (!routes[key] && parts[0] === 'missions' && parts[2]) { id = parts[1]; key = `${method} /missions/:id/${parts[2]}`; }
  const fn = routes[key];
  if (!fn) fail(404, 'Not found');
  try {
    return await fn(id, body || {}, q);
  } catch (err) {
    if (err.status) throw err;
    console.error('[backend]', key, err);
    if (String(err.code || '').startsWith('auth/')) fail(401, friendlyAuthError(err));
    if (err.code === 'permission-denied') fail(403, 'Not allowed. Please sign in again.');
    if (err.code === 'unavailable') fail(503, 'You seem to be offline. Check your connection.');
    fail(500, 'The Sky Ark hit turbulence. Please try again.');
  }
}
