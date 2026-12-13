// Pure logic: scheduling, session building, progression, streaks, achievements.
// No DOM in here, so it can be tested with plain node.
import { EX, ORDER, TUNING } from './data.js';

// ---------- dates ----------
export function ymd(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); }
export function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------- state ----------
export function newState(today, settings = {}) {
  const s = {
    v: 1,
    createdAt: today,
    settings: {
      name: 'Dan', restDays: [0], apiKey: '', model: 'claude-sonnet-5-5',
      sound: true, voice: true, vibrate: true, coachName: '', persona: '',
      ...settings,
    },
    unlocked: [ORDER[0]],
    exercises: {},
    log: [],
    ach: {},
    lastTestDate: null,
    unlockBase: 0,
    bestStreak: 0,
    coach: {},
  };
  s.exercises[ORDER[0]] = newEx();
  return s;
}
function newEx() {
  return { level: null, okRun: 0, missRun: 0, best: 0, total: 0, sessions: 0, targetStreak: 0, bestTargetStreak: 0, hist: [] };
}

const MAIN = ['daily', 'test', 'calibration'];
export function mainLog(state, date) { return state.log.find(l => l.date === date && MAIN.includes(l.kind)); }
export function isRest(state, date) { return state.settings.restDays.includes(parse(date).getDay()); }

// ---------- streaks ----------
export function dailyStreak(state, today) {
  let n = 0, d = today;
  while (d >= state.createdAt) {
    if (mainLog(state, d)) n++;
    else if (!(isRest(state, d) || d === today)) break;
    d = addDays(d, -1);
  }
  return n;
}
export function daysTrained(state) { return new Set(state.log.filter(l => MAIN.includes(l.kind)).map(l => l.date)).size; }

// ---------- fitness test timing ----------
export function nextTestDate(state) {
  if (!state.lastTestDate) return null;
  let d = addDays(state.lastTestDate, TUNING.testEvery);
  for (let i = 0; i < 7 && isRest(state, d); i++) d = addDays(d, 1);
  return d;
}
export function daysToTest(state, today) {
  const nt = nextTestDate(state);
  return nt ? Math.max(0, diffDays(today, nt)) : null;
}

// ---------- unlocks ----------
export function nextUnlock(state, today) {
  const next = ORDER.find(id => !state.unlocked.includes(id));
  if (!next) return null;
  const streak = dailyStreak(state, today);
  const base = streak < state.unlockBase ? 0 : state.unlockBase;
  return { exId: next, daysLeft: Math.max(0, TUNING.unlockEvery - (streak - base)) };
}
export function unlockNext(state) {
  const next = ORDER.find(id => !state.unlocked.includes(id));
  if (!next) return null;
  state.unlocked.push(next);
  state.exercises[next] = state.exercises[next] || newEx();
  return next;
}

// ---------- building sessions ----------
const r = (x, min = 1) => Math.max(min, Math.round(x));
const r5 = (x, min = 5) => Math.max(min, Math.round(x / 5) * 5);
const work = (exId, target, label, extra = {}) => ({ type: 'work', exId, target, label, ...extra });
const rest = secs => ({ type: 'rest', secs });
const sum = a => a.reduce((x, y) => x + y, 0);

export function clock(secs) {
  secs = Math.max(0, Math.round(secs));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}
export function amount(exId, n) {
  const ex = EX[exId];
  return ex.unit === 'reps' ? `${n} ${ex.name.toLowerCase()}` : `${clock(n)} ${ex.name.toLowerCase()}`;
}

