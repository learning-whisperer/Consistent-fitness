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
  return {
    v: 2,
    createdAt: today,
    settings: {
      name: 'Dan', restDays: [0], apiKey: '', model: 'claude-sonnet-5-5',
      sound: true, voice: true, vibrate: true, music: true, coachName: '', persona: '',
      ...settings,
    },
    stage: 1,
    exercises: {},
    log: [],
    ach: {},
    lastTestDate: null,
    stageBase: 0,
    bestStreak: 0,
    coach: {},
  };
}
function newEx() {
  return { level: null, okRun: 0, missRun: 0, best: 0, total: 0, sessions: 0, targetStreak: 0, bestTargetStreak: 0, tested: '', hist: [] };
}
export function exState(state, id) { return state.exercises[id] || (state.exercises[id] = newEx()); }
export function pool(state) { return ORDER.slice(0, TUNING.startPool + TUNING.poolPerStage * (state.stage - 1)); }
export function perDay(state) { return Math.min(TUNING.maxPerDay, state.stage); }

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

// The last seven days, oldest first, for the week strip.
export function week(state, today) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    const status = mainLog(state, d) ? 'done' : d === today ? 'today' : d < state.createdAt ? 'before' : isRest(state, d) ? 'rest' : 'missed';
    return { date: d, dow: parse(d).getDay(), status };
  });
}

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

// ---------- stages: every 30 consistent days, mornings grow ----------
function stageAdds(stage) { return ORDER.slice(TUNING.startPool + TUNING.poolPerStage * (stage - 1), TUNING.startPool + TUNING.poolPerStage * stage); }
export function nextStage(state, today) {
  const adds = stageAdds(state.stage);
  const grows = state.stage < TUNING.maxPerDay;
  if (!adds.length && !grows) return null;
  const streak = dailyStreak(state, today);
  const base = streak < state.stageBase ? 0 : state.stageBase;
  const progress = Math.min(TUNING.stageEvery, streak - base);
  return { progress, daysLeft: TUNING.stageEvery - progress, perDay: grows ? state.stage + 1 : perDay(state), adds };
}
export function stageUp(state) {
  const adds = stageAdds(state.stage);
  const grows = state.stage < TUNING.maxPerDay;
  if (!adds.length && !grows) return null;
  state.stage++;
  return { stage: state.stage, perDay: perDay(state), adds };
}

// ---------- building sessions ----------
const r = (x, min = 1) => Math.max(min, Math.round(x));
const r5 = (x, min = 5) => Math.max(min, Math.round(x / 5) * 5);
const rest = secs => ({ type: 'rest', secs });
const sum = a => a.reduce((x, y) => x + y, 0);

export function clock(secs) {
  secs = Math.max(0, Math.round(secs));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}
export function qty(exId, n) { return EX[exId].unit === 'reps' ? String(Math.round(n)) : clock(n); }
export function amount(exId, n) { return `${qty(exId, n)} ${EX[exId].name.toLowerCase()}`; }

