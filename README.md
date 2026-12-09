# TomoGPTchi Sky Ark

**An AI companion pet that lives on your own flying zoo.** Adopt a Buffalo, Zebra, Pegasus, Unicorn or Phoenix, give it a job (work buddy, daily planner, study coach, wellness pal, goals coach or your own), keep it fed, charged, clean and happy, and chat with it. Pets keep living while you're away: they get hungry, tired and lonely in real time. Keepers compete on a live leaderboard.

| | |
|---|---|
| **Live site** | https://tomogptchi-hashiras.web.app |
| **Code** | https://github.com/chiranjeevi1203/tomogptchi-hashiras |
| **Problem statement** | PS3: *TomoGPTchi, a Full-Stack AI Robot Pet* |
| **Demo login** | No shared account needed: click **Sign in with Google** and use any Google account. Each account gets its own empty Sky Ark, and the first pet is free. |

---

## Problem statement (PS3)

Build a full-stack virtual pet with an AI personality:

- Sign-up and login, each user with their own pet(s).
- At least 3 stats that change over real time, **even while the user is logged out**.
- At least 3 care actions.
- State saved in a database.
- The pet visibly reacts to its state.
- A real backend; AI only through the backend, with **no API keys in the browser or the repo**.
- Bonus: chat personality that reflects recent care, a public leaderboard, device sensors, growth stages.

### How we meet it

| Requirement | How TomoGPTchi does it |
|---|---|
| Login, own pets | Google sign-in (Firebase Authentication). Every keeper has a private `users/{uid}` tree in Firestore, with up to 8 pets |
| 3+ stats decaying in real time, even logged out | **Belly, Energy, Mood, Shine.** Each pet stores its last update time; on every visit the decay for the whole time away is replayed in 15-minute steps, with "while you were away" events (hungry, tired, sad, dirty, lonely) |
| 3+ care actions | **Feed, Charge, Play, Bathe, Nap/Wake, Pat**, with cooldowns, XP and coins. The pet walks to the matching spot in its den |
| Saved in a database | **Cloud Firestore**: keepers, pets, care log, chat history, diary events, daily missions and the leaderboard |
| Pet reacts to its state | Eyes, brows and tears change per mood (happy, love, hungry, tired, sleepy, sad, dirty); emote bubbles; slower when tired; sleeps in its shelter; alert badges on the roster and map |
| Real backend, keys never in the browser or repo | Firebase is the backend: Auth, Firestore with **security rules** that validate every write and keep each keeper's data private, and **Firebase AI Logic**, a Google-hosted proxy that holds the Gemini key server-side. The repo and the page contain no AI keys |
| **Bonus:** personality reflects care | Traits (Bouncy, Foodie, Chatty, Grumpy, Clingy…) from the last 48 h of care, plus live stats, species voice, job, keeper notes and track record, all go into every AI reply |
| **Bonus:** public leaderboard | **Sky Arena**: a global board of keepers ranked by their best pet, top pets filterable by job, and a personal board |
| **Bonus:** device sensors | Shake your phone to play; voice input in chat ("wake up" wakes a sleeping pet) |
| **Bonus:** growth stages | Sprout → Junior → Adult → Legend, with size, accessories and an evolution celebration |

---

## How to use it

1. Open **https://tomogptchi-hashiras.web.app** and click **Sign in with Google**.
2. A short **guided tour** flies around your airship, then the **adoption studio** opens.
3. **Adopt**: pick an animal (its themed den appears live on the ship), name it, choose its job, add notes, pick colours, and hatch it.
4. **Care** for it in its den (Care tab): Feed, Charge, Play, Bathe, Nap, Pat. Keep the four bars green. They drop even while you are offline.
5. **Chat** (💬 Chat, or "Chat with …" on the pet panel): ask it to plan your day, explain a topic, write an email, or just talk. Replies come from Gemini and match the pet's job, mood and how well you've cared for it.
6. **Missions** (⭐): finish daily tasks for coins; coins adopt more pets (up to 8).
7. **Leaderboard** (🏆 Sky Arena): see where your best pet ranks globally, the top pets for each job, and your own pets ranked by power, happiness, care, tasks helped, streak or XP.
8. Explore: **Top view** (drag, zoom, rotate), **Walk** mode (WASD or click to move, E to visit a pet), and the **Ark map** in the corner.

