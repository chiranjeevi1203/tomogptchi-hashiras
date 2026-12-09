// Accounts and sessions. Google sign-in goes through Firebase Auth; we then keep our own session
// token in an httpOnly cookie. Keeper accounts and sessions are stored in Firestore.
import crypto from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { firebaseApp } from './firebase.js';
import * as store from './store.js';

// Firebase Hosting forwards only the cookie named __session to Cloud Functions.
const COOKIE = '__session';
const SESSION_DAYS = 30;

function hash(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

async function startSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await store.createSession(token, userId);
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}` +
    (req.secure || process.env.NODE_ENV === 'production' ? '; Secure' : ''));
}

export function publicUser(u) {
  return { id: u.id, username: u.username, displayName: u.display_name || u.username.split('_')[0],
    photoUrl: u.photo_url || null, google: !!u.google_uid, coins: u.coins, keeperXp: u.keeper_xp };
}

// A keeper with no usable password (Google and demo accounts).
async function createKeeper(base, extra = {}) {
  base = String(base).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'Keeper';
  let username;
  do { username = `${base}_${crypto.randomInt(1000, 9999)}`; } while (await store.findUserByUsername(username));
  const salt = crypto.randomBytes(16).toString('hex');
  return store.createUser({ username, pass_hash: hash(crypto.randomBytes(24).toString('hex'), salt), salt, ...extra });
}

export async function signup(req, res) {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return res.status(400).json({ error: 'Keeper name must be 3-20 letters, numbers or _' });
  }
  if (password.length < 6) return res.status(400).json({ error: 'Password needs at least 6 characters' });
  if (await store.findUserByUsername(username)) return res.status(409).json({ error: 'That keeper name is taken' });
  const salt = crypto.randomBytes(16).toString('hex');
  const user = await store.createUser({ username, pass_hash: hash(password, salt), salt });
  await startSession(req, res, user.id);
  res.json({ user: publicUser(user) });
}

export async function login(req, res) {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const user = await store.findUserByUsername(username);
  if (!user) return res.status(401).json({ error: 'Wrong keeper name or password' });
  const a = Buffer.from(hash(password, user.salt), 'hex');
  const b = Buffer.from(user.pass_hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Wrong keeper name or password' });
  }
  await startSession(req, res, user.id);
  res.json({ user: publicUser(user) });
}

// Google sign-in through Firebase Auth: the browser sends its Firebase ID token, we verify it
// with Firebase Admin and start our own session for the matching keeper (created on first visit).
export async function google(req, res) {
  const idToken = String(req.body?.idToken || '');
  if (!idToken) return res.status(400).json({ error: 'Missing Google sign-in token' });
  let decoded;
  try { decoded = await getAuth(firebaseApp).verifyIdToken(idToken); }
  catch (err) { console.error('[auth/google] token rejected:', err.code || '', err.message); return res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' }); }
  if (decoded.firebase?.sign_in_provider !== 'google.com') return res.status(401).json({ error: 'Please sign in with Google' });
  const name = String(decoded.name || decoded.email?.split('@')[0] || 'Keeper').slice(0, 40);
  const profile = { display_name: name, email: decoded.email || null, photo_url: decoded.picture || null };
  let user = await store.findUserByGoogle(decoded.uid);
  if (!user) user = await createKeeper(name, { google_uid: decoded.uid, ...profile });
  else { await store.updateUser(user.id, profile); user = { ...user, ...profile }; }
  await startSession(req, res, user.id);
  res.json({ user: publicUser(user) });
}

// Demo keeper for visitors without a Google account.
export async function guest(req, res) {
  const user = await createKeeper(req.body?.name || 'Keeper');
  await startSession(req, res, user.id);
  res.json({ user: publicUser(user) });
}

export async function logout(req, res) {
  const token = parseCookies(req)[COOKIE];
  if (token) { sessionCache.delete(token); await store.deleteSession(token).catch(() => {}); }
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`);
  res.json({ ok: true });
}

// Sessions never change once created, so cache them briefly to save Firestore reads.
const sessionCache = new Map();
async function sessionFor(token) {
  const hit = sessionCache.get(token);
  if (hit && Date.now() - hit.cachedAt < 5 * 60_000) return hit;
  const s = await store.getSession(token);
  if (!s) return null;
  if (sessionCache.size > 5000) sessionCache.clear();
  const entry = { ...s, cachedAt: Date.now() };
  sessionCache.set(token, entry);
  return entry;
}

export async function requireUser(req, res, next) {
  const token = parseCookies(req)[COOKIE];
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ error: 'Please log in' });
  const s = await sessionFor(token);
  if (!s || Date.now() - s.created_at > SESSION_DAYS * 86400000) {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }
  const user = await store.getUser(s.user_id);
  if (!user) return res.status(401).json({ error: 'Please log in' });
  req.user = user;
  next();
}