export function buildSession(exId, level, mode) {
  const ex = EX[exId];
  const reps = ex.unit === 'reps';
  const L = Math.max(level, reps ? 2 : 10);
  const q = reps ? r : r5;
  let steps = [], blurb = '', target;
  const seq = (arr, restSecs, extra) => arr.forEach((n, i) => {
    if (i) steps.push(rest(restSecs));
    steps.push(work(exId, n, `Set ${i + 1} of ${arr.length}`, extra));
  });
  switch (mode) {
    case 'total':
      target = r(L * 2.2, 3);
      return { exId, mode, target, steps: null, blurb: `${amount(exId, target)}, total. Break it up however you like. The clock is running.` };
    case 'pyramid': {
      const p = q(L * 0.65, reps ? 2 : 10);
      seq([q(p * 0.4), q(p * 0.7), p, q(p * 0.7), q(p * 0.4)], 30);
      blurb = `Climb to ${reps ? p : clock(p)} and back down. 30 seconds between steps.`;
      break;
    }
    case 'emom': {
      const n = q(L * 0.4);
      for (let i = 0; i < 4; i++) { if (i) steps.push({ type: 'rest', emom: true, secs: 30 }); steps.push(work(exId, n, `Minute ${i + 1} of 4`, { emom: true })); }
      blurb = `${n} at the top of every minute, for 4 minutes. Finish fast, rest longer.`;
      break;
    }
    case 'tempo': {
      const n = q(L * 0.4);
      seq([n, n, n], 45, { cue: 'Three seconds down, one second up.' });
      blurb = `3 sets of ${n}, slowly: three seconds down, one up. 45 seconds between.`;
      break;
    }
    default: {
      const n = q(L * 0.6);
      seq([n, n, n], 45);
      blurb = `3 sets of ${reps ? n : clock(n)}. 45 seconds between.`;
    }
  }
  return { exId, mode, steps, blurb, target: sum(steps.filter(s => s.type === 'work').map(s => s.target)) };
}

function buildMax(ids, kind) {
  const steps = [];
  ids.forEach((id, i) => {
    if (i) steps.push(rest(90));
    steps.push({ type: 'max', exId: id, label: ids.length > 1 ? `Test ${i + 1} of ${ids.length}` : 'One all-out set' });
  });
  return {
    kind, mode: 'max', steps, exIds: ids,
    blurb: kind === 'test'
      ? 'One all-out effort per exercise, 90 seconds between. This resets your targets.'
      : 'One all-out set so the targets start in the right place. Stop when your form breaks.',
  };
}

function lastOf(state, pred) { for (let i = state.log.length - 1; i >= 0; i--) if (pred(state.log[i])) return state.log[i]; return null; }

function pickExercise(state) {
  let best = null, bestDate = 'z';
  for (const id of state.unlocked) {
    const l = lastOf(state, x => x.exId === id && (x.kind === 'daily' || x.kind === 'calibration'));
    const d = l ? l.date : '';
    if (d < bestDate) { best = id; bestDate = d; }
  }
  return best;
}
function pickMode(state, exId, date) {
  const all = EX[exId].unit === 'reps' ? ['sets', 'total', 'pyramid', 'emom', 'tempo'] : ['sets', 'pyramid'];
  const last = lastOf(state, x => x.exId === exId && x.kind === 'daily');
  const c = all.filter(m => !last || m !== last.mode);
  return c[hash(date + exId) % c.length];
}

// What should happen on a given date.
export function planFor(state, date) {
  const done = mainLog(state, date);
  if (done) return { kind: 'done', log: done };
  const restDay = isRest(state, date);
  const nt = nextTestDate(state);
  if (!restDay && nt && date >= nt) {
    const ids = state.unlocked.filter(id => state.exercises[id].level != null);
    if (ids.length) return { kind: 'test', restDay, session: buildMax(ids, 'test') };
  }
  const exId = pickExercise(state);
  if (state.exercises[exId].level == null) return { kind: 'calibration', restDay, exId, session: buildMax([exId], 'calibration') };
  const mode = pickMode(state, exId, date);
  return { kind: 'daily', restDay, exId, mode, session: { kind: 'daily', ...buildSession(exId, state.exercises[exId].level, mode) } };
}

