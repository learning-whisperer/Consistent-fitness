import * as E from './engine.js';
import { EX, MODES, TUNING, DEFAULT_PERSONA, DEFAULT_COACH_NAME } from './data.js';
import { getReward, getGreeting, fallbackGreeting, coachName, callClaude } from './coach.js';
import { audio, startMusic, stopMusic, musicMood } from './music.js';

const KEY = 'cf_state_v2';
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const names = ids => ids.map(id => EX[id].name);

let S = load();
const ui = { tab: 'home', run: null, fb: null, reward: null, onboard: { name: 'Dan', restDays: [0] } };

function load() { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch { return null; } }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
// Add ?date=2027-01-15 to the address to preview another day.
function today() {
  const p = new URLSearchParams(location.search).get('date');
  return p && /^\d{4}-\d\d-\d\d$/.test(p) ? p : E.ymd(new Date());
}
function prettyDate(s) { return E.parse(s).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); }

// ---------- sound, voice, vibration, screen lock ----------
let wake;
function beep(freq = 660, dur = 0.12) {
  if (!S?.settings.sound) return;
  try {
    const a = audio(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = freq; o.connect(g); g.connect(a.destination);
    g.gain.setValueAtTime(0.3, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.start(); o.stop(a.currentTime + dur);
  } catch { /* no audio */ }
}
function buzz(p) { if (S?.settings.vibrate && navigator.vibrate) navigator.vibrate(p); }
function say(t) {
  if (!S?.settings.voice || !window.speechSynthesis) return;
  try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(t)); } catch { /* no voice */ }
}
async function lockScreen(on) {
  try {
    if (on && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
    else if (wake) { await wake.release(); wake = null; }
  } catch { /* not supported */ }
}

// ---------- shared pieces ----------
// Cinder's eye. Moods: awake, wide, sleepy, pleased.
function eye(mood = 'awake') {
  const almond = 'M8 85 Q160 -40 312 85 Q160 210 8 85Z';
  return `<svg class="eye ${mood}" viewBox="0 0 320 170" aria-hidden="true">
    <defs>
      <radialGradient id="iris"><stop offset="0" stop-color="#fff1a8"/><stop offset=".5" stop-color="#ffc021"/><stop offset="1" stop-color="#e8470c"/></radialGradient>
      <clipPath id="almond"><path d="${almond}"/></clipPath>
    </defs>
    <g clip-path="url(#almond)">
      <rect width="320" height="170" fill="#fff8e4"/>
      <circle cx="160" cy="85" r="78" fill="url(#iris)" stroke="#1a130e" stroke-width="5"/>
      <ellipse class="pupil" cx="160" cy="85" rx="12" ry="62" fill="#1a130e"/>
      <circle cx="190" cy="52" r="12" fill="#fff" opacity=".9"/>
      <rect class="lid" x="0" y="-172" width="320" height="172" fill="#1a130e"/>
      <rect class="lid2" x="0" y="170" width="320" height="172" fill="#1a130e"/>
    </g>
    <path d="${almond}" fill="none" stroke="#1a130e" stroke-width="8" stroke-linejoin="round"/>
  </svg>`;
}
function voice(text, live, loading) {
  return `<section class="voice">
    <p id="coachText" class="${loading ? 'loading' : ''}">${esc(text)}</p>
    <div class="lab dim">${esc(coachName(S.settings))}${loading ? '' : live ? ' · live' : ''}</div>
  </section>`;
}
function weekStrip() {
  const mark = { done: '✓', rest: 'z', missed: '×', today: '', before: '' };
  return `<section class="week">${E.week(S, today()).map(d =>
    `<div class="day ${d.status}"><i>${mark[d.status]}</i><span>${DAYS[d.dow][0]}</span></div>`).join('')}</section>`;
}
function teaser() {
  const t = E.tomorrow(S, today());
  const head = t.kind === 'rest' ? 'Rest day' : t.kind === 'test' ? 'Fitness test' : names(t.exIds).join(' + ');
  const sub = t.kind === 'rest' ? 'Nothing owed. The streak holds.'
    : t.kind === 'test' ? 'All out, every exercise. Clear twelve minutes.'
    : t.kind === 'calibration' ? 'First look: one all-out set to find your level.'
    : 'The format stays sealed until morning.';
  return `<section class="teaser ${t.exIds ? 'th-' + t.exIds[0] : t.kind === 'test' ? 'th-test' : ''}">
    <div class="lab">Tomorrow</div><h3>${esc(head)}</h3><p>${sub}</p></section>`;
}
function stageTrack() {
  const ns = E.nextStage(S, today());
  if (!ns) return '';
  const what = [ns.perDay > E.perDay(S) ? `${['', 'one', 'two', 'three'][ns.perDay]} exercises each morning` : '', ns.adds.length ? `${list(names(ns.adds).map(n => n.toLowerCase()))} join${ns.adds.length === 1 ? 's' : ''} the rotation` : ''].filter(Boolean).join(', and ');
  return `<section class="stage">
    <div class="lab">Next stage · ${ns.daysLeft} consistent day${ns.daysLeft === 1 ? '' : 's'} to go</div>
    <div class="track">${Array.from({ length: TUNING.stageEvery }, (_, i) => `<i class="${i < ns.progress ? 'on' : ''}"></i>`).join('')}</div>
    <p>Unlocks ${what}.</p>
  </section>`;
}

// ---------- rendering ----------
function setTheme(t) { document.body.className = 'th-' + t; }
function render() {
  if (!S) { setTheme('pushups'); return (app.innerHTML = viewOnboard()); }
  if (ui.run) return (app.innerHTML = viewRun());
  if (ui.fb) return (app.innerHTML = viewFeedback());
  if (ui.reward) return (app.innerHTML = viewReward());
  const body = ui.tab === 'progress' ? viewProgress() : ui.tab === 'settings' ? viewSettings() : viewHome();
  app.innerHTML = body + `
    <nav class="tabs">
      ${[['home', 'Today'], ['progress', 'Hoard'], ['settings', 'Settings']].map(([id, label]) =>
        `<button class="${ui.tab === id ? 'on' : ''}" data-act="tab" data-v="${id}">${label}</button>`).join('')}
    </nav>`;
}

function greetingCtx(plan) {
  const d = today();
  const y = E.mainLog(S, E.addDays(d, -1));
  return {
    date: d, weekday: DAYS[E.parse(d).getDay()],
    planKind: plan.kind === 'done' ? 'done' : plan.restDay ? 'rest' : plan.kind,
    exercises: plan.exIds ? names(plan.exIds) : null,
    format: plan.mode ? MODES[plan.mode].name : null,
    targets: plan.session?.parts.filter(p => p.target).map(p => E.amount(p.exId, p.target)) ?? null,
    streak: E.dailyStreak(S, d), bestStreak: S.bestStreak, daysTrained: E.daysTrained(S),
    daysToTest: E.daysToTest(S, d),
    missedYesterday: E.week(S, d)[5].status === 'missed',
    yesterday: y ? { kind: y.kind, results: y.parts.map(p => ({ exercise: EX[p.exId].name, target: p.target, done: p.done })), feedback: y.feedback } : 'no session',
  };
}

function viewHome() {
  const d = today();
  const plan = E.planFor(S, d);
  const streak = E.dailyStreak(S, d);
  const dtt = E.daysToTest(S, d);
  const done = plan.kind === 'done', restDay = !done && plan.restDay;
  setTheme(restDay ? 'paper' : plan.kind === 'test' ? 'test' : plan.exIds[0]);

  // greeting: show cached or fallback now, fetch a live one once per day
  const ctx = greetingCtx(plan);
  let g = S.coach.date === d && S.coach.kind === ctx.planKind ? S.coach : null;
  if (!g) {
    g = { date: d, kind: ctx.planKind, text: done ? 'You have paid today\'s tribute. Go and be useful elsewhere.' : fallbackGreeting(ctx), live: false };
    S.coach = g; save();
    if (S.settings.apiKey && !done) getGreeting(S.settings, ctx).then(res => {
      if (!res.live) return;
      S.coach = { date: d, kind: ctx.planKind, ...res }; save();
      if (!ui.run && !ui.fb && !ui.reward && ui.tab === 'home') render();
    });
  }

  let main;
  if (done) {
    const l = plan.log;
    const enc = E.encoreFor(S, d, Date.now());
    const bonus = E.bonusFor(S, d);
    const what = l.kind === 'daily' ? list(l.parts.map(p => E.amount(p.exId, p.done))) + `, in ${E.clock(l.secs)}.`
      : l.kind === 'test' ? 'Fitness test complete. Every target has been reset.' : `${EX[l.parts[0].exId].name} calibrated at ${E.qty(l.parts[0].exId, l.parts[0].done)}.`;
    main = `<section class="ticket">
        <div class="lab">Today · paid in full</div>
        <h2>${esc(what)}</h2>
      </section>
      ${bonus ? `<section class="ticket gold"><div class="lab">Bonus round</div><h3>${esc(bonus.blurb)}</h3><button class="btn" data-act="start" data-v="bonus">Take it</button></section>` : ''}
      ${enc ? `<section class="ticket gold"><div class="lab">Evening encore · optional</div><h3>${esc(enc.blurb)}</h3>
        ${enc.ready ? `<button class="btn" data-act="start" data-v="encore">Start the encore</button>` : `<p>Opens at ${new Date(enc.availableAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>`}</section>` : ''}
      ${teaser()}`;
  } else if (restDay) {
    main = `<section class="ticket">
        <div class="lab">Rest day</div>
        <h2>Nothing owed today.</h2>
        <p>Your streak is safe. Train anyway and it still counts.</p>
        <button class="btn ghost" data-act="start" data-v="main">Train anyway</button>
      </section>${teaser()}`;
  } else {
    const s = plan.session;
    const daily = plan.kind === 'daily';
    const tag = daily ? `${MODES[plan.mode].name} · ${MODES[plan.mode].tag}` : plan.kind === 'test' ? 'Monthly fitness test · about 12 minutes' : 'First look · one set';
    const nums = daily ? s.parts.map(p => `<div class="num"><b>${E.qty(p.exId, p.target)}</b><span>${esc(EX[p.exId].name)}</span></div>`).join('<i class="plus">+</i>')
      : `<div class="num"><b>MAX</b><span>${esc(list(names(plan.exIds)))}</span></div>`;
    main = `<section class="ticket today">
        <div class="lab">${esc(tag)}</div>
        <div class="nums n${daily ? s.parts.length : 1}">${nums}</div>
        <p>${esc(s.blurb)}</p>
        <details><summary>How to do ${plan.exIds.length > 1 ? 'them' : 'it'}</summary>${plan.exIds.map(id => `<p><b>${esc(EX[id].name)}.</b> ${esc(EX[id].how)}</p>`).join('')}</details>
        <button class="btn big" data-act="start" data-v="main">Start</button>
      </section>`;
  }

  const notice = done || plan.kind === 'test' || dtt == null ? '' : dtt === 1
    ? `<section class="notice"><b>Fitness test tomorrow.</b> Plan for about 12 minutes instead of 5.</section>`
    : dtt <= 7 ? `<section class="notice">Fitness test in <b>${dtt} days</b>.</section>` : '';

  const preview = d !== E.ymd(new Date()) ? `<a class="notice" href="./"><b>Preview date.</b> Anything you log lands on ${esc(d)}. Tap to return to today.</a>` : '';
  return `${preview}<header class="top">
      <div><div class="lab">${prettyDate(d)}</div><h1>${done ? 'Done' : 'Morning'}, ${esc(S.settings.name)}.</h1></div>
      <button class="coin" data-act="tab" data-v="progress" aria-label="Streak"><b>${streak}</b><span>day${streak === 1 ? '' : 's'}</span></button>
    </header>
    ${eye(done ? 'pleased' : restDay ? 'sleepy' : plan.kind === 'test' ? 'wide' : 'awake')}
    ${voice(g.text, g.live)}
    ${main}
    ${weekStrip()}
    ${notice}
    ${stageTrack()}`;
}

// ---------- the session runner ----------
function startRun(session) {
  ui.run = { session, i: 0, sets: [], t0: Date.now(), phase: 'ready' };
  lockScreen(true);
  audio();
  if (S.settings.music) startMusic(E.hash(today()));
  enterStep();
  render();
}
function step() { return ui.run.session.steps[ui.run.i]; }
function enterStep() {
  const run = ui.run, st = step();
  run.stepT0 = Date.now(); run.phase = 'ready'; run.lastBeep = null; run.edit = false;
  musicMood(st.type === 'rest' ? 'rest' : 'work');
  if (st.type === 'rest') {
    if (!st.emom) run.restEnd = Date.now() + st.secs * 1000;
    say('Rest.');
  } else if (st.type === 'work') {
    run.actual = st.target;
    if (st.emom) run.minuteEnd = Date.now() + 60000;
    say(`${E.amount(st.exId, st.target)}.`);
  } else if (st.type === 'total') {
    run.count = 0;
    say(`${E.amount(st.exId, st.target)}, your pace. Go.`);
  } else {
    const es = S.exercises[st.exId];
    run.actual = Math.round(es?.level || es?.best || EX[st.exId].starter);
    say(`${EX[st.exId].name}. As many as you can.`);
  }
}
function nextStep() {
  const run = ui.run, prev = step();
  run.i++;
  if (run.i >= run.session.steps.length) return finishRun();
  const st = step();
  if (st.type === 'rest' && st.emom) run.restEnd = Math.max(Date.now() + 8000, run.minuteEnd);
  enterStep();
  if (prev.type === 'rest') { beep(880, 0.3); buzz([120, 60, 120]); }
  render();
}
function logSet(n, total) { ui.run.sets.push({ exId: step().exId, n, ...(total ? { total: true } : {}) }); nextStep(); }

function finishRun() {
  const run = ui.run, s = run.session;
  const res = { sets: run.sets, secs: (Date.now() - run.t0) / 1000 };
  ui.run = null; lockScreen(false); stopMusic();
  beep(990, 0.4); buzz([200, 80, 200]);
  if (s.kind === 'daily') ui.fb = { session: s, res };
  else complete(s, res, null);
  render();
}

function complete(session, res, feedback) {
  const d = today();
  const sumr = E.recordSession(S, d, session, res, feedback);
  save();
  S.coach = {};
  const exId = sumr.parts[0].exId, es = S.exercises[exId];
  const ctx = {
    date: d, name: S.settings.name, sessionKind: sumr.kind, format: MODES[session.mode]?.name || session.mode,
    results: sumr.parts.map(p => ({ exercise: EX[p.exId].name, unit: EX[p.exId].unit, target: p.target ?? null, done: p.done })),
    hitEveryTarget: sumr.completed, feedback, seconds: Math.round(res.secs),
    levelChanges: sumr.changes.map(c => ({ exercise: EX[c.exId].name, before: c.before == null ? null : Math.round(c.before), after: Math.round(c.after) })),
    exId, exercise: EX[exId].name, levelNow: es.level, firstLevel: es.hist[0]?.[1] ?? null, firstLevelDate: es.hist[0]?.[0] ?? null,
    bestSingleSet: es.best, targetStreak: es.targetStreak,
    streak: sumr.streak, bestStreak: S.bestStreak, daysTrained: E.daysTrained(S),
    lifetimeReps: E.lifetimeReps(S), sessionsLogged: S.log.length,
    newAchievements: sumr.newAch.map(a => a.title),
    newStage: sumr.stageUp ? { exercisesPerMorning: sumr.stageUp.perDay, joined: names(sumr.stageUp.adds) } : null,
    daysToNextFitnessTest: E.daysToTest(S, d),
  };
  ui.reward = { sum: sumr, text: '', live: false, loading: true };
  getReward(S.settings, ctx).then(r => {
    if (!ui.reward) return;
    Object.assign(ui.reward, r, { loading: false });
    const el = document.getElementById('coachText');
    if (el) { el.textContent = r.text; el.className = ''; } else render();
  });
  if (sumr.newAch.length || sumr.stageUp) setTimeout(() => confetti(sumr.newAch.some(a => a.major) || sumr.stageUp ? 180 : 70), 300);
}

function viewRun() {
  const run = ui.run, s = run.session, st = step();
  const works = s.steps.filter(x => x.type !== 'rest');
  const bar = `<header class="runbar">
      <div class="dots">${works.map((x, i) => `<i class="${i < run.sets.length ? 'on' : ''}"></i>`).join('')}</div>
      <button class="chip" data-act="music" aria-pressed="${S.settings.music}">${S.settings.music ? '♪ on' : '♪ off'}</button>
      <button class="chip" data-act="quit" aria-label="End session">✕</button>
    </header>`;
  if (st.type === 'rest') {
    setTheme('dark');
    const nx = s.steps[run.i + 1];
    return `<main class="run">${bar}
      <div class="mid">
        <div class="lab">Rest</div>
        <div class="giant" id="clock">${Math.max(0, Math.ceil((run.restEnd - Date.now()) / 1000))}</div>
        <p class="next">Next: <b>${nx.type === 'max' ? `${esc(EX[nx.exId].name)}, all out` : esc(E.amount(nx.exId, nx.target))}</b></p>
      </div>
      <footer class="acts row"><button class="btn ghost" data-act="moreRest">+15s</button><button class="btn" data-act="skipRest">Go now</button></footer>
    </main>`;
  }
  setTheme(st.exId);
  const ex = EX[st.exId], timed = ex.unit === 'seconds', max = st.type === 'max';
  const stepper = (label, big) => `<div class="stepper">
      <button data-act="adj" data-v="-1" aria-label="One fewer">−</button>
      <div><b id="actual">${run.actual}</b><span>${label}</span></div>
      <button data-act="adj" data-v="1" aria-label="One more">+</button>
      ${big ? `<button data-act="adj" data-v="5">+5</button>` : ''}
    </div>`;
  let mid, acts;
  if (st.type === 'total') {
    const left = Math.max(0, st.target - run.count);
    mid = `<div class="lab">${esc(ex.name)} · your pace · <span id="clock">0:00</span></div>
      <div class="giant">${run.count}</div>
      <div class="unit">of ${st.target} · ${left} to go</div>`;
    acts = `<div class="row">${[1, 5, 10].map(n => `<button class="btn" data-act="add" data-v="${n}">+${n}</button>`).join('')}</div>
      <div class="row"><button class="btn ghost" data-act="add" data-v="-1">Undo 1</button><button class="btn ghost" data-act="finishTotal">Stop here</button></div>`;
  } else if (timed && run.phase === 'hold') {
    mid = `<div class="lab">${esc(ex.name)} · ${max ? 'hold as long as your form holds' : 'hold'}</div><div class="giant" id="clock">0:00</div>`;
    acts = `<button class="btn ghost" data-act="stopHold">${max ? 'Stop' : 'Stop early'}</button>`;
  } else if (timed) {
    mid = `<div class="lab">${esc(st.label)}</div><div class="giant">${max ? 'MAX' : E.clock(st.target)}</div><div class="unit">${esc(ex.name)}</div><p class="hint">${esc(ex.how)}</p>`;
    acts = `<button class="btn big" data-act="startHold">Start hold</button>`;
  } else if (max) {
    mid = `<div class="lab">${esc(st.label)}</div><div class="giant">MAX</div><div class="unit">${esc(ex.name)}</div>
      <p class="hint">One unbroken set. Stop when your form breaks, then set the count below.</p>`;
    acts = `${stepper('reps done', true)}<button class="btn big" data-act="doneSet">Log it</button>`;
  } else {
    mid = `<div class="lab">${esc(st.label)}${st.emom ? ` · <span id="clock"></span> left` : ''}</div>
      <div class="giant">${st.target}</div><div class="unit">${esc(ex.name)}</div>
      <p class="hint">${esc(st.cue || ex.how)}</p>`;
    acts = run.edit ? `${stepper('actually done')}<button class="btn big" data-act="doneSet">Log it</button>`
      : `<button class="btn big" data-act="doneSet">Done</button><button class="link" data-act="edit">I did a different number</button>`;
  }
  return `<main class="run">${bar}<div class="mid">${mid}</div><footer class="acts">${acts}</footer></main>`;
}

function tick() {
  const run = ui.run;
  if (!run) return;
  const el = document.getElementById('clock');
  const now = Date.now(), st = step();
  if (st.type === 'rest') {
    const left = Math.ceil((run.restEnd - now) / 1000);
    if (left <= 0) return nextStep();
    if (left <= 3 && run.lastBeep !== left) { run.lastBeep = left; beep(660); }
    if (el) el.textContent = left;
  } else if (st.type === 'total') {
    if (el) el.textContent = E.clock((now - run.stepT0) / 1000);
  } else if (run.phase === 'hold') {
    const gone = (now - run.stepT0) / 1000;
    if (st.type === 'max') { if (el) el.textContent = E.clock(gone); return; }
    const left = Math.ceil(st.target - gone);
    if (left <= 0) return logSet(st.target);
    if (left <= 3 && run.lastBeep !== left) { run.lastBeep = left; beep(660); }
    if (el) el.textContent = E.clock(left);
  } else if (st.emom && el) {
    el.textContent = E.clock(Math.max(0, (run.minuteEnd - now) / 1000));
  }
}
setInterval(tick, 200);

// ---------- feedback and reward ----------
function viewFeedback() {
  const { session, res } = ui.fb;
  setTheme(session.exIds[0]);
  const doneBy = {};
  res.sets.forEach(s => doneBy[s.exId] = (doneBy[s.exId] || 0) + s.n);
  const hit = session.parts.every(p => (doneBy[p.exId] || 0) >= p.target);
  return `<main class="run">
    <div class="mid">
      <div class="lab">${E.clock(res.secs)} · ${hit ? 'every target hit' : 'short of the target'}</div>
      <h1 class="ask">How did that feel?</h1>
      <p class="hint">Your answer sets the next target.</p>
    </div>
    <footer class="acts">
      <button class="btn fbb" data-act="fb" data-v="easy"><b>Easy</b><span>I had more in me. Raise it.</span></button>
      <button class="btn fbb" data-act="fb" data-v="right"><b>Just right</b><span>Hard, and I got there.</span></button>
      <button class="btn fbb" data-act="fb" data-v="hard"><b>Too hard</b><span>That was past my edge.</span></button>
    </footer>
  </main>`;
}

function viewReward() {
  const { sum, text, live, loading } = ui.reward;
  const d = today();
  setTheme(sum.kind === 'test' ? 'test' : sum.parts[0].exId);
  const stats = sum.parts.map(p => `<div><b>${E.qty(p.exId, p.done)}</b><span>${esc(EX[p.exId].name)}</span></div>`);
  stats.push(`<div><b>${E.clock(sum.secs)}</b><span>time</span></div>`);
  const changes = sum.changes.map(c => {
    const name = esc(EX[c.exId].name);
    if (c.before == null) return `<li><b>${name}</b> starts at ${E.qty(c.exId, c.after)}.</li>`;
    if (sum.kind === 'test') return `<li><b>${name}</b> ${E.qty(c.exId, c.before)} → ${E.qty(c.exId, c.after)}</li>`;
    return `<li><b>${name}</b> ${c.after > c.before ? 'goes up' : 'eases off'}: level ${E.qty(c.exId, c.before)} → ${E.qty(c.exId, c.after)}</li>`;
  }).join('');
  const bonus = sum.kind === 'daily' ? E.bonusFor(S, d) : null;
  const main = ['daily', 'test', 'calibration'].includes(sum.kind);
  const title = sum.kind === 'test' ? 'Measured.' : sum.kind === 'calibration' ? 'Baseline set.' : sum.kind === 'bonus' ? 'Bonus banked.' : sum.kind === 'encore' ? 'Twice today.' : sum.completed ? 'Paid in full.' : 'Logged.';
  const up = sum.stageUp;
  return `<main class="reward">
    <header class="top">
      <div><div class="lab">${prettyDate(d)}</div><h1>${title}</h1></div>
      <div class="coin drop"><b>${sum.streak}</b><span>day${sum.streak === 1 ? '' : 's'}</span></div>
    </header>
    <section class="stats">${stats.join('')}</section>
    ${sum.newAch.map(a => `<section class="ticket ${a.major ? 'gold' : ''}"><div class="lab">${a.major ? 'Major milestone' : 'Added to the hoard'}</div><h2>${esc(a.title)}</h2><p>${esc(a.desc)}</p></section>`).join('')}
    ${up ? `<section class="ticket gold"><div class="lab">New stage</div><h2>${up.perDay > 1 ? `${['', 'One', 'Two', 'Three'][up.perDay]} exercises a morning` : 'The rotation grows'}</h2>${up.adds.length ? `<p>${esc(list(names(up.adds)))} join the rotation.</p>` : ''}</section>` : ''}
    ${eye('pleased')}
    ${voice(loading ? `${coachName(S.settings)} is looking you over…` : text, live, loading)}
    ${changes ? `<ul class="changes">${changes}</ul>` : ''}
    ${bonus ? `<section class="ticket gold"><div class="lab">Not so fast · bonus round</div><h3>${esc(bonus.blurb)}</h3><button class="btn" data-act="start" data-v="bonus">Take it</button></section>` : ''}
    ${main ? teaser() : ''}
    <button class="btn ${bonus ? 'ghost' : 'big'}" data-act="closeReward">${bonus ? 'Not today' : 'Done'}</button>
  </main>`;
}

function confetti(n) {
  const c = document.createElement('canvas');
  c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight;
  document.body.appendChild(c);
  const g = c.getContext('2d'), colors = ['#ffc021', '#1a130e', '#fff8e4', '#ff4f1f', '#2540ff'];
  const ps = Array.from({ length: n }, () => ({
    x: c.width / 2, y: c.height * 0.3, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 14 - 3,
    s: 6 + Math.random() * 8, c: colors[Math.floor(Math.random() * colors.length)], r: Math.random() * 6, round: Math.random() < 0.4,
  }));
  let f = 0;
  (function frame() {
    g.clearRect(0, 0, c.width, c.height);
    for (const p of ps) {
      p.vy += 0.38; p.x += p.vx; p.y += p.vy; p.r += 0.2;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.globalAlpha = Math.max(0, 1 - f / 120);
      if (p.round) { g.beginPath(); g.arc(0, 0, p.s / 2, 0, 7); g.fill(); } else g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
      g.restore();
    }
    if (++f < 120) requestAnimationFrame(frame); else c.remove();
  })();
}

// ---------- progress ----------
function spark(hist) {
  if (hist.length < 2) return '';
  const vals = hist.map(h => h[1]), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 100).toFixed(1)},${(28 - (v - lo) / span * 24).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
function viewProgress() {
  setTheme('paper');
  const d = today();
  const defs = E.achievementDefs();
  const got = defs.filter(a => S.ach[a.id]);
  const exCards = E.pool(S).map(id => {
    const es = E.exState(S, id), ex = EX[id];
    return `<section class="exrow th-${id}">
      <div class="row"><h3>${esc(ex.name)}</h3><b class="lv">${es.level == null ? 'new' : E.qty(id, es.level)}</b></div>
      ${spark(es.hist)}
      <div class="mini"><span>best set <b>${E.qty(id, es.best)}</b></span><span>on target <b>${es.targetStreak}×</b></span><span>lifetime <b>${ex.unit === 'reps' ? es.total.toLocaleString() : E.clock(es.total)}</b></span></div>
    </section>`;
  }).join('');
  const recent = S.log.slice(-14).reverse().map(l => {
    const tag = { test: 'Test', calibration: 'First look', bonus: 'Bonus', encore: 'Encore', daily: '' }[l.kind] || '';
    const res = l.parts.map(p => `${EX[p.exId].name} ${E.qty(p.exId, p.done)}${p.target ? '/' + E.qty(p.exId, p.target) : ''}`).join(', ');
    return `<li><span>${esc(l.date.slice(5))}</span><b>${esc(res)}</b><em>${esc(tag || l.feedback || '')}</em></li>`;
  }).join('');
  return `<header class="top"><div><div class="lab">Everything you have banked</div><h1>The hoard</h1></div></header>
    <section class="stats">
      <div><b>${E.dailyStreak(S, d)}</b><span>day streak</span></div>
      <div><b>${S.bestStreak}</b><span>best streak</span></div>
      <div><b>${E.daysTrained(S)}</b><span>days trained</span></div>
    </section>
    ${weekStrip()}
    ${stageTrack()}
    <h4>Exercises · level is your best unbroken set</h4>
    ${exCards}
    <h4>Milestones · ${got.length} of ${defs.length}</h4>
    <section class="ach-grid">
      ${defs.map(a => `<div class="ach ${S.ach[a.id] ? 'got' : ''} ${a.major ? 'major' : ''}"><b>${esc(a.title)}</b><span>${S.ach[a.id] ? esc(S.ach[a.id]) : esc(a.desc)}</span></div>`).join('')}
    </section>
    <h4>Recent sessions</h4>
    <ul class="history">${recent || '<li><span></span><b>Nothing yet.</b></li>'}</ul>`;
}

// ---------- settings and onboarding ----------
function restChips(sel, act) {
  return `<div class="chips">${DAYS.map((n, i) => `<button class="${sel.includes(i) ? 'on' : ''}" data-act="${act}" data-v="${i}">${n}</button>`).join('')}</div>`;
}
function viewSettings() {
  setTheme('paper');
  const st = S.settings;
  const tog = (k, label) => `<label class="tog"><span>${label}</span><input type="checkbox" data-set="${k}" ${st[k] ? 'checked' : ''}></label>`;
  return `<header class="top"><div><div class="lab">Settings</div><h1>Tune it</h1></div></header>
    <section class="ticket form">
      <label>Your name<input data-set="name" maxlength="40" value="${esc(st.name)}"></label>
      <label>Rest days <span class="soft">up to three; they never break a streak</span></label>
      ${restChips(st.restDays, 'restDay')}
      ${tog('music', 'Workout music')}${tog('voice', 'Spoken cues')}${tog('sound', 'Countdown beeps')}${tog('vibrate', 'Vibration')}
    </section>
    <section class="ticket form">
      <h3>The coach</h3>
      <p class="soft">${st.apiKey ? 'Live coach is on.' : 'Running on cached lines. Add a Claude API key to make the coach live.'}</p>
      <p class="soft">Create a key at console.anthropic.com just for this app, and give it a low monthly spend limit.</p>
      <label>Claude API key <span class="soft">stored only on this phone</span><input data-set="apiKey" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(st.apiKey)}"></label>
      <button class="btn ghost" data-act="testCoach">Test the live coach</button>
      <p class="soft" id="coachTest"></p>
      <details><summary>Change the character</summary>
        <label>Coach name<input data-set="coachName" maxlength="40" placeholder="${DEFAULT_COACH_NAME}" value="${esc(st.coachName)}"></label>
        <label>Model<input data-set="model" maxlength="80" value="${esc(st.model)}"></label>
        <label>Personality <span class="soft">blank uses the default</span>
          <textarea data-set="persona" rows="6" maxlength="4000" placeholder="${esc(DEFAULT_PERSONA.slice(0, 160))}…">${esc(st.persona)}</textarea></label>
      </details>
    </section>
    <section class="ticket form">
      <h3>Your data</h3>
      <p class="soft">Progress lives only on this phone. Export a backup now and then. Backups never include your API key.</p>
      <button class="btn ghost" data-act="export">Export backup</button>
      <label class="btn ghost filebtn">Import backup<input type="file" accept="application/json" data-act-change="import"></label>
      <button class="btn ghost danger" data-act="reset">Erase everything</button>
    </section>`;
}
function viewOnboard() {
  const o = ui.onboard;
  return `<main class="onboard">
    ${eye('awake')}
    <div class="lab">Five minutes, every morning</div>
    <h1>This is ${DEFAULT_COACH_NAME}.</h1>
    <section class="voice"><p>I am a very old dragon. I gave up hoarding gold centuries ago. Now I hoard personal records, and I have decided to start with yours.</p></section>
    <section class="ticket form">
      <label>What should ${DEFAULT_COACH_NAME} call you?<input data-ob="name" maxlength="40" value="${esc(o.name)}"></label>
      <label>Which days do you rest? <span class="soft">they never break a streak</span></label>
      ${restChips(o.restDays, 'obRest')}
      <ul class="how3">
        <li><b>One exercise a morning,</b> a different one each day, in a different format.</li>
        <li><b>Your first look at each exercise</b> is one all-out set, so the targets fit you.</li>
        <li><b>Thirty consistent days</b> and the mornings grow to two exercises.</li>
      </ul>
      <button class="btn big" data-act="begin">Begin</button>
    </section>
  </main>`;
}

// ---------- actions ----------
const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : arr.length < 3 ? [...arr, v].sort() : arr;
const acts = {
  tab: v => { ui.tab = v; render(); scrollTo(0, 0); },
  begin: () => { S = E.newState(today(), { name: ui.onboard.name.trim().slice(0, 40) || 'Dan', restDays: ui.onboard.restDays }); save(); render(); scrollTo(0, 0); },
  obRest: v => { ui.onboard.restDays = toggle(ui.onboard.restDays, +v); render(); },
  restDay: v => { S.settings.restDays = toggle(S.settings.restDays, +v); S.coach = {}; save(); render(); },
  start: v => {
    const d = today();
    const session = v === 'bonus' ? E.bonusFor(S, d) : v === 'encore' ? E.encoreFor(S, d, Date.now()) : E.planFor(S, d).session;
    if (!session) return;
    ui.reward = null; startRun(session); scrollTo(0, 0);
  },
  music: () => {
    S.settings.music = !S.settings.music; save();
    if (S.settings.music) { startMusic(E.hash(today())); musicMood(step().type === 'rest' ? 'rest' : 'work'); } else stopMusic();
    render(); tick();
  },
  edit: () => { ui.run.edit = true; render(); },
  adj: v => { const run = ui.run; run.actual = Math.max(0, run.actual + +v); document.getElementById('actual').textContent = run.actual; },
  doneSet: () => logSet(ui.run.actual),
  startHold: () => { ui.run.phase = 'hold'; ui.run.stepT0 = Date.now(); ui.run.lastBeep = null; beep(880, 0.2); render(); },
  stopHold: () => logSet(Math.round((Date.now() - ui.run.stepT0) / 1000)),
  skipRest: () => nextStep(),
  moreRest: () => { ui.run.restEnd += 15000; tick(); },
  add: v => {
    const run = ui.run; run.count = Math.max(0, run.count + +v);
    if (run.count >= step().target) return logSet(run.count, true);
    render(); tick();
  },
  finishTotal: () => logSet(ui.run.count, true),
  quit: () => { if (confirm('End this session without logging it?')) { ui.run = null; lockScreen(false); stopMusic(); render(); } },
  fb: v => { const { session, res } = ui.fb; ui.fb = null; complete(session, res, v); render(); scrollTo(0, 0); },
  closeReward: () => { ui.reward = null; ui.tab = 'home'; render(); scrollTo(0, 0); },
  testCoach: async () => {
    const out = document.getElementById('coachTest');
    out.textContent = 'Calling…';
    try { out.textContent = await callClaude(S.settings, `Introduce yourself to ${S.settings.name} in two sentences.`); }
    catch (e) { out.textContent = `No luck: ${e.message}`; }
  },
  export: () => {
    const copy = { ...S, settings: { ...S.settings, apiKey: '' }, coach: {} };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' }));
    a.download = `consistent-backup-${today()}.json`; a.click();
  },
  reset: () => { if (confirm('Erase all progress on this phone? This cannot be undone.')) { localStorage.removeItem(KEY); S = null; render(); } },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && acts[b.dataset.act]) acts[b.dataset.act](b.dataset.v);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.set) {
    S.settings[t.dataset.set] = t.type === 'checkbox' ? t.checked : t.value.trim();
    S.coach = {};
    save();
    if (t.dataset.set === 'apiKey') render();
  } else if (t.dataset.ob) {
    ui.onboard[t.dataset.ob] = t.value;
  } else if (t.dataset.actChange === 'import' && t.files[0]) {
    t.files[0].text().then(txt => {
      const clean = E.sanitizeImport(JSON.parse(txt));
      if (confirm('Replace everything on this phone with this backup?')) { clean.settings.apiKey = S.settings.apiKey; S = clean; save(); render(); }
    }).catch(err => alert(`Import failed: ${err.message}`));
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (ui.run) lockScreen(true); else if (S && !ui.fb && !ui.reward) render();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
render();
