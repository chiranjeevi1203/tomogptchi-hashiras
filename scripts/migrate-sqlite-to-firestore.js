// One-time copy of the old local SQLite database (data/tomogptchi.db) into Firestore.
// Safe to run again: every document has a fixed id, so a re-run overwrites instead of duplicating.
//
//   node --env-file-if-exists=.env scripts/migrate-sqlite-to-firestore.js [path/to/tomogptchi.db]
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { firestore, col } from '../server/firebase.js';
import { SPECIES } from '../server/game.js';

const file = process.argv[2] || path.join(process.env.DATA_DIR || 'data', 'tomogptchi.db');
if (!fs.existsSync(file)) { console.error(`No SQLite database at ${file}`); process.exit(1); }
const sql = new DatabaseSync(file);
const has = (table) => !!sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
const rows = (q) => sql.prepare(q).all();
const cols = (table) => sql.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);

// Robot species from the first version map onto today's five animals.
const LEGACY = { bolthorn: 'buffalo', wattamus: 'buffalo', stripewatt: 'zebra', longcoil: 'zebra', hootbyte: 'pegasus',
  frostpaw: 'unicorn', snapgear: 'phoenix', emberfox: 'phoenix' };

// Collect every write, then commit in batches of 400.
const writes = [];
const put = (ref, data) => writes.push([ref, data]);

const userCols = cols('users');
const users = rows('SELECT * FROM users');
for (const u of users) {
  put(col('users').doc(String(u.id)), {
    id: u.id, username: u.username, username_lc: u.username.toLowerCase(), pass_hash: u.pass_hash, salt: u.salt,
    coins: u.coins, keeper_xp: u.keeper_xp, created_at: u.created_at,
    google_uid: userCols.includes('google_uid') ? u.google_uid : null,
    display_name: u.display_name ?? null, email: u.email ?? null, photo_url: u.photo_url ?? null,
  });
}
const sessions = has('sessions') ? rows('SELECT * FROM sessions') : [];
for (const s of sessions) put(col('sessions').doc(s.token), { user_id: s.user_id, created_at: s.created_at });

const pets = rows('SELECT * FROM pets');
for (const p of pets) {
  const legacy = !SPECIES[p.species];
  const species = legacy ? (LEGACY[p.species] || 'buffalo') : p.species;
  put(col('pets').doc(String(p.id)), {
    id: p.id, user_id: p.user_id, slot: p.slot, name: p.name, species,
    color: legacy ? SPECIES[species].color : p.color, eye: legacy || !p.eye ? SPECIES[species].eye : p.eye,
    role: p.role, role_notes: p.role_notes, belly: p.belly, energy: p.energy, mood: p.mood, shine: p.shine,
    xp: p.xp, asleep: p.asleep ? 1 : 0, last_tick: p.last_tick, last_interaction: p.last_interaction,
    flags: p.flags || '{}', created_at: p.created_at,
  });
}
const sub = (petId, name, id) => col('pets').doc(String(petId)).collection(name).doc(id);
const petIds = new Set(pets.map((p) => p.id));
const care = has('care_log') ? rows('SELECT * FROM care_log') : [];
for (const c of care) if (petIds.has(c.pet_id)) put(sub(c.pet_id, 'care', `c${c.id}`), { action: c.action, at: c.at });
const chats = has('chats') ? rows('SELECT * FROM chats') : [];
// Messages saved in the same millisecond keep their order by adding the row id as a tiebreak.
for (const m of chats) if (petIds.has(m.pet_id)) put(sub(m.pet_id, 'chats', `m${m.id}`), { role: m.role, content: m.content, at: m.at + (m.id % 1000) / 1000 });
const events = has('events') ? rows('SELECT * FROM events') : [];
for (const e of events) if (petIds.has(e.pet_id)) put(sub(e.pet_id, 'events', `e${e.id}`), { kind: e.kind, message: e.message, at: e.at });

const missions = has('missions') ? rows('SELECT * FROM missions') : [];
const byDay = new Map();
for (const m of missions) {
  const k = `${m.user_id}|${m.day}`;
  if (!byDay.has(k)) byDay.set(k, { user: m.user_id, day: m.day, data: {} });
  byDay.get(k).data[m.mission] = { progress: m.progress, claimed: !!m.claimed };
}
for (const { user, day, data } of byDay.values()) put(col('users').doc(String(user)).collection('missions').doc(day), data);

// Keep id counters ahead of every copied id.
const counterRef = col('counters').doc('ids');
const cur = (await counterRef.get()).data() || {};
put(counterRef, {
  users: Math.max(cur.users || 0, ...users.map((u) => u.id), 0),
  pets: Math.max(cur.pets || 0, ...pets.map((p) => p.id), 0),
});

for (let i = 0; i < writes.length; i += 400) {
  const batch = firestore.batch();
  for (const [ref, data] of writes.slice(i, i + 400)) batch.set(ref, data);
  await batch.commit();
}
console.log(`Copied to Firestore${process.env.FIRESTORE_PREFIX ? ` (prefix ${process.env.FIRESTORE_PREFIX})` : ''}: ` +
  `${users.length} users, ${sessions.length} sessions, ${pets.length} pets, ${care.length} care entries, ` +
  `${chats.length} chat messages, ${events.length} events, ${byDay.size} mission days.`);
process.exit(0);
