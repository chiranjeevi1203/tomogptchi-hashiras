// Pet simulation: real-time stat decay, care actions, growth stages, personality, missions.
import { db } from './db.js';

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

function logEvent(petId, kind, message, at = Date.now()) {
  db.prepare('INSERT INTO events (pet_id, kind, message, at) VALUES (?, ?, ?, ?)').run(petId, kind, message, at);
}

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
    if (before[stat] >= thr && pet[stat] < thr) logEvent(pet.id, kind, msg, now);
  }
  if (lonelyH > 6 && !flags.lonelyLogged) { logEvent(pet.id, 'lonely', `${pet.name} waited at the gate for you.`, now); flags.lonelyLogged = true; }
  pet.flags = JSON.stringify(flags);
  pet.last_tick = now;
  return pet;
}

export function savePet(p) {
  db.prepare(`UPDATE pets SET eye=?, name=?, color=?, role=?, role_notes=?, belly=?, energy=?, mood=?, shine=?, xp=?, asleep=?,
    last_tick=?, last_interaction=?, flags=? WHERE id=?`)
    .run(p.eye || '', p.name, p.color, p.role, p.role_notes, p.belly, p.energy, p.mood, p.shine, p.xp, p.asleep ? 1 : 0,
      p.last_tick, p.last_interaction, p.flags, p.id);
}

export function loadPet(userId, petId) {
  const p = db.prepare('SELECT * FROM pets WHERE id = ? AND user_id = ?').get(petId, userId);
  if (!p) return null;
  advance(p);
  savePet(p);
  return p;
}

// Personality is derived from the last 48h of care plus current condition.
export function personality(p) {
  const since = Date.now() - 48 * HOUR;
  const rows = db.prepare('SELECT action, COUNT(*) AS n FROM care_log WHERE pet_id = ? AND at > ? GROUP BY action').all(p.id, since);
  const c = Object.fromEntries(rows.map((r) => [r.action, r.n]));
  const total = rows.reduce((a, r) => a + r.n, 0);
  const chats = db.prepare("SELECT COUNT(*) AS n FROM chats WHERE pet_id = ? AND role = 'user' AND at > ?").get(p.id, since).n;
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

export function serializePet(p) {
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
    expression: expression(p), personality: personality(p),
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

export function act(userId, petId, action) {
  const fn = ACTIONS[action];
  if (!fn) return { error: 'Unknown action', status: 400 };
  const p = loadPet(userId, petId);
  if (!p) return { error: 'Pet not found', status: 404 };
  const last = db.prepare('SELECT at FROM care_log WHERE pet_id = ? AND action = ? ORDER BY at DESC LIMIT 1').get(p.id, action);
  if (last && action !== 'nap' && Date.now() - last.at < COOLDOWN_MS) {
    return { error: `${p.name} needs a moment before you ${action} again.`, status: 429 };
  }
  const prevStage = stageFor(p.xp).key;
  let message = fn(p);
  if (message === 'zzz') return { error: `${p.name} is asleep. Wake it with a pat or the Nap button.`, status: 409 };
  p.xp += action === 'nap' ? 2 : 12;
  p.last_interaction = Date.now();
  const flags = JSON.parse(p.flags || '{}'); flags.lonelyLogged = false; p.flags = JSON.stringify(flags);
  savePet(p);
  db.prepare('INSERT INTO care_log (pet_id, action, at) VALUES (?, ?, ?)').run(p.id, action, Date.now());
  db.prepare('UPDATE users SET coins = coins + 3, keeper_xp = keeper_xp + 5 WHERE id = ?').run(userId);
  bumpMission(userId, action);
  const newStage = stageFor(p.xp);
  let evolved = null;
  if (newStage.key !== prevStage) {
    evolved = newStage.label;
    logEvent(p.id, 'evolve', `${p.name} evolved into a ${newStage.label}!`);
    message += ` ✨ ${p.name} evolved into a ${newStage.label}!`;
  }
  return { pet: serializePet(p), message, evolved };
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

export function bumpMission(userId, key) {
  if (!MISSIONS.find((m) => m.key === key)) return;
  db.prepare(`INSERT INTO missions (user_id, day, mission, progress) VALUES (?, ?, ?, 1)
    ON CONFLICT(user_id, day, mission) DO UPDATE SET progress = progress + 1`).run(userId, today(), key);
}

export function missionList(userId) {
  const rows = db.prepare('SELECT * FROM missions WHERE user_id = ? AND day = ?').all(userId, today());
  const byKey = Object.fromEntries(rows.map((r) => [r.mission, r]));
  return MISSIONS.map((m) => ({
    ...m, progress: Math.min(m.goal, byKey[m.key]?.progress || 0), claimed: !!byKey[m.key]?.claimed,
  }));
}

export function claimMission(userId, key) {
  const m = missionList(userId).find((x) => x.key === key);
  if (!m) return { error: 'No such mission', status: 404 };
  if (m.claimed) return { error: 'Already claimed', status: 409 };
  if (m.progress < m.goal) return { error: 'Not finished yet', status: 409 };
  db.prepare('UPDATE missions SET claimed = 1 WHERE user_id = ? AND day = ? AND mission = ?').run(userId, today(), key);
  db.prepare('UPDATE users SET coins = coins + ?, keeper_xp = keeper_xp + 20 WHERE id = ?').run(m.reward, userId);
  return { ok: true, reward: m.reward };
}

// ---------------- scheduler ----------------
// Every minute, advance every pet so decay and "while you were away" events happen server-side.
export function startScheduler() {
  const tick = () => {
    const pets = db.prepare('SELECT * FROM pets').all();
    const now = Date.now();
    for (const p of pets) { advance(p, now); savePet(p); }
  };
  tick();
  return setInterval(tick, 60_000);
}

export { logEvent, TIME_SCALE };
