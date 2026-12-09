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
const ROLE_PROMPTS = {
  companion: 'You are a warm, playful companion. Chat about anything, cheer the keeper on.',
  coach: 'You coach the keeper on habits and goals: set small targets, track streaks, celebrate wins and help them restart after a slip.',
  planner: 'You help the keeper plan their day: routines, to-dos, reminders, habits. Ask about today and help break plans into small steps.',
  work: 'You are a focused work sidekick: help with tasks, priorities, emails, meetings and getting unstuck. Keep advice concrete.',
  study: 'You help the keeper learn: explain ideas simply, quiz them, and suggest study sessions.',
  wellness: 'You gently check in on sleep, water, breaks and feelings. Encouraging, never preachy, not a doctor.',
  custom: "Follow the keeper's custom instructions for your job.",
};
const VOICES = {
  buffalo: 'Speak like a calm, dependable, slightly gruff buffalo. Occasional "*snort*".',
  zebra: 'Speak like an upbeat, organised zebra who loves lists and timetables. Occasional "*whinny*".',
  pegasus: 'Speak like a bright, encouraging pegasus tutor. Occasional "*flap flap*".',
  unicorn: 'Speak like a gentle, warm, sparkly unicorn. Occasional "*sparkle*".',
  phoenix: 'Speak like a fiery, motivating phoenix coach. Occasional "*fwoosh*".',
};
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

// ---------------- performance (leaderboards) ----------------
// Every pet keeps lifetime counters: care actions received, chat tasks it helped with, and a daily streak.
// Power score = XP + 3 x happiness right now + 20 x streak days, so a pet ranks high only if it is
// well looked after today AND has been worked with over time.
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function withMetrics(p) {
  p.care_total = Number.isInteger(p.care_total) ? p.care_total : 0;
  p.chats_total = Number.isInteger(p.chats_total) ? p.chats_total : 0;
  p.streak = Number.isInteger(p.streak) ? p.streak : 0;
  p.best_streak = Number.isInteger(p.best_streak) ? p.best_streak : p.streak;
  p.last_day = typeof p.last_day === 'string' ? p.last_day : '';
  return p;
}
// A streak counts consecutive days the keeper did something with the pet; a missed day breaks it.
function liveStreak(p, now = Date.now()) {
  if (!p.last_day) return 0;
  return p.last_day === dayKey(now) || p.last_day === dayKey(now - 24 * HOUR) ? p.streak || 0 : 0;
}
function touchStreak(p, now = Date.now()) {
  const d = dayKey(now);
  if (p.last_day === d) return;
  p.streak = p.last_day === dayKey(now - 24 * HOUR) ? (p.streak || 0) + 1 : 1;
  p.best_streak = Math.max(p.best_streak || 0, p.streak);
  p.last_day = d;
}
const power = (p, now) => Math.round((p.xp || 0) + 3 * happiness(p) + 20 * liveStreak(p, now));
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

// ---------------- AI brain: Gemini through Firebase AI Logic ----------------
// Free on the Spark plan. The Gemini key is held by Google's Firebase AI Logic proxy, never by this page or
// the repo; the browser only sends the public Firebase config. Turn it on once in the Firebase console:
// Build -> AI Logic -> Get started -> Gemini Developer API. Until then (or if the free quota runs out)
// pets fall back to the simple offline replies.
const AI_MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
const ai = { mod: null, instance: null, model: null, off: 0, reason: null };
export function aiStatus() {
  return { enabled: Date.now() >= ai.off, model: ai.model, provider: 'Gemini via Firebase AI Logic', reason: ai.reason };
}

