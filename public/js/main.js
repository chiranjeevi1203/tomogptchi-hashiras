// TomoGPTchi Sky Ark: website + game UI controller.
import { World, THEMES, plotCenter } from './world.js';
import { portrait, avatar } from './creatures.js';
import { renderArena, landingBoard } from './arena.js';
import { api } from './api.js';
import { sfx, setSound, soundEnabled } from './sound.js';
import { googleIdToken, firebaseSignOut, friendlyAuthError } from './firebase.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- species presentation ----------------
const EYES = ['#4a2c17', '#7a4a1e', '#2f80ed', '#00b4d8', '#2f9e44', '#8e44ad', '#f4b400', '#e63946'];
const SP = {
  buffalo: { a: '#a1887f', b: '#6d4c41', edge: '#3e2723', soft: '#f3e9e4', ua: '#8d6e63', ub: '#a1887f', colors: ['#5d6170', '#7a5c45', '#3e3a3a', '#8d8f99', '#a0522d', '#4a4e69'] },
  zebra: { a: '#7986cb', b: '#3949ab', edge: '#1a237e', soft: '#e8eaf6', ua: '#3949ab', ub: '#5c6bc0', colors: ['#1d1d24', '#3a2a5c', '#7b2cbf', '#0d3b66', '#b5179e', '#2d6a4f'] },
  pegasus: { a: '#64b5f6', b: '#1e88e5', edge: '#0d47a1', soft: '#e3f2fd', ua: '#1e88e5', ub: '#42a5f5', colors: ['#f4f6fb', '#ffe8f0', '#dceeff', '#fff3cf', '#ddd6ff', '#cfd8dc'] },
  unicorn: { a: '#f78fb3', b: '#c44569', edge: '#8e2d55', soft: '#fde4ef', ua: '#d6336c', ub: '#f06595', colors: ['#fdeefe', '#ffffff', '#e6f7ff', '#fff1c9', '#e9e4ff', '#ffe3ec'] },
  phoenix: { a: '#ffa94d', b: '#e8590c', edge: '#9c2b1c', soft: '#fff0e0', ua: '#e8590c', ub: '#ff922b', colors: ['#e63946', '#ff6b1a', '#c9184a', '#f72585', '#7b2cbf', '#0096c7'] },
};
const SUGGEST = {
  planner: [['Plan my day', 'Help me plan today. I have classes until 3 and want to gym.'], ['Morning routine', 'Build me a simple 30-minute morning routine.'], ['To-do triage', 'Here is my to-do list, help me prioritise it:'], ['Weekly review', 'Walk me through a quick weekly review.']],
  work: [['Prioritise tasks', 'I have 5 tasks due this week. Help me prioritise them.'], ['Write an email', 'Help me write a polite follow-up email to a client.'], ['Meeting prep', 'Help me prepare talking points for a 1:1 with my manager.'], ['Get unstuck', "I'm procrastinating on a big task. Help me start."]],
  study: [['Explain simply', 'Explain recursion like I am 12.'], ['Quiz me', 'Quiz me with 5 questions on photosynthesis.'], ['Study plan', 'Make me a 7-day study plan for my exam.'], ['Summarise', 'Help me summarise my notes into key points.']],
  wellness: [['Quick check-in', "I'm feeling a bit stressed today."], ['Break idea', 'Give me a 5-minute break I can do at my desk.'], ['Sleep tips', 'Help me wind down for better sleep tonight.'], ['Hydration', 'Remind me how much water I should drink and how to keep up.']],
  coach: [['Set a goal', 'Help me set a goal for this month and break it into steps.'], ['Build a habit', 'I want to read every day. How do I make it stick?'], ['Restart', 'I broke my streak. Help me get back on track.'], ['Celebrate', 'I finished something hard today!']],
  companion: [['Say hi', 'Hi! How are you today?'], ['Tell a story', 'Tell me a short story about life on the Sky Ark.'], ['Fun fact', 'Tell me a fun fact.'], ['Cheer me up', 'Can you cheer me up?']],
  custom: [['Say hi', 'Hi! What can you help me with?'], ['My notes', 'What do you remember about the job I gave you?'], ['Plan', 'Help me plan my day.'], ['Cheer me up', 'Can you cheer me up?']],
};
const STAT_INFO = { belly: ['🍎', 'Belly', 'Feed to fill'], energy: ['🔋', 'Energy', 'Charge or nap'], mood: ['💛', 'Mood', 'Play, pat & chat'], shine: ['✨', 'Shine', 'Bath time'] };
const ACTIONS = [
  ['feed', '🍎', 'Feed', '+28 Belly'], ['charge', '⚡', 'Charge', '+32 Energy'], ['play', '⚽', 'Play', '+24 Mood'],
  ['clean', '🫧', 'Bathe', '+35 Shine'], ['nap', '🌙', 'Nap', 'Rest in shelter'], ['pat', '✋', 'Pat', '+8 Mood'],
];
const EXTRA = {
  buffalo: ['🟫', 'Mud wallow & termite mound', 'A cool mud patch for hot savanna days.'],
  zebra: ['🌿', 'Tall grass & log', 'Grass tufts and a fallen log to graze around.'],
  pegasus: ['🏛️', 'Marble columns & fountain', 'Cloud puffs and a sparkling fountain.'],
  unicorn: ['🌈', 'Rainbow arch & crystals', 'Glowing crystals, mushrooms and a rainbow over the pond.'],
  phoenix: ['🔥', 'Ember nest & golden perch', 'Lava cracks, a glowing nest and a perch for sunrise.'],
};
const ALERT = { hungry: '🍎', tired: '🔋', sad: '💧', dirty: '🫧' };
const STAT_COL = (v) => (v > 60 ? 'linear-gradient(#7ee26b,#3fae3a)' : v > 30 ? 'linear-gradient(#ffe066,#f0a500)' : 'linear-gradient(#ff8787,#e03131)');
const STAT_FLAT = (v) => (v > 60 ? '#40c057' : v > 30 ? '#fab005' : '#fa5252');

const state = { meta: null, user: null, pets: [], selected: null, tab: 'care', missions: [], chatPet: null, poll: null, signedIn: false };
const petById = (id) => state.pets.find((p) => p.id === id);
const spMeta = (k) => state.meta?.species?.[k] || {};

// ---------------- toasts ----------------
function toast(msg, kind = '') {
  const t = document.createElement('div'); t.className = `toast ${kind}`; t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3500);
}

// ---------------- world ----------------
const world = new World($('#world'), {
  onPetClick: (id) => { if (petById(id)) { sfx.click(); openPet(id); } },
  onSlotClick: (slot) => { const p = state.pets.find((x) => x.slot === slot); if (p) openPet(p.id); else openAdopt(slot); },
  onNear: (id) => {
    const b = $('#near-prompt');
    const p = id && petById(id);
    b.classList.toggle('hidden', !p);
    if (p) { b.textContent = `💬 Visit ${p.name}  (E)`; b.onclick = () => openPet(p.id); }
  },
  onMode: (m) => {
    $$('#view-switch button').forEach((b) => b.classList.toggle('active', b.dataset.mode === m || (m === 'den' && b.dataset.mode === 'overview')));
    $('#walk-hint').classList.toggle('hidden', m !== 'walk');
    if (m !== 'walk') $('#near-prompt').classList.add('hidden');
  },
});

