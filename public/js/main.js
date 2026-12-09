// TomoGPTchi Isles: game UI controller.
import { World, BIOMES, slotPosition } from './world.js';
import { portrait, drawEgg } from './creatures.js';
import { api } from './api.js';
import { sfx, setSound, soundEnabled } from './sound.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = { meta: null, user: null, pets: [], selected: null, tab: 'care', missions: [], pollTimer: null };
const petById = (id) => state.pets.find((p) => p.id === id);

// ---------------- toasts ----------------
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`; t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 3300);
}

// ---------------- world ----------------
const world = new World($('#world'), {
  onPetClick: (id) => { sfx.click(); openPet(id); },
  onSlotClick: (slot) => {
    if (!state.user) return;
    const occupant = state.pets.find((p) => p.slot === slot);
    if (occupant) openPet(occupant.id); else { world.focusSlot(slot); openHatch(slot); }
  },
});
world.intro();
world.setPixel(localStorage.getItem('tgt_pixel') !== 'off');

// ---------------- boot ----------------
api('/meta').then((m) => { state.meta = m; }).catch(() => toast('Server offline?', 'bad'));

$('#btn-begin').addEventListener('click', async () => {
  sfx.hatch();
  $('#title-screen').classList.add('hidden');
  try { const data = await api('/me?since=' + lastSeen()); enterGame(data); }
  catch { $('#auth-screen').classList.remove('hidden'); $('#auth-user').focus(); }
});

// ---------------- auth ----------------
let authMode = 'login';
$$('[data-auth]').forEach((b) => b.addEventListener('click', () => {
  authMode = b.dataset.auth;
  $$('[data-auth]').forEach((x) => x.classList.toggle('active', x === b));
  $('#auth-submit').textContent = authMode === 'login' ? 'Enter the Isles' : 'Claim my sanctuary';
  $('#auth-pass').autocomplete = authMode === 'login' ? 'current-password' : 'new-password';
  $('#auth-error').textContent = '';
}));
$('#auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#auth-error').textContent = '';
  const btn = $('#auth-submit'); btn.disabled = true;
  try {
    await api(`/auth/${authMode}`, { method: 'POST', body: { username: $('#auth-user').value, password: $('#auth-pass').value } });
    const data = await api('/me?since=' + lastSeen());
    $('#auth-screen').classList.add('hidden');
    enterGame(data);
  } catch (err) { $('#auth-error').textContent = err.message; sfx.error(); }
  finally { btn.disabled = false; }
});

function lastSeen() { return Number(localStorage.getItem('tgt_last_seen') || 0); }

function enterGame(data) {
  state.user = data.user; state.pets = data.pets; state.missions = data.missions;
  ['#hud', '#minimap-wrap', '#roster'].forEach((s) => $(s).classList.remove('hidden'));
  world.endIntro();
  world.setPets(state.pets);
  renderHud(); renderRoster(); renderMissionDot();
  // "While you were away" digest
  if (data.events?.length && lastSeen()) {
    const lines = data.events.slice(0, 4).map((e) => e.message);
    setTimeout(() => lines.forEach((l, i) => setTimeout(() => toast(l), i * 700)), 900);
  }
  localStorage.setItem('tgt_last_seen', Date.now());
  if (!state.pets.length) setTimeout(() => openHatch(0, true), 1400);
  else toast(`Welcome back, Keeper ${state.user.username}!`, 'good');
  clearInterval(state.pollTimer);
  state.pollTimer = setInterval(refresh, 30_000);
  initSensors();
}

async function refresh() {
  try {
    const data = await api('/me');
    state.user = data.user; state.missions = data.missions;
    data.pets.forEach(updatePet);
    renderHud(); renderMissionDot();
    localStorage.setItem('tgt_last_seen', Date.now());
  } catch (err) { if (err.status === 401) location.reload(); }
}

function updatePet(p) {
  const i = state.pets.findIndex((x) => x.id === p.id);
  const prev = state.pets[i];
  if (i >= 0) state.pets[i] = p; else state.pets.push(p);
  world.setPets(state.pets);
  if (prev && prev.stage !== p.stage) world.perform(p.id, 'evolve');
  renderRoster();
  if (state.selected === p.id) renderPanel();
}

// ---------------- HUD ----------------
function renderHud() {
  const u = state.user;
  $('#keeper-name').textContent = u.username;
  $('#keeper-level').textContent = 1 + Math.floor(u.keeperXp / 100);
  const cc = $('#coin-count');
  if (cc.textContent !== String(u.coins)) { cc.textContent = u.coins; $('.chip.coins').classList.remove('bump'); void cc.offsetWidth; $('.chip.coins').classList.add('bump'); }
  $('#btn-pixel').classList.toggle('on', world.pixel);
  $('#btn-sound').classList.toggle('on', soundEnabled());
}
function renderMissionDot() { $('#mission-dot').classList.toggle('hidden', !state.missions.some((m) => m.progress >= m.goal && !m.claimed)); }

$('#btn-pixel').addEventListener('click', () => { world.setPixel(!world.pixel); localStorage.setItem('tgt_pixel', world.pixel ? 'on' : 'off'); renderHud(); sfx.click(); });
$('#btn-sound').addEventListener('click', () => { setSound(!soundEnabled()); renderHud(); });
$('#btn-logout').addEventListener('click', async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.reload(); });
$('#btn-hatch').addEventListener('click', () => { const used = new Set(state.pets.map((p) => p.slot)); let s = 0; while (used.has(s)) s++; openHatch(s); });
$('#btn-missions').addEventListener('click', openMissions);
$('#btn-leaderboard').addEventListener('click', openLeaderboard);

// ---------------- roster ----------------
const ALERT = { hungry: '🍪', tired: '🔋', sad: '💧', dirty: '🫧', sleep: '💤' };
function renderRoster() {
  const el = $('#roster');
  el.innerHTML = state.pets.map((p) => `
    <div class="roster-pet ${state.selected === p.id ? 'active' : ''}" data-id="${p.id}" title="${esc(p.name)}">
      ${ALERT[p.expression] ? `<span class="alert">${ALERT[p.expression]}</span>` : ''}
      <img src="${portrait(p.species, p.color, p.expression, 64)}" width="44" height="44" alt="" style="image-rendering:pixelated" />
      ${esc(p.name)}
    </div>`).join('');
  $$('.roster-pet', el).forEach((d) => d.addEventListener('click', () => { sfx.click(); openPet(Number(d.dataset.id)); }));
}

// ---------------- minimap ----------------
const mm = $('#minimap'), mg = mm.getContext('2d');
const MAP = { x0: -20, z0: -55, w: 40, h: 82 };
const toMap = (x, z) => [((x - MAP.x0) / MAP.w) * mm.width, ((z - MAP.z0) / MAP.h) * mm.height];
function drawMinimap() {
  const d = world.mapData();
  mg.clearRect(0, 0, mm.width, mm.height);
  mg.fillStyle = 'rgba(160,210,255,0.35)'; mg.fillRect(0, 0, mm.width, mm.height);
  mg.fillStyle = '#c08a5c';
  const [wx, wz0] = toMap(-1.5, 10), [, wz1] = toMap(0, -54); mg.fillRect(wx, wz1, (3 / MAP.w) * mm.width, wz0 - wz1);
  const isl = (x, z, size, color) => { const [px, pz] = toMap(x - size / 2, z - size / 2); const s = (size / MAP.w) * mm.width; mg.fillStyle = color; mg.fillRect(px, pz, s, s * (mm.width / MAP.w) / (mm.height / MAP.h)); };
  isl(d.hub.x, d.hub.z, 15, BIOMES.hub.top[0]);
  d.islands.forEach((i) => isl(i.x, i.z, 13, BIOMES[i.biome].top[0]));
  d.pets.forEach((p) => {
    const [px, pz] = toMap(p.x, p.z);
    mg.fillStyle = '#1b1b2f'; mg.fillRect(px - 4, pz - 4, 8, 8);
    mg.fillStyle = p.color; mg.fillRect(px - 3, pz - 3, 6, 6);
    if (ALERT[p.expr]) { mg.fillStyle = '#ff3b3b'; mg.fillRect(px + 3, pz - 7, 4, 4); }
    if (p.id === state.selected) { mg.strokeStyle = '#ffd166'; mg.lineWidth = 2; mg.strokeRect(px - 6, pz - 6, 12, 12); }
  });
  const [cx, cz] = toMap(d.cam.x, d.cam.z);
  const vw = (d.cam.dist * 0.6 / MAP.w) * mm.width;
  mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.strokeRect(cx - vw / 2, cz - vw / 2.4, vw, vw / 1.2);
}
setInterval(() => { if (!$('#minimap-wrap').classList.contains('hidden')) drawMinimap(); }, 200);
mm.addEventListener('click', (e) => {
  const r = mm.getBoundingClientRect();
  const x = MAP.x0 + ((e.clientX - r.left) / r.width) * MAP.w, z = MAP.z0 + ((e.clientY - r.top) / r.height) * MAP.h;
  const hitPet = state.pets.find((p) => { const s = slotPosition(p.slot); return Math.abs(s.x - x) < 6.5 && Math.abs(s.z - z) < 6.5; });
  if (hitPet) openPet(hitPet.id); else world.flyTo(x, z);
});

// ---------------- pet panel ----------------
function openPet(id) {
  const p = petById(id); if (!p) return;
  state.selected = id;
  $('#pet-panel').classList.remove('hidden');
  world.focusPet(id);
  switchTab(state.tab);
  renderPanel(); renderRoster();
  loadEvents();
}
$('#pp-close').addEventListener('click', closePanel);
function closePanel() { state.selected = null; $('#pet-panel').classList.add('hidden'); world.overview(); renderRoster(); }
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('#modal').classList.contains('hidden')) closeModal(); else if (state.selected) closePanel(); } });

$$('.pp-tab').forEach((b) => b.addEventListener('click', () => { sfx.click(); switchTab(b.dataset.tab); }));
function switchTab(tab) {
  state.tab = tab;
  $$('.pp-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.pp-body').forEach((b) => b.classList.toggle('hidden', b.dataset.body !== tab));
  if (tab === 'chat') loadChat();
  if (tab === 'custom') renderCustomize();
}

const STAT_COLORS = (v) => v > 60 ? 'linear-gradient(#8ef07a,#4cc33a)' : v > 30 ? 'linear-gradient(#ffe07a,#f0b400)' : 'linear-gradient(#ff8a8a,#e5484d)';
function renderPanel() {
  const p = petById(state.selected); if (!p) return closePanel();
  $('#pp-name').textContent = p.name;
  $('#pp-sub').textContent = `${p.speciesName} · ${p.kind} · ${p.roleLabel}`;
  $('#pp-stage').textContent = p.stageLabel;
  const pct = p.nextStageXp ? ((p.xp - p.stageXp) / (p.nextStageXp - p.stageXp)) * 100 : 100;
  $('#pp-xp').style.width = `${Math.min(100, pct)}%`;
  $('#pp-xp').parentElement.title = p.nextStageXp ? `${p.xp} / ${p.nextStageXp} XP to next stage` : 'Max stage!';
  const pc = $('#portrait'); const img = new Image();
  img.onload = () => { const g = pc.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 96, 96); g.drawImage(img, 0, 0, 96, 96); };
  img.src = portrait(p.species, p.color, p.expression, 96);
  for (const [k, v] of Object.entries(p.stats)) {
    const row = $(`.stat[data-stat="${k}"]`);
    $('.bar i', row).style.width = `${v}%`; $('.bar i', row).style.background = STAT_COLORS(v);
    $('b', row).textContent = v; row.classList.toggle('low', v < 30);
  }
  $('#nap-label').textContent = p.asleep ? 'Wake' : 'Nap';
  $('#pp-traits').innerHTML = p.personality.traits.map((t) => `<span class="trait">${esc(t)}</span>`).join('');
  const vibes = { thriving: 'is thriving under your care! 🌟', okay: 'is doing okay.', down: 'is feeling a bit down.', miserable: 'is miserable. It needs you!' };
  $('#pp-vibe').textContent = `${p.name} ${vibes[p.personality.vibe]} Care score ${p.personality.careScore}/100 · Happiness ${p.happiness}`;
  $('#chat-role').textContent = `Job: ${p.roleLabel}`;
}

async function loadEvents() {
  const id = state.selected; if (!id) return;
  try {
    const { events } = await api(`/pets/${id}/events`);
    if (id !== state.selected) return;
    const icons = { hungry: '🍪', tired: '🔋', sad: '💧', dirty: '🫧', lonely: '🚪', evolve: '✨', hatch: '🥚' };
    $('#pp-events').innerHTML = events.length ? events.map((e) => `<li><span>${icons[e.kind] || '•'}</span><span>${esc(e.message)}</span><time>${ago(e.at)}</time></li>`).join('')
      : '<li>Nothing yet. Life in the clouds is quiet.</li>';
  } catch { /* ignore */ }
}
function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'now'; if (s < 3600) return `${Math.floor(s / 60)}m`; if (s < 86400) return `${Math.floor(s / 3600)}h`; return `${Math.floor(s / 86400)}d`;
}

// care actions
$$('.act').forEach((b) => b.addEventListener('click', () => doAction(b.dataset.action, b)));
async function doAction(action, btn) {
  const id = state.selected; if (!id) return;
  if (btn) { btn.classList.add('cool'); setTimeout(() => btn.classList.remove('cool'), 1200); }
  try {
    const r = await api(`/pets/${id}/action`, { method: 'POST', body: { action } });
    sfx[action]?.();
    world.perform(id, action);
    state.user = r.user;
    toast(r.message, r.evolved ? 'epic' : 'good');
    if (r.evolved) { sfx.evolve(); }
    updatePet(r.pet);
    renderHud();
    state.missions.forEach((m) => { if (m.key === action) m.progress = Math.min(m.goal, m.progress + 1); });
    renderMissionDot();
    loadEvents();
  } catch (err) { sfx.error(); toast(err.message, 'bad'); }
}

// ---------------- chat ----------------
async function loadChat() {
  const id = state.selected; if (!id) return;
  const log = $('#chat-log');
  log.innerHTML = '';
  try {
    const { messages } = await api(`/pets/${id}/chat`);
    if (id !== state.selected) return;
    const p = petById(id);
    if (!messages.length) addMsg('assistant', `Beep! I'm ${p.name}, your ${p.roleLabel.toLowerCase()}. What are we doing today?`);
    messages.forEach((m) => addMsg(m.role, m.content));
  } catch (err) { addMsg('assistant', err.message); }
  if (state.meta && !state.meta.ai.enabled) addMsg('assistant', '(AI brain offline: the server has no model key yet, so I\'ll answer with simple robot replies.)');
}
function addMsg(role, text) {
  const d = document.createElement('div');
  d.className = `msg ${role}`; d.textContent = text;
  $('#chat-log').appendChild(d);
  $('#chat-log').scrollTop = 1e9;
  return d;
}
$('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
async function sendChat(textArg) {
  const input = $('#chat-input');
  const text = (textArg ?? input.value).trim();
  const id = state.selected;
  if (!text || !id) return;
  input.value = '';
  addMsg('user', text);
  const typing = addMsg('assistant', ''); typing.classList.add('typing');
  try {
    const r = await api(`/pets/${id}/chat`, { method: 'POST', body: { text } });
    typing.remove();
    addMsg('assistant', r.reply);
    sfx.beep();
    world.perform(id, 'pat');
    updatePet(r.pet);
    state.missions.forEach((m) => { if (m.key === 'chat') m.progress = Math.min(m.goal, m.progress + 1); });
    renderMissionDot();
  } catch (err) { typing.remove(); addMsg('assistant', `(${err.message})`); }
}

// speech: talk to your pet; saying "wake up" wakes a sleeping pet
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
$('#chat-mic').addEventListener('click', () => {
  if (!SR) return toast('Voice input is not supported in this browser', 'bad');
  const rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = false;
  const mic = $('#chat-mic'); mic.classList.add('listening');
  rec.onresult = (e) => {
    const said = e.results[0][0].transcript;
    const p = petById(state.selected);
    if (p?.asleep && /wake|hello|hey|morning/i.test(said)) { doAction('pat'); toast(`🎤 "${said}"`); }
    else sendChat(said);
  };
  rec.onerror = () => toast('Could not hear you', 'bad');
  rec.onend = () => mic.classList.remove('listening');
  rec.start();
});

// ---------------- customize ----------------
function renderCustomize() {
  const p = petById(state.selected); if (!p || !state.meta) return;
  $('#cu-name').value = p.name;
  $('#cu-notes').value = p.roleNotes || '';
  $('#cu-role').innerHTML = Object.entries(state.meta.roles).map(([k, v]) => `<option value="${k}" ${k === p.role ? 'selected' : ''}>${esc(v)}</option>`).join('');
  $('#cu-colors').innerHTML = state.meta.colors.map((c) => `<div class="swatch ${c === p.color ? 'sel' : ''}" data-c="${c}" style="background:${c}"></div>`).join('');
  $$('.swatch', $('#cu-colors')).forEach((s) => s.addEventListener('click', () => {
    $$('.swatch').forEach((x) => x.classList.remove('sel')); s.classList.add('sel'); sfx.click();
    const pet = petById(state.selected); world.setPets(state.pets.map((x) => x.id === pet.id ? { ...x, color: s.dataset.c } : x)); // live preview
  }));
}
$('#cu-save').addEventListener('click', async () => {
  const id = state.selected;
  const color = $('.swatch.sel')?.dataset.c;
  try {
    const r = await api(`/pets/${id}`, { method: 'PATCH', body: { name: $('#cu-name').value, role: $('#cu-role').value, roleNotes: $('#cu-notes').value, color } });
    updatePet(r.pet); sfx.coin(); toast('Saved! Your pet feels brand new.', 'good');
  } catch (err) { toast(err.message, 'bad'); }
});
$('#cu-release').addEventListener('click', async () => {
  const p = petById(state.selected);
  if (!confirm(`Release ${p.name} to the wild? This cannot be undone.`)) return;
  await api(`/pets/${p.id}`, { method: 'DELETE' });
  state.pets = state.pets.filter((x) => x.id !== p.id);
  closePanel(); world.setPets(state.pets); renderRoster();
  toast(`${p.name} floated off to explore the clouds. Bye!`);
});

// ---------------- modals ----------------
function openModal(html) { $('#modal-content').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-content').innerHTML = ''; }
$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

// hatch flow
const EGG_INFO = {
  ember: { name: 'Ember Egg', hint: 'Warm and rumbly. Fiery bots inside.' },
  moss: { name: 'Moss Egg', hint: 'Soft and leafy. Curious bots inside.' },
  frost: { name: 'Frost Egg', hint: 'Chilly and calm. Cool bots inside.' },
};
function openHatch(slot, first = false) {
  if (!state.meta) return;
  if (state.pets.length >= state.meta.maxPets) return toast('Your sanctuary is full!', 'bad');
  const cost = state.pets.length ? state.meta.hatchCost : 0;
  openModal(`
    <div class="banner">${first ? 'Welcome, Keeper! Hatch your first pet' : 'Hatchery'}</div>
    <div class="eggs">${Object.entries(EGG_INFO).map(([k, v]) => `
      <div class="egg-choice" data-egg="${k}"><canvas data-egg-canvas="${k}"></canvas>${v.name}<small>${v.hint}</small></div>`).join('')}
    </div>
    <label>Name your pet<input id="h-name" maxlength="18" placeholder="e.g. Pixel, Bolt, Mochi" /></label>
    <label>What job should it do for you?<select id="h-role">${Object.entries(state.meta.roles).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
    <label id="h-notes-wrap" class="hidden">Custom job notes<textarea id="h-notes" rows="2" maxlength="500" placeholder="What should your pet help you with?"></textarea></label>
    <div class="error" id="h-err"></div>
    <button class="btn btn-big btn-gold" id="h-go" style="width:100%">${cost ? `Hatch for ${cost} coins` : 'Hatch for free!'}</button>`);
  $$('[data-egg-canvas]').forEach((c) => drawEgg(c, c.dataset.eggCanvas));
  let egg = null;
  $$('.egg-choice').forEach((d) => d.addEventListener('click', () => { egg = d.dataset.egg; $$('.egg-choice').forEach((x) => x.classList.toggle('sel', x === d)); sfx.crack(); }));
  $('#h-role').addEventListener('change', (e) => $('#h-notes-wrap').classList.toggle('hidden', e.target.value !== 'custom'));
  $('#h-go').addEventListener('click', async () => {
    const name = $('#h-name').value.trim();
    if (!egg) return ($('#h-err').textContent = 'Pick an egg first!');
    if (!name) return ($('#h-err').textContent = 'Give your pet a name!');
    const role = $('#h-role').value, roleNotes = $('#h-notes').value;
    // crack animation, then hatch on the server
    openModal(`<div class="hatch-stage"><div class="banner purple">Hatching...</div><canvas class="big wobble" id="h-egg"></canvas><p id="h-msg">Tap tap tap...</p></div>`);
    const c = $('#h-egg');
    for (let i = 0; i <= 4; i++) { drawEgg(c, egg, i / 4); sfx.crack(); await wait(450); }
    try {
      const r = await api('/pets/hatch', { method: 'POST', body: { egg, name, role, roleNotes, slot } });
      c.classList.remove('wobble'); c.classList.add('burst'); sfx.hatch();
      await wait(500);
      state.pets.push(r.pet); world.setPets(state.pets); renderRoster();
      state.user.coins -= r.cost; renderHud();
      $('.hatch-stage').innerHTML = `
        <div class="banner">It's a ${esc(r.pet.speciesName)}!</div>
        <img src="${portrait(r.pet.species, r.pet.color, 'love', 160)}" width="160" height="160" style="image-rendering:pixelated" alt="" />
        <div class="reveal">${esc(r.pet.name)}</div>
        <p>${esc(state.meta.species[r.pet.species].blurb)}<br/>Job: <b>${esc(r.pet.roleLabel)}</b></p>
        <button class="btn btn-big btn-green" id="h-visit">Visit its den</button>`;
      $('#h-visit').addEventListener('click', () => { closeModal(); openPet(r.pet.id); });
    } catch (err) {
      sfx.error();
      $('.hatch-stage').innerHTML = `<div class="banner purple">Oops</div><p>${esc(err.message)}</p><button class="btn btn-green" id="h-back">OK</button>`;
      $('#h-back').addEventListener('click', closeModal);
    }
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// missions
async function openMissions() {
  try { const r = await api('/missions'); state.missions = r.missions; } catch { /* use cached */ }
  const render = () => {
    $('#modal-content').innerHTML = `
      <div class="banner">Daily Keeper Missions</div>
      <ul class="missions">${state.missions.map((m) => `
        <li class="mission"><div>${esc(m.text)} <small>(+${m.reward} coins)</small>
          <div class="prog"><i style="width:${(m.progress / m.goal) * 100}%"></i></div><small>${m.progress}/${m.goal}</small></div>
          ${m.claimed ? '<span class="star done">★</span>' : m.progress >= m.goal ? `<button class="btn btn-gold small" data-claim="${m.key}">Claim</button>` : '<span class="star">★</span>'}
        </li>`).join('')}
      </ul><p class="hint">Missions reset every day. Coins hatch new eggs.</p>`;
    $$('[data-claim]').forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api(`/missions/${b.dataset.claim}/claim`, { method: 'POST' }); state.user = r.user; state.missions = r.missions; sfx.coin(); toast(`+${r.reward} coins!`, 'good'); renderHud(); renderMissionDot(); render(); }
      catch (err) { toast(err.message, 'bad'); }
    }));
  };
  openModal(''); render();
}

// leaderboard (public)
async function openLeaderboard() {
  openModal('<div class="banner purple">Happiest Pets in the Sky</div><p class="hint">Loading...</p>');
  try {
    const { leaderboard } = await fetch('/api/leaderboard').then((r) => r.json());
    $('#modal-content').innerHTML = `<div class="banner purple">Happiest Pets in the Sky</div>
      <table class="board"><tr><th></th><th>Pet</th><th>Keeper</th><th>Stage</th><th>Happy</th></tr>
      ${leaderboard.map((p, i) => `<tr><td class="rank">${['🥇', '🥈', '🥉'][i] || i + 1}</td>
        <td><span class="sw" style="background:${p.color}"></span>${esc(p.name)} <small>${esc(p.species)}</small></td>
        <td>${esc(p.keeper)}</td><td>${esc(p.stage)}</td><td class="happy">${p.happiness}</td></tr>`).join('') || '<tr><td colspan="5">No pets yet. Be the first!</td></tr>'}
      </table>`;
  } catch { $('#modal-content').innerHTML = '<p>Could not load the leaderboard.</p>'; }
}

// ---------------- device sensors ----------------
// Shake the phone to play with the selected pet.
let sensorsReady = false;
function initSensors() {
  if (sensorsReady || !('DeviceMotionEvent' in window)) return;
  const start = () => {
    sensorsReady = true;
    let last = 0, lastShake = 0;
    window.addEventListener('devicemotion', (e) => {
      const a = e.accelerationIncludingGravity; if (!a) return;
      const mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
      const now = Date.now();
      if (Math.abs(mag - last) > 14 && now - lastShake > 2500 && state.selected) {
        lastShake = now; toast('📳 Shake! Play time!'); doAction('play');
      }
      last = mag;
    });
    if (matchMedia('(pointer: coarse)').matches) { const h = $('#sensor-hint'); h.textContent = 'Shake your phone to play · 🎤 say "wake up" to wake a sleeping pet'; h.classList.remove('hidden'); setTimeout(() => h.classList.add('hidden'), 6000); }
  };
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    // iOS needs a user gesture to grant motion access
    window.addEventListener('click', function once() {
      window.removeEventListener('click', once);
      DeviceMotionEvent.requestPermission().then((s) => { if (s === 'granted') start(); }).catch(() => {});
    });
  } else start();
}