**⚡ Power score** = XP + 3 × happiness right now + 20 × streak days. A pet ranks high only if it's looked after today *and* has been worked with over time. Neglected pets slide down the board even while their keeper is away.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript (ES modules), no framework |
| 3D world | **Three.js** (voxel animals, airship, dens, cameras, walk mode), all models built in code |
| Hosting | **Firebase Hosting** |
| Authentication | **Firebase Authentication** (Google sign-in) |
| Database | **Cloud Firestore** with **security rules** (`firestore.rules`) |
| AI | **Gemini via Firebase AI Logic** (`gemini-4-hydrogen`, falling back to `gemini-3.8-flash` and `gemini-3.5-flash-lite`, then offline replies) |
| Optional server | Node.js 22, Express 5, Firebase Admin, Cloud Functions, Anthropic SDK (Claude `claude-opus-5-5`). Ready in `server/` for the Blaze plan |
| Browser APIs | Web Speech (voice input), DeviceMotion (shake to play), Web Audio (sound effects) |

### Architecture

```
Browser (public/)
  main.js / arena.js / world.js      UI, Sky Arena, 3D world
  backend.js                         game rules, Firestore data layer, AI chat
        │
        ├── Firebase Auth             Google sign-in
        ├── Cloud Firestore           users/{uid} (private) · board/{petId} (public leaderboard)
        │     └── firestore.rules     owner-only access, validated stats, names and counters
        └── Firebase AI Logic         Google-hosted proxy → Gemini (key never reaches the browser)
```

The site runs on Firebase's free **Spark** plan. The same game also exists as an Express API (`server/`), which can run as Cloud Functions on the Blaze plan to use Claude instead of Gemini. Switching is one file, `public/js/api.js`.

### Firestore data

```
users/{uid}                          keeper profile, coins, keeper XP
users/{uid}/missions/{date}          daily mission progress
users/{uid}/pets/{petId}             stats, XP, job, notes, care/chat counters, streak
users/{uid}/pets/{petId}/care        care log
users/{uid}/pets/{petId}/chats       chat history (with the model that answered)
users/{uid}/pets/{petId}/events      den diary
board/{petId}                        public leaderboard entry (stats + performance, no notes or chats)
```

---

## Features at a glance

- **Landing site**: live 3D hero, "Meet the herd", "Inside every den", how it works, live leaderboard.
- **Five original animals**, each with a default job, food, voice and a themed den (savanna, grassland, cloud stable, enchanted glade, ember roost). Each den has a shelter, trough, pond and shower, play yard, sun pylon and species extras.
- **Chat app**: pet list, live mood in the header, job-based starter prompts, Markdown replies, copy, voice input, side panel with stats and quick care, AI status badge.
- **Sky Arena leaderboards**: podium, medals, score bars, job filters, personal rankings, and a "you" bar showing how much power you need to pass the next keeper.
- **Daily missions, coins, keeper level, "while you were away" digest, den diary, sound effects.**
- **Adaptive graphics**: quality steps down automatically on slower laptops, and the 3D scene pauses behind popups.

## Original design

The five animals are generic real or mythical creature types, modelled from voxels in code. There are no external art assets, and no copied characters, names or branding. The airship, dens, UI and logo are our own designs.

---

## Run and deploy it yourself

Requires Node.js 22.13+ and the Firebase CLI.

```bash
npm install
npm run copy-vendor            # copies the Three.js browser build into public/vendor/
firebase deploy --only hosting,firestore:rules
```

Firebase console setup (once):

1. **Authentication** → Sign-in method → enable **Google** (and **Anonymous**, for the optional guest login). Add your domain under Authorized domains.
2. **Firestore** → create a database (production mode). Deploying publishes the rules in `firestore.rules`.
3. **AI Logic** → Get started → **Gemini Developer API**. No key goes in the code.
4. Put your project's web config in `public/js/firebase.js`. It is public by design; access is controlled by the rules.

To test locally, serve the `public/` folder with any static server (for example `npx serve public`) and open it on `localhost`.

### Optional: Claude through the Express server

```bash
cp .env.example .env           # add ANTHROPIC_API_KEY (never commit .env)
npm start                      # http://localhost:3000
```

On Firebase (Blaze plan), store the key as a secret (`firebase functions:secrets:set ANTHROPIC_API_KEY`) and deploy `functions`. Without a key, pets answer with simple offline replies.

## Project layout

```
public/
  index.html, css/style.css
  js/main.js       website and app UI: landing, sign-in, tour, adoption, pet panel, chat, missions
  js/arena.js      Sky Arena leaderboards (global, top pets by job, my pets)
  js/backend.js    game rules, Firestore data layer, Gemini chat
  js/firebase.js   Firebase app, Auth and Firestore loader (public web config)
  js/world.js      Three.js sky ark: hull, engines, dens, pets, cameras, tour, walk mode
  js/creatures.js  voxel animals with expressive eyes, stage accessories, people, portraits
  js/sound.js      sound effects
firestore.rules    security rules
server/            optional Express / Cloud Functions version (Claude AI, scheduled decay)
scripts/           Three.js vendor copy, one-time SQLite → Firestore migration
```