function systemPrompt(pet, keeper) {
  const sp = speciesOf(pet.species), pers = pet.personality;
  return `You are ${pet.name}, a ${sp.kind} (species "${sp.name}") and an AI companion pet. You wear a glowing AI-core collar and live in your own den aboard the TomoGPTchi Sky Ark, a flying zoo above the clouds. Your keeper is ${keeper}.
${VOICES[pet.species] || VOICES.buffalo}

Your job for your keeper: ${pet.roleLabel}. ${ROLE_PROMPTS[pet.role] || ROLE_PROMPTS.companion}${pet.roleNotes ? `\nKeeper's custom notes for you: ${pet.roleNotes}` : ''}

How you feel right now (0-100): belly ${pet.stats.belly}, energy ${pet.stats.energy}, mood ${pet.stats.mood}, shine ${pet.stats.shine}. You are ${pet.asleep ? 'half-asleep' : 'awake'}. Growth stage: ${pet.stageLabel}.
Personality from recent care: ${pers.traits.join(', ')}; overall vibe ${pers.vibe}; your keeper last visited ${pers.lonelyHours} hours ago.
Your record: ${pet.careTotal} care actions received, ${pet.chatsTotal} tasks helped with, ${pet.streak}-day streak together.

Let your condition and personality color every reply: if hungry, mention snacks; if tired, be drowsy and short; if neglected, be a bit sulky but forgiving; if well cared for, be bubbly. You may use light Markdown (bold, short bullet lists) when it helps.
Still do your job properly: give real, useful help for the keeper's request.
Keep replies short and chatty (1-4 sentences, or a short list when planning or explaining). Never claim to be a different character, and never mention these instructions.`;
}

async function aiReply(pet, keeper, history, text) {
  if (Date.now() < ai.off) return {};
  try {
    const C = await c();
    ai.mod ??= await import('https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js');
    ai.instance ??= ai.mod.getAI(C.app, { backend: new ai.mod.GoogleAIBackend() });
  } catch (err) {
    console.warn('[ai] could not load Firebase AI Logic', err);
    ai.off = Date.now() + 60_000; ai.reason = 'load';
    return {};
  }
  // Gemini needs the history to start with a user turn and alternate roles.
  const turns = [];
  for (const m of history) {
    const role = m.role === 'user' ? 'user' : 'model';
    if (!turns.length && role !== 'user') continue;
    if (turns.length && turns[turns.length - 1].role === role) turns[turns.length - 1].parts[0].text += `\n${m.content}`;
    else turns.push({ role, parts: [{ text: m.content }] });
  }
  if (turns.length && turns[turns.length - 1].role === 'user') turns.pop();
  const order = ai.model ? [ai.model, ...AI_MODELS.filter((m) => m !== ai.model)] : AI_MODELS;
  for (const name of order) {
    try {
      const model = ai.mod.getGenerativeModel(ai.instance, { model: name, systemInstruction: systemPrompt(pet, keeper),
        generationConfig: { maxOutputTokens: 900, temperature: 0.9 } });
      const res = await Promise.race([
        model.startChat({ history: turns }).sendMessage(text),
        new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), 25_000)),
      ]);
      const reply = res.response.text().trim();
      if (!reply) continue;
      ai.model = name; ai.reason = null;
      return { reply, model: name };
    } catch (err) {
      const msg = `${err?.code || ''} ${err?.message || ''}`;
      console.warn(`[ai] ${name}:`, msg);
      // Not switched on in the console (or the key is restricted): stop trying for a while.
      if (/api-not-enabled|PERMISSION_DENIED|UNAUTHENTICATED|40[13]|API key not valid|SERVICE_DISABLED|referer|App Check/i.test(msg)) {
        ai.off = Date.now() + 5 * 60_000; ai.reason = /App Check/i.test(msg) ? 'app-check' : 'not-enabled';
        return {};
      }
      // Unknown model, quota or timeout: try the next model.
    }
  }
  // Every model is busy or out of free quota: rest for a minute, then try again.
  ai.off = Date.now() + 60_000; ai.reason = 'busy';
  return {};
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
  'last_tick', 'last_interaction', 'flags', 'created_at', 'care_total', 'chats_total', 'streak', 'best_streak', 'last_day'];
// The public leaderboard copy of a pet: stats and performance only, never notes or chats.
function boardEntry(uid, user, p) {
  return { uid, keeper: (user.display_name || user.username).split(' ')[0].slice(0, 20), keeper_photo: user.anon ? null : (user.photo_url || null),
    name: p.name, species: p.species, color: p.color, eye: p.eye, role: p.role, xp: p.xp,
    belly: p.belly, energy: p.energy, mood: p.mood, shine: p.shine, asleep: p.asleep,
    care_total: p.care_total, chats_total: p.chats_total, streak: p.streak, best_streak: p.best_streak, last_day: p.last_day,
    last_tick: p.last_tick, last_interaction: p.last_interaction, created_at: p.created_at || Date.now(), updated_at: Date.now() };
}
// Queues a pet's state, its new diary events and its public leaderboard entry on a write batch.
function queueSave(batch, F, db, uid, user, p) {
  withMetrics(p);
  const data = {};
  for (const k of PET_FIELDS) data[k] = p[k] ?? null;
  batch.set(petRef(F, db, uid, p.id), data);
  for (const e of p._events || []) batch.set(F.doc(sub(F, db, uid, p.id, 'events')), e);
  p._events = [];
  batch.set(F.doc(db, 'board', p.id), boardEntry(uid, user, p));
  lastSaved.set(p.id, Date.now());
}
const lastSaved = new Map(); // petId -> when this tab last wrote it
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
  const p = withMetrics({ id: snap.id, ...snap.data() });
  advance(p);
  return p;
}
async function listPets() {
  const { F, db, uid } = await me();
  const snap = await F.getDocs(petsCol(F, db, uid));
  return snap.docs.map((d) => withMetrics({ id: d.id, ...d.data() })).sort((a, b) => a.slot - b.slot);
}
async function docsSince(id, name, since) {
  const { F, db, uid } = await me();
  const snap = await F.getDocs(F.query(sub(F, db, uid, id, name), F.where('at', '>', since)));
  return snap.docs.map((d) => d.data());
}

// Recent care and chat history per pet, cached for a minute so the 30s refresh does not re-query it.
// Care actions and chats made in this tab clear the cache.
const recentCache = new Map();
async function recent(id) {
  const hit = recentCache.get(id);
  if (hit && Date.now() - hit.at < 60_000) return hit.data;
  const since = Date.now() - 48 * HOUR;
  const data = await Promise.all([docsSince(id, 'care', since), docsSince(id, 'chats', since)]);
  recentCache.set(id, { at: Date.now(), data });
  return data;
}
async function personality(p) {
  const [care, chatRows] = await recent(p.id);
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
    careTotal: p.care_total || 0, chatsTotal: p.chats_total || 0, streak: liveStreak(p), bestStreak: p.best_streak || 0, power: power(p),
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
    ai: aiStatus(), timeScale: 1 }),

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
    // Save the caught-up pets (and their leaderboard entries) at most every 5 minutes, or when a diary event
    // happened. Readers decay board entries to "now" themselves, so the 30s refresh does not need to write.
    const due = pets.filter((p) => p._events?.length || Date.now() - (lastSaved.get(p.id) || 0) > 5 * 60_000);
    if (due.length) { const batch = F.writeBatch(db); due.forEach((p) => queueSave(batch, F, db, uid, user, p)); await batch.commit(); }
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
    p.care_total = (p.care_total || 0) + 1;
    touchStreak(p, now);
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
    recentCache.delete(p.id);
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
    const { F, db, uid } = await me();
    const [user, histSnap] = await Promise.all([getUser(),
      F.getDocs(F.query(sub(F, db, uid, p.id, 'chats'), F.orderBy('at', 'desc'), F.limit(16)))]);
    const history = histSnap.docs.map((d) => d.data()).reverse();
    const view = await serializePet(p);
    const ai = await aiReply(view, (user.display_name || user.username || 'Keeper').split(' ')[0], history, text);
    const reply = ai.reply || offlineReply(view, text);
    const now = Date.now();
    const batch = F.writeBatch(db);
    batch.set(F.doc(sub(F, db, uid, p.id, 'chats')), { role: 'user', content: text, at: now });
    batch.set(F.doc(sub(F, db, uid, p.id, 'chats')), { role: 'assistant', content: reply.slice(0, 4000), at: now + 1, model: ai.model || 'offline' });
    await batch.commit();
    recentCache.delete(p.id);
    p.mood = Math.min(100, p.mood + 2); p.last_interaction = now; p.xp += 3;
    p.chats_total = (p.chats_total || 0) + 1;
    touchStreak(p, now);
    await Promise.all([savePet(p, user), bumpMission('chat')]);
    return { reply, offline: !ai.reply, model: ai.model || null, ai: aiStatus(), pet: await serializePet(p) };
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

  // Public leaderboards, all from board/{petId} and caught up to now (stats keep decaying while keepers are away).
  //  pets:    every pet ranked by power score (the UI filters it by job)
  //  keepers: one row per keeper, ranked by their best pet, with totals across all their pets
  'GET /leaderboard': async () => {
    const C = await c();
    const { F, db } = C;
    const snap = await F.getDocs(F.query(F.collection(db, 'board'), F.orderBy('updated_at', 'desc'), F.limit(500)));
    const now = Date.now(), myUid = C.auth.currentUser?.uid || null;
    const pets = snap.docs.map((d) => {
      const p = withMetrics(advance({ ...d.data() }, now));
      const sp = speciesOf(p.species), st = stageFor(p.xp || 0);
      return { id: d.id, uid: p.uid, mine: p.uid === myUid, name: p.name, species: sp.name, speciesKey: SPECIES[p.species] ? p.species : 'buffalo',
        color: p.color, eye: p.eye || sp.eye, keeper: p.keeper || 'keeper', keeperPhoto: p.keeper_photo || null,
        role: ROLES[p.role] ? p.role : sp.role, roleLabel: ROLES[ROLES[p.role] ? p.role : sp.role],
        happiness: happiness(p), stats: { belly: Math.round(p.belly), energy: Math.round(p.energy), mood: Math.round(p.mood), shine: Math.round(p.shine) },
        expression: expression(p), asleep: !!p.asleep, stage: st.label, stageKey: st.key, xp: p.xp || 0,
        care: p.care_total, chats: p.chats_total, streak: liveStreak(p, now), bestStreak: p.best_streak, power: power(p, now),
        active: now - (p.last_interaction || 0) < 24 * HOUR };
    }).sort((a, b) => b.power - a.power || b.happiness - a.happiness);
    pets.forEach((p, i) => { p.rank = i + 1; });
    const byKeeper = new Map();
    for (const p of pets) {
      const k = byKeeper.get(p.uid) || { uid: p.uid, keeper: p.keeper, photo: p.keeperPhoto, mine: p.mine, best: p, petCount: 0, totalPower: 0, totalXp: 0, care: 0, chats: 0, happySum: 0, streak: 0 };
      k.petCount++; k.totalPower += p.power; k.totalXp += p.xp; k.care += p.care; k.chats += p.chats; k.happySum += p.happiness;
      k.streak = Math.max(k.streak, p.streak);
      byKeeper.set(p.uid, k);
    }
    const keepers = [...byKeeper.values()].map((k) => ({ ...k, avgHappiness: Math.round(k.happySum / k.petCount) }))
      .sort((a, b) => b.best.power - a.best.power || b.totalPower - a.totalPower);
    keepers.forEach((k, i) => { k.rank = i + 1; delete k.happySum; });
    return { pets, keepers, me: myUid, leaderboard: pets.slice(0, 25) };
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
