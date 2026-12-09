// Pet simulation: real-time stat decay, care actions, growth stages, personality, missions.
import * as store from './store.js';

// TIME_SCALE > 1 speeds up the clock (handy for demos). 1 = real time.
const TIME_SCALE = Number(process.env.TIME_SCALE || 1);
const HOUR = 3600_000 / TIME_SCALE;

// The five adoptable pets. Each has a default job; keepers can change it.
export const SPECIES = {
  buffalo: {
    name: 'Buffalo', kind: 'sky buffalo', biome: 'savanna', role: 'work', food: 'a fresh bale of golden grass',
    blurb: 'Strong, steady and stubborn about deadlines. Carries your workload so you don\'t have to.',
    voice: 'Speak like a calm, dependable, slightly gruff buffalo. Occasional "*snort*".',
    color: '#5d6170', eye: '#7a4a1e',
  },
  zebra: {
    name: 'Zebra', kind: 'sky zebra', biome: 'grassland', role: 'planner', food: 'a bunch of crunchy carrots',
    blurb: 'Every stripe is a time-block. Keeps your day organised and on track.',
    voice: 'Speak like an upbeat, organised zebra who loves lists and timetables. Occasional "*whinny*".',
    color: '#1d1d24', eye: '#4a2c17',
  },
  pegasus: {
    name: 'Pegasus', kind: 'winged pegasus', biome: 'cloud', role: 'study', food: 'a bucket of golden oats',
    blurb: 'Flies through knowledge. Explains, quizzes and keeps your study sessions soaring.',
    voice: 'Speak like a bright, encouraging pegasus tutor. Occasional "*flap flap*".',
    color: '#f4f6fb', eye: '#2f80ed',
  },
  unicorn: {
    name: 'Unicorn', kind: 'rainbow unicorn', biome: 'enchanted', role: 'wellness', food: 'a basket of rainbow berries',
    blurb: 'Gentle magic for your wellbeing: breaks, water, sleep and kind words.',
    voice: 'Speak like a gentle, warm, sparkly unicorn. Occasional "*sparkle*".',
    color: '#fdeefe', eye: '#8e44ad',
  },
  phoenix: {
    name: 'Phoenix', kind: 'fire phoenix', biome: 'volcanic', role: 'coach', food: 'a handful of spicy ember-seeds',
    blurb: 'Rises from every setback. Your habit and goals coach that never gives up on you.',
    voice: 'Speak like a fiery, motivating phoenix coach. Occasional "*fwoosh*".',
    color: '#e63946', eye: '#f4b400',
  },
};
export const speciesOf = (key) => SPECIES[key] || SPECIES.buffalo;

export const ROLES = {
  companion: { label: 'Best Buddy', prompt: 'You are a warm, playful companion. Chat about anything, cheer the keeper on.' },
  coach: { label: 'Goals Coach', prompt: 'You coach the keeper on habits and goals: set small targets, track streaks, celebrate wins and help them restart after a slip.' },
  planner: { label: 'Daily Planner', prompt: 'You help the keeper plan their day: routines, to-dos, reminders, habits. Ask about today and help break plans into small steps.' },
  work: { label: 'Work Buddy', prompt: 'You are a focused work sidekick: help with tasks, priorities, emails, meetings and getting unstuck. Keep advice concrete.' },
  study: { label: 'Study Coach', prompt: 'You help the keeper learn: explain ideas simply, quiz them, and suggest study sessions.' },
  wellness: { label: 'Wellness Pal', prompt: 'You gently check in on sleep, water, breaks and feelings. Encouraging, never preachy, not a doctor.' },
  custom: { label: 'Custom', prompt: 'Follow the keeper\'s custom instructions for your job.' },
};

export const STAGES = [
  { key: 'sprout', label: 'Sprout', xp: 0 },
  { key: 'junior', label: 'Junior', xp: 120 },
  { key: 'adult', label: 'Adult', xp: 360 },
  { key: 'legend', label: 'Legend', xp: 800 },
];

const clamp = (v) => Math.max(0, Math.min(100, v));

export function stageFor(xp) {
  let s = STAGES[0];
  for (const st of STAGES) if (xp >= st.xp) s = st;
  return s;
}

export function happiness(p) {
  return Math.round(p.mood * 0.4 + p.belly * 0.2 + p.energy * 0.2 + p.shine * 0.2);
}

// Diary events are queued on the pet and written together with its next save.
function queueEvent(pet, kind, message, at = Date.now()) {
  (pet._events ||= []).push({ kind, message, at });
}
const logEvent = (petId, kind, message, at = Date.now()) => store.addEvent(petId, { kind, message, at });

