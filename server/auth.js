// Accounts and sessions: scrypt password hashes, random session tokens in an httpOnly cookie.
import crypto from 'node:crypto';
import { db } from './db.js';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// Firebase Admin only needs the project ID to verify Google sign-in ID tokens.
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'tomogptchi-hashiras';
const firebase = getApps()[0] || initializeApp({ projectId: FIREBASE_PROJECT_ID });

const COOKIE = 'tgt_session';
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

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(token, userId, Date.now());
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}` +
    (process.env.NODE_ENV === 'production' ? '; Secure' : ''));
}

export function publicUser(u) {
  return { id: u.id, username: u.username, displayName: u.display_name || u.username.split('_')[0],
    photoUrl: u.photo_url || null, google: !!u.google_uid, coins: u.coins, keeperXp: u.keeper_xp };
}

export function signup(req, res) {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return res.status(400).json({ error: 'Keeper name must be 3-20 letters, numbers or _' });
  }
  if (password.length < 6) return res.status(400).json({ error: 'Password needs at least 6 characters' });
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
    return res.status(409).json({ error: 'That keeper name is taken' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const info = db.prepare('INSERT INTO users (username, pass_hash, salt, created_at) VALUES (?, ?, ?, ?)')
    .run(username, hash(password, salt), salt, Date.now());
  startSession(res, Number(info.lastInsertRowid));
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.json({ user: publicUser(user) });
}

export function login(req, res) {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user) return res.status(401).json({ error: 'Wrong keeper name or password' });
  const a = Buffer.from(hash(password, user.salt), 'hex');
  const b = Buffer.from(user.pass_hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Wrong keeper name or password' });
  }
  startSession(res, user.id);
  res.json({ user: publicUser(user) });
}

// Google sign-in through Firebase Auth: the browser sends its Firebase ID token, we verify it
// with Firebase Admin and start our own session for the matching keeper (created on first visit).
export async function google(req, res) {
  const idToken = String(req.body?.idToken || '');
  if (!idToken) return res.status(400).json({ error: 'Missing Google sign-in token' });
  let decoded;
  try { decoded = await getAuth(firebase).verifyIdToken(idToken); }
  catch (err) { console.error('[auth/google] token rejected:', err.code || '', err.message); return res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' }); }
  if (decoded.firebase?.sign_in_provider !== 'google.com') return res.status(401).json({ error: 'Please sign in with Google' });
  const name = String(decoded.name || decoded.email?.split('@')[0] || 'Keeper').slice(0, 40);
  let user = db.prepare('SELECT * FROM users WHERE google_uid = ?').get(decoded.uid);
  if (!user) {
    const base = name.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'Keeper';
    let username;
    do { username = `${base}_${crypto.randomInt(1000, 9999)}`; } while (db.prepare('SELECT id FROM users WHERE username = ?').get(username));
    const salt = crypto.randomBytes(16).toString('hex');
    const info = db.prepare(`INSERT INTO users (username, pass_hash, salt, created_at, google_uid, display_name, email, photo_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(username, hash(crypto.randomBytes(24).toString('hex'), salt), salt, Date.now(),
      decoded.uid, name, decoded.email || null, decoded.picture || null);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  } else {
    db.prepare('UPDATE users SET display_name = ?, email = ?, photo_url = ? WHERE id = ?').run(name, decoded.email || null, decoded.picture || null, user.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  }
  startSession(res, user.id);
  res.json({ user: publicUser(user) });
}

// Demo sign-in used until Google OAuth is wired up: a fresh keeper with a random, unusable password.
export function guest(req, res) {
  const base = String(req.body?.name || 'Keeper').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'Keeper';
  let username;
  do { username = `${base}_${crypto.randomInt(1000, 9999)}`; } while (db.prepare('SELECT id FROM users WHERE username = ?').get(username));
  const salt = crypto.randomBytes(16).toString('hex');
  const info = db.prepare('INSERT INTO users (username, pass_hash, salt, created_at) VALUES (?, ?, ?, ?)')
    .run(username, hash(crypto.randomBytes(24).toString('hex'), salt), salt, Date.now());
  startSession(res, Number(info.lastInsertRowid));
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.json({ user: publicUser(user) });
}

export function logout(req, res) {
  const token = parseCookies(req)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`);
  res.json({ ok: true });
}

export function requireUser(req, res, next) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return res.status(401).json({ error: 'Please log in' });
  const row = db.prepare(`SELECT u.* , s.created_at AS s_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  if (!row || Date.now() - row.s_at > SESSION_DAYS * 86400000) {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }
  req.user = row;
  next();
}
