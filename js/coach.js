// The coach: live from Claude when a key is set, from the cached bank otherwise.
import { BANK, DEFAULT_PERSONA, DEFAULT_COACH_NAME, EX } from './data.js';
import { hash, amount } from './engine.js';

export function coachName(settings) { return settings.coachName || DEFAULT_COACH_NAME; }

function systemPrompt(settings) {
  const persona = settings.persona || DEFAULT_PERSONA;
  return persona.replaceAll('{coach}', coachName(settings)).replaceAll('{name}', settings.name || 'friend')
    + '\n\nReply with plain text only: 2 to 4 sentences, 70 words at most. No preamble, no quotation marks around the reply.';
}

export async function callClaude(settings, user, timeoutMs = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': settings.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: settings.model || 'claude-sonnet-5-5',
        max_tokens: 1024,
        system: systemPrompt(settings),
        messages: [{ role: 'user', content: user }],
      }),
    });
    if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join(' ').trim();
    // Guard against a coach that misbehaves: empty, rambling, or refusing.
    if (text.length < 15 || text.length > 700 || data.stop_reason === 'refusal') throw new Error('Coach reply failed the sanity check');
    return text;
  } finally { clearTimeout(t); }
}

const pick = (arr, seed) => arr[hash(seed) % arr.length];

function fallbackReward(ctx, type) {
  const seed = ctx.date + '|' + ctx.sessionsLogged;
  if (type === 'milestone') return pick(BANK.milestone, seed);
  if (type === 'reflection' && ctx.firstLevel != null && ctx.exercise) {
    const now = Math.round(ctx.levelNow), then = Math.round(ctx.firstLevel);
    if (now > then) return `When we started, your best set was ${amount(ctx.exId, then)}. I now plan your mornings around ${amount(ctx.exId, now)}. You did not notice it happening, which is exactly how it is supposed to work.`;
    return `${ctx.daysTrained} mornings logged, ${ctx.lifetimeReps.toLocaleString()} reps in the hoard. The numbers on the page have not moved much yet. The habit under them has, and the habit is what moves the numbers.`;
  }
  if (ctx.feedback === 'hard' && type === 'kudos') return pick(BANK.hard, seed);
  if (ctx.feedback === 'easy' && type === 'kudos') return pick(BANK.easy, seed);
  return pick(type === 'fact' ? BANK.fact : BANK.kudos, seed);
}

const REWARD_BRIEF = {
  fact: 'Reward type: FACT. Share one fun, surprising fact (the body, science, nature, or history) that you are certain is true, then connect it to this morning in a clause. Do not invent statistics.',
  reflection: 'Reward type: REFLECTION. Reflect on the progress so far using the real numbers in the context (where things started, where they are now, streaks, totals). Then set the bar for what comes next.',
  kudos: 'Reward type: KUDOS. Give specific, earned recognition for what happened this morning, in character. You may award a small playful "bonus" (a title, a privilege, an item from the hoard).',
  milestone: 'Reward type: MILESTONE. A real milestone was just reached (see newAchievements). Mark it with some ceremony, in character, then point at the next one.',
};

export async function getReward(settings, ctx) {
  let type;
  if (ctx.newAchievements.length) type = 'milestone';
  else {
    const types = ctx.sessionsLogged >= 4 ? ['fact', 'reflection', 'kudos'] : ['fact', 'kudos'];
    type = types[hash(ctx.date + '|type') % types.length];
  }
  if (settings.apiKey) {
    try {
      const text = await callClaude(settings, `Here is what just happened, as JSON:\n${JSON.stringify(ctx)}\n\n${REWARD_BRIEF[type]}\n\nIf the session was rated "easy", expect more next time. If it was "hard" or not completed, do not go soft: acknowledge it and hold the standard.`);
      return { text, live: true, type };
    } catch (e) { console.warn(e); }
  }
  return { text: fallbackReward(ctx, type), live: false, type };
}

export function fallbackGreeting(ctx) {
  const seed = ctx.date + '|g';
  if (ctx.planKind === 'rest') return pick(BANK.greetingRest, seed);
  if (ctx.planKind === 'test') return pick(BANK.greetingTest, seed);
  if (ctx.daysToTest === 1) return pick(BANK.greetingTestTomorrow, seed);
  if (ctx.missedYesterday) return pick(BANK.greetingMissed, seed);
  return pick(BANK.greeting, seed);
}

export async function getGreeting(settings, ctx) {
  if (settings.apiKey) {
    try {
      const text = await callClaude(settings, `Morning context, as JSON:\n${JSON.stringify(ctx)}\n\nGreet ${settings.name} before today's session. One or two sentences, 35 words at most. Reference something real from the context (yesterday, the streak, today's target, an upcoming fitness test). Do not repeat the full workout instructions.`);
      return { text, live: true };
    } catch (e) { console.warn(e); }
  }
  return { text: fallbackGreeting(ctx), live: false };
}

export function exName(id) { return EX[id] ? EX[id].name : id; }