// Advance a pet's stats from last_tick to now. Runs on every read and from the server scheduler,
// so pets get hungry/tired/lonely even while nobody is logged in.
export function advance(pet, now = Date.now()) {
  const dtH = Math.max(0, (now - pet.last_tick) / HOUR);
  if (dtH <= 0) return pet;
  const flags = JSON.parse(pet.flags || '{}');
  const before = { belly: pet.belly, energy: pet.energy, mood: pet.mood, shine: pet.shine };
  const lonelyH = (now - pet.last_interaction) / HOUR;

  // Integrate in small steps so threshold effects (e.g. hungry -> mood drop) compound sensibly.
  let remaining = dtH;
  while (remaining > 0) {
    const step = Math.min(remaining, 0.25);
    remaining -= step;
    if (pet.asleep) {
      pet.energy = clamp(pet.energy + 14 * step);
      pet.belly = clamp(pet.belly - 3 * step);
      if (pet.energy >= 100) pet.asleep = 0; // wakes up on its own when full
    } else {
      pet.energy = clamp(pet.energy - 4 * step);
      pet.belly = clamp(pet.belly - 6 * step);
    }
    pet.shine = clamp(pet.shine - 2.5 * step);
    let moodDrop = 2.5;
    if (pet.belly < 30) moodDrop += 4;
    if (pet.energy < 20) moodDrop += 3;
    if (pet.shine < 25) moodDrop += 2;
    if (lonelyH > 6) moodDrop += 3; // lonely when ignored for a long time
    pet.mood = clamp(pet.mood - moodDrop * step);
  }

  // Remember what happened while away (one event per threshold crossing).
  const crossings = [
    ['belly', 30, 'hungry', `${pet.name}'s tummy started rumbling.`],
    ['energy', 20, 'tired', `${pet.name}'s battery dropped into the red.`],
    ['mood', 30, 'sad', `${pet.name} felt gloomy and sat by the fence.`],
    ['shine', 25, 'dirty', `${pet.name} got covered in cloud dust.`],
  ];
  for (const [stat, thr, kind, msg] of crossings) {
    if (before[stat] >= thr && pet[stat] < thr) queueEvent(pet, kind, msg, now);
  }
  if (lonelyH > 6 && !flags.lonelyLogged) { queueEvent(pet, 'lonely', `${pet.name} waited at the gate for you.`, now); flags.lonelyLogged = true; }
  pet.flags = JSON.stringify(flags);
  pet.last_tick = now;
  return pet;
}

export const savePet = (p) => store.savePet(p);

// Loads one of the keeper's pets, catches its stats up to now and saves them.
export async function loadPet(userId, petId) {
  const p = await store.getPet(Number(petId));
  if (!p || p.user_id !== userId) return null;
  advance(p);
  await savePet(p);
  return p;
}

// Personality is derived from the last 48h of care plus current condition.
export async function personality(p) {
  const since = Date.now() - 48 * HOUR;
  const [careRows, chatRows] = await Promise.all([store.careSince(p.id, since), store.chatsSince(p.id, since)]);
  const c = {};
  for (const r of careRows) c[r.action] = (c[r.action] || 0) + 1;
  const total = careRows.length;
  const chats = chatRows.filter((m) => m.role === 'user').length;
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

  const care = Math.min(100, total * 8 + chats * 3);
  const vibe = p.mood > 70 ? 'thriving' : p.mood > 45 ? 'okay' : p.mood > 25 ? 'down' : 'miserable';
  return { traits: traits.slice(0, 4), careScore: care, vibe, recent: c, chats, lonelyHours: Math.round(lonelyH * 10) / 10 };
}

export function expression(p) {
  if (p.asleep) return 'sleep';
  if (p.belly < 25) return 'hungry';
  if (p.energy < 18) return 'tired';
  if (p.mood < 30) return 'sad';
  if (p.shine < 20) return 'dirty';
  if (p.mood > 80) return 'love';
  return 'happy';
}

export async function serializePet(p) {
  const st = stageFor(p.xp);
  const idx = STAGES.findIndex((s) => s.key === st.key);
  const next = STAGES[idx + 1];
  return {
    id: p.id, slot: p.slot, name: p.name, species: SPECIES[p.species] ? p.species : 'buffalo', speciesName: speciesOf(p.species).name,
    kind: speciesOf(p.species).kind, biome: speciesOf(p.species).biome, color: p.color, eye: p.eye || speciesOf(p.species).eye,
    role: p.role, roleLabel: ROLES[p.role]?.label, roleNotes: p.role_notes,
    stats: { belly: Math.round(p.belly), energy: Math.round(p.energy), mood: Math.round(p.mood), shine: Math.round(p.shine) },
    happiness: happiness(p), asleep: !!p.asleep, xp: p.xp,
    stage: st.key, stageLabel: st.label, nextStageXp: next ? next.xp : null, stageXp: st.xp,
    expression: expression(p), personality: await personality(p),
    createdAt: p.created_at, lastInteraction: p.last_interaction,
  };
}