// Showcase pets for the landing page (all five dens, fully furnished).
const SHOWCASE = [
  ['Bruno', 'buffalo'], ['Stripes', 'zebra'], ['Skye', 'pegasus'], ['Luna', 'unicorn'], ['Blaze', 'phoenix'],
].map(([name, species], i) => ({ id: -(i + 1), slot: i, name, species, color: '', eye: '', stage: i === 4 ? 'legend' : 'adult', asleep: false, expression: 'happy', stats: { belly: 90, energy: 90, mood: 90, shine: 90 } }));

async function boot() {
  try { state.meta = await api('/meta'); } catch { toast('Could not load the Sky Ark', 'bad'); return; }
  SHOWCASE.forEach((p) => { p.color = state.meta.species[p.species].color; p.eye = state.meta.species[p.species].eye; });
  world.setPets(SHOWCASE);
  world.landing(); world.setInset(Math.min(620, window.innerWidth * 0.42), 0);
  renderHerd();
  loadLandingBoard();
  try {
    const me = await api('/me');
    state.signedIn = true; state.user = me.user;
    $$('[data-signin]').forEach((b) => { if (!b.classList.contains('btn-google')) b.textContent = 'Enter your Sky Ark'; });
    $('.btn-google.landing-only').lastChild.textContent = 'Enter your Sky Ark';
  } catch { /* not signed in */ }
}
boot();

window.addEventListener('scroll', () => { if (document.body.classList.contains('mode-landing')) world.paused = window.scrollY > window.innerHeight * 1.05; }, { passive: true });

// ---------------- landing ----------------
function renderHerd() {
  const el = $('#herd-cards');
  el.innerHTML = Object.entries(state.meta.species).map(([k, s]) => `
    <article class="herd-card" style="--a:${SP[k].a};--b:${SP[k].b};--edge:${SP[k].edge}" data-signin>
      <img src="${portrait(k, s.color, s.eye, 'love', 260)}" alt="${esc(s.name)}" loading="lazy" />
      <h3>${esc(s.name)}</h3>
      <span class="job">${esc(state.meta.roles[s.role])}</span>
      <p>${esc(s.blurb)}</p>
    </article>`).join('');
  bindSignin();
}
async function loadLandingBoard() {
  try { $('#landing-board').innerHTML = landingBoard(await api('/leaderboard')); }
  catch { $('#landing-board').innerHTML = '<p class="center">Leaderboard unavailable.</p>'; }
}

function bindSignin() { $$('[data-signin]').forEach((b) => { b.onclick = () => (state.signedIn ? enterApp() : openSignin()); }); }
bindSignin();
$('#brand').addEventListener('click', (e) => { e.preventDefault(); if (document.body.classList.contains('mode-app')) { closeChat(); closePanel(); world.setMode('overview'); } else window.scrollTo({ top: 0 }); });

function openSignin() {
  openModal(`<div class="signin">
    <h2>Welcome, Keeper!</h2>
    <p>Sign in to get your own Sky Ark and adopt your first pet. Your pets are saved to your Google account.</p>
    <button class="btn btn-google" id="si-google"><svg viewBox="0 0 48 48" width="22" height="22"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg><span>Continue with Google</span></button>
    <div class="error" id="si-err"></div>
    <details class="si-demo"><summary>Just looking? Try a demo keeper</summary>
      <input id="si-name" maxlength="12" placeholder="Keeper name (optional)" />
      <button class="btn btn-ghost-dark small" id="si-guest">Start demo</button>
      <small>Demo keepers are saved in this browser only.</small></details></div>`);
  const done = () => { closeModal(); state.signedIn = true; enterApp(); };
  $('#si-google').onclick = async () => {
    const b = $('#si-google'); b.disabled = true; $('#si-err').textContent = '';
    b.querySelector('span').textContent = 'Waiting for Google…';
    try {
      const idToken = await googleIdToken();
      b.querySelector('span').textContent = 'Signing you in…';
      await api('/auth/google', { method: 'POST', body: { idToken } });
      done();
    } catch (err) {
      $('#si-err').textContent = err.code ? friendlyAuthError(err) : err.message;
      b.disabled = false; b.querySelector('span').textContent = 'Continue with Google';
    }
  };
  $('#si-guest').onclick = async () => {
    try { await api('/auth/guest', { method: 'POST', body: { name: $('#si-name').value } }); done(); }
    catch (err) { $('#si-err').textContent = err.message; }
  };
}

// ---------------- entering the app ----------------
async function enterApp() {
  let data;
  try { data = await api('/me?since=' + (Number(localStorage.getItem('tgt_last_seen')) || 0)); }
  catch { state.signedIn = false; return openSignin(); }
  sfx.hatch();
  document.body.classList.replace('mode-landing', 'mode-app');
  window.scrollTo(0, 0);
  $('#landing').classList.add('hidden'); $('#app').classList.remove('hidden');
  world.paused = false; world.setInset(0, 0);
  state.user = data.user; state.missions = data.missions; state.pets = data.pets;
  world.setPets(state.pets);
  world.setMode('overview');
  renderHud(); renderRoster();
  const first = !state.pets.length && !localStorage.getItem('tgt_toured');
  if (first) setTimeout(startTour, 900);
  else if (!state.pets.length) setTimeout(() => openAdopt(0), 900);
  else {
    toast(`Welcome back, ${state.user.displayName}!`, 'good');
    const last = Number(localStorage.getItem('tgt_last_seen')) || 0;
    if (last && data.events?.length) data.events.slice(0, 4).forEach((e, i) => setTimeout(() => toast(`While you were away: ${e.message}`), 1200 + i * 900));
  }
  localStorage.setItem('tgt_last_seen', Date.now());
  clearInterval(state.poll); state.poll = setInterval(refresh, 30_000);
  document.onvisibilitychange = () => { if (!document.hidden && state.signedIn) refresh(); };
  initSensors();
}

async function refresh() {
  if (document.hidden) return; // nothing to update while the tab is in the background
  try {
    const d = await api('/me');
    state.user = d.user; state.missions = d.missions;
    d.pets.forEach((p) => updatePet(p, false));
    renderHud(); renderRoster();
    localStorage.setItem('tgt_last_seen', Date.now());
  } catch (err) { if (err.status === 401) location.reload(); }
}
function updatePet(p, rerenderRoster = true) {
  const i = state.pets.findIndex((x) => x.id === p.id);
  const prev = state.pets[i];
  if (i >= 0) state.pets[i] = p; else state.pets.push(p);
  world.setPets(state.pets);
  if (prev && prev.stage !== p.stage) world.perform(p.id, 'evolve');
  if (rerenderRoster) renderRoster();
  if (state.selected === p.id) renderPanel();
  if (state.chatPet === p.id) renderChatChrome();
}

