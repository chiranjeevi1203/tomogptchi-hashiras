# TomoGPTchi Isles

A full-stack AI robot-pet game. Every keeper gets a **floating voxel sky sanctuary**. Hatch robot pets from eggs, give each one its own den and its own job (daily planner, work buddy, study coach...), keep them fed, charged and happy, and chat with them through an AI model. Pets keep living while you're away: they get hungry, tired and lonely in real time.

Built for PS3 *TomoGPTchi, a Full-Stack AI Robot Pet*.

## Features

| Requirement | How it's done |
|---|---|
| Sign-up and login, one sanctuary per user | `server/auth.js`: scrypt password hashes, random session tokens in an httpOnly cookie |
| 3+ stats that change with real time, even while logged out | Belly, Energy, Mood, Shine. `server/game.js` `advance()` integrates decay from `last_tick` to now; a server scheduler runs every minute for every pet, and every read catches up too |
| 3+ care actions | Feed, Charge, Play, Clean, Nap/Wake, Pat (with cooldowns, XP and coin rewards) |
| State saved in a database | SQLite (`node:sqlite`, built into Node 22), file at `data/tomogptchi.db` |
| Pet visibly reacts to its state | LCD face screen changes expression (happy, love, hungry, tired, sad, sleepy, dirty), emote bubbles, droopy head when sad, walks to the trough when hungry, waits at the gate when lonely, sleeps in its hut |
| Real backend; AI only via backend; no keys in browser or repo | Express API; the Anthropic SDK is called only in `server/ai.js`; the key lives in `.env` (git-ignored) |
| **Bonus** AI chat whose personality reflects recent care | Personality traits (Bouncy, Foodie, Chatty, Clingy, Grumpy, Hangry...) are computed from the last 48h of care and current stats and fed into the system prompt with the pet's job and the keeper's notes |
| **Bonus** public leaderboard | `/api/leaderboard`, happiest pets across all keepers (🏆 button) |
| **Bonus** device sensors | Shake the phone to play; 🎤 speech input in chat, saying "wake up" wakes a sleeping pet |
| **Bonus** growth stages | Sprout → Junior → Adult → Legend, with size changes, accessories (antenna, cap, crown) and an evolution celebration |

Extra game layer: daily keeper missions with coin rewards, coins to hatch more eggs (first is free), keeper level, a "while you were away" digest and per-pet den diary, a clickable sky map, pet roster, day/dusk/night sky from your local time, a pixel-render toggle, and chiptune sound effects.

## Original design

All pets, names and artwork are original: eight robot species (Bolthorn, Stripewatt, Hootbyte, Wattamus, Longcoil, Snapgear, Frostpaw, Emberfox) built procedurally from voxels in code, with no external art assets. The sanctuary, eggs (Ember, Moss, Frost) and UI are our own designs.

## Run it

Requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env      # then put your ANTHROPIC_API_KEY in .env
npm start                 # http://localhost:3000
```

Without a key the game still works; pets answer with simple offline robot replies.

For a demo where stats move quickly, set `TIME_SCALE=60` in `.env` (pets get hungry 60x faster).

## Controls

- Drag to pan, scroll or pinch to zoom, right-drag or Shift-drag to rotate, `Q`/`E` to turn
- Click a pet (or its den) to open its panel: **Care**, **Chat**, **Customize**
- Click an empty island to hatch a new pet there

## Project layout

```
server/
  index.js   Express routes, static hosting
  auth.js    signup / login / sessions
  game.js    stat decay, actions, stages, personality, missions, scheduler
  ai.js      pet chat through the Anthropic API (server-side only)
  db.js      SQLite schema
public/
  index.html, css/style.css
  js/world.js      Three.js sky sanctuary, islands, dens, pet behaviour, particles
  js/creatures.js  voxel robot builders, LCD face expressions, eggs, portraits
  js/main.js       UI: auth, HUD, pet panel, chat, hatchery, missions, leaderboard, sensors
```

## API

| Method | Path | |
|---|---|---|
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | accounts |
| GET | `/api/me?since=` | keeper, pets (decayed to now), away events, missions |
| POST | `/api/pets/hatch` | `{ egg, name, role, roleNotes, slot }` |
| PATCH / DELETE | `/api/pets/:id` | customize / release |
| POST | `/api/pets/:id/action` | `{ action: feed | charge | play | clean | nap | pat }` |
| GET / POST | `/api/pets/:id/chat` | history / send `{ text }` |
| GET | `/api/pets/:id/events` | den diary |
| GET / POST | `/api/missions`, `/api/missions/:key/claim` | daily missions |
| GET | `/api/leaderboard` | public |
