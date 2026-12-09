// Tiny chiptune-style sound effects made with WebAudio (no audio files needed).
let ctx = null;
let enabled = localStorage.getItem('tgt_sound') !== 'off';

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur = 0.1, type = 'square', vol = 0.08, when = 0, slide = 0) {
  if (!enabled) return;
  const a = ac();
  const t = a.currentTime + when;
  const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  click: () => tone(660, 0.05, 'square', 0.05),
  feed: () => { tone(300, 0.08); tone(380, 0.08, 'square', 0.08, 0.1); tone(300, 0.08, 'square', 0.08, 0.2); },
  charge: () => tone(200, 0.5, 'sawtooth', 0.05, 0, 900),
  play: () => [523, 659, 784].forEach((f, i) => tone(f, 0.09, 'square', 0.07, i * 0.08)),
  clean: () => [900, 1200, 1000, 1400].forEach((f, i) => tone(f, 0.06, 'sine', 0.08, i * 0.06)),
  nap: () => tone(500, 0.6, 'sine', 0.06, 0, -300),
  pat: () => { tone(700, 0.07, 'triangle'); tone(900, 0.1, 'triangle', 0.08, 0.08); },
  coin: () => { tone(988, 0.06, 'square', 0.06); tone(1319, 0.18, 'square', 0.06, 0.06); },
  error: () => tone(160, 0.2, 'sawtooth', 0.06),
  beep: () => { tone(880, 0.05, 'square', 0.04); tone(1175, 0.05, 'square', 0.04, 0.07); },
  hatch: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'square', 0.07, i * 0.1)),
  evolve: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.12, 'triangle', 0.09, i * 0.09)),
  crack: () => tone(120, 0.08, 'sawtooth', 0.1, 0, -60),
};

export function soundEnabled() { return enabled; }
export function setSound(on) { enabled = on; localStorage.setItem('tgt_sound', on ? 'on' : 'off'); if (on) sfx.click(); }
