// SQLite database (Node's built-in node:sqlite, no native build needed).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(here, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'tomogptchi.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 60,
  keeper_xp INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL,
  name TEXT NOT NULL,
  species TEXT NOT NULL,
  color TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'companion',
  role_notes TEXT NOT NULL DEFAULT '',
  belly REAL NOT NULL DEFAULT 80,
  energy REAL NOT NULL DEFAULT 80,
  mood REAL NOT NULL DEFAULT 80,
  shine REAL NOT NULL DEFAULT 80,
  xp INTEGER NOT NULL DEFAULT 0,
  asleep INTEGER NOT NULL DEFAULT 0,
  last_tick INTEGER NOT NULL,
  last_interaction INTEGER NOT NULL,
  flags TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS care_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS missions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  mission TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, mission)
);
CREATE INDEX IF NOT EXISTS idx_pets_user ON pets(user_id);
CREATE INDEX IF NOT EXISTS idx_care_pet ON care_log(pet_id, at);
CREATE INDEX IF NOT EXISTS idx_chats_pet ON chats(pet_id, at);
CREATE INDEX IF NOT EXISTS idx_events_pet ON events(pet_id, at);
`);

// Migrations for columns added after the first release.
const petCols = db.prepare('PRAGMA table_info(pets)').all().map((c) => c.name);
if (!petCols.includes('eye')) db.exec("ALTER TABLE pets ADD COLUMN eye TEXT NOT NULL DEFAULT ''");
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('google_uid')) {
  db.exec("ALTER TABLE users ADD COLUMN google_uid TEXT");
  db.exec("ALTER TABLE users ADD COLUMN display_name TEXT");
  db.exec("ALTER TABLE users ADD COLUMN email TEXT");
  db.exec("ALTER TABLE users ADD COLUMN photo_url TEXT");
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_google_uid ON users(google_uid)');