// One exercise's share of a morning. n = how many exercises share the session.
function block(exId, level, mode, n) {
  const ex = EX[exId], reps = ex.unit === 'reps';
  if (!reps && mode !== 'pyramid') mode = 'sets';
  const L = Math.max(level, reps ? 2 : 10);
  const q = reps ? r : r5;
  const k = n - 1;
  const steps = [];
  const seq = (arr, restSecs, extra = {}) => arr.forEach((t, i) => {
    if (i) steps.push(rest(restSecs));
    steps.push({ type: 'work', exId, target: t, label: arr.length > 1 ? `Set ${i + 1} of ${arr.length}` : 'One set', ...extra });
  });
  let desc;
  switch (mode) {
    case 'total': {
      const t = r(L * [2.2, 1.2, 0.8][k], 3);
      steps.push({ type: 'total', exId, target: t, label: 'Your pace' });
      desc = `${amount(exId, t)} in total, split however you like`;
      break;
    }
    case 'pyramid': {
      const p = q(L * 0.65, reps ? 2 : 10);
      const arr = [[0.4, 0.7, 1, 0.7, 0.4], [0.6, 1, 0.6], [0.7, 1]][k].map(f => q(p * f));
      seq(arr, 30);
      desc = `${ex.name.toLowerCase()} pyramid: ${arr.map(v => qty(exId, v)).join(', ')}`;
      break;
    }
    case 'emom': {
      const per = q(L * 0.4), mins = [4, 2, 1][k];
      for (let i = 0; i < mins; i++) {
        if (i) steps.push({ type: 'rest', emom: true, secs: 30 });
        steps.push({ type: 'work', exId, target: per, label: `Minute ${i + 1} of ${mins}`, emom: mins > 1 });
      }
      desc = `${amount(exId, per)} at the top of each minute, ${mins} minute${mins > 1 ? 's' : ''}`;
      break;
    }
    case 'tempo': {
      const t = q(L * 0.4), sets = [3, 2, 1][k];
      seq(Array(sets).fill(t), 45, { cue: 'Three seconds down, one second up.' });
      desc = `${sets} slow set${sets > 1 ? 's' : ''} of ${amount(exId, t)}, three seconds down`;
      break;
    }
    default: {
      const t = q(L * [0.6, 0.6, 0.7][k]), sets = [3, 2, 1][k];
      seq(Array(sets).fill(t), 45);
      desc = `${sets} set${sets > 1 ? 's' : ''} of ${amount(exId, t)}`;
    }
  }
  return { steps, desc, target: sum(steps.filter(s => s.type !== 'rest').map(s => s.target)) };
}

export function buildDaily(state, exIds, mode) {
  const steps = [], parts = [], descs = [];
  exIds.forEach((id, i) => {
    const b = block(id, state.exercises[id].level, mode, exIds.length);
    if (i) steps.push(rest(45));
    steps.push(...b.steps); parts.push({ exId: id, target: b.target }); descs.push(b.desc);
  });
  const blurb = descs.map((d, i) => (i ? 'Then ' : '') + d[0].toUpperCase() + d.slice(1) + '.').join(' ');
  return { kind: 'daily', mode, exIds, parts, steps, blurb };
}

function buildMax(ids, kind) {
  const steps = [];
  ids.forEach((id, i) => {
    if (i) steps.push(rest(60));
    steps.push({ type: 'max', exId: id, label: ids.length > 1 ? `Test ${i + 1} of ${ids.length}` : 'One all-out set' });
  });
  return {
    kind, mode: 'max', steps, exIds: ids, parts: ids.map(id => ({ exId: id })),
    blurb: kind === 'test'
      ? 'One all-out effort per exercise, a minute between. Every target gets reset from what you do today.'
      : 'One all-out set so the targets start in the right place. Stop when your form breaks.',
  };
}

function lastDone(state, id) {
  for (let i = state.log.length - 1; i >= 0; i--) {
    const l = state.log[i];
    if ((l.kind === 'daily' || l.kind === 'calibration') && l.parts.some(p => p.exId === id)) return l;
  }
  return null;
}
function pickExercises(state, n, skip = []) {
  return pool(state).filter(id => !skip.includes(id))
    .map((id, i) => ({ id, i, d: lastDone(state, id)?.date || '' }))
    .sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i)
    .slice(0, n).map(x => x.id);
}
function pickMode(state, exId, date) {
  const all = EX[exId].unit === 'reps' ? ['sets', 'total', 'pyramid', 'emom', 'tempo'] : ['sets', 'pyramid'];
  const last = lastDone(state, exId);
  const c = all.filter(m => !last || m !== last.mode);
  return c[hash(date + exId) % c.length];
}
function testIds(state) {
  return pool(state).filter(id => state.exercises[id]?.level != null)
    .sort((a, b) => state.exercises[a].tested < state.exercises[b].tested ? -1 : 1)
    .slice(0, TUNING.testMax);
}

