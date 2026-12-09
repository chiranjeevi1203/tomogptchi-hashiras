// Sky Arena: the leaderboards.
//  Global    keepers ranked by their best pet (one row per keeper)
//  Top Pets  every pet ranked by power, filterable by job
//  My Pets   your own pets ranked on the metric you pick, with their global and job ranks
import { avatar, portrait } from './creatures.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLE_ICON = { companion: '🤝', coach: '🔥', planner: '🗓️', work: '💼', study: '📚', wellness: '🌿', custom: '✨' };
const MEDAL = ['🥇', '🥈', '🥉'];
const METRICS = [
  ['power', '⚡', 'Power', (p) => p.power],
  ['happiness', '💛', 'Happiness', (p) => p.happiness],
  ['care', '🍎', 'Care given', (p) => p.careTotal ?? p.care],
  ['chats', '💬', 'Tasks helped', (p) => p.chatsTotal ?? p.chats],
  ['streak', '🔥', 'Streak', (p) => p.streak],
  ['xp', '🎓', 'XP', (p) => p.xp],
];
const fmt = (n) => Number(n || 0).toLocaleString();
const initial = (name) => esc((name || '?').trim().charAt(0).toUpperCase());
const face = (p) => (p.asleep ? 'sleep' : p.expression || 'happy');

function keeperBadge(k) {
  return k.photo
    ? `<img class="ar-kp" src="${esc(k.photo)}" alt="" referrerpolicy="no-referrer" />`
    : `<span class="ar-kp ar-kp-i">${initial(k.keeper)}</span>`;
}
const roleTag = (role, label) => `<span class="ar-job">${ROLE_ICON[role] || '✨'} ${esc(label)}</span>`;
const bar = (v, max, cls = '') => `<span class="ar-bar ${cls}"><i style="--w:${Math.max(4, Math.round((v / Math.max(1, max)) * 100))}%"></i></span>`;
const mini = (s) => `<span class="ar-mini" title="Belly ${s.belly} · Energy ${s.energy} · Mood ${s.mood} · Shine ${s.shine}">${
  ['belly', 'energy', 'mood', 'shine'].map((k) => `<i style="--v:${s[k]}%;--c:${s[k] > 60 ? '#40c057' : s[k] > 30 ? '#fab005' : '#fa5252'}"></i>`).join('')}</span>`;

function podium(items, card) {
  if (!items.length) return '';
  const order = [items[1], items[0], items[2]];
  return `<div class="ar-podium">${order.map((it, i) => (it ? `<div class="ar-step s${[2, 1, 3][i]}${it.mine ? ' mine' : ''}">${card(it, [2, 1, 3][i])}<div class="ar-block"><b>${[2, 1, 3][i]}</b></div></div>` : '<div class="ar-step empty"></div>')).join('')}</div>`;
}

function keepersTab(data) {
  const ks = data.keepers;
  if (!ks.length) return empty('No keepers in the Arena yet. Adopt a pet and you will be the first champion!');
  const top = ks[0].best.power;
  return `${podium(ks.slice(0, 3), (k, place) => `
      ${place === 1 ? '<span class="ar-crown">👑</span>' : ''}
      <img class="ar-pod-pet" src="${portrait(k.best.speciesKey, k.best.color, k.best.eye, 'love', 220)}" alt="" />
      <div class="ar-pod-name">${keeperBadge(k)}<b>${esc(k.keeper)}</b></div>
      <small>${esc(k.best.name)} · ${esc(k.best.species)}</small>
      <span class="ar-pow">⚡ ${fmt(k.best.power)}</span>`)}
    <div class="ar-list">${ks.map((k) => `
      <div class="ar-row${k.mine ? ' mine' : ''}${k.rank <= 3 ? ' top' : ''}">
        <span class="ar-rank">${MEDAL[k.rank - 1] || `#${k.rank}`}</span>
        ${keeperBadge(k)}
        <div class="ar-who"><b>${esc(k.keeper)}${k.mine ? ' <em>you</em>' : ''}</b>
          <small>Best: <img src="${avatar(k.best.speciesKey, k.best.color, k.best.eye, face(k.best), 56)}" alt="" /> ${esc(k.best.name)} · ${roleTag(k.best.role, k.best.roleLabel)}</small></div>
        <div class="ar-chips"><span title="Pets">🐾 ${k.petCount}</span><span title="Average happiness">💛 ${k.avgHappiness}</span><span title="Tasks helped">💬 ${fmt(k.chats)}</span><span title="Best streak">🔥 ${k.streak}</span></div>
        <div class="ar-score">${bar(k.best.power, top)}<b>⚡ ${fmt(k.best.power)}</b></div>
      </div>`).join('')}</div>`;
}

