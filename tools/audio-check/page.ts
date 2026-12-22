/** Runs in the browser: renders each sound offline and measures it, then plays a simulated fight through createAudio(). */
import { bark, clapper, fence, horn, impact, makeNoise, makeRoom, scuff, slam, swing } from '../../src/audio/synth';
import type { Bus } from '../../src/audio/synth';
import { createAudio } from '../../src/audio';
import { HitResult as R, Region as G, Weapon as W } from '../../src/shared/ids';
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import type { SimEvent } from '../../src/shared/state';

const RATE = 44100;
const sounds: [string, (b: Bus) => void][] = [
  ['jab head', (b) => impact(b, 0.05, W.Fist, G.Head, R.Clean, 0.3)], ['cross head', (b) => impact(b, 0.05, W.Fist, G.Head, R.Clean, 1)], ['overhand KO', (b) => impact(b, 0.05, W.Fist, G.Head, R.Clean, 2)],
  ['elbow head', (b) => impact(b, 0.05, W.Elbow, G.Head, R.Clean, 1)], ['head kick', (b) => impact(b, 0.05, W.Shin, G.Head, R.Clean, 1.8)], ['body hook', (b) => impact(b, 0.05, W.Fist, G.Body, R.Clean, 0.9)],
  ['body kick', (b) => impact(b, 0.05, W.Shin, G.Body, R.Clean, 1.4)], ['low kick', (b) => impact(b, 0.05, W.Shin, G.LeftLeg, R.Clean, 1)], ['checked', (b) => impact(b, 0.05, W.Shin, G.LeftLeg, R.Checked, 0.4)],
  ['blocked punch', (b) => impact(b, 0.05, W.Fist, G.LeftArm, R.Blocked, 0.7)], ['blocked kick', (b) => impact(b, 0.05, W.Shin, G.LeftArm, R.Blocked, 1.2)], ['parry', (b) => impact(b, 0.05, W.Fist, G.Head, R.Parried, 0)],
  ['swing kick', (b) => swing(b, 0.05, true, 0.8)], ['slam', (b) => slam(b, 0.05, 1)], ['fence', (b) => fence(b, 0.05, 0.8)], ['scuff', (b) => scuff(b, 0.05, 1.5, false)],
  ['clapper', (b) => clapper(b, 0.05)], ['horn', (b) => horn(b, 0.05, 0.8)], ['ref bark', (b) => bark(b, 0.05, 155, 0.24, 0.3)],
];
/** Magnitude spectrum of one 1024 window, plain DFT over 96 log-spaced bins: slow and simple. */
const bins = Array.from({ length: 72 }, (_, i) => 40 * Math.pow(12000 / 40, i / 71));
function spectrum(d: Float32Array, at: number): number[] {
  const n = 1024; return bins.map((f) => { let re = 0, im = 0; const w = (2 * Math.PI * f) / RATE; for (let i = 0; i < n; i++) { const v = (d[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)); re += v * Math.cos(w * i); im += v * Math.sin(w * i); } return Math.hypot(re, im) / (n / 4); });
}
const db = (v: number): number => 20 * Math.log10(Math.max(1e-6, v));