// What should happen on a given date.
export function planFor(state, date) {
  const done = mainLog(state, date);
  if (done) return { kind: 'done', log: done, exIds: done.parts.map(p => p.exId) };
  const restDay = isRest(state, date);
  const nt = nextTestDate(state);
  if (!restDay && nt && date >= nt) {
    const ids = testIds(state);
    if (ids.length) return { kind: 'test', restDay, exIds: ids, session: buildMax(ids, 'test') };
  }
  const ids = pickExercises(state, perDay(state));
  const fresh = ids.find(id => exState(state, id).level == null);
  if (fresh) return { kind: 'calibration', restDay, exIds: [fresh], session: buildMax([fresh], 'calibration') };
  const mode = pickMode(state, ids[0], date);
  return { kind: 'daily', restDay, exIds: ids, mode, session: buildDaily(state, ids, mode) };
}

// A peek at tomorrow, to give you something to look forward to.
export function tomorrow(state, today) {
  const t = addDays(today, 1);
  if (isRest(state, t)) return { kind: 'rest' };
  const nt = nextTestDate(state);
  if (nt && t >= nt && testIds(state).length) return { kind: 'test' };
  const todayPlan = planFor(state, today);
  const skip = todayPlan.kind === 'done' ? [] : todayPlan.exIds;
  const ids = pickExercises(state, perDay(state), skip.length < pool(state).length ? skip : []);
  const fresh = ids.find(id => exState(state, id).level == null);
  return fresh ? { kind: 'calibration', exIds: [fresh] } : { kind: 'daily', exIds: ids };
}

// (a) a short bonus round right after the daily session
export function bonusFor(state, date) {
  if (hash(date + '|bonus') % TUNING.bonusOdds !== 0) return null;
  const main = mainLog(state, date);
  if (!main || main.kind !== 'daily' || state.log.some(l => l.date === date && l.kind === 'bonus')) return null;
  const used = main.parts.map(p => p.exId);
  const cands = ORDER.filter(id => !used.includes(id));
  const exId = cands[hash(date + '|b2') % cands.length];
  const es = state.exercises[exId];
  const q = EX[exId].unit === 'reps' ? r : r5;
  const n = es && es.level ? q(es.level * 0.5) : EX[exId].starter;
  return {
    kind: 'bonus', mode: 'bonus', exIds: [exId], parts: [{ exId, target: n }],
    steps: [{ type: 'work', exId, target: n, label: 'Bonus round' }], blurb: `One more thing: ${amount(exId, n)}.`,
  };
}