// (a) a short bonus round right after the daily session
export function bonusFor(state, date) {
  if (hash(date + '|bonus') % TUNING.bonusOdds !== 0) return null;
  const main = mainLog(state, date);
  if (!main || main.kind !== 'daily' || state.log.some(l => l.date === date && l.kind === 'bonus')) return null;
  const pool = ORDER.filter(id => id !== main.exId);
  const exId = pool[hash(date + '|b2') % pool.length];
  const es = state.exercises[exId];
  const q = EX[exId].unit === 'reps' ? r : r5;
  const n = es && es.level ? q(es.level * 0.5) : EX[exId].starter;
  return { kind: 'bonus', exId, mode: 'bonus', target: n, steps: [work(exId, n, 'Bonus round')], blurb: `One more thing: ${amount(exId, n)}.` };
}

// (c) an optional second session later the same day
export function encoreFor(state, date, nowTs) {
  if (hash(date + '|encore') % TUNING.encoreOdds !== 0) return null;
  const main = mainLog(state, date);
  if (!main || state.log.some(l => l.date === date && l.kind === 'encore')) return null;
  const ready = state.unlocked.filter(id => state.exercises[id].level != null);
  if (!ready.length) return null;
  const others = ready.filter(id => id !== main.exId);
  const exId = (others.length ? others : ready)[hash(date + '|e2') % (others.length || ready.length)];
  const q = EX[exId].unit === 'reps' ? r : r5;
  const n = q(state.exercises[exId].level * 0.5);
  const availableAt = (main.ts || 0) + TUNING.encoreDelayHours * 3600000;
  return {
    kind: 'encore', exId, mode: 'encore', target: n * 2, availableAt, ready: nowTs >= availableAt,
    steps: [work(exId, n, 'Set 1 of 2'), rest(30), work(exId, n, 'Set 2 of 2')],
    blurb: `A second helping: 2 sets of ${amount(exId, n)}.`,
  };
}

// ---------- progression ----------
function bump(es, exId, f) {
  const step = EX[exId].unit === 'reps' ? 1 : 3;
  es.level = Math.max(es.level * f, es.level + step);
}
function applyFeedback(es, exId, completed, feedback) {
  if (!completed || feedback === 'hard') {
    es.okRun = 0; es.missRun++;
    if (es.missRun >= 2) { es.level = Math.max(1, es.level * 0.92); es.missRun = 0; }
  } else if (feedback === 'easy') {
    bump(es, exId, 1.1); es.okRun = 0; es.missRun = 0;
  } else {
    es.missRun = 0; es.okRun++;
    if (es.okRun >= 2) { bump(es, exId, 1.05); es.okRun = 0; }
  }
}

// ---------- achievements ----------
export function achievementDefs() {
  const out = [];
  const add = (id, title, desc, major, test) => out.push({ id, title, desc, major, test });
  add('first', 'First ember', 'Finish your first session.', false, (s) => s.log.length > 0);
  [[7, false], [30, true], [100, true], [365, true]].forEach(([n, m]) =>
    add(`streak_${n}`, `${n}-day streak`, `Show up ${n} scheduled days in a row.`, m, (s) => s.bestStreak >= n));
  [[10, false], [25, false], [50, true], [75, false], [100, true]].forEach(([n, m]) =>
    add(`pushups_${n}`, `${n} push-ups`, `${n} push-ups in a single set.`, m, (s) => (s.exercises.pushups?.best || 0) >= n));
  [[25, false], [50, true], [100, true]].forEach(([n, m]) =>
    add(`squats_${n}`, `${n} squats`, `${n} squats in a single set.`, m, (s) => (s.exercises.squats?.best || 0) >= n));
  [[60, false], [120, true], [180, true]].forEach(([n, m]) =>
    add(`plank_${n}`, `${n / 60}-minute plank`, `Hold a plank for ${clock(n)}.`, m, (s) => (s.exercises.plank?.best || 0) >= n));
  [[500, false], [1000, true], [5000, true], [10000, true]].forEach(([n, m]) =>
    add(`reps_${n}`, `${n.toLocaleString()} lifetime reps`, `${n.toLocaleString()} total reps across every exercise.`, m, (s) => lifetimeReps(s) >= n));
  add('test_1', 'Measured', 'Complete a monthly fitness test.', false, (s) => s.log.some(l => l.kind === 'test'));
  add('unlock_2', 'Second discipline', 'Earn a second exercise in the rotation.', true, (s) => s.unlocked.length >= 2);
  add('unlock_4', 'Four disciplines', 'Earn four exercises in the rotation.', true, (s) => s.unlocked.length >= 4);
  add('target_5', 'Five on target', 'Hit the target five sessions running in one exercise.', false, (s) => Object.values(s.exercises).some(e => e.bestTargetStreak >= 5));
  add('target_10', 'Ten on target', 'Hit the target ten sessions running in one exercise.', true, (s) => Object.values(s.exercises).some(e => e.bestTargetStreak >= 10));
  add('bonus_1', 'Asked for more', 'Finish a bonus round.', false, (s) => s.log.some(l => l.kind === 'bonus'));
  add('encore_1', 'Twice in one day', 'Finish an evening encore.', false, (s) => s.log.some(l => l.kind === 'encore'));
  return out;
}
export function lifetimeReps(state) {
  return sum(Object.entries(state.exercises).filter(([id]) => EX[id].unit === 'reps').map(([, e]) => e.total));
}