function petsTab(data, job) {
  const roles = [...new Set(data.pets.map((p) => p.role))];
  const list = job === 'all' ? data.pets : data.pets.filter((p) => p.role === job);
  const chips = `<div class="ar-filters">${[['all', '🌟', 'All jobs'], ...roles.map((r) => [r, ROLE_ICON[r] || '✨', data.pets.find((p) => p.role === r).roleLabel])]
    .map(([k, i, l]) => `<button class="ar-chip${k === job ? ' on' : ''}" data-job="${esc(k)}">${i} ${esc(l)}</button>`).join('')}</div>`;
  if (!list.length) return chips + empty('No pets doing this job yet.');
  const top = list[0].power;
  return `${chips}${podium(list.slice(0, 3).map((p) => p), (p, place) => `
      ${place === 1 ? '<span class="ar-crown">👑</span>' : ''}
      <img class="ar-pod-pet" src="${portrait(p.speciesKey, p.color, p.eye, face(p), 220)}" alt="" />
      <div class="ar-pod-name"><b>${esc(p.name)}</b></div>
      <small>${esc(p.species)} · keeper ${esc(p.keeper)}</small>
      <span class="ar-pow">⚡ ${fmt(p.power)}</span>`)}
    <div class="ar-list">${list.map((p, i) => `
      <div class="ar-row${p.mine ? ' mine' : ''}${i < 3 ? ' top' : ''}">
        <span class="ar-rank">${MEDAL[i] || `#${i + 1}`}</span>
        <img class="ar-pet" src="${avatar(p.speciesKey, p.color, p.eye, face(p), 96)}" alt="" />
        <div class="ar-who"><b>${esc(p.name)}${p.mine ? ' <em>yours</em>' : ''}</b>
          <small>${esc(p.species)} · ${esc(p.stage)} · ${roleTag(p.role, p.roleLabel)} · ${esc(p.keeper)}</small></div>
        <div class="ar-chips">${mini(p.stats)}<span title="Happiness">💛 ${p.happiness}</span><span title="Tasks helped">💬 ${fmt(p.chats)}</span><span title="Streak">🔥 ${p.streak}</span></div>
        <div class="ar-score">${bar(p.power, top)}<b>⚡ ${fmt(p.power)}</b></div>
      </div>`).join('')}</div>`;
}

function mineTab(data, myPets, metric) {
  if (!myPets.length) return empty('You have no pets yet. Adopt one on your Sky Ark and it will join the Arena!', true);
  const m = METRICS.find((x) => x[0] === metric) || METRICS[0];
  const sorted = [...myPets].sort((a, b) => m[3](b) - m[3](a) || b.power - a.power);
  const top = Math.max(1, m[3](sorted[0]));
  const k = data.keepers.find((x) => x.mine);
  const sum = (f) => myPets.reduce((s, p) => s + (f(p) || 0), 0);
  const stats = [
    ['🏅', k ? `#${k.rank}` : '–', `of ${data.keepers.length} keepers`],
    ['⚡', fmt(sum((p) => p.power)), 'total Ark power'],
    ['💬', fmt(sum((p) => p.chatsTotal)), 'tasks helped'],
    ['🔥', Math.max(...myPets.map((p) => p.streak || 0)), 'day best streak'],
  ];
  const chips = `<div class="ar-filters">${METRICS.map(([key, i, l]) => `<button class="ar-chip${key === m[0] ? ' on' : ''}" data-metric="${key}">${i} ${l}</button>`).join('')}</div>`;
  return `<div class="ar-sum">${stats.map(([i, v, l]) => `<div><span>${i}</span><b>${v}</b><small>${l}</small></div>`).join('')}</div>
    ${chips}
    <div class="ar-list">${sorted.map((p, i) => {
      const g = data.pets.find((x) => x.id === p.id);
      const jobList = data.pets.filter((x) => x.role === p.role);
      const jr = jobList.findIndex((x) => x.id === p.id) + 1;
      return `<div class="ar-row mine-pet${i === 0 ? ' top' : ''}" data-pet="${esc(p.id)}">
        <span class="ar-rank">${MEDAL[i] || `#${i + 1}`}</span>
        <img class="ar-pet" src="${avatar(p.species, p.color, p.eye, face(p), 96)}" alt="" />
        <div class="ar-who"><b>${esc(p.name)}</b>
          <small>${esc(p.speciesName)} · ${esc(p.stageLabel)} · ${roleTag(p.role, p.roleLabel)}</small>
          <small class="ar-ranks">${g ? `🌍 #${g.rank} of ${data.pets.length} pets` : '🌍 syncing…'}${jr ? ` · ${ROLE_ICON[p.role] || '✨'} #${jr} ${esc(p.roleLabel)}` : ''}</small></div>
        <div class="ar-chips">${mini(p.stats)}<span title="Care given">🍎 ${fmt(p.careTotal)}</span><span title="Tasks helped">💬 ${fmt(p.chatsTotal)}</span><span title="Streak">🔥 ${p.streak}</span></div>
        <div class="ar-score">${bar(m[3](p), top, 'alt')}<b>${m[1]} ${fmt(m[3](p))}</b></div>
      </div>`;
    }).join('')}</div>`;
}

function empty(text, adopt) {
  return `<div class="ar-empty"><div>🏟️</div><p>${esc(text)}</p>${adopt ? '<button class="btn btn-green" data-ar-adopt>Adopt a pet</button>' : ''}</div>`;
}