// (c) an optional second session later the same day
export function encoreFor(state, date, nowTs) {
  if (hash(date + '|encore') % TUNING.encoreOdds !== 0) return null;
  const main = mainLog(state, date);
  if (!main || state.log.some(l => l.date === date && l.kind === 'encore')) return null;
  const ready = pool(state).filter(id => state.exercises[id]?.level != null);
  if (!ready.length) return null;
  const used = main.parts.map(p => p.exId);
  const others = ready.filter(id => !used.includes(id));
  const from = others.length ? others : ready;
  const exId = from[hash(date + '|e2') % from.length];
  const q = EX[exId].unit === 'reps' ? r : r5;
  const n = q(state.exercises[exId].level * 0.5);
  const availableAt = (main.ts || 0) + TUNING.encoreDelayHours * 3600000;
  return {
    kind: 'encore', mode: 'encore', exIds: [exId], parts: [{ exId, target: n * 2 }], availableAt, ready: nowTs >= availableAt,
    steps: [{ type: 'work', exId, target: n, label: 'Set 1 of 2' }, rest(30), { type: 'work', exId, target: n, label: 'Set 2 of 2' }],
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
  const best = (s, id) => s.exercises[id]?.best || 0;
  add('first', 'First ember', 'Finish your first session.', false, (s) => s.log.length > 0);
  [[7, false], [30, true], [100, true], [365, true]].forEach(([n, m]) =>
    add(`streak_${n}`, `${n}-day streak`, `Show up ${n} scheduled days in a row.`, m, (s) => s.bestStreak >= n));
  [[10, false], [25, false], [50, true], [75, false], [100, true]].forEach(([n, m]) =>
    add(`pushups_${n}`, `${n} push-ups`, `${n} push-ups in a single set.`, m, (s) => best(s, 'pushups') >= n));
  [[25, false], [50, true], [100, true]].forEach(([n, m]) =>
    add(`squats_${n}`, `${n} squats`, `${n} squats in a single set.`, m, (s) => best(s, 'squats') >= n));
  [[60, false], [120, true], [180, true]].forEach(([n, m]) =>
    add(`plank_${n}`, `${n / 60}-minute plank`, `Hold a plank for ${clock(n)}.`, m, (s) => best(s, 'plank') >= n));
  [[500, false], [1000, true], [5000, true], [10000, true]].forEach(([n, m]) =>
    add(`reps_${n}`, `${n.toLocaleString()} lifetime reps`, `${n.toLocaleString()} total reps across every exercise.`, m, (s) => lifetimeReps(s) >= n));
  add('test_1', 'Measured', 'Complete a monthly fitness test.', false, (s) => s.log.some(l => l.kind === 'test'));
  add('stage_2', 'Double mornings', 'Thirty consistent days: two exercises a morning.', true, (s) => s.stage >= 2);
  add('stage_3', 'Triple mornings', 'Sixty consistent days: three exercises a morning.', true, (s) => s.stage >= 3);
  add('target_5', 'Five on target', 'Hit the target five sessions running in one exercise.', false, (s) => Object.values(s.exercises).some(e => e.bestTargetStreak >= 5));
  add('target_10', 'Ten on target', 'Hit the target ten sessions running in one exercise.', true, (s) => Object.values(s.exercises).some(e => e.bestTargetStreak >= 10));
  add('bonus_1', 'Asked for more', 'Finish a bonus round.', false, (s) => s.log.some(l => l.kind === 'bonus'));
  add('encore_1', 'Twice in one day', 'Finish an evening encore.', false, (s) => s.log.some(l => l.kind === 'encore'));
  return out;
}
export function lifetimeReps(state) {
  return sum(Object.entries(state.exercises).filter(([id]) => EX[id]?.unit === 'reps').map(([, e]) => e.total));
}

// ---------- recording a finished session ----------
// res: { sets: [{exId, n, total?}], secs }
export function recordSession(state, date, session, res, feedback, ts = Date.now()) {
  const kind = session.kind;
  const out = { kind, mode: session.mode, secs: res.secs, feedback, newAch: [], stageUp: null, changes: [] };
  const entry = { date, ts, kind, mode: session.mode, secs: Math.round(res.secs) };
  const doneBy = {};
  for (const s of res.sets) {
    const es = exState(state, s.exId);
    es.total += s.n;
    if (!s.total) es.best = Math.max(es.best, s.n);
    doneBy[s.exId] = (doneBy[s.exId] || 0) + s.n;
  }

  if (kind === 'test' || kind === 'calibration') {
    entry.parts = session.parts.map(p => ({ exId: p.exId, done: doneBy[p.exId] || 0 }));
    for (const p of entry.parts) {
      const es = state.exercises[p.exId];
      const before = es.level;
      es.level = Math.max(1, p.done); es.okRun = 0; es.missRun = 0; es.tested = date;
      es.hist.push([date, es.level]);
      out.changes.push({ exId: p.exId, before, after: es.level });
    }
    if (kind === 'test' || !state.lastTestDate) state.lastTestDate = date;
    out.completed = true;
  } else {
    entry.parts = session.parts.map(p => ({ exId: p.exId, target: p.target, done: doneBy[p.exId] || 0 }));
    out.completed = entry.parts.every(p => p.done >= p.target);
    if (kind === 'daily') {
      entry.feedback = feedback;
      for (const p of entry.parts) {
        const es = state.exercises[p.exId];
        const before = es.level, hit = p.done >= p.target;
        es.sessions++;
        es.targetStreak = hit ? es.targetStreak + 1 : 0;
        es.bestTargetStreak = Math.max(es.bestTargetStreak, es.targetStreak);
        applyFeedback(es, p.exId, hit, feedback);
        es.hist.push([date, es.level]);
        if (Math.round(es.level) !== Math.round(before)) out.changes.push({ exId: p.exId, before, after: es.level });
      }
    }
  }
  out.parts = entry.parts;
  state.log.push(entry);

  if (MAIN.includes(kind)) {
    const streak = dailyStreak(state, date);
    state.bestStreak = Math.max(state.bestStreak, streak);
    if (streak < state.stageBase) state.stageBase = 0;
    if (streak - state.stageBase >= TUNING.stageEvery) {
      const up = stageUp(state);
      if (up) { out.stageUp = up; state.stageBase = streak; }
    }
  }
  out.streak = dailyStreak(state, date);

  for (const a of achievementDefs()) {
    if (!state.ach[a.id] && a.test(state)) { state.ach[a.id] = date; out.newAch.push({ id: a.id, title: a.title, desc: a.desc, major: a.major }); }
  }
  return out;
}

// Keep only what a backup is allowed to carry, so an edited file cannot smuggle anything in.
export function sanitizeImport(d) {
  const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
  const num = (x, def = 0) => Number.isFinite(+x) ? +x : def;
  if (!d || typeof d !== 'object' || !Array.isArray(d.log) || !isDate(d.createdAt)) throw new Error('Not a backup file');
  const s = newState(d.createdAt);
  const st = d.settings || {};
  s.settings.name = String(st.name || 'Dan').slice(0, 40);
  s.settings.coachName = String(st.coachName || '').slice(0, 40);
  s.settings.persona = String(st.persona || '').slice(0, 4000);
  s.settings.model = String(st.model || s.settings.model).slice(0, 80);
  s.settings.restDays = (Array.isArray(st.restDays) ? st.restDays : [0]).map(Number).filter(n => n >= 0 && n <= 6).slice(0, 3);
  for (const k of ['sound', 'voice', 'vibrate', 'music']) s.settings[k] = st[k] !== false;
  s.stage = Math.min(8, Math.max(1, Math.round(num(d.stage, 1))));
  s.stageBase = num(d.stageBase); s.bestStreak = num(d.bestStreak);
  s.lastTestDate = isDate(d.lastTestDate) ? d.lastTestDate : null;
  for (const [id, e] of Object.entries(d.exercises || {})) {
    if (!EX[id] || !e) continue;
    const n = newEx();
    n.level = e.level == null ? null : num(e.level, 1);
    for (const k of ['okRun', 'missRun', 'best', 'total', 'sessions', 'targetStreak', 'bestTargetStreak']) n[k] = num(e[k]);
    n.tested = isDate(e.tested) ? e.tested : '';
    n.hist = (Array.isArray(e.hist) ? e.hist : []).filter(h => Array.isArray(h) && isDate(h[0])).map(h => [h[0], num(h[1])]);
    s.exercises[id] = n;
  }
  const kinds = [...MAIN, 'bonus', 'encore'], fbs = ['easy', 'right', 'hard'];
  for (const l of d.log) {
    if (!l || !isDate(l.date) || !kinds.includes(l.kind) || !Array.isArray(l.parts)) continue;
    const parts = l.parts.filter(p => p && EX[p.exId]).map(p => ({ exId: p.exId, done: num(p.done), ...(p.target != null ? { target: num(p.target) } : {}) }));
    if (!parts.length) continue;
    s.log.push({ date: l.date, ts: num(l.ts), kind: l.kind, mode: String(l.mode || '').replace(/[^a-z]/g, '').slice(0, 12), secs: num(l.secs), parts, ...(fbs.includes(l.feedback) ? { feedback: l.feedback } : {}) });
  }
  for (const [id, date] of Object.entries(d.ach || {})) if (/^[a-z0-9_]+$/.test(id) && isDate(date)) s.ach[id] = date;
  return s;
}
