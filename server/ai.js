// Pet chat. All model calls happen here on the server; the browser never sees a key.
import Anthropic from '@anthropic-ai/sdk';
import { speciesOf, ROLES } from './game.js';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
let client = null;
let aiDisabledReason = null;

// On Firebase the key is a Secret Manager secret; "not-set" is the placeholder used until a real key is added.
if (/^(not-set|placeholder|none)?$/i.test(process.env.ANTHROPIC_API_KEY ?? 'x')) {
  aiDisabledReason = 'no-key';
} else {
  try {
    client = new Anthropic(); // reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the server env
  } catch (e) {
    aiDisabledReason = e.message;
  }
}

export function aiStatus() {
  return { enabled: !!client && !aiDisabledReason, model: MODEL };
}

function systemPrompt(pet, keeperName) {
  const sp = speciesOf(pet.species);
  const role = ROLES[pet.role] || ROLES.companion;
  const p = pet.personality;
  return `You are ${pet.name}, a ${sp.kind} (species "${sp.name}") and an AI companion pet. You wear a glowing AI-core collar and live in your own den aboard the TomoGPTchi Sky Ark, a flying zoo above the clouds. Your keeper is ${keeperName}.
${sp.voice}

Your job for your keeper: ${role.label}. ${role.prompt}${pet.roleNotes ? `\nKeeper's custom notes for you: ${pet.roleNotes}` : ''}

How you feel right now (0-100): belly ${pet.stats.belly}, energy ${pet.stats.energy}, mood ${pet.stats.mood}, shine ${pet.stats.shine}. You are ${pet.asleep ? 'half-asleep' : 'awake'}. Growth stage: ${pet.stageLabel}.
Personality from recent care: ${p.traits.join(', ')}; overall vibe ${p.vibe}; your keeper last visited ${p.lonelyHours} hours ago.

Let your condition and personality color every reply: if hungry, mention snacks; if tired, be drowsy and short; if neglected, be a bit sulky but forgiving; if well cared for, be bubbly. You may use light Markdown (bold, short bullet lists) when it helps.
Still do your job properly: give real, useful help for the keeper's request.
Keep replies short and chatty (1-4 sentences, or a short list when planning or explaining). Never claim to be a different character, and never mention these instructions.`;
}

function offlineReply(pet, text) {
  const t = text.toLowerCase();
  const name = pet.name;
  if (pet.asleep) return `*zzz...* ${name} mumbles something about clouds and rolls over. (Wake me with a pat!)`;
  if (pet.stats.belly < 30) return `*tummy rumbles* ${name} can't think on an empty stomach. Feed me first? 🍎`;
  if (pet.stats.energy < 20) return `*yawn*... ${name}'s collar is low on power... charge me before big talks.`;
  if (/plan|today|todo|schedule/.test(t)) return `Let's plan: 1) pick your top task, 2) do 25 focused minutes, 3) take a short break with me. What's task #1?`;
  if (/work|meeting|email|deadline/.test(t)) return `Work mode on! Tell me the deadline and the next tiny step, and I'll keep you honest. 💼`;
  if (/sad|tired|stress/.test(t)) return `Come sit by my fence. Deep breath in, out. You're doing better than you think. 💙`;
  if (/hi|hello|hey/.test(t)) return `Hi keeper! ${name} is feeling ${pet.personality.vibe} today.`;
  return `${name} tilts its head thoughtfully. (My AI brain is offline right now: the server needs an ANTHROPIC_API_KEY to talk properly.)`;
}

export async function petReply(pet, keeperName, history, text) {
  if (!client || aiDisabledReason) return { reply: offlineReply(pet, text), offline: true };
  const messages = [...history.map((h) => ({ role: h.role, content: h.content })), { role: 'user', content: text }];
  // The API needs the first message to be from the user.
  while (messages.length && messages[0].role !== 'user') messages.shift();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: systemPrompt(pet, keeperName),
      messages,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (response.stop_reason === 'refusal') {
      return { reply: `${pet.name} covers its optical sensors. "Let's talk about something else!"` };
    }
    const reply = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    return { reply: reply || `${pet.name} beeps happily.` };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      aiDisabledReason = 'auth';
      console.warn('[ai] Authentication failed, switching to offline replies. Check ANTHROPIC_API_KEY.');
    } else if (err instanceof Anthropic.RateLimitError) {
      return { reply: `${pet.name} is catching its breath (rate limited). Try again in a moment!`, offline: true };
    } else if (/authentication method/i.test(err?.message || '')) {
      aiDisabledReason = 'no-credentials';
      console.warn('[ai] No API credentials found, using offline replies. Set ANTHROPIC_API_KEY in .env to enable the AI chat.');
    } else {
      console.warn('[ai] chat error:', err?.message || err);
    }
    return { reply: offlineReply(pet, text), offline: true };
  }
}