// The "you" bar under the board: where you stand and who to beat next.
function youBar(data, tab, myPets) {
  if (!data.me) return '<div class="ar-you"><span>👋</span><p><b>Sign in and adopt a pet</b> to climb the Arena.</p></div>';
  const k = data.keepers.find((x) => x.mine);
  if (!k) return '<div class="ar-you"><span>🥚</span><p><b>You are not ranked yet.</b> Adopt a pet to enter the Arena!</p></div>';
  if (tab === 'pets' || tab === 'mine') {
    const best = data.pets.find((p) => p.mine);
    const ahead = best && data.pets[best.rank - 2];
    return `<div class="ar-you"><span>${MEDAL[best.rank - 1] || '🐾'}</span><p><b>${esc(best.name)}</b> is <b>#${best.rank}</b> of ${data.pets.length} pets.
      ${ahead ? `Only <b>${fmt(ahead.power - best.power + 1)} ⚡</b> to pass ${esc(ahead.name)}!` : 'Top of the sky! 👑'}</p><small>${tip(best, myPets)}</small></div>`;
  }
  const ahead = data.keepers[k.rank - 2];
  return `<div class="ar-you"><span>${MEDAL[k.rank - 1] || '🏅'}</span><p>You are <b>#${k.rank}</b> of ${data.keepers.length} keepers.
    ${ahead ? `<b>${fmt(ahead.best.power - k.best.power + 1)} ⚡</b> more on ${esc(k.best.name)} to pass ${esc(ahead.keeper)}!` : 'You are the Sky Champion! 👑'}</p><small>${tip(k.best, myPets)}</small></div>`;
}
function tip(p, myPets) {
  const full = myPets.find((x) => x.id === p.id) || p;
  const s = full.stats || {};
  if (full.asleep) return '💤 Sleeping pets recover energy. Wake them with a pat.';
  if (s.belly < 40) return '🍎 Tip: feed it to lift happiness (×3 power).';
  if (s.energy < 40) return '⚡ Tip: charge it, tired pets lose power.';
  if (s.mood < 50) return '⚽ Tip: play or chat to raise its mood.';
  if (s.shine < 40) return '🫧 Tip: a pond bath adds shine.';
  if ((full.streak || 0) < 2) return '🔥 Tip: come back tomorrow to start a streak (+20 ⚡ a day).';
  return '💬 Tip: every task you chat through adds XP.';
}

export function renderArena(root, data, { myPets = [], tab = 'keepers', onAdopt, onOpenPet } = {}) {
  let job = 'all', metric = 'power';
  root.innerHTML = `<div class="arena">
    <div class="ar-head">
      <div class="ar-title"><span class="ar-trophy">🏆</span><div><h2>Sky Arena</h2><small><i class="ar-live"></i> Live · stats keep changing in real time</small></div></div>
      <div class="ar-tabs">
        <button data-tab="keepers">🌍 Global</button><button data-tab="pets">🐾 Top Pets</button><button data-tab="mine">🏠 My Pets</button>
      </div>
    </div>
    <div class="ar-body" id="ar-body"></div>
    <div id="ar-you"></div>
    <p class="ar-rule">⚡ Power = XP + 3 × Happiness right now + 20 × Streak days. Neglected pets drop down the board, even while you are away.</p>
  </div>`;
  const body = root.querySelector('#ar-body');
  const draw = () => {
    root.querySelectorAll('.ar-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    body.innerHTML = tab === 'keepers' ? keepersTab(data) : tab === 'pets' ? petsTab(data, job) : mineTab(data, myPets, metric);
    root.querySelector('#ar-you').innerHTML = youBar(data, tab, myPets);
    body.querySelectorAll('[data-job]').forEach((b) => (b.onclick = () => { job = b.dataset.job; draw(); }));
    body.querySelectorAll('[data-metric]').forEach((b) => (b.onclick = () => { metric = b.dataset.metric; draw(); }));
    body.querySelectorAll('[data-ar-adopt]').forEach((b) => (b.onclick = () => onAdopt?.()));
    body.querySelectorAll('[data-pet]').forEach((b) => (b.onclick = () => onOpenPet?.(b.dataset.pet)));
  };
  root.querySelectorAll('.ar-tabs button').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; draw(); }));
  draw();
}

// Compact version for the landing page: top keepers with their best pet.
export function landingBoard(data) {
  if (!data.keepers.length) return '<p class="muted center">No pets yet. Be the first keeper!</p>';
  return data.keepers.slice(0, 5).map((k) => `
    <div class="lb-row"><span class="rank">${MEDAL[k.rank - 1] || k.rank}</span>
      <img src="${avatar(k.best.speciesKey, k.best.color, k.best.eye, 'happy', 112)}" alt="" />
      <div><b>${esc(k.best.name)}</b><small>${esc(k.best.species)} · ${ROLE_ICON[k.best.role] || ''} ${esc(k.best.roleLabel)} · keeper ${esc(k.keeper)}</small></div>
      <span class="score">⚡${fmt(k.best.power)}</span></div>`).join('');
}
