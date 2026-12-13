import * as E from './engine.js';
import { EX, ORDER, MODES, TUNING, DEFAULT_PERSONA, DEFAULT_COACH_NAME } from './data.js';
import { getReward, getGreeting, fallbackGreeting, coachName, callClaude } from './coach.js';

const KEY = 'cf_state_v1';
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let S = load();
const ui = { tab: 'home', run: null, fb: null, reward: null, onboard: { name: 'Dan', restDays: [0], apiKey: '' } };

function load() { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch { return null; } }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
// Add ?date=2027-01-15 to the address to preview another day.
function today() {
  const p = new URLSearchParams(location.search).get('date');
  return p && /^\d{4}-\d\d-\d\d$/.test(p) ? p : E.ymd(new Date());
}
function prettyDate(s) { return E.parse(s).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); }
const lvl = (exId, n) => EX[exId].unit === 'reps' ? Math.round(n) : E.clock(n);

// ---------- sound, voice, vibration, screen lock ----------
let actx, wake;
function beep(freq = 660, dur = 0.12) {
  if (!S?.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = freq; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.25, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
    o.start(); o.stop(actx.currentTime + dur);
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

// ---------- rendering ----------
function render() {
  if (!S) return (app.innerHTML = viewOnboard());
  if (ui.run) return (app.innerHTML = viewRun());
  if (ui.fb) return (app.innerHTML = viewFeedback());
  if (ui.reward) return (app.innerHTML = viewReward());
  const body = ui.tab === 'progress' ? viewProgress() : ui.tab === 'settings' ? viewSettings() : viewHome();
  app.innerHTML = body + `
    <nav class="tabs">
      ${[['home', 'Today'], ['progress', 'Progress'], ['settings', 'Settings']].map(([id, label]) =>
        `<button class="${ui.tab === id ? 'on' : ''}" data-act="tab" data-v="${id}">${label}</button>`).join('')}
    </nav>`;
}

const flame = `<svg viewBox="0 0 24 24" class="flame"><path d="M12 2c1 4 5 5.500 5 10.500A5 5 0 0 1 7 13c0-1.500.500-2.500 1.500-3.500C8.500 12 10 12.500 10.500 11 11.500 8 10 5 12 2z" fill="currentColor"/></svg>`;

function coachCard(text, live, loading) {
  return `<section class="coach">
    <div class="avatar">${flame}</div>
    <div>
      <div class="coach-name">${esc(coachName(S.settings))} <span class="src">${loading ? '' : live ? 'live' : 'from the archive'}</span></div>
      <p id="coachText" class="${loading ? 'loading' : ''}">${esc(text)}</p>
    </div>
  </section>`;
}

function greetingCtx(plan) {
  const d = today();
  const y = E.mainLog(S, E.addDays(d, -1));
  return {
    date: d, weekday: DAYS[E.parse(d).getDay()],
    planKind: plan.kind === 'done' ? 'done' : plan.restDay ? 'rest' : plan.kind,
    exercise: plan.exId ? EX[plan.exId].name : null,
    mode: plan.mode ? MODES[plan.mode].name : null,
    target: plan.session?.target ?? null,
    streak: E.dailyStreak(S, d), bestStreak: S.bestStreak, daysTrained: E.daysTrained(S),
    daysToTest: E.daysToTest(S, d),
    yesterday: y ? { exercise: y.exId ? EX[y.exId].name : 'fitness test', target: y.target, done: y.done, feedback: y.feedback } : 'no session',
  };
}

function viewHome() {
  const d = today();
  const plan = E.planFor(S, d);
  const streak = E.dailyStreak(S, d);
  const dtt = E.daysToTest(S, d);
  const nu = E.nextUnlock(S, d);

  // greeting: show cached or fallback now, fetch a live one once per day
  const ctx = greetingCtx(plan);
  let g = S.coach.date === d && S.coach.kind === ctx.planKind ? S.coach : null;
  if (!g) {
    g = { date: d, kind: ctx.planKind, text: fallbackGreeting(ctx), live: false };
    S.coach = g; save();
    if (S.settings.apiKey) getGreeting(S.settings, ctx).then(res => {
      if (!res.live) return;
      S.coach = { date: d, kind: ctx.planKind, ...res }; save();
      if (!ui.run && !ui.fb && !ui.reward && ui.tab === 'home') render();
    });
  }

  let main;
  if (plan.kind === 'done') {
    const l = plan.log;
    const enc = E.encoreFor(S, d, Date.now());
    const bonus = E.bonusFor(S, d);
    main = `<section class="card done">
        <div class="eyebrow">Today</div>
        <h2>Done.</h2>
        <p class="muted">${l.kind === 'daily' ? `${E.amount(l.exId, l.done)} of ${lvl(l.exId, l.target)} in ${E.clock(l.secs)}.` : l.kind === 'test' ? 'Fitness test complete. Targets recalibrated.' : 'Calibration complete.'} Come back tomorrow.</p>
      </section>
      ${bonus ? `<section class="card surprise"><div class="eyebrow">Bonus round</div><h3>${esc(bonus.blurb)}</h3><button class="btn" data-act="start" data-v="bonus">Take it</button></section>` : ''}
      ${enc ? `<section class="card surprise"><div class="eyebrow">Evening encore · optional</div><h3>${esc(enc.blurb)}</h3>
        ${enc.ready ? `<button class="btn" data-act="start" data-v="encore">Start the encore</button>` : `<p class="muted">Opens at ${new Date(enc.availableAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>`}</section>` : ''}`;
  } else if (plan.restDay) {
    main = `<section class="card">
        <div class="eyebrow">Rest day</div>
        <h2>Nothing owed today.</h2>
        <p class="muted">Your streak is safe. If you want to train anyway, it counts.</p>
        <button class="btn ghost" data-act="start" data-v="main">Train anyway</button>
      </section>`;
  } else {
    const s = plan.session;
    const title = plan.kind === 'test' ? 'Fitness test' : plan.kind === 'calibration' ? `Calibration: ${EX[plan.exId].name}` : EX[plan.exId].name;
    const tag = plan.kind === 'daily' ? `${MODES[plan.mode].name} · ${MODES[plan.mode].tag}` : plan.kind === 'test' ? 'Monthly · about 10 minutes' : 'First time · one set';
    const big = plan.kind === 'daily' ? lvl(plan.exId, s.target) : plan.kind === 'test' ? s.exIds.length : 'MAX';
    const unit = plan.kind === 'daily' ? (EX[plan.exId].unit === 'reps' ? 'reps today' : 'total hold') : plan.kind === 'test' ? (s.exIds.length === 1 ? 'exercise, all out' : 'exercises, all out') : 'unbroken';
    main = `<section class="card today">
        <div class="eyebrow">${esc(tag)}</div>
        <h2>${esc(title)}</h2>
        <div class="bignum">${big}<span>${unit}</span></div>
        <p>${esc(s.blurb)}</p>
        ${plan.exId ? `<p class="muted how">${esc(EX[plan.exId].how)}</p>` : ''}
        <button class="btn" data-act="start" data-v="main">Start</button>
      </section>`;
  }

  const notice = dtt === 0 || plan.kind === 'test' ? '' : dtt === 1
    ? `<section class="notice"><b>Fitness test tomorrow.</b> Plan for about 10 minutes instead of 5.</section>`
    : dtt != null && dtt <= 5 ? `<section class="notice">Fitness test in <b>${dtt} days</b>.</section>` : '';

  return `<header class="top">
      <div><div class="eyebrow">${prettyDate(d)}</div><h1>Morning, ${esc(S.settings.name)}.</h1></div>
      <div class="streak">${flame}<b>${streak}</b><span>day${streak === 1 ? '' : 's'}</span></div>
    </header>
    ${coachCard(g.text, g.live)}
    ${notice}
    ${main}
    <section class="meta">
      ${dtt != null ? `<div><b>${dtt}</b><span>days to fitness test</span></div>` : ''}
      ${nu ? `<div><b>${nu.daysLeft}</b><span>days to unlock ${esc(EX[nu.exId].name.toLowerCase())}</span></div>` : ''}
      <div><b>${E.daysTrained(S)}</b><span>days trained</span></div>
    </section>`;
}

// ---------- the session runner ----------
function startRun(session) {
  const total = session.mode === 'total';
  ui.run = { session, i: 0, sets: [], t0: Date.now(), count: 0, phase: 'ready' };
  lockScreen(true);
  if (!total) enterStep();
  else say(`${E.amount(session.exId, session.target)}. Go.`);
  render();
}
function step() { return ui.run.session.steps?.[ui.run.i]; }
function enterStep() {
  const run = ui.run, st = step();
  run.stepT0 = Date.now(); run.phase = 'ready'; run.lastBeep = null;
  if (st.type === 'rest') {
    if (!st.emom) run.restEnd = Date.now() + st.secs * 1000;
    say('Rest.');
  } else if (st.type === 'work') {
    run.actual = st.target;
    if (st.emom) run.minuteEnd = Date.now() + 60000;
    say(`${st.label}. ${E.amount(st.exId, st.target)}.`);
  } else {
    const es = S.exercises[st.exId];
    run.actual = Math.round(es?.level || es?.best || EX[st.exId].starter);
    say(`${EX[st.exId].name}. As many as you can.`);
  }
}
function nextStep() {
  const run = ui.run;
  const prev = step();
  run.i++;
  if (run.i >= run.session.steps.length) return finishRun();
  const st = step();
  if (st.type === 'rest' && st.emom) run.restEnd = Math.max(Date.now() + 8000, run.minuteEnd);
  enterStep();
  if (prev.type === 'rest') { beep(880, 0.3); buzz([120, 60, 120]); }
  render();
}
function logSet(n) { ui.run.sets.push({ exId: step().exId, n }); nextStep(); }

function finishRun() {
  const run = ui.run, s = run.session;
  const res = { sets: s.mode === 'total' ? [{ exId: s.exId, n: run.count }] : run.sets, secs: (Date.now() - run.t0) / 1000 };
  ui.run = null; lockScreen(false);
  beep(990, 0.4); buzz([200, 80, 200]);
  if (s.kind === 'daily') ui.fb = { session: s, res };
  else complete(s, res, null);
  render();
}

function complete(session, res, feedback) {
  const d = today();
  const exId = session.exId;
  const sumr = E.recordSession(S, d, session, res, feedback);
  save();
  const es = exId ? S.exercises[exId] : null;
  const ctx = {
    date: d, name: S.settings.name, sessionKind: sumr.kind,
    exercise: exId ? EX[exId].name : 'fitness test', exId, unit: exId ? EX[exId].unit : null,
    mode: MODES[session.mode]?.name || session.mode,
    target: sumr.target ?? null, done: sumr.done, completedTarget: sumr.completed, feedback,
    seconds: Math.round(res.secs),
    levelChanges: sumr.changes.map(c => ({ exercise: EX[c.exId].name, before: c.before == null ? null : Math.round(c.before), after: Math.round(c.after) })),
    levelNow: es?.level ?? null, firstLevel: es?.hist[0]?.[1] ?? null, firstLevelDate: es?.hist[0]?.[0] ?? null,
    bestSingleSet: es?.best ?? null, targetStreak: es?.targetStreak ?? null,
    streak: sumr.streak, bestStreak: S.bestStreak, daysTrained: E.daysTrained(S),
    lifetimeReps: E.lifetimeReps(S), sessionsLogged: S.log.length,
    newAchievements: sumr.newAch.map(a => a.title), newExerciseUnlocked: sumr.unlocked ? EX[sumr.unlocked].name : null,
    daysToNextFitnessTest: E.daysToTest(S, d),
  };
  ui.reward = { sum: sumr, session, text: '', live: false, loading: true };
  getReward(S.settings, ctx).then(r => {
    if (!ui.reward) return;
    Object.assign(ui.reward, r, { loading: false });
    render();
  });
  if (sumr.newAch.length || sumr.unlocked) setTimeout(() => confetti(sumr.newAch.some(a => a.major) || sumr.unlocked ? 160 : 60), 300);
}

function viewRun() {
  const run = ui.run, s = run.session;
  const quit = `<button class="link" data-act="quit">End session</button>`;
  if (s.mode === 'total') {
    const left = Math.max(0, s.target - run.count);
    return `<main class="run">
      <div class="eyebrow">${esc(EX[s.exId].name)} · Hit the number</div>
      <div class="clock" id="clock">0:00</div>
      <div class="bignum huge">${run.count}<span>of ${s.target}</span></div>
      <p class="muted">${left ? `${left} to go. Rest when you need to.` : 'Target reached.'}</p>
      <div class="adders">
        ${[1, 5, 10].map(n => `<button class="btn ghost" data-act="add" data-v="${n}">+${n}</button>`).join('')}
        <button class="btn ghost" data-act="add" data-v="-1">−1</button>
      </div>
      <button class="btn" data-act="finishTotal">${left ? 'Stop here' : 'Finish'}</button>
      ${quit}</main>`;
  }
  const st = step();
  const pos = `<div class="dots">${s.steps.filter(x => x.type !== 'rest').map((x, i) => `<i class="${i < run.sets.length ? 'on' : ''}"></i>`).join('')}</div>`;
  if (st.type === 'rest') {
    const nx = s.steps[run.i + 1];
    return `<main class="run rest">
      <div class="eyebrow">Rest</div>
      <div class="clock big" id="clock">${Math.ceil((run.restEnd - Date.now()) / 1000)}</div>
      ${pos}
      <p class="muted">Next: ${nx.type === 'max' ? `${esc(EX[nx.exId].name)}, all out` : esc(E.amount(nx.exId, nx.target))}</p>
      <button class="btn ghost" data-act="skipRest">Skip rest</button>
      ${quit}</main>`;
  }
  const ex = EX[st.exId];
  const timed = ex.unit === 'seconds';
  const max = st.type === 'max';
  let body;
  if (timed && run.phase === 'hold') {
    body = `<div class="clock big" id="clock">0:00</div>
      <p class="muted">${max ? 'Hold as long as your form holds.' : `Hold for ${E.clock(st.target)}.`}</p>
      <button class="btn" data-act="stopHold">${max ? 'Stop' : 'Stop early'}</button>`;
  } else if (timed) {
    body = `<div class="bignum huge">${max ? 'MAX' : E.clock(st.target)}<span>${ex.name.toLowerCase()}</span></div>
      <p class="muted how">${esc(ex.how)}</p>
      <button class="btn" data-act="startHold">Start hold</button>`;
  } else {
    body = `<div class="bignum huge">${max ? 'MAX' : st.target}<span>${ex.name.toLowerCase()}</span></div>
      <p class="muted how">${esc(st.cue || (max ? 'One unbroken set. Stop when your form breaks, then log the count.' : ex.how))}</p>
      <div class="stepper">
        <button data-act="adj" data-v="-1">−</button>
        <div><b id="actual">${run.actual}</b><span>${max ? 'reps done' : 'done'}</span></div>
        <button data-act="adj" data-v="1">+</button>
      </div>
      <button class="btn" data-act="doneSet">${max ? 'Log it' : 'Done'}</button>`;
  }
  return `<main class="run">
    <div class="eyebrow">${esc(st.label)}${st.emom ? ` · <span id="clock"></span> left in the minute` : ''}</div>
    ${body}
    ${pos}
    ${quit}</main>`;
}

function tick() {
  const run = ui.run;
  if (!run) return;
  const el = document.getElementById('clock');
  const s = run.session, now = Date.now();
  if (s.mode === 'total') { if (el) el.textContent = E.clock((now - run.t0) / 1000); return; }
  const st = step();
  if (st.type === 'rest') {
    const left = Math.ceil((run.restEnd - now) / 1000);
    if (left <= 0) return nextStep();
    if (left <= 3 && run.lastBeep !== left) { run.lastBeep = left; beep(660); }
    if (el) el.textContent = left;
  } else if (run.phase === 'hold') {
    const el2 = (now - run.stepT0) / 1000;
    if (st.type === 'max') { if (el) el.textContent = E.clock(el2); return; }
    const left = Math.ceil(st.target - el2);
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
  const done = res.sets.reduce((a, b) => a + b.n, 0);
  const hit = done >= session.target;
  return `<main class="run">
    <div class="eyebrow">${esc(EX[session.exId].name)} · ${E.clock(res.secs)}</div>
    <div class="bignum huge">${lvl(session.exId, done)}<span>of ${lvl(session.exId, session.target)}</span></div>
    <h2>${hit ? 'Target hit. How did it feel?' : 'Short of the target. How did it feel?'}</h2>
    <div class="fb">
      <button class="btn ghost" data-act="fb" data-v="easy">Easy<span>I had more</span></button>
      <button class="btn ghost" data-act="fb" data-v="right">Just right<span>Hard, doable</span></button>
      <button class="btn ghost" data-act="fb" data-v="hard">Too hard<span>Past my edge</span></button>
    </div>
  </main>`;
}

function viewReward() {
  const { sum, session, text, live, loading } = ui.reward;
  const d = today();
  const lines = [];
  if (sum.kind === 'daily' || sum.kind === 'bonus' || sum.kind === 'encore')
    lines.push(`<div><b>${lvl(sum.exId, sum.done)}</b><span>${esc(EX[sum.exId].name.toLowerCase())}</span></div>`);
  lines.push(`<div><b>${E.clock(sum.secs)}</b><span>time</span></div>`);
  lines.push(`<div><b>${sum.streak}</b><span>day streak</span></div>`);
  const changes = sum.changes.map(c => {
    const name = EX[c.exId].name;
    if (c.before == null) return `<li><b>${esc(name)}</b> calibrated at ${lvl(c.exId, c.after)}.</li>`;
    const up = c.after > c.before;
    return `<li><b>${esc(name)}</b> level ${up ? 'raised' : 'eased'}: ${lvl(c.exId, c.before)} → ${lvl(c.exId, c.after)}.</li>`;
  }).join('');
  const bonus = sum.kind === 'daily' ? E.bonusFor(S, d) : null;
  const title = sum.kind === 'test' ? 'Measured.' : sum.kind === 'calibration' ? 'Baseline set.' : sum.kind === 'bonus' ? 'Bonus banked.' : sum.kind === 'encore' ? 'Twice today.' : sum.completed ? 'Done.' : 'Logged.';
  return `<main class="reward">
    <div class="eyebrow">${prettyDate(d)}</div>
    <h1>${title}</h1>
    <section class="meta">${lines.join('')}</section>
    ${sum.newAch.map(a => `<section class="ach-new ${a.major ? 'major' : ''}"><div class="eyebrow">${a.major ? 'Major milestone' : 'Added to the hoard'}</div><h3>${esc(a.title)}</h3><p class="muted">${esc(a.desc)}</p></section>`).join('')}
    ${sum.unlocked ? `<section class="ach-new major"><div class="eyebrow">New exercise unlocked</div><h3>${esc(EX[sum.unlocked].name)}</h3><p class="muted">It joins the rotation, starting with a one-set calibration.</p></section>` : ''}
    ${coachCard(loading ? `${coachName(S.settings)} is looking you over…` : text, live, loading)}
    ${changes ? `<ul class="changes">${changes}</ul>` : ''}
    ${bonus ? `<section class="card surprise"><div class="eyebrow">Not so fast · bonus round</div><h3>${esc(bonus.blurb)}</h3><button class="btn" data-act="start" data-v="bonus">Take it</button></section>` : ''}
    <button class="btn ${bonus ? 'ghost' : ''}" data-act="closeReward">${bonus ? 'Not today' : 'Back to the day'}</button>
  </main>`;
}

function confetti(n) {
  const c = document.createElement('canvas');
  c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight;
  document.body.appendChild(c);
  const g = c.getContext('2d'), colors = ['#ff6b35', '#f2b84b', '#f3ece4', '#e23d28'];
  const ps = Array.from({ length: n }, () => ({
    x: c.width / 2, y: c.height * 0.35, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 13 - 3,
    s: 4 + Math.random() * 6, c: colors[Math.floor(Math.random() * colors.length)], r: Math.random() * 6,
  }));
  let f = 0;
  (function frame() {
    g.clearRect(0, 0, c.width, c.height);
    for (const p of ps) {
      p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.r += 0.2;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.globalAlpha = Math.max(0, 1 - f / 110);
      g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6); g.restore();
    }
    if (++f < 110) requestAnimationFrame(frame); else c.remove();
  })();
}

// ---------- progress ----------
function spark(hist) {
  if (hist.length < 2) return '';
  const vals = hist.map(h => h[1]), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 100).toFixed(1)},${(28 - (v - lo) / span * 24).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function viewProgress() {
  const d = today();
  const defs = E.achievementDefs();
  const got = defs.filter(a => S.ach[a.id]).length;
  const exCards = S.unlocked.map(id => {
    const es = S.exercises[id], ex = EX[id];
    return `<section class="card ex">
      <div class="row"><h3>${esc(ex.name)}</h3><div class="muted">${es.level == null ? 'not calibrated' : `level ${lvl(id, es.level)}`}</div></div>
      ${spark(es.hist)}
      <div class="meta small">
        <div><b>${lvl(id, es.best)}</b><span>best set</span></div>
        <div><b>${es.targetStreak}</b><span>on target, running</span></div>
        <div><b>${ex.unit === 'reps' ? es.total.toLocaleString() : E.clock(es.total)}</b><span>lifetime</span></div>
      </div>
    </section>`;
  }).join('');
  const locked = ORDER.filter(id => !S.unlocked.includes(id)).map(id => EX[id].name).join(' · ');
  const recent = S.log.slice(-12).reverse().map(l => {
    const what = l.kind === 'test' ? 'Fitness test' : `${EX[l.exId].name}${l.kind === 'calibration' ? ' calibration' : l.kind === 'bonus' ? ' bonus' : l.kind === 'encore' ? ' encore' : ''}`;
    const res = l.kind === 'test' ? Object.entries(l.results).map(([id, n]) => `${EX[id].name} ${lvl(id, n)}`).join(', ')
      : l.kind === 'calibration' ? lvl(l.exId, l.results[l.exId]) : `${lvl(l.exId, l.done)}/${lvl(l.exId, l.target)}`;
    return `<li><span>${l.date.slice(5)}</span><b>${esc(what)}</b><em>${esc(res)}${l.feedback ? ` · ${l.feedback}` : ''}</em></li>`;
  }).join('');
  return `<header class="top"><div><div class="eyebrow">Progress</div><h1>The hoard</h1></div></header>
    <section class="meta">
      <div><b>${E.dailyStreak(S, d)}</b><span>current streak</span></div>
      <div><b>${S.bestStreak}</b><span>best streak</span></div>
      <div><b>${E.daysTrained(S)}</b><span>days trained</span></div>
    </section>
    <h4>Exercises</h4>
    ${exCards}
    ${locked ? `<p class="muted pad">Still locked: ${esc(locked)}</p>` : ''}
    <h4>Milestones · ${got} of ${defs.length}</h4>
    <section class="ach-grid">
      ${defs.map(a => `<div class="ach ${S.ach[a.id] ? 'got' : ''} ${a.major ? 'major' : ''}"><b>${esc(a.title)}</b><span>${S.ach[a.id] ? S.ach[a.id] : esc(a.desc)}</span></div>`).join('')}
    </section>
    <h4>Recent sessions</h4>
    <ul class="history">${recent || '<li class="muted">Nothing yet.</li>'}</ul>`;
}

// ---------- settings and onboarding ----------
function restChips(sel, act) {
  return `<div class="chips">${DAYS.map((n, i) => `<button class="${sel.includes(i) ? 'on' : ''}" data-act="${act}" data-v="${i}">${n}</button>`).join('')}</div>`;
}
function viewSettings() {
  const st = S.settings;
  const tog = (k, label) => `<label class="tog"><span>${label}</span><input type="checkbox" data-set="${k}" ${st[k] ? 'checked' : ''}></label>`;
  const nu = E.nextUnlock(S, today());
  return `<header class="top"><div><div class="eyebrow">Settings</div><h1>Tune it</h1></div></header>
    <section class="card form">
      <label>Your name<input data-set="name" value="${esc(st.name)}"></label>
      <label>Rest days <span class="muted">(they never break a streak)</span></label>
      ${restChips(st.restDays, 'restDay')}
      ${tog('sound', 'Beeps')}${tog('voice', 'Spoken cues')}${tog('vibrate', 'Vibration')}
    </section>
    <section class="card form">
      <h3>The coach</h3>
      <label>Coach name<input data-set="coachName" placeholder="${DEFAULT_COACH_NAME}" value="${esc(st.coachName)}"></label>
      <label>Claude API key <span class="muted">(stays on this phone)</span><input data-set="apiKey" type="password" placeholder="sk-ant-…" value="${esc(st.apiKey)}"></label>
      <label>Model<input data-set="model" value="${esc(st.model)}"></label>
      <label>Personality <span class="muted">(leave blank for the default)</span>
        <textarea data-set="persona" rows="6" placeholder="${esc(DEFAULT_PERSONA.slice(0, 160))}…">${esc(st.persona)}</textarea></label>
      <button class="btn ghost" data-act="testCoach">Test the live coach</button>
      <p class="muted" id="coachTest"></p>
    </section>
    <section class="card form">
      <h3>Data</h3>
      ${nu ? `<button class="btn ghost" data-act="unlockNow">Unlock ${esc(EX[nu.exId].name.toLowerCase())} now</button>` : ''}
      <button class="btn ghost" data-act="export">Export backup</button>
      <label class="btn ghost filebtn">Import backup<input type="file" accept="application/json" data-act-change="import"></label>
      <button class="btn ghost danger" data-act="reset">Erase everything</button>
    </section>`;
}
function viewOnboard() {
  const o = ui.onboard;
  return `<main class="onboard">
    <div class="avatar xl">${flame}</div>
    <div class="eyebrow">Five minutes, every morning</div>
    <h1>Meet ${DEFAULT_COACH_NAME}.</h1>
    <p>A very old dragon who stopped hoarding gold and started hoarding personal records. Yours, specifically. ${DEFAULT_COACH_NAME} sets the number each morning, and it will be a little higher than you would have picked.</p>
    <section class="card form">
      <label>What should ${DEFAULT_COACH_NAME} call you?<input data-ob="name" value="${esc(o.name)}"></label>
      <label>Rest days</label>
      ${restChips(o.restDays, 'obRest')}
      <label>Claude API key <span class="muted">(optional, add later in Settings)</span><input data-ob="apiKey" type="password" placeholder="sk-ant-…" value="${esc(o.apiKey)}"></label>
    </section>
    <p class="muted">Day one is a single all-out set of push-ups, so the targets start in the right place.</p>
    <button class="btn" data-act="begin">Begin</button>
  </main>`;
}

// ---------- actions ----------
const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : arr.length < 3 ? [...arr, v].sort() : arr;
const acts = {
  tab: v => { ui.tab = v; render(); scrollTo(0, 0); },
  begin: () => { S = E.newState(today(), { ...ui.onboard, name: ui.onboard.name.trim() || 'Dan' }); save(); render(); },
  obRest: v => { ui.onboard.restDays = toggle(ui.onboard.restDays, +v); render(); },
  restDay: v => { S.settings.restDays = toggle(S.settings.restDays, +v); save(); render(); },
  start: v => {
    const d = today();
    const session = v === 'bonus' ? E.bonusFor(S, d) : v === 'encore' ? E.encoreFor(S, d, Date.now()) : E.planFor(S, d).session;
    if (!session) return;
    ui.reward = null; startRun(session);
  },
  adj: v => { const run = ui.run; run.actual = Math.max(0, run.actual + +v); document.getElementById('actual').textContent = run.actual; },
  doneSet: () => logSet(ui.run.actual),
  startHold: () => { ui.run.phase = 'hold'; ui.run.stepT0 = Date.now(); ui.run.lastBeep = null; beep(880, 0.2); render(); },
  stopHold: () => logSet(Math.round((Date.now() - ui.run.stepT0) / 1000)),
  skipRest: () => nextStep(),
  add: v => {
    const run = ui.run; run.count = Math.max(0, run.count + +v);
    if (run.count >= run.session.target) return finishRun();
    render(); tick();
  },
  finishTotal: () => finishRun(),
  quit: () => { if (confirm('End this session without logging it?')) { ui.run = null; lockScreen(false); render(); } },
  fb: v => { const { session, res } = ui.fb; ui.fb = null; complete(session, res, v); render(); },
  closeReward: () => { ui.reward = null; ui.tab = 'home'; render(); scrollTo(0, 0); },
  unlockNow: () => { const id = E.unlockNext(S); if (id) { S.unlockBase = E.dailyStreak(S, today()); save(); render(); } },
  testCoach: async () => {
    const out = document.getElementById('coachTest');
    out.textContent = 'Calling…';
    try { out.textContent = await callClaude(S.settings, `Introduce yourself to ${S.settings.name} in two sentences.`); }
    catch (e) { out.textContent = `No luck: ${e.message}`; }
  },
  export: () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }));
    a.download = `consistent-fitness-${today()}.json`; a.click();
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
    if (['name', 'coachName', 'apiKey', 'persona', 'model'].includes(t.dataset.set)) S.coach = {};
    save();
  } else if (t.dataset.ob) {
    ui.onboard[t.dataset.ob] = t.value;
  } else if (t.dataset.actChange === 'import' && t.files[0]) {
    t.files[0].text().then(txt => {
      const d = JSON.parse(txt);
      if (!d.log || !d.exercises) throw new Error('Not a backup file');
      if (confirm('Replace everything on this phone with this backup?')) { S = d; save(); render(); }
    }).catch(err => alert(`Import failed: ${err.message}`));
  }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && ui.run) lockScreen(true); else if (!document.hidden && !ui.fb && !ui.reward) render(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
render();
