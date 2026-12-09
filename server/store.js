// Firestore data layer. Everything the game stores goes through here.
//
// Layout
//   counters/ids                      { users, pets }  numeric id sequences
//   users/{id}                        keeper profile, coins, keeper_xp, google_uid ...
//   users/{id}/missions/{YYYY-MM-DD}  { feed: { progress, claimed }, ... }
//   sessions/{token}                  { user_id, created_at }
//   pets/{id}                         pet state (stats, last_tick, flags ...)
//   pets/{id}/care/{auto}             { action, at }          care log (personality)
//   pets/{id}/chats/{auto}            { role, content, at }   chat history
//   pets/{id}/events/{auto}           { kind, message, at }   den diary / while-you-were-away
import { FieldValue } from 'firebase-admin/firestore';
import { firestore, col } from './firebase.js';

const docs = (snap) => snap.docs.map((d) => d.data());

// ---------- ids ----------
export async function nextId(kind) {
  const ref = col('counters').doc('ids');
  return firestore.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data()?.[kind] || 0;
    tx.set(ref, { [kind]: cur + 1 }, { merge: true });
    return cur + 1;
  });
}

// ---------- users ----------
export async function getUser(id) {
  const s = await col('users').doc(String(id)).get();
  return s.exists ? s.data() : null;
}
async function findOne(field, value) {
  const s = await col('users').where(field, '==', value).limit(1).get();
  return s.empty ? null : s.docs[0].data();
}
export const findUserByUsername = (username) => findOne('username_lc', String(username).toLowerCase());
export const findUserByGoogle = (uid) => findOne('google_uid', uid);

export async function createUser(fields) {
  const id = await nextId('users');
  const user = { id, coins: 60, keeper_xp: 0, created_at: Date.now(), google_uid: null, display_name: null, email: null, photo_url: null,
    ...fields, username_lc: fields.username.toLowerCase() };
  await col('users').doc(String(id)).set(user);
  return user;
}
export const updateUser = (id, patch) => col('users').doc(String(id)).update(patch);
export const addToUser = (id, { coins = 0, xp = 0 }) =>
  col('users').doc(String(id)).update({ coins: FieldValue.increment(coins), keeper_xp: FieldValue.increment(xp) });

// ---------- sessions ----------
export const createSession = (token, userId) => col('sessions').doc(token).set({ user_id: userId, created_at: Date.now() });
export async function getSession(token) {
  const s = await col('sessions').doc(token).get();
  return s.exists ? s.data() : null;
}
export const deleteSession = (token) => col('sessions').doc(token).delete();

// ---------- pets ----------
const petRef = (id) => col('pets').doc(String(id));
export async function listPets(userId) {
  return docs(await col('pets').where('user_id', '==', userId).get()).sort((a, b) => a.slot - b.slot);
}
export const allPets = async () => docs(await col('pets').get());
export async function getPet(id) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const s = await petRef(id).get();
  return s.exists ? s.data() : null;
}
export async function createPet(fields, { costCoins = 0, event } = {}) {
  const id = await nextId('pets');
  const pet = { id, ...fields };
  const batch = firestore.batch();
  batch.set(petRef(id), pet);
  if (costCoins) batch.update(col('users').doc(String(fields.user_id)), { coins: FieldValue.increment(-costCoins) });
  if (event) batch.set(petRef(id).collection('events').doc(), event);
  await batch.commit();
  return pet;
}

const MUTABLE = ['name', 'color', 'eye', 'role', 'role_notes', 'belly', 'energy', 'mood', 'shine', 'xp', 'asleep', 'last_tick', 'last_interaction', 'flags'];
// Saves a pet's changed state plus any diary events queued on it by the simulation.
export async function savePet(p, batch = firestore.batch(), commit = true) {
  const patch = {};
  for (const k of MUTABLE) patch[k] = p[k];
  batch.update(petRef(p.id), patch);
  for (const e of p._events || []) batch.set(petRef(p.id).collection('events').doc(), e);
  p._events = [];
  if (commit) await batch.commit();
  return batch;
}
export async function savePets(pets) {
  for (let i = 0; i < pets.length; i += 200) {
    const batch = firestore.batch();
    for (const p of pets.slice(i, i + 200)) await savePet(p, batch, false);
    await batch.commit();
  }
}
export const deletePet = (id) => firestore.recursiveDelete(petRef(id));

// ---------- events, care log, chats ----------
export const addEvent = (petId, e) => petRef(petId).collection('events').add(e);
export async function petEvents(petId, limit = 15) {
  return docs(await petRef(petId).collection('events').orderBy('at', 'desc').limit(limit).get());
}
export async function eventsSince(pets, since, limit = 20) {
  const lists = await Promise.all(pets.map(async (p) =>
    docs(await petRef(p.id).collection('events').where('at', '>', since).orderBy('at', 'desc').limit(limit).get())
      .map((e) => ({ ...e, pet_id: p.id, pet_name: p.name }))));
  return lists.flat().sort((a, b) => b.at - a.at).slice(0, limit);
}
export const addCare = (petId, action, at = Date.now()) => petRef(petId).collection('care').add({ action, at });
export async function careSince(petId, since) {
  return docs(await petRef(petId).collection('care').where('at', '>', since).get());
}
export async function chatsSince(petId, since) {
  return docs(await petRef(petId).collection('chats').where('at', '>', since).get());
}
export async function chatHistory(petId, limit) {
  return docs(await petRef(petId).collection('chats').orderBy('at', 'desc').limit(limit).get()).reverse();
}
export async function addChats(petId, messages) {
  const batch = firestore.batch();
  for (const m of messages) batch.set(petRef(petId).collection('chats').doc(), m);
  await batch.commit();
}

// ---------- missions ----------
const missionRef = (userId, day) => col('users').doc(String(userId)).collection('missions').doc(day);
export async function getMissions(userId, day) {
  return (await missionRef(userId, day).get()).data() || {};
}
export const bumpMission = (userId, day, key) =>
  missionRef(userId, day).set({ [key]: { progress: FieldValue.increment(1) } }, { merge: true });
// Marks a mission claimed exactly once (transaction) and pays the reward.
export async function claimMission(userId, day, key, goal, reward) {
  const ref = missionRef(userId, day);
  return firestore.runTransaction(async (tx) => {
    const m = (await tx.get(ref)).data()?.[key] || {};
    if (m.claimed) return { error: 'Already claimed', status: 409 };
    if ((m.progress || 0) < goal) return { error: 'Not finished yet', status: 409 };
    tx.set(ref, { [key]: { claimed: true } }, { merge: true });
    tx.update(col('users').doc(String(userId)), { coins: FieldValue.increment(reward), keeper_xp: FieldValue.increment(20) });
    return { ok: true, reward };
  });
}