// ---------------- HUD / nav ----------------
function renderHud() {
  const u = state.user;
  $('#keeper-name').textContent = u.displayName || u.username;
  const pi = $('#profile-initial');
  if (u.photoUrl) pi.innerHTML = `<img src="${esc(u.photoUrl)}" alt="" referrerpolicy="no-referrer" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block" />`;
  else pi.textContent = (u.displayName || u.username)[0].toUpperCase();
  $('#keeper-level').textContent = 1 + Math.floor(u.keeperXp / 100);
  const cc = $('#coin-count');
  if (cc.textContent !== String(u.coins)) { cc.textContent = u.coins; const c = $('.chip.coins'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
  $('#btn-sound').classList.toggle('on', soundEnabled());
  $('#mission-dot').classList.toggle('hidden', !state.missions.some((m) => m.progress >= m.goal && !m.claimed));
}
$('#btn-sound').onclick = () => { setSound(!soundEnabled()); renderHud(); };
$('#profile-btn').onclick = (e) => { e.stopPropagation(); $('#profile-menu').classList.toggle('hidden'); };
document.addEventListener('click', () => $('#profile-menu').classList.add('hidden'));
$('#btn-logout').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); await firebaseSignOut(); location.reload(); };
$('#btn-replay-tour').onclick = () => { closeChat(); closePanel(); startTour(); };
$('#btn-help').onclick = openHelp;
$$('.nav-tab').forEach((b) => b.addEventListener('click', () => {
  sfx.click();
  const v = b.dataset.view;
  if (v === 'ark') { closeChat(); setNav('ark'); }
  if (v === 'chat') openChat(state.chatPet || state.selected || state.pets[0]?.id);
  if (v === 'missions') openMissions();
  if (v === 'leaders') openLeaderboard();
}));
function setNav(v) { $$('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.view === v)); }

$$('#view-switch button').forEach((b) => b.addEventListener('click', () => {
  sfx.click(); closePanel(true); b.blur(); document.activeElement?.blur?.();
  if (b.dataset.mode === 'tour') return startTour(true);
  world.setMode(b.dataset.mode);
  if (b.dataset.mode === 'walk') toast('You are the zookeeper! Walk into a den to visit a pet.');
}));

// ---------------- roster ----------------
function renderRoster() {
  const el = $('#roster');
  el.innerHTML = state.pets.map((p) => `
    <button class="r-card ${state.selected === p.id ? 'active' : ''}" data-id="${p.id}" title="${esc(p.name)}">
      ${ALERT[p.expression] ? `<span class="alert">${ALERT[p.expression]}</span>` : p.asleep ? '<span class="alert">💤</span>' : ''}
      <img src="${avatar(p.species, p.color, p.eye, p.expression, 128)}" alt="" />
      <b>${esc(p.name)}</b>
      <div class="mini">${['belly', 'energy', 'mood', 'shine'].map((k) => `<i style="--v:${p.stats[k]}%;--c:${STAT_FLAT(p.stats[k])}"></i>`).join('')}</div>
    </button>`).join('') + (state.pets.length < 8 ? '<button class="r-card r-add" id="r-add"><big>＋</big>Adopt</button>' : '');
  $$('.r-card[data-id]', el).forEach((b) => (b.onclick = () => { sfx.click(); openPet(b.dataset.id); }));
  $('#r-add')?.addEventListener('click', () => openAdopt());
}

// ---------------- minimap ----------------
const mm = $('#minimap'), mg = mm.getContext('2d');
function drawMinimap() {
  const d = world.mapData(); if (!d.bounds) return;
  const { zF, zB } = d.bounds;
  const x0 = -18, x1 = 18, z0 = zF + 14, z1 = zB - 3;
  const sx = (x) => ((x - x0) / (x1 - x0)) * mm.width, sz = (z) => ((z0 - z) / (z0 - z1)) * mm.height;
  mg.clearRect(0, 0, mm.width, mm.height);
  mg.fillStyle = '#2c3e73'; mg.beginPath();
  mg.moveTo(sx(-16), sz(zB)); mg.lineTo(sx(16), sz(zB)); mg.lineTo(sx(16), sz(zF)); mg.lineTo(sx(0), sz(zF + 13.5)); mg.lineTo(sx(-16), sz(zF)); mg.closePath(); mg.fill();
  mg.strokeStyle = '#f2c14e'; mg.lineWidth = 2; mg.stroke();
  mg.fillStyle = '#9aa5c0'; mg.fillRect(sx(-15), sz(zF), sx(15) - sx(-15), sz(zB) - sz(zF));
  mg.fillStyle = '#e6dac5'; mg.fillRect(sx(-3.2), sz(zF + 8), sx(3.2) - sx(-3.2), sz(zB) - sz(zF + 8));
  d.dens.forEach((den) => {
    const T = den.species ? THEMES[den.species] : null;
    mg.fillStyle = T ? T.ground[0] : '#b9c9a8';
    mg.fillRect(sx(den.x - 5.5), sz(den.z + 5.5), sx(den.x + 5.5) - sx(den.x - 5.5), sz(den.z - 5.5) - sz(den.z + 5.5));
    mg.strokeStyle = T ? T.wall[0] : '#8b7a66'; mg.lineWidth = 2; mg.strokeRect(sx(den.x - 5.5), sz(den.z + 5.5), sx(den.x + 5.5) - sx(den.x - 5.5), sz(den.z - 5.5) - sz(den.z + 5.5));
    if (!den.species) { mg.fillStyle = '#2f9e44'; mg.font = 'bold 14px sans-serif'; mg.textAlign = 'center'; mg.fillText('+', sx(den.x), sz(den.z) + 5); }
  });
  d.pets.forEach((p) => {
    const real = petById(p.id); if (!real) return;
    mg.fillStyle = '#111'; mg.fillRect(sx(p.x) - 4, sz(p.z) - 4, 8, 8);
    mg.fillStyle = SP[real.species].a; mg.fillRect(sx(p.x) - 3, sz(p.z) - 3, 6, 6);
    if (ALERT[p.expr]) { mg.fillStyle = '#ff3b3b'; mg.beginPath(); mg.arc(sx(p.x) + 5, sz(p.z) - 6, 3, 0, 7); mg.fill(); }
  });
  if (d.keeper) { mg.fillStyle = '#2f9e44'; mg.beginPath(); mg.arc(sx(d.keeper.x), sz(d.keeper.z), 4.5, 0, 7); mg.fill(); mg.strokeStyle = '#fff'; mg.stroke(); }
  const w = (d.cam.dist * 0.55) / (x1 - x0) * mm.width;
  mg.strokeStyle = '#fff'; mg.lineWidth = 1.5; mg.strokeRect(sx(d.cam.x) - w / 2, sz(d.cam.z) - w / 2.6, w, w / 1.3);
  mm._map = { sx, sz, x0, x1, z0, z1 };
}
setInterval(() => { if (document.body.classList.contains('mode-app') && !world.paused) drawMinimap(); }, 200);
mm.addEventListener('click', (e) => {
  const r = mm.getBoundingClientRect(), M = mm._map; if (!M) return;
  const x = M.x0 + ((e.clientX - r.left) / r.width) * (M.x1 - M.x0), z = M.z0 - ((e.clientY - r.top) / r.height) * (M.z0 - M.z1);
  for (let s = 0; s < world.slots; s++) { const c = plotCenter(s); if (Math.abs(c.x - x) < 5.5 && Math.abs(c.z - z) < 5.5) { const p = state.pets.find((q) => q.slot === s); return p ? openPet(p.id) : openAdopt(s); } }
  world.mode = 'overview'; world.goal.target.set(x, 0, z);
});

// ---------------- pet panel ----------------
function openPet(id) {
  const p = petById(id); if (!p) return;
  closeAdopt();
  state.selected = id;
  if (world.mode !== 'walk') world.focusPet(id);
  $('#pet-panel').classList.remove('hidden'); world.setInset(0, 430);
  switchTab(state.tab);
  renderPanel(); renderRoster(); loadDiary();
}
function closePanel(keepCamera = false) {
  if (!state.selected) return;
  state.selected = null; $('#pet-panel').classList.add('hidden'); world.setInset(0, 0);
  if (!keepCamera && world.mode !== 'walk') world.setMode('overview');
  renderRoster();
}
$('#pp-close').onclick = () => closePanel();
$('#pp-chat').onclick = () => openChat(state.selected);
$$('.pp-tabs button').forEach((b) => (b.onclick = () => { sfx.click(); switchTab(b.dataset.tab); }));
function switchTab(tab) {
  state.tab = tab;
  $$('.pp-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.pet-panel .pp-body').forEach((b) => b.classList.toggle('hidden', b.dataset.body !== tab));
  if (tab === 'custom') renderCustomize();
  if (tab === 'den') loadDiary();
}
const VIBE = { thriving: 'is thriving! 🌟', okay: 'is doing okay.', down: 'is feeling a bit down.', miserable: 'is miserable and needs you!' };
const EXPR_TEXT = { hungry: 'is hungry 🍎', tired: 'is running low on energy 🔋', sad: 'is sad and lonely 💧', dirty: 'needs a bath 🫧', sleep: 'is asleep 💤', love: 'feels loved ❤️', happy: 'is happy 😊' };
function statRows(p) {
  return Object.entries(STAT_INFO).map(([k, [ic, nm, hint]]) => `
    <div class="stat ${p.stats[k] < 30 ? 'low' : ''}"><span class="ic">${ic}</span>
      <div><div class="nm">${nm}<small>${hint}</small></div><div class="bar"><i style="width:${p.stats[k]}%;background:${STAT_COL(p.stats[k])}"></i></div></div>
      <span class="val">${p.stats[k]}</span></div>`).join('');
}
function actionButtons(p, compact = false) {
  return ACTIONS.map(([a, ic, label, eff]) => `<button class="act" data-action="${a}"><i>${a === 'nap' && p.asleep ? '☀️' : ic}</i><b>${a === 'nap' && p.asleep ? 'Wake' : label}</b>${compact ? '' : `<small>${a === 'nap' && p.asleep ? 'Wake up' : eff}</small>`}</button>`).join('');
}
function renderPanel() {
  const p = petById(state.selected); if (!p) return closePanel();
  const S = SP[p.species];
  const panel = $('#pet-panel'); panel.style.setProperty('--pa', S.b); panel.style.setProperty('--pb', S.a);
  $('#pp-avatar').src = avatar(p.species, p.color, p.eye, p.asleep ? 'sleep' : p.expression, 168);
  $('#pp-name').textContent = p.name;
  $('#pp-species').textContent = p.speciesName;
  $('#pp-job').textContent = p.roleLabel;
  $('#pp-chat-name').textContent = p.name;
  $('#pp-stage').textContent = p.stageLabel;
  const pct = p.nextStageXp ? ((p.xp - p.stageXp) / (p.nextStageXp - p.stageXp)) * 100 : 100;
  $('#pp-xp').style.width = `${Math.min(100, pct)}%`;
  $('#pp-xp-text').textContent = p.nextStageXp ? `${p.xp}/${p.nextStageXp} XP` : 'MAX';
  $('#pp-power').innerHTML = `<b>⚡ ${p.power ?? 0}</b><span>🔥 ${p.streak || 0}d</span><span>💬 ${p.chatsTotal || 0}</span><span>🍎 ${p.careTotal || 0}</span><em>🏆 ›</em>`;
  $('#pp-power').onclick = () => openLeaderboard('mine');
  $('#pp-mood').textContent = `${p.name} ${p.asleep ? EXPR_TEXT.sleep : EXPR_TEXT[p.expression] || ''} · overall ${VIBE[p.personality.vibe]}`;
  $('#pp-stats').innerHTML = statRows(p);
  $('#pp-actions').innerHTML = actionButtons(p);
  $$('#pp-actions .act').forEach((b) => (b.onclick = () => doAction(p.id, b.dataset.action, b)));
  $('#pp-traits').innerHTML = p.personality.traits.map((t) => `<span class="trait">${esc(t)}</span>`).join('');
  // den tab
  const T = THEMES[p.species];
  $('#den-title').textContent = `${p.name}'s ${T.name}`;
  const food = spMeta(p.species).food || 'food';
  const feats = [
    ['🏠', 'Shelter & straw bed', 'Naps restore Energy over time.', 'nap', p.asleep ? 'Wake' : 'Nap'],
    ['🌾', 'Feeding trough & hay', `Serves ${food}.`, 'feed', 'Feed'],
    ['💧', 'Pond & shower', 'A splash restores Shine.', 'clean', 'Bathe'],
    ['⚽', 'Play yard & tyre swing', 'Chasing the ball lifts Mood.', 'play', 'Play'],
    ['🔋', 'Sun pylon', 'Recharges the AI-core collar.', 'charge', 'Charge'],
    [...EXTRA[p.species], null, null],
  ];
  $('#den-list').innerHTML = feats.map(([i, n, d, a, l]) => `<li><i>${i}</i><div><b>${n}</b><span>${esc(d)}</span></div>${a ? `<button class="btn btn-green small" data-action="${a}">${l}</button>` : '<span></span>'}</li>`).join('');
  $$('#den-list [data-action]').forEach((b) => (b.onclick = () => doAction(p.id, b.dataset.action)));
}
async function loadDiary() {
  const id = state.selected; if (!id) return;
  try {
    const { events } = await api(`/pets/${id}/events`);
    if (id !== state.selected) return;
    const icons = { hungry: '🍎', tired: '🔋', sad: '💧', dirty: '🫧', lonely: '🚪', evolve: '✨', hatch: '🥚' };
    $('#pp-diary').innerHTML = events.length ? events.map((e) => `<li><span>${icons[e.kind] || '•'}</span><span>${esc(e.message)}</span><time>${ago(e.at)}</time></li>`).join('') : '<li><span>☁️</span><span>Nothing yet. Life in the clouds is calm.</span></li>';
  } catch { /* ignore */ }
}
const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`; };

async function doAction(id, action, btn) {
  if (btn) { btn.classList.add('cool'); setTimeout(() => btn.classList.remove('cool'), 1000); }
  try {
    const r = await api(`/pets/${id}/action`, { method: 'POST', body: { action } });
    sfx[action === 'clean' ? 'clean' : action]?.();
    world.perform(id, action);
    state.user = r.user;
    toast(r.message, r.evolved ? 'epic' : 'good');
    if (r.evolved) sfx.evolve();
    state.missions.forEach((m) => { if (m.key === action) m.progress = Math.min(m.goal, m.progress + 1); });
    updatePet(r.pet); renderHud();
    if (state.selected === id && state.tab === 'den') loadDiary();
  } catch (err) { sfx.error(); toast(err.message, 'bad'); }
}

// ---------------- customize ----------------
let draft = {};
function renderCustomize() {
  const p = petById(state.selected); if (!p) return;
  draft = { color: p.color, eye: p.eye };
  $('#cu-name').value = p.name; $('#cu-notes').value = p.roleNotes || '';
  $('#cu-role').innerHTML = Object.entries(state.meta.roles).map(([k, v]) => `<option value="${k}" ${k === p.role ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const sw = (list, cur, key) => list.map((c) => `<span class="sw ${c === cur ? 'sel' : ''}" data-${key}="${c}" style="background:${c}"></span>`).join('');
  $('#cu-colors').innerHTML = sw([...new Set([p.color, ...SP[p.species].colors])], p.color, 'c');
  $('#cu-eyes').innerHTML = sw([...new Set([p.eye, ...EYES])], p.eye, 'e');
  const preview = () => { $('#cu-preview').src = portrait(p.species, draft.color, draft.eye, 'love', 340); };
  preview();
  $$('#cu-colors .sw').forEach((s) => (s.onclick = () => { $$('#cu-colors .sw').forEach((x) => x.classList.remove('sel')); s.classList.add('sel'); draft.color = s.dataset.c; preview(); sfx.click(); }));
  $$('#cu-eyes .sw').forEach((s) => (s.onclick = () => { $$('#cu-eyes .sw').forEach((x) => x.classList.remove('sel')); s.classList.add('sel'); draft.eye = s.dataset.e; preview(); sfx.click(); }));
}
$('#cu-save').onclick = async () => {
  try {
    const r = await api(`/pets/${state.selected}`, { method: 'PATCH', body: { name: $('#cu-name').value, role: $('#cu-role').value, roleNotes: $('#cu-notes').value, color: draft.color, eye: draft.eye } });
    updatePet(r.pet); sfx.coin(); toast('Saved! Looking good.', 'good');
  } catch (err) { toast(err.message, 'bad'); }
};
$('#cu-release').onclick = async () => {
  const p = petById(state.selected);
  if (!confirm(`Release ${p.name} into the clouds? This can't be undone.`)) return;
  await api(`/pets/${p.id}`, { method: 'DELETE' });
  state.pets = state.pets.filter((x) => x.id !== p.id);
  closePanel(); world.setPets(state.pets); renderRoster();
  toast(`${p.name} flew off to explore the sky. Goodbye!`);
};

// ---------------- adoption studio ----------------
const adopt = { slot: 0, species: null, color: null, eye: null, step: 1 };
function freeSlot() { const used = new Set(state.pets.map((p) => p.slot)); let s = 0; while (used.has(s)) s++; return s; }
function openAdopt(slot = freeSlot()) {
  if (state.pets.length >= state.meta.maxPets) return toast('Your Sky Ark is full!', 'bad');
  closePanel(true); closeChat();
  Object.assign(adopt, { slot, species: null, step: 1 });
  world.focusSlot(slot, true);
  $('#adopt').classList.remove('hidden'); world.setInset(580, 0);
  renderAdopt();
}
function closeAdopt() {
  if ($('#adopt').classList.contains('hidden')) return;
  $('#adopt').classList.add('hidden'); world.setInset(0, 0);
  world.previewDen(adopt.slot, null);
}
$('#adopt-close').onclick = () => { closeAdopt(); world.setMode('overview'); };
function setStep(n) { adopt.step = n; $$('.adopt-steps span').forEach((s) => s.classList.toggle('on', Number(s.dataset.s) <= n)); }
function renderAdopt() {
  const body = $('#adopt-body');
  const cost = state.pets.length ? state.meta.hatchCost : 0;
  if (adopt.step === 1) {
    setStep(1);
    $('#adopt-title').textContent = state.pets.length ? 'Adopt another pet' : 'Adopt your first pet';
    body.innerHTML = `
      <div class="adopt-hint">👉 Pick an animal. Its den appears on the Ark on the right, fully furnished for that species.</div>
      <div class="pick-grid">${Object.entries(state.meta.species).map(([k, s]) => `
        <button class="pick ${adopt.species === k ? 'sel' : ''}" data-sp="${k}" style="--a:${SP[k].a};--b:${SP[k].b};--edge:${SP[k].edge}">
          <img src="${portrait(k, s.color, s.eye, 'happy', 180)}" alt="" />
          <div><b>${esc(s.name)}</b><span class="job">${esc(state.meta.roles[s.role])}</span><p>${esc(s.blurb)}</p></div>
        </button>`).join('')}</div>
      <div class="adopt-foot"><span class="muted">${cost ? `Costs ${cost} coins · you have ${state.user.coins}` : 'Your first pet is free!'}</span>
        <button class="btn btn-green" id="ad-next" ${adopt.species ? '' : 'disabled'}>Next: personalize →</button></div>`;
    $$('.pick', body).forEach((b) => (b.onclick = () => {
      sfx.click();
      adopt.species = b.dataset.sp;
      const s = state.meta.species[adopt.species];
      adopt.color = s.color; adopt.eye = s.eye; adopt.role = s.role; adopt.name = '';
      $$('.pick', body).forEach((x) => x.classList.toggle('sel', x === b));
      $('#ad-next').disabled = false;
      world.previewDen(adopt.slot, adopt.species, adopt.color, adopt.eye);
    }));
    $('#ad-next').onclick = () => { adopt.step = 2; renderAdopt(); };
  } else if (adopt.step === 2) {
    setStep(2);
    const s = state.meta.species[adopt.species];
    body.innerHTML = `
      <div class="adopt-preview"><img id="ad-img" alt="" /><div><b>${esc(s.name)}</b><p class="muted">${esc(s.blurb)}</p></div></div>
      <label class="field">Name<input id="ad-name" maxlength="18" placeholder="e.g. Mochi, Thunder, Ziggy" value="${esc(adopt.name || '')}" /></label>
      <label class="field">Job <small class="muted">(what your pet helps you with)</small><select id="ad-role">${Object.entries(state.meta.roles).map(([k, v]) => `<option value="${k}" ${k === adopt.role ? 'selected' : ''}>${esc(v)}${k === s.role ? ' (recommended)' : ''}</option>`).join('')}</select></label>
      <label class="field">Notes for your pet <small class="muted">(optional)</small><textarea id="ad-notes" rows="2" maxlength="500" placeholder="e.g. I'm a 2nd-year CS student. Keep me focused and remind me to take breaks.">${esc(adopt.notes || '')}</textarea></label>
      <div class="field"><span>Coat colour</span><div class="swatches" id="ad-colors">${SP[adopt.species].colors.map((c) => `<span class="sw ${c === adopt.color ? 'sel' : ''}" data-c="${c}" style="background:${c}"></span>`).join('')}</div></div>
      <div class="field"><span>Eye colour</span><div class="swatches" id="ad-eyes">${[...new Set([s.eye, ...EYES])].map((c) => `<span class="sw ${c === adopt.eye ? 'sel' : ''}" data-e="${c}" style="background:${c}"></span>`).join('')}</div></div>
      <div class="error" id="ad-err"></div>
      <div class="adopt-foot"><button class="btn btn-ghost-dark" id="ad-back">← Back</button><button class="btn btn-gold" id="ad-go">🥚 Hatch ${esc(s.name)}</button></div>`;
    const prev = () => { $('#ad-img').src = portrait(adopt.species, adopt.color, adopt.eye, 'love', 280); world.previewStyle(adopt.color, adopt.eye); };
    prev();
    $$('#ad-colors .sw').forEach((x) => (x.onclick = () => { adopt.color = x.dataset.c; $$('#ad-colors .sw').forEach((y) => y.classList.toggle('sel', y === x)); prev(); sfx.click(); }));
    $$('#ad-eyes .sw').forEach((x) => (x.onclick = () => { adopt.eye = x.dataset.e; $$('#ad-eyes .sw').forEach((y) => y.classList.toggle('sel', y === x)); prev(); sfx.click(); }));
    const keep = () => { adopt.name = $('#ad-name').value; adopt.role = $('#ad-role').value; adopt.notes = $('#ad-notes').value; };
    $('#ad-back').onclick = () => { keep(); adopt.step = 1; renderAdopt(); };
    $('#ad-go').onclick = () => { keep(); if (!adopt.name.trim()) { $('#ad-err').textContent = 'Give your pet a name first!'; $('#ad-name').focus(); return; } hatch(); };
    $('#ad-name').focus();
  }
}
async function hatch() {
  setStep(3);
  const s = state.meta.species[adopt.species], S = SP[adopt.species];
  const fx = $('#hatch-fx');
  fx.innerHTML = `<div class="hatch-stage"><h2>Hatching ${esc(adopt.name)}…</h2><div class="egg shake" id="egg" style="--ea:${S.a};--eb:${S.b}"><div class="crack"></div></div><p>Tap tap tap…</p></div>`;
  fx.classList.remove('hidden');
  for (let i = 0; i < 4; i++) { sfx.crack(); await wait(420); if (i === 2) $('#egg .crack').style.opacity = 1; }
  try {
    const r = await api('/pets/hatch', { method: 'POST', body: { species: adopt.species, name: adopt.name, role: adopt.role, roleNotes: adopt.notes, color: adopt.color, eye: adopt.eye, slot: adopt.slot } });
    $('#egg').classList.replace('shake', 'burst'); sfx.hatch();
    await wait(450);
    fx.innerHTML = `<div class="hatch-stage"><div class="rays"></div><h2>Meet ${esc(r.pet.name)} the ${esc(s.name)}!</h2>
      <img class="reveal-img" src="${portrait(r.pet.species, r.pet.color, r.pet.eye, 'love', 420)}" alt="" />
      <p style="font-weight:800;font-size:18px">Job: ${esc(r.pet.roleLabel)} · moving into the ${esc(THEMES[r.pet.species].name)}</p>
      <button class="btn btn-gold btn-xl" id="hx-go">Show me the den →</button></div>`;
    $('#hx-go').onclick = () => {
      fx.classList.add('hidden');
      $('#adopt').classList.add('hidden'); world.setInset(0, 0);
      state.user.coins -= r.cost; renderHud();
      updatePet(r.pet);
      state.tab = 'den'; openPet(r.pet.id);
      setTimeout(() => world.perform(r.pet.id, 'pat'), 600);
      toast(`${r.pet.name} moved in! Try each thing in the den.`, 'good');
    };
  } catch (err) {
    fx.classList.add('hidden'); setStep(2); sfx.error(); toast(err.message, 'bad');
  }
}

// ---------------- welcome tour ----------------
function startTour(manual = false) {
  closeAdopt();
  const b = world.bounds, mid = (b.zF + b.zB) / 2;
  const spare = freeSlot(), sc = plotCenter(Math.min(spare, world.slots - 1));
  const stops = [
    { x: 0, z: b.zF + 5, dist: 34, pol: 1.0, az: 0.6, title: 'Welcome aboard the Sky Ark!', text: 'This flying zoo is your home base. The Keeper Lodge sits at the bow, and everything here is yours to look after.' },
    { x: 0, z: mid, dist: 40, pol: 0.95, az: -0.25, title: 'The boardwalk', text: 'Visitors stroll the boardwalk between the dens. Gold railings and a navy hull keep everyone safely on board.' },
    { x: sc.x * 0.8, z: sc.z, dist: 22, pol: 0.9, az: sc.side < 0 ? -0.6 : 0.6, title: 'Every pet gets a walled den', text: 'Each den has a shelter, feeding trough, pond, play yard and sun pylon. This plot is ready for adoption.' },
    { x: 22, y: 0, z: b.zF - 4, dist: 19, pol: 1.08, az: -1.15, title: 'Propellers keep you flying', text: 'Engines run day and night, and your pets keep living even when you are away. Their needs change in real time.' },
    { x: 0, z: mid + 3, dist: 46 + world.rows * 10, pol: 0.86, az: -0.62, title: 'You are the zookeeper', text: 'Use Top view to see everything, Walk to explore on foot, and click any pet to care for it or chat. Let\'s adopt your first pet!' },
  ];
  const card = $('#tour-card');
  card.classList.remove('hidden');
  world.tour(stops.map((s) => ({ ...s, time: 9 })), (i, s) => {
    $('#tour-step').textContent = `TOUR · ${i + 1} / ${stops.length}`;
    $('#tour-title').textContent = s.title; $('#tour-text').textContent = s.text;
    $('#tour-next').textContent = i === stops.length - 1 ? (state.pets.length ? 'Done' : 'Adopt a pet →') : 'Next →';
  }, () => {
    card.classList.add('hidden');
    localStorage.setItem('tgt_toured', '1');
    world.setMode('overview');
    if (!state.pets.length && !manual) setTimeout(() => openAdopt(0), 400);
  });
  $('#tour-next').onclick = () => { sfx.click(); world.tourT = 0; };
  $('#tour-skip').onclick = () => { world.skipTour(); };
}

// ---------------- chat app ----------------
function openChat(id) {
  if (!state.pets.length) { toast('Adopt a pet first, then you can chat with it!'); return openAdopt(); }
  state.chatPet = id || state.pets[0].id;
  closeAdopt();
  $('#chat-app').classList.remove('hidden'); world.paused = true; setNav('chat');
  renderChatList(); renderChatChrome(); loadThread();
  setTimeout(() => $('#ca-input').focus(), 50);
}
function closeChat() {
  if ($('#chat-app').classList.contains('hidden')) return;
  $('#ca-input').blur(); $('#chat-app').classList.add('hidden'); world.paused = false; setNav('ark');
}
$('#ca-back').onclick = () => { closeChat(); };
$('#ca-adopt').onclick = () => openAdopt();
function renderChatList() {
  $('#ca-list').innerHTML = state.pets.map((p) => `
    <button class="ca-item ${p.id === state.chatPet ? 'active' : ''}" data-id="${p.id}">
      <img src="${avatar(p.species, p.color, p.eye, p.expression, 96)}" alt="" />
      <div><b>${esc(p.name)}</b><small>${esc(p.roleLabel)} · ${esc(p.speciesName)}</small></div></button>`).join('');
  $$('.ca-item').forEach((b) => (b.onclick = () => { state.chatPet = b.dataset.id; renderChatList(); renderChatChrome(); loadThread(); }));
}
function renderChatChrome() {
  const p = petById(state.chatPet); if (!p) return;
  const S = SP[p.species];
  const app = $('#chat-app');
  app.style.setProperty('--soft', S.soft); app.style.setProperty('--ua', S.ua); app.style.setProperty('--ub', S.ub);
  const statusCol = p.asleep ? '#868e96' : p.happiness > 60 ? '#2f9e44' : p.happiness > 35 ? '#f08c00' : '#e03131';
  $('#ca-top').innerHTML = `<img src="${avatar(p.species, p.color, p.eye, p.asleep ? 'sleep' : p.expression, 96)}" alt="" />
    <div><h3>${esc(p.name)}</h3><small class="status" style="--sc:${statusCol}">${esc(p.roleLabel)} · ${p.asleep ? 'asleep' : EXPR_TEXT[p.expression]?.replace(/^is /, '') || 'happy'}</small></div>
    <span class="sp"></span><span id="ai-badge"></span>
    <button class="btn btn-ghost-dark small" id="ca-den">🏠 Visit den</button>`;
  $('#ca-den').onclick = () => { closeChat(); openPet(p.id); };
  renderAiBadge();
  $('#ca-info').innerHTML = `
    <div class="card" style="--a:${S.a};--b:${S.b};--edge:${S.edge}"><img src="${portrait(p.species, p.color, p.eye, p.asleep ? 'sleep' : p.expression, 300)}" alt="" /><b>${esc(p.name)}</b>${esc(p.speciesName)} · ${esc(p.stageLabel)}</div>
    <h4>How ${esc(p.name)} feels</h4><div class="stats">${statRows(p)}</div>
    <h4>Quick care</h4><div class="quick actions">${actionButtons(p, true)}</div>
    <h4>Personality</h4><div class="traits">${p.personality.traits.map((t) => `<span class="trait">${esc(t)}</span>`).join('')}</div>
    ${p.roleNotes ? `<h4>Your notes</h4><div class="notes">${esc(p.roleNotes)}</div>` : ''}`;
  $$('#ca-info .act').forEach((b) => (b.onclick = () => doAction(p.id, b.dataset.action, b)));
  $('#ca-input').placeholder = p.asleep ? `${p.name} is asleep. Say "wake up!"` : `Message ${p.name}…`;
}
function renderAiBadge() {
  const el = $('#ai-badge'); if (!el) return;
  const on = state.meta.ai.enabled;
  el.className = `ai-badge ${on ? 'on' : ''}`;
  el.textContent = on ? `🧠 ${state.meta.ai.model ? state.meta.ai.model.replace(/^gemini-/, 'Gemini ') : 'Gemini AI'}` : '💤 Simple replies';
  el.title = on ? 'Replies come from Gemini through Firebase AI Logic' : (state.meta.ai.reason === 'app-check' ? 'AI is blocked by App Check: add the reCAPTCHA site key or unenforce App Check for AI Logic' : state.meta.ai.reason === 'busy' ? 'The free AI is busy right now, trying again in a minute' : 'AI is off: turn on Firebase AI Logic in the Firebase console');
}
async function loadThread() {
  const id = state.chatPet, th = $('#ca-thread');
  th.innerHTML = '';
  try {
    const { messages } = await api(`/pets/${id}/chat`);
    if (id !== state.chatPet) return;
    if (!messages.length) return renderEmpty();
    messages.forEach((m) => addMsg(m.role, m.content));
    scrollChat();
  } catch (err) { addMsg('assistant', `(${err.message})`); }
}
function renderEmpty() {
  const p = petById(state.chatPet);
  const sugg = SUGGEST[p.role] || SUGGEST.companion;
  $('#ca-thread').innerHTML = `<div class="ca-empty">
    <img src="${avatar(p.species, p.color, p.eye, 'love', 300)}" alt="" />
    <h2>Hi, I'm ${esc(p.name)}!</h2>
    <p>Your ${esc(p.roleLabel.toLowerCase())}. What should we work on?</p>
    <div class="suggest">${sugg.map(([t, q]) => `<button data-q="${esc(q)}"><b>${esc(t)}</b>${esc(q)}</button>`).join('')}</div>
    <p class="ai-note">${state.meta.ai.enabled ? '🧠 Powered by Gemini (free, through Firebase AI Logic)' : '✨ The AI brain is resting, so replies are simple for now.'}</p></div>`;
  $$('.suggest button').forEach((b) => (b.onclick = () => sendChat(b.dataset.q)));
}
function md(text) {
  let s = esc(text);
  const blocks = [];
  s = s.replace(/```([\s\S]*?)```/g, (_, c) => { blocks.push(`<pre><code>${c.replace(/^\w*\n/, '')}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  const out = []; let list = null;
  for (const line of s.split('\n')) {
    const ul = line.match(/^\s*[-•*]\s+(.*)/), ol = line.match(/^\s*\d+[.)]\s+(.*)/), h = line.match(/^#{1,4}\s+(.*)/);
    if (ul || ol) { const tag = ul ? 'ul' : 'ol'; if (!list || list.tag !== tag) { if (list) out.push(`</${list.tag}>`); list = { tag }; out.push(`<${tag}>`); } out.push(`<li>${(ul || ol)[1]}</li>`); continue; }
    if (list) { out.push(`</${list.tag}>`); list = null; }
    if (h) out.push(`<h4>${h[1]}</h4>`); else if (line.trim()) out.push(`<p>${line}</p>`);
  }
  if (list) out.push(`</${list.tag}>`);
  return out.join('').replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
}
function addMsg(role, text) {
  const p = petById(state.chatPet);
  $('.ca-empty')?.remove();
  const d = document.createElement('div');
  d.className = `msg ${role === 'user' ? 'user' : ''}`;
  if (role === 'user') d.innerHTML = `<div class="body">${esc(text)}</div>`;
  else {
    d.innerHTML = `<img src="${avatar(p.species, p.color, p.eye, p.expression, 80)}" alt="" /><div><div class="who">${esc(p.name)}</div><div class="body">${md(text)}</div><div class="tools"><button data-copy>Copy</button></div></div>`;
    $('[data-copy]', d).onclick = () => { navigator.clipboard?.writeText(text); toast('Copied'); };
  }
  $('#ca-thread').appendChild(d);
  return d;
}
const scrollChat = () => { const s = $('#ca-scroll'); s.scrollTop = s.scrollHeight; };
const input = $('#ca-input');
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(180, input.scrollHeight) + 'px'; });
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
$('#ca-form').addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
let sending = false;
async function sendChat(textArg) {
  const text = (textArg ?? input.value).trim();
  const id = state.chatPet;
  if (!text || !id || sending) return;
  sending = true; $('#ca-send').disabled = true;
  input.value = ''; input.style.height = 'auto';
  addMsg('user', text); scrollChat();
  const p = petById(id);
  const typing = document.createElement('div'); typing.className = 'msg';
  typing.innerHTML = `<img src="${avatar(p.species, p.color, p.eye, p.expression, 80)}" alt="" /><div><div class="who">${esc(p.name)}</div><div class="typing"><span></span><span></span><span></span></div></div>`;
  $('#ca-thread').appendChild(typing); scrollChat();
  try {
    const r = await api(`/pets/${id}/chat`, { method: 'POST', body: { text } });
    typing.remove();
    if (id !== state.chatPet) return;
    const el = addMsg('assistant', '');
    const body = $('.body', el);
    // reveal the reply word by word
    const words = r.reply.split(/(\s+)/);
    for (let i = 1; i <= words.length; i += 2) { body.innerHTML = md(words.slice(0, i).join('')); scrollChat(); await wait(18); }
    body.innerHTML = md(r.reply);
    $('[data-copy]', el).onclick = () => { navigator.clipboard?.writeText(r.reply); toast('Copied'); };
    sfx.beep();
    if (r.ai) { const was = state.meta.ai.enabled; state.meta.ai = r.ai; if (was !== r.ai.enabled || r.model) renderAiBadge(); }
    state.missions.forEach((m) => { if (m.key === 'chat') m.progress = Math.min(m.goal, m.progress + 1); });
    updatePet(r.pet); renderHud();
  } catch (err) { typing.remove(); addMsg('assistant', `(${err.message})`); }
  finally { sending = false; $('#ca-send').disabled = false; scrollChat(); }
}
// voice: talk to your pet; "wake up" wakes a sleeping pet
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
$('#ca-mic').onclick = () => {
  if (!SR) return toast('Voice input is not supported in this browser', 'bad');
  const rec = new SR(); rec.lang = navigator.language || 'en-US';
  const mic = $('#ca-mic'); mic.classList.add('on');
  rec.onresult = (e) => {
    const said = e.results[0][0].transcript; const p = petById(state.chatPet);
    if (p?.asleep && /wake|hello|hey|morning/i.test(said)) { toast(`🎤 "${said}"`); doAction(p.id, 'pat'); }
    else sendChat(said);
  };
  rec.onerror = () => toast("Couldn't hear you", 'bad');
  rec.onend = () => mic.classList.remove('on');
  rec.start();
};

// ---------------- modals ----------------
// The 3D scene is paused while a popup covers it: rendering behind the blurred backdrop is what slows weaker laptops.
const sceneShouldRun = () => $('#chat-app').classList.contains('hidden') && !(document.body.classList.contains('mode-landing') && window.scrollY > window.innerHeight * 1.05);
function openModal(html) { world.paused = true; $('#modal .modal-card').classList.remove('arena-card'); $('#modal-content').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { world.paused = !sceneShouldRun(); $('#modal').classList.add('hidden'); $('#modal .modal-card').classList.remove('arena-card'); $('#modal-content').innerHTML = ''; if (!$('#chat-app').classList.contains('hidden')) setNav('chat'); else setNav('ark'); }
$('#modal-close').onclick = closeModal;
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#modal').classList.contains('hidden')) closeModal();
  else if (!$('#adopt').classList.contains('hidden')) { closeAdopt(); world.setMode('overview'); }
  else if (state.selected) closePanel();
});

async function openMissions() {
  setNav('missions');
  try { state.missions = (await api('/missions')).missions; } catch { /* cached */ }
  const render = () => {
    $('#modal-content').innerHTML = `<div class="m-banner">⭐ Daily Keeper Missions</div>
      <ul class="missions">${state.missions.map((m) => `<li class="mission"><div>${esc(m.text)} <small>+${m.reward} coins</small>
        <div class="prog"><i style="width:${(m.progress / m.goal) * 100}%"></i></div><small>${m.progress} / ${m.goal}</small></div>
        ${m.claimed ? '<span class="star done">★</span>' : m.progress >= m.goal ? `<button class="btn btn-gold small" data-claim="${m.key}">Claim</button>` : '<span class="star">★</span>'}</li>`).join('')}</ul>
      <p class="muted" style="text-align:center;font-weight:700">Missions reset every day. Spend coins to adopt more pets.</p>`;
    $$('[data-claim]').forEach((b) => (b.onclick = async () => {
      try { const r = await api(`/missions/${b.dataset.claim}/claim`, { method: 'POST' }); state.user = r.user; state.missions = r.missions; sfx.coin(); toast(`+${r.reward} coins!`, 'good'); renderHud(); render(); }
      catch (err) { toast(err.message, 'bad'); }
    }));
  };
  openModal(''); render();
}
async function openLeaderboard(tab = 'keepers') {
  setNav('leaders');
  openModal('<div class="arena"><div class="ar-loading"><span>🏆</span>Loading the Sky Arena…</div></div>');
  $('#modal .modal-card').classList.add('arena-card');
  try {
    const data = await api('/leaderboard');
    if ($('#modal').classList.contains('hidden')) return;
    sfx.coin?.();
    renderArena($('#modal-content'), data, {
      myPets: state.pets, tab,
      onAdopt: () => { closeModal(); openAdopt(); },
      onOpenPet: (id) => { closeModal(); openPet(id); },
    });
  } catch (err) { console.error(err); $('#modal-content').innerHTML = '<p>Could not load the leaderboard.</p>'; }
}
function openHelp() {
  openModal(`<div class="m-banner navy">How to play</div><div class="help-grid">
    <div><b>🍎 🔋 💛 ✨ Four needs</b>Belly, Energy, Mood and Shine drop over real time, even when you're offline. Keep them green.</div>
    <div><b>🏠 The den</b>Every den has a trough, sun pylon, pond, play yard and shelter. Use them from the Care or Den tab.</div>
    <div><b>💬 Chat</b>Open Chat to talk with your pet. It helps with its job, and its mood shows in its replies.</div>
    <div><b>✨ Grow up</b>Care earns XP: Sprout → Junior → Adult → Legend, with new accessories at each stage.</div>
    <div><b>🗺️ Top view</b>Drag to move, scroll to zoom, right-drag to rotate. Click a pet or an empty plot.</div>
    <div><b>🚶 Walk</b>Be the zookeeper: WASD or click to walk, drag to look, press E near a pet.</div>
    <div><b>⭐ Missions</b>Daily tasks give coins. Coins adopt more pets (first one is free).</div>
    <div><b>📱 Phone</b>Shake to play with the selected pet. Use the mic in chat and say "wake up".</div></div>`);
}

// ---------------- sensors ----------------
let sensors = false;
function initSensors() {
  if (sensors || !('DeviceMotionEvent' in window)) return;
  const start = () => {
    sensors = true; let last = 0, lastShake = 0;
    window.addEventListener('devicemotion', (e) => {
      const a = e.accelerationIncludingGravity; if (!a) return;
      const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0), now = Date.now();
      const id = state.selected || state.chatPet;
      if (Math.abs(m - last) > 14 && now - lastShake > 2500 && id) { lastShake = now; toast('📳 Shake! Play time!'); doAction(id, 'play'); }
      last = m;
    });
  };
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    window.addEventListener('click', function once() { window.removeEventListener('click', once); DeviceMotionEvent.requestPermission().then((s) => s === 'granted' && start()).catch(() => {}); });
  } else start();
}
