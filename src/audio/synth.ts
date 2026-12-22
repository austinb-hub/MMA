/**
 * OWNER: Agent 1. Every sound in the building, made from noise, sines and filters. No files.
 * Written against BaseAudioContext so the same code can be rendered offline and measured (tools/audio-check).
 * The reference is a broadcast: canvas and corner microphones in a big room, not a fighting game. Impacts are short, dull and
 * mostly below 2 kHz; the room does the rest.
 */
import { HitResult, Region, Weapon } from '../shared/ids';

export interface Bus {
  ctx: BaseAudioContext;
  /** Dry effects bus. */ dry: AudioNode;
  /** Arena reverb send. */ wet: AudioNode;
  noise: AudioBuffer; pink: AudioBuffer;
}

export function makeNoise(ctx: BaseAudioContext, seconds: number, pink: boolean): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (!pink) { d[i] = w; continue; }
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
  }
  // Crossfade the seam so loops do not tick.
  const f = Math.min(2048, n >> 2); for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
  return buf;
}
/** A hall of ten thousand soft bodies: early slap off the far stand, then a dark, quick decay. */
export function makeRoom(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 1.9), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate, a = 0.5 * Math.exp(-t * 6.5) + 0.12 * Math.exp(-t * 2.4), k = 0.42 - 0.3 * Math.min(1, t / 1.2);
      lp += ((Math.random() * 2 - 1) * a - lp) * k; d[i] = t < 0.012 ? 0 : lp;
    }
    for (const [ms, g] of [[31, 0.35], [47, 0.25], [83, 0.18]] as const) { const i = Math.floor(((ms + c * 5) / 1000) * ctx.sampleRate); d[i] += g; }
  }
  return buf;
}

interface Burst { at: number; type: BiquadFilterType; freq: number; to?: number; q: number; gain: number; attack?: number; decay: number; pan?: number; wet?: number; buf?: 'noise' | 'pink' }
/** Filtered noise with a percussive envelope: skin, leather, canvas, air. */
export function burst(b: Bus, o: Burst): void {
  const { ctx } = b, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), len = o.decay * 5 + (o.attack ?? 0) + 0.02;
  src.buffer = o.buf === 'pink' ? b.pink : b.noise; src.loop = true;
  f.type = o.type; f.frequency.setValueAtTime(o.freq, o.at); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, o.at + (o.attack ?? 0) + o.decay * 2); f.Q.value = o.q;
  g.gain.setValueAtTime(0, o.at); g.gain.linearRampToValueAtTime(o.gain, o.at + Math.max(0.0008, o.attack ?? 0.0008)); g.gain.setTargetAtTime(0, o.at + (o.attack ?? 0.0008), o.decay);
  src.connect(f).connect(g); route(b, g, o.pan ?? 0, o.wet ?? 0.25);
  src.start(o.at, Math.random() * (src.buffer.duration - 0.05)); src.stop(o.at + len);
}
/** A mass being hit: a sine that sags as it loses energy. */
export function thump(b: Bus, at: number, from: number, to: number, gain: number, decay: number, pan = 0, wet = 0.15): void {
  const { ctx } = b, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + decay * 1.6);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.002); g.gain.setTargetAtTime(0, at + 0.004, decay);
  o.connect(g); route(b, g, pan, wet); o.start(at); o.stop(at + decay * 6 + 0.02);
}
function route(b: Bus, n: AudioNode, pan: number, wet: number): void {
  let out: AudioNode = n;
  if (pan !== 0) { const p = b.ctx.createStereoPanner(); p.pan.value = pan; n.connect(p); out = p; }
  out.connect(b.dry);
  if (wet > 0) { const w = b.ctx.createGain(); w.gain.value = wet; out.connect(w).connect(b.wet); }
}

