# TomoGPTchi Sky Ark

A full-stack AI companion-pet website. Every keeper gets a **flying zoo airship**: a walled, railed sky ark with spinning propellers, a Keeper Lodge at the bow and a fully furnished den for each pet. Adopt a **Buffalo, Zebra, Pegasus, Unicorn or Phoenix**, give it a job (work buddy, daily planner, study coach, wellness pal, goals coach, or your own), keep it fed, charged, clean and happy, and chat with it in a full chat app. Pets keep living while you're away: they get hungry, tired and lonely in real time.

Built for PS3 *TomoGPTchi, a Full-Stack AI Robot Pet*.

**Live:** https://tomogptchi-hashiras.web.app

## How the live site runs (free Firebase Spark plan)

- **Firebase Hosting** serves the website.
- **Firebase Auth**: Google sign-in, plus anonymous "demo keepers" (enable *Anonymous* under Authentication → Sign-in method).
- **Cloud Firestore** stores every keeper's Sky Ark. The game rules (stat decay, care actions, coins, missions, adoption) run in the browser (`public/js/backend.js`).
- **`firestore.rules`** let each keeper read and write only their own `users/{uid}` tree, and validate stats and names. The public leaderboard (`board/`) holds no notes or chats.
- **Decay while logged out** is computed from each pet's last timestamp whenever the Ark is opened, so hours away are fully applied, with "while you were away" events.
- **AI chat brain: Gemini through Firebase AI Logic** (free on Spark, no API key in the page or the repo; the key stays in Google's AI Logic proxy). `public/js/backend.js` tries `gemini-4-hydrogen`, then `gemini-3.8-flash`, then `gemini-3.5-flash-lite`, and falls back to built-in offline replies if AI Logic is off or the free quota runs out. The system prompt carries the species voice, job, keeper notes, live stats, personality traits and the pet's track record. Turn it on once: Firebase console → **Build → AI Logic → Get started → Gemini Developer API**.
- **Claude (optional, paid)**: the Claude API has no free tier, and its key must stay on a server. The Express/Cloud Functions version in `server/` (`server/ai.js`, `claude-opus-5-5`) is ready for the Blaze plan or any Node host; switching is one file, `public/js/api.js`.

### Sky Arena leaderboards

Every pet keeps lifetime counters in Firestore (`care_total`, `chats_total`, `streak`, `best_streak`, `last_day`), copied with its stats to the public `board/{petId}` entry.

**⚡ Power = XP + 3 × happiness right now + 20 × streak days.** Stats keep decaying on the board too, so a neglected pet slides down even while its keeper is away.

- **🌍 Global**: keepers compete, one row per keeper, ranked by their best pet, with pet count, average happiness, tasks helped and best streak.
- **🐾 Top Pets**: every pet ranked by power, with a filter per job (Work Buddy, Study Coach and so on).
- **🏠 My Pets**: your own pets ranked by power, happiness, care given, tasks helped, streak or XP, each with its global rank and its rank within its job.
- A "you" bar shows your place and how much power you need to pass the next keeper, plus a tip on what to do.

Deploy: `firebase deploy --only hosting,firestore:rules`

## What you see

- **Landing website**: a live 3D hero of the Sky Ark, "Meet the herd" cards, an "Inside every den" tour, how it works, and the public leaderboard.
- **Sign in**: a "Continue with Google" button. Google OAuth is not wired up yet; for now it creates a demo keeper account (`POST /api/auth/guest`).
- **Guided first visit**: the camera flies around the ship (lodge, boardwalk, dens, propellers) with captions, then opens the adoption studio.
- **Adoption studio**: pick one of the five animals and its themed den appears live on the ship with a preview of the animal. Then name it, choose its job, add notes, and pick coat and eye colours. Finally, hatch it.
- **Two cameras**: a **Top view** (drag, zoom, rotate) and a third-person **Walk** mode where you are the zookeeper (WASD or click to move, E to visit a pet). An Ark map in the corner can be clicked to jump around.
- **Dens**, themed per species (savanna, grassland, cloud stable, enchanted glade, ember roost). Each has walls, a fence, a gate and sign, a shelter with a straw bed, a feeding trough, a pond and shower, a play yard with a tyre swing and ball, a sun pylon and species extras. The pet walks to the matching spot when you care for it.
- **Chat app**: a sidebar of your pets, a header showing the pet's live mood, starter suggestions based on its job, Markdown replies, copy, voice input, and a side panel with stats and quick care.
- Only occupied dens plus **two spare plots** are shown; the ship grows a deck row as you adopt more (up to 8 pets).
- Clouds are static; only propellers, rotors and flags move.

## PS requirements

| Requirement | How it's done |
|---|---|
| Sign-up and login, each user with their own pet(s) | Google sign-in with Firebase Auth: the browser gets a Firebase ID token, `server/auth.js` verifies it with Firebase Admin and starts an httpOnly session. A demo keeper option is kept for visitors without Google |
| 3+ stats that change with real time, even while logged out | Belly, Energy, Mood, Shine. `server/game.js` `advance()` integrates decay from `last_tick` to now; every read catches up and a server scheduler advances all pets every 5 minutes |
| 3+ care actions | Feed, Charge, Play, Bathe, Nap/Wake, Pat (with cooldowns, XP and coins) |
| State saved in a database | Cloud Firestore (see the data layout in `server/store.js`); only the server can access it |
| Pet visibly reacts to its state | Detailed eyes with lids, brows, pupils and tears change per mood (happy, love, hungry, tired, sleepy, sad, dirty); emote bubbles; slower when tired; sleeps in its shelter; alert badges on the roster and map |
| Real backend; AI only through the backend; no keys in the browser or repo | Express API; the Anthropic SDK is called only in `server/ai.js`; the key lives in `.env` (git-ignored) |
| **Bonus** chat personality reflects recent care | Traits computed from the last 48h of care feed the system prompt, with the species voice, job and the keeper's notes |
| **Bonus** public leaderboard | Sky Arena: global keeper board (best pet each), top pets by job, and a personal board, all from Firestore `board/` |
| **Bonus** device sensors | Shake to play; mic in chat, saying "wake up" wakes a sleeping pet |
| **Bonus** growth stages | Sprout → Junior → Adult → Legend: size and accessories (bow, saddle blanket, crown) with an evolution celebration |

Extras: daily keeper missions with coins, coins to adopt more pets (the first is free), keeper level, a "while you were away" digest, a per-pet den diary and sound effects.

## Original design

The five animals are generic real or mythical creature types, modelled from voxels in code. There are no external art assets, and no copied characters, names or branding. The airship, dens, UI and logo are our own designs.

## Run it

Requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env      # add ANTHROPIC_API_KEY to enable the AI brain
npm start                 # http://localhost:3000
```

Firebase setup (once):
1. Authentication → Sign-in method → enable **Google**; add your site's domain under Authorized domains.
2. Create a **Firestore** database (production mode). The rules in `firestore.rules` block all browser access; the server uses the Admin SDK.
3. Project settings → Service accounts → Generate new private key, saved as `secrets/firebase-admin.json` (git-ignored). On a host without files, set `FIREBASE_SERVICE_ACCOUNT_JSON` to the JSON instead.

To copy an old local SQLite database into Firestore: `node scripts/migrate-sqlite-to-firestore.js data/tomogptchi.db`.

## Deploy to Firebase

The website is served by **Firebase Hosting**. The API runs as a **Cloud Function** (`api`, region `asia-south1`); Hosting rewrites `/api/**` to it. A scheduled function (`tick`) advances every pet every 5 minutes. Cloud Functions need the Blaze plan.

```bash
firebase login
firebase functions:secrets:set ANTHROPIC_API_KEY   # the Claude key lives in Secret Manager, never in the repo or browser
firebase deploy --only hosting,functions,firestore:rules
```

`firebase.json` and `.firebaserc` are already set up, so `firebase init` isn't needed. Before deploying, Hosting copies the Three.js browser build into `public/vendor/` (`scripts/copy-vendor.js`). On Firebase, the function uses the project's own credentials, so no key file is uploaded. `secrets/`, `.env` and local data are excluded from the deploy.

To try the Firebase setup locally: `firebase emulators:start --only hosting,functions`.


Without a key the site still works; pets answer with simple offline replies. For a fast demo set `TIME_SCALE=60` in `.env`.

## Project layout

```
server/
  app.js     Express app: API routes (+ static files locally)
  index.js   local server (npm start) and decay timer
  functions.js  Cloud Functions entry: api + scheduled tick
  auth.js    Google sign-in (Firebase ID tokens), demo keepers, sessions
  game.js    species, jobs, stat decay, actions, stages, personality, missions, scheduler
  ai.js      pet chat through the Anthropic API (server-side only)
  firebase.js  Firebase Admin app (Auth + Firestore)
  store.js   Firestore data layer
scripts/
  migrate-sqlite-to-firestore.js  one-time copy of old local data
public/
  index.html, css/style.css
  js/world.js      Three.js sky ark: hull, engines, dens, pets, visitors, cameras, tour, walk mode
  js/creatures.js  voxel animals with detailed eyes, stage accessories, people, portraits
  js/main.js       website + app UI: landing, sign-in, tour, adoption, pet panel, chat app, missions
  js/backend.js    game rules + Firestore data layer + Gemini chat (runs in the browser on Spark)
  js/arena.js      Sky Arena leaderboards (global, top pets by job, my pets)
```

## API

| Method | Path | |
|---|---|---|
| POST | `/api/auth/guest`, `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | accounts |
| GET | `/api/meta` | species, jobs, stages, AI status |
| GET | `/api/me?since=` | keeper, pets (decayed to now), away events, missions |
| POST | `/api/pets/hatch` | `{ species, name, role, roleNotes, color, eye, slot }` |
| PATCH / DELETE | `/api/pets/:id` | customize / release |
| POST | `/api/pets/:id/action` | `{ action: feed \| charge \| play \| clean \| nap \| pat }` |
| GET / POST | `/api/pets/:id/chat` | history / send `{ text }` |
| GET | `/api/pets/:id/events` | den diary |
| GET / POST | `/api/missions`, `/api/missions/:key/claim` | daily missions |
| GET | `/api/leaderboard` | public |
