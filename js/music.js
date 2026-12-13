// Workout music, synthesized on the phone with Web Audio. No audio files.
// A small step sequencer: kick, clap, hats, bass and a plucked arpeggio.
// During rests the whole mix ducks behind a low-pass filter.

let ctx, master, filter, noiseBuf, timer = null, step = 0, nextT = 0, track = null;

const TRACKS = [
  { bpm: 112, root: 45, chords: [[0, 3, 7], [-4, 0, 3], [5, 8, 12], [-2, 2, 5]], bass: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0], arp: [0, 1, 2, 1, 0, 2, 1, 2] },
  { bpm: 124, root: 43, chords: [[0, 3, 7], [0, 3, 7], [-2, 2, 5], [3, 7, 10]], bass: [1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0], arp: [0, 2, 1, 2, 0, 2, 1, 0] },
  { bpm: 100, root: 48, chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [-5, -1, 2]], bass: [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0], arp: [0, 1, 2, 2, 1, 0, 1, 2] },
  { bpm: 118, root: 41, chords: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [0, 3, 7]], bass: [1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0], arp: [2, 1, 0, 1, 2, 0, 1, 0] },
];
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

export function audio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function env(node, t, peak, dur) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  node.connect(g); g.connect(filter);
  return g;
}
function kick(t) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  env(o, t, 0.9, 0.22); o.start(t); o.stop(t + 0.25);
}
function noise(t, dur, peak, freq) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq;
  s.connect(f); env(f, t, peak, dur); s.start(t); s.stop(t + dur + 0.02);
}
function tone(t, midi, type, peak, dur, cutoff) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz(midi);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff / 4), t + dur);
  o.connect(f); env(f, t, peak, dur); o.start(t); o.stop(t + dur + 0.02);
}

function schedule() {
  const sixteenth = 60 / track.bpm / 4;
  while (nextT < ctx.currentTime + 0.12) {
    const s = step % 16, bar = Math.floor(step / 16) % 4, chord = track.chords[bar], t = nextT;
    if (s % 4 === 0) kick(t);
    if (s === 4 || s === 12) noise(t, 0.12, 0.28, 1500);
    if (s % 2 === 0) noise(t, 0.03, s % 4 === 2 ? 0.16 : 0.07, 7000);
    if (track.bass[s]) tone(t, track.root - 12 + chord[0], 'sawtooth', 0.34, sixteenth * 1.8, 500);
    if (s % 2 === 0) tone(t, track.root + 12 + chord[track.arp[(s / 2) % 8] % 3], 'triangle', 0.16, sixteenth * 1.6, 2600);
    if (s === 0) chord.forEach(n => tone(t, track.root + n, 'sawtooth', 0.045, sixteenth * 14, 900));
    nextT += sixteenth; step++;
  }
}

export function startMusic(seed = 0) {
  stopMusic();
  audio();
  if (!master) {
    master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 14000; filter.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  track = TRACKS[seed % TRACKS.length];
  step = 0; nextT = ctx.currentTime + 0.08;
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setTargetAtTime(0.5, ctx.currentTime, 0.4);
  timer = setInterval(schedule, 25);
}
export function stopMusic() {
  if (timer) { clearInterval(timer); timer = null; }
  if (master) master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
}
export function musicOn() { return timer != null; }
// 'work' opens the filter, 'rest' muffles the mix.
export function musicMood(mood) {
  if (!filter) return;
  filter.frequency.setTargetAtTime(mood === 'rest' ? 420 : 14000, ctx.currentTime, 0.25);
  master.gain.setTargetAtTime(mood === 'rest' ? 0.32 : 0.5, ctx.currentTime, 0.25);
}