const vary = (v: number, k = 0.12): number => v * (1 + (Math.random() * 2 - 1) * k);
/** One blow. `power` is SimEvent contact power: about 0.3 for a jab, 1 for a clean cross, 2+ for the end of the night. */
export function impact(b: Bus, at: number, weapon: number, region: number, result: number, power: number, pan = 0): void {
  const p = Math.min(2.2, Math.max(0.05, power)), v = 0.2 + 0.36 * Math.sqrt(p), low = v * 0.25, slap = v * 2.3, heavy = Math.min(1, p / 1.6);
  if (result === HitResult.Slipped || result === HitResult.Miss) return;
  if (result === HitResult.Parried) { burst(b, { at, type: 'bandpass', freq: vary(1900), q: 0.9, gain: 0.3, decay: 0.012, pan }); return; }
  if (result === HitResult.Checked) {
    // Bone. Nothing about it is loud except how hard it is.
    burst(b, { at, type: 'bandpass', freq: vary(2300, 0.08), q: 4, gain: slap * 2.4, decay: 0.009, pan, wet: 0.4 });
    thump(b, at, vary(430, 0.05), 300, v * 0.5, 0.014, pan, 0.3); thump(b, at, 150, 80, low * 0.45, 0.04, pan);
    return;
  }
  const leg = weapon === Weapon.Shin || weapon === Weapon.Foot || weapon === Weapon.Heel;
  if (result === HitResult.Blocked) {
    // Padding and forearm: all thud, the top end is gone.
    burst(b, { at, type: 'lowpass', freq: vary(leg ? 620 : 780), q: 0.5, gain: slap * 1.25, decay: leg ? 0.034 : 0.022, pan });
    thump(b, at, vary(leg ? 135 : 165), leg ? 58 : 78, low * (leg ? 1.15 : 0.8), leg ? 0.06 : 0.036, pan);
    if (leg) burst(b, { at, type: 'bandpass', freq: vary(1050), q: 0.7, gain: slap * 0.45, decay: 0.02, pan });
    return;
  }
  if (region === Region.Head) {
    const hard = weapon === Weapon.Elbow || weapon === Weapon.Knee;
    burst(b, { at, type: 'bandpass', freq: vary(hard ? 1750 : leg ? 1250 : 1380), q: 0.75, gain: slap * (hard ? 1.1 : 1.25), decay: leg ? 0.03 : 0.018 + 0.01 * heavy, pan, wet: 0.35 });
    burst(b, { at, type: 'highpass', freq: 3200, q: 0.4, gain: slap * 0.2 * (0.5 + heavy), decay: 0.004, pan });
    thump(b, at, vary(210), 92, low * (0.3 + 0.8 * heavy), 0.026 + 0.03 * heavy, pan);
  } else if (region === Region.Body) {
    burst(b, { at, type: 'bandpass', freq: vary(leg ? 780 : 640), q: 0.6, gain: slap * (leg ? 1.5 : 1.05), decay: leg ? 0.036 : 0.024, pan, wet: 0.35 });
    thump(b, at, vary(135), 50, low * (1 + 0.6 * heavy), 0.05 + 0.03 * heavy, pan);
    if (power > 0.5) burst(b, { at: at + 0.05, type: 'bandpass', freq: 900, to: 480, q: 1.4, gain: 0.05 + 0.05 * heavy, attack: 0.02, decay: 0.06, pan, wet: 0.1 }); // the air leaving him
  } else {
    // Shin on thigh: the loudest honest sound in the sport.
    burst(b, { at, type: 'bandpass', freq: vary(980), q: 0.55, gain: slap * 1.75, decay: 0.03, pan, wet: 0.45 });
    burst(b, { at, type: 'bandpass', freq: vary(2400), q: 0.8, gain: slap * 0.5, decay: 0.008, pan, wet: 0.3 });
    thump(b, at, vary(150), 62, low * 0.9, 0.045, pan);
  }
}
/** Air moving past a limb, and the short hiss every striker breathes out with a punch. */
export function swing(b: Bus, at: number, isLeg: boolean, commit: number, pan = 0): void {
  if (commit > 0.25) burst(b, { at, type: 'bandpass', freq: isLeg ? 260 : 420, to: isLeg ? 620 : 900, q: 1.1, gain: 0.03 + 0.07 * commit, attack: 0.05, decay: 0.045, pan, wet: 0.05, buf: 'pink' });
  burst(b, { at: at + 0.01, type: 'bandpass', freq: vary(3300, 0.15), q: 1.3, gain: 0.022 + 0.03 * commit, attack: 0.012, decay: 0.03, pan, wet: 0.08 });
}
/** A body on the canvas. The floor is plywood on steel with an inch of foam, and it answers. */
export function slam(b: Bus, at: number, power: number, pan = 0): void {
  const v = 0.35 + 0.5 * Math.min(1.4, power);
  thump(b, at, 92, 40, v * 0.6, 0.09, pan, 0.25); thump(b, at + 0.004, 158, 104, v * 0.4, 0.07, pan, 0.4);
  burst(b, { at, type: 'lowpass', freq: 640, q: 0.6, gain: v * 1.7, decay: 0.045, pan, wet: 0.5 });
  burst(b, { at: at + 0.006, type: 'bandpass', freq: vary(1100), q: 0.6, gain: v * 1.1, decay: 0.02, pan, wet: 0.4 });
  thump(b, at + 0.075, 84, 40, v * 0.35, 0.06, pan, 0.3);
}
/** Chain link taking weight: a thud in the posts and a shiver of coated wire. */
export function fence(b: Bus, at: number, power: number, pan = 0): void {
  const v = 0.12 + 0.3 * Math.min(1.2, power); thump(b, at, 118, 62, v * 0.2, 0.05, pan, 0.2);
  const grains = 7 + Math.floor(9 * power);
  for (let i = 0; i < grains; i++) { const t = at + Math.pow(Math.random(), 1.7) * 0.42, k = 1 - (t - at) / 0.5; burst(b, { at: t, type: 'bandpass', freq: [1450, 2150, 2900, 3700][i & 3] * vary(1, 0.06), q: 9, gain: v * 4.5 * k, decay: 0.012 + Math.random() * 0.014, pan, wet: 0.3 }); }
}
export function scuff(b: Bus, at: number, speed: number, heavy: boolean, pan = 0): void {
  const v = Math.min(1, speed / 2.5);
  burst(b, { at, type: 'bandpass', freq: vary(heavy ? 700 : 1000, 0.25), to: heavy ? 420 : 640, q: 0.8, gain: 0.05 + 0.08 * v, attack: 0.012, decay: 0.028 + 0.02 * v, pan, wet: 0.12 });
  if (v > 0.35 || heavy) thump(b, at + 0.012, heavy ? 95 : 120, 55, (heavy ? 0.05 : 0.028) * (0.4 + v), 0.03, pan, 0.1);
}
export function clapper(b: Bus, at: number): void {
  for (const t of [0, 0.16, 0.32]) { burst(b, { at: at + t, type: 'bandpass', freq: 1650, q: 4, gain: 0.55, decay: 0.011, wet: 0.7 }); thump(b, at + t, 820, 700, 0.18, 0.012, 0, 0.6); }
}
/** The horn that starts and ends rounds. */
export function horn(b: Bus, at: number, seconds: number): void {
  const { ctx } = b, g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.7;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.16, at + 0.03); g.gain.setValueAtTime(0.16, at + seconds - 0.08); g.gain.linearRampToValueAtTime(0, at + seconds);
  for (const [f, d] of [[233, -4], [233, 5], [311, 0], [466, 3]] as const) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.94, at); o.frequency.linearRampToValueAtTime(f, at + 0.06); o.detune.value = d; const og = ctx.createGain(); og.gain.value = f > 400 ? 0.3 : 0.6; o.connect(og).connect(lp); o.start(at); o.stop(at + seconds + 0.02); }
  lp.connect(g); route(b, g, 0, 0.9);
}
/** The referee: a short bark, no words. Two notes for "fight", one low for "stop". */
export function bark(b: Bus, at: number, pitch: number, seconds: number, gain: number): void {
  const { ctx } = b, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(pitch * 1.15, at); o.frequency.exponentialRampToValueAtTime(pitch * 0.82, at + seconds);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.02); g.gain.setTargetAtTime(0, at + seconds * 0.55, seconds * 0.16);
  for (const [f, q, k] of [[680, 6, 1], [1120, 8, 0.6], [2500, 8, 0.18]] as const) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const kg = ctx.createGain(); kg.gain.value = k; o.connect(bp).connect(kg).connect(g); }
  route(b, g, 0, 0.5); o.start(at); o.stop(at + seconds + 0.3);
}