// ---------- recording a finished session ----------
// res: { sets: [{exId, n}], secs }
export function recordSession(state, date, session, res, feedback, ts = Date.now()) {
  const kind = session.kind;
  const out = { kind, exId: session.exId, mode: session.mode, secs: res.secs, newAch: [], unlocked: null, changes: [] };
  const entry = { date, ts, kind, mode: session.mode, secs: Math.round(res.secs), sets: res.sets };

  // per-set bookkeeping
  for (const { exId, n } of res.sets) {
    const es = state.exercises[exId] || (state.exercises[exId] = newEx());
    es.total += n;
    if (session.mode !== 'total') es.best = Math.max(es.best, n);
  }

  if (kind === 'test' || kind === 'calibration') {
    entry.results = {};
    for (const { exId, n } of res.sets) {
      const es = state.exercises[exId];
      const before = es.level;
      es.level = Math.max(1, n); es.okRun = 0; es.missRun = 0;
      es.hist.push([date, es.level]);
      entry.results[exId] = n;
      out.changes.push({ exId, before, after: es.level });
    }
    if (kind === 'test' || !state.lastTestDate) state.lastTestDate = date;
    if (kind === 'calibration') entry.exId = session.exId;
    out.done = sum(res.sets.map(s => s.n)); out.completed = true;
  } else {
    const done = sum(res.sets.map(s => s.n));
    entry.exId = session.exId; entry.target = session.target; entry.done = done;
    entry.completed = done >= session.target;
    out.done = done; out.target = session.target; out.completed = entry.completed;
    if (kind === 'daily') {
      const es = state.exercises[session.exId];
      const before = es.level;
      entry.feedback = feedback; out.feedback = feedback;
      es.sessions++;
      es.targetStreak = entry.completed ? es.targetStreak + 1 : 0;
      es.bestTargetStreak = Math.max(es.bestTargetStreak, es.targetStreak);
      applyFeedback(es, session.exId, entry.completed, feedback);
      es.hist.push([date, es.level]);
      if (Math.round(es.level) !== Math.round(before)) out.changes.push({ exId: session.exId, before, after: es.level });
    }
  }
  state.log.push(entry);

  if (MAIN.includes(kind)) {
    const streak = dailyStreak(state, date);
    state.bestStreak = Math.max(state.bestStreak, streak);
    if (streak < state.unlockBase) state.unlockBase = 0;
    if (streak - state.unlockBase >= TUNING.unlockEvery) {
      const u = unlockNext(state);
      if (u) { out.unlocked = u; state.unlockBase = streak; }
    }
  }
  out.streak = dailyStreak(state, date);

  for (const a of achievementDefs()) {
    if (!state.ach[a.id] && a.test(state)) { state.ach[a.id] = date; out.newAch.push({ id: a.id, title: a.title, desc: a.desc, major: a.major }); }
  }
  return out;
}