async function offline(): Promise<object[]> {
  const out: object[] = [], cv = document.createElement('canvas'), W0 = 180, H0 = 130; cv.width = W0 * 7; cv.height = H0 * 3; document.body.append(cv); const c = cv.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height);
  let k = 0;
  for (const [name, play] of sounds) {
    const ctx = new OfflineAudioContext(1, RATE * 1.4, RATE), dry = ctx.createGain(), room = ctx.createConvolver(); room.buffer = makeRoom(ctx); dry.connect(ctx.destination); room.connect(ctx.destination);
    play({ ctx, dry, wet: room, noise: makeNoise(ctx, 2, false), pink: makeNoise(ctx, 2, true) });
    const d = (await ctx.startRendering()).getChannelData(0); let peak = 0, pi = 0; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > peak) { peak = Math.abs(d[i]); pi = i; }
    const win = (a: number, n: number): number => { let e = 0; for (let i = a; i < Math.min(d.length, a + n); i++) e += d[i] * d[i]; return Math.sqrt(e / n); };
    let t20 = 0; const ref = win(pi, 441); for (let i = pi; i < d.length - 441; i += 220) if (win(i, 441) > ref * 0.1) t20 = i; 
    const sp = spectrum(d, Math.max(0, pi - 200)); let num = 0, den = 0; sp.forEach((m, i) => { num += Math.log2(bins[i]) * m * m; den += m * m; });
    out.push({ name, peakDb: +db(peak).toFixed(1), centroidHz: Math.round(2 ** (num / den)), decay20Ms: Math.round(((t20 - pi) / RATE) * 1000) });
    const ox = (k % 7) * W0, oy = Math.floor(k / 7) * H0; k++;
    for (let x = 0; x < W0 - 6; x += 3) { const s = spectrum(d, Math.floor((x / W0) * RATE * 0.6)); s.forEach((m, i) => { const v = Math.max(0, Math.min(1, (db(m) + 75) / 65)); c.fillStyle = `hsl(${260 - 220 * v} 90% ${v * 60}%)`; c.fillRect(ox + x, oy + H0 - 14 - i * 1.6, 3, 1.7); }); }
    c.fillStyle = '#fff'; c.font = '11px sans-serif'; c.fillText(name, ox + 4, oy + H0 - 3);
  }
  return out;
}
async function liveFight(): Promise<object> {
  const errors: string[] = []; addEventListener('error', (e) => errors.push(e.message)); addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
  let tap: AnalyserNode | null = null; const Real = window.AudioContext;
  window.AudioContext = class extends Real { constructor(o?: AudioContextOptions) { super(o); tap = this.createAnalyser(); tap.fftSize = 2048; tap.connect(super.destination); } get destination(): AudioDestinationNode { return (tap as unknown as AudioDestinationNode) ?? super.destination; } } as typeof AudioContext;
  const a = createAudio(); a.setVolume('master', 0.8); await a.resume(); window.AudioContext = Real;
  const s = createMatch({ seed: 4, weightClass: 1, fighters: [4, 6], rounds: 1, roundSeconds: 60 }); const buf = new Float32Array(2048); let peak = 0, sum = 0, n = 0, clipped = 0, ev = 0; const t0 = performance.now(); let cost = 0, frames = 0, prev = cloneState(s), last = t0;
  await new Promise<void>((done) => {
    const step = (): void => {
      const now = performance.now(), dt = (now - last) / 1000; last = now; const events: SimEvent[] = [];
      for (let i = 0; i < Math.round(dt * 60); i++) { prev = cloneState(s); const t = s.tick; stepMatch(s, [{ b: t % 40 === 0 ? 2 : t % 40 === 20 ? 32 | 1 : 0, mx: 90, mz: 30 }, { b: t % 55 === 0 ? 8 : t % 50 < 12 ? 128 : 0, mx: 30, mz: 0 }], (e) => events.push(e)); }
      ev += events.length; const c0 = performance.now(); a.update(prev, s, events, dt, 0); cost += performance.now() - c0; frames++;
      tap!.getFloatTimeDomainData(buf); for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; if (Math.abs(v) >= 1) clipped++; }
      if (now - t0 < 12000) setTimeout(step, 16); else done();
    }; step();
  });
  a.ui('confirm'); a.stop(); a.dispose(); a.update(prev, s, [], 0.016); await new Promise((r) => setTimeout(r, 200));
  return { peakDb: +db(peak).toFixed(1), rmsDb: +db(Math.sqrt(sum / n)).toFixed(1), clipped, events: ev, updateMs: +(cost / frames).toFixed(3), errors };
}
(window as unknown as { check: () => Promise<object> }).check = async () => ({ sounds: await offline(), live: await liveFight() });