// ---------------- care actions ----------------
const COOLDOWN_MS = 8000;
export const ACTIONS = {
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
    if (p.energy < 12) { return `${p.name} is too tired to play. Charge it first!`; }
    p.mood = clamp(p.mood + 24); p.energy = clamp(p.energy - 12); p.belly = clamp(p.belly - 8); p.shine = clamp(p.shine - 6);
    return `${p.name} zooms around the den chasing the ball!`;
  },
  clean: (p) => {
    p.shine = clamp(p.shine + 35); p.mood = clamp(p.mood + 4);
    return `${p.name} splashes in the pond and comes out sparkling.`;
  },
  nap: (p) => {
    p.asleep = p.asleep ? 0 : 1;
    return p.asleep ? `${p.name} curls up for a power nap.` : `${p.name} wakes up and gives a big stretch.`;
  },
  pat: (p) => {
    if (p.asleep) { p.asleep = 0; return `${p.name} wakes up to your voice!`; }
    p.mood = clamp(p.mood + 8);
    return `${p.name} nuzzles your hand happily.`;
  },
};

export async function act(userId, petId, action) {
  const fn = ACTIONS[action];
  if (!fn) return { error: 'Unknown action', status: 400 };
  const p = await loadPet(userId, petId);
  if (!p) return { error: 'Pet not found', status: 404 };
  const lastAt = JSON.parse(p.flags || '{}').lastAct?.[action];
  if (lastAt && action !== 'nap' && Date.now() - lastAt < COOLDOWN_MS) {
    return { error: `${p.name} needs a moment before you ${action} again.`, status: 429 };
  }
  const prevStage = stageFor(p.xp).key;
  let message = fn(p);
  if (message === 'zzz') return { error: `${p.name} is asleep. Wake it with a pat or the Nap button.`, status: 409 };
  p.xp += action === 'nap' ? 2 : 12;
  const now = Date.now();
  p.last_interaction = now;
  const flags = JSON.parse(p.flags || '{}'); flags.lonelyLogged = false; flags.lastAct = { ...flags.lastAct, [action]: now }; p.flags = JSON.stringify(flags);
  const newStage = stageFor(p.xp);
  let evolved = null;
  if (newStage.key !== prevStage) {
    evolved = newStage.label;
    queueEvent(p, 'evolve', `${p.name} evolved into a ${newStage.label}!`);
    message += ` ✨ ${p.name} evolved into a ${newStage.label}!`;
  }
  await Promise.all([savePet(p), store.addCare(p.id, action, now), store.addToUser(userId, { coins: 3, xp: 5 }), bumpMission(userId, action)]);
  return { pet: await serializePet(p), message, evolved };
}

// ---------------- missions ----------------
export const MISSIONS = [
  { key: 'feed', text: 'Feed your pets 3 times', goal: 3, reward: 15 },
  { key: 'play', text: 'Play with pets 3 times', goal: 3, reward: 15 },
  { key: 'clean', text: 'Give 2 pond baths', goal: 2, reward: 10 },
  { key: 'chat', text: 'Send 5 chat messages', goal: 5, reward: 20 },
  { key: 'charge', text: 'Charge a pet 2 times', goal: 2, reward: 10 },
];
const today = () => new Date().toISOString().slice(0, 10);

export async function bumpMission(userId, key) {
  if (!MISSIONS.find((m) => m.key === key)) return;
  await store.bumpMission(userId, today(), key);
}

export async function missionList(userId) {
  const byKey = await store.getMissions(userId, today());
  return MISSIONS.map((m) => ({
    ...m, progress: Math.min(m.goal, byKey[m.key]?.progress || 0), claimed: !!byKey[m.key]?.claimed,
  }));
}

export async function claimMission(userId, key) {
  const m = MISSIONS.find((x) => x.key === key);
  if (!m) return { error: 'No such mission', status: 404 };
  return store.claimMission(userId, today(), key, m.goal, m.reward);
}

// ---------------- scheduler ----------------
// Advance every pet so decay and "while you were away" events happen server-side even when nobody is
// online. Every read also catches a pet up, so this only needs to run now and then.
export async function advanceAllPets() {
  const now = Date.now();
  const pets = await store.allPets();
  pets.forEach((p) => advance(p, now));
  await store.savePets(pets);
  return pets.length;
}

// Local server: run advanceAllPets on a timer (default every 5 minutes, to keep Firestore reads low).
// On Firebase, a scheduled Cloud Function calls advanceAllPets instead (server/functions.js).
const SCHEDULER_MS = Number(process.env.SCHEDULER_MS || 300_000);
export function startScheduler() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await advanceAllPets(); } catch (err) { console.warn('[scheduler]', err.message); } finally { running = false; }
  };
  tick();
  return setInterval(tick, SCHEDULER_MS);
}

export { logEvent, TIME_SCALE };
