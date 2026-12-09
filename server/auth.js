// Accounts and sessions: scrypt password hashes, random session tokens in an httpOnly cookie.
import crypto from 'node:crypto';
import { db } from './db.js';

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
  return { id: u.id, username: u.username, coins: u.coins, keeperXp: u.keeper_xp };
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
