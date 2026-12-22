/**
 * OWNER: Arena. Every sound of the night, made once while the fight loads: several takes of each, so that nothing is
 * heard twice in a row. The reference is a broadcast: microphones on the padding and over the canvas, a loud, dark hall
 * behind them. Blows are short. What tells them apart is where their weight lies: a glove on a head cracks between 1 and
 * 3 kHz, a shin on a thigh slaps lower and longer, a body shot is mostly below 300 Hz, a body on the canvas shakes a
 * plywood floor on steel.
 */
import { RATE, type Rand, type Syllable, type Throat, type Vowel, buffer, hiss, level, press, ring, seeded, speak, tail } from './dsp';

/** Name of a sound -> how many takes. */
export const TAKES = { glove: 8, elbow: 5, shin: 8, bone: 5, body: 7, pad: 7, tap: 4, thud: 6, slam: 5, fence: 6, step: 8, scuff: 8, squeak: 5, swish: 5, swoosh: 5, puff: 7, grunt: 7, gasp: 5, rustle: 6, clack: 2, horn: 1, order: 6, corner: 12, splash: 3 } as const;
export type Sound = keyof typeof TAKES;
const near = (r: Rand, v: number, k = 0.1): number => v * (1 + (r() * 2 - 1) * k);

type Make = (r: Rand, take: number) => Float32Array;
const MAKE: Record<Sound, Make> = {
  // four ounces of leather over knuckles on skin and skull: one crack, then the give of the padding
  glove(r) { const o = buffer(0.3); hiss(o, r, { at: 0.002, f: near(r, 1500), q: 0.8, gain: 1, decay: 0.0085 }); hiss(o, r, { at: 0.002, f: near(r, 2700), q: 0.9, gain: 0.55, decay: 0.0045 }); hiss(o, r, { at: 0.0065 + r() * 0.004, f: near(r, 980), q: 0.9, gain: 0.55, decay: 0.017 }); hiss(o, r, { at: 0.003, f: 480, q: 0.6, gain: 0.42, decay: 0.026, kind: 'low' }); ring(o, 0.002, [[near(r, 235, 0.06), 0.020, 1], [near(r, 410, 0.08), 0.011, 0.5]], 0.34, 0.15); return press(level(o, 1), 1.5); },
  elbow(r) { const o = buffer(0.25); hiss(o, r, { at: 0.002, f: near(r, 2300), q: 1.1, gain: 1, decay: 0.0055 }); hiss(o, r, { at: 0.003, f: near(r, 1250), q: 0.9, gain: 0.7, decay: 0.012 }); ring(o, 0.002, [[near(r, 1180, 0.08), 0.007, 1], [near(r, 1960, 0.08), 0.005, 0.6], [near(r, 330, 0.06), 0.016, 0.8]], 0.32, 0.05); return press(level(o, 1), 1.4); },
  // the loudest honest sound in the sport: skin on skin over a wide patch, so it opens in a few milliseconds instead of one
  shin(r) { const o = buffer(0.4); for (let i = 0, t = 0.002; i < 4; i++, t += 0.0018 + r() * 0.0035) hiss(o, r, { at: t, f: near(r, 1020, 0.16), q: 0.65, gain: 0.95 - i * 0.16, decay: 0.017 + r() * 0.006 }); hiss(o, r, { at: 0.003, f: near(r, 2300), q: 0.8, gain: 0.5, decay: 0.009 }); hiss(o, r, { at: 0.004, f: near(r, 620), q: 0.7, gain: 0.55, decay: 0.032 }); ring(o, 0.003, [[near(r, 128, 0.06), 0.045, 1], [near(r, 205, 0.08), 0.028, 0.5]], 0.27, 0.25); return press(level(o, 1), 1.7); },
  // shin on shin: short, hard, no slap
  bone(r) { const o = buffer(0.25); ring(o, 0.002, [[near(r, 640, 0.07), 0.013, 0.9], [near(r, 1490, 0.07), 0.009, 1], [near(r, 2650, 0.07), 0.006, 0.6], [near(r, 178, 0.05), 0.026, 0.8]], 0.5, 0.02, 0.0004); hiss(o, r, { at: 0.002, f: 3100, q: 1.2, gain: 0.45, decay: 0.0035 }); return press(level(o, 1), 1.2); },
  // ribs and belly: weight, and a dull slap on wet skin
  body(r) { const o = buffer(0.45); hiss(o, r, { at: 0.002, f: near(r, 640), q: 0.7, gain: 0.7, decay: 0.019 }); hiss(o, r, { at: 0.003, f: near(r, 1500), q: 0.9, gain: 0.30, decay: 0.009 }); hiss(o, r, { at: 0.003, f: 300, q: 0.6, gain: 0.8, decay: 0.036, kind: 'low' }); ring(o, 0.003, [[near(r, 92, 0.06), 0.062, 1], [near(r, 146, 0.07), 0.040, 0.7], [near(r, 251, 0.08), 0.020, 0.45]], 0.36, 0.3); return press(level(o, 1), 1.5); },
  // taken on the gloves or the forearm: the top is gone
  pad(r) { const o = buffer(0.3); hiss(o, r, { at: 0.002, f: near(r, 780), q: 0.8, gain: 0.85, decay: 0.014 }); hiss(o, r, { at: 0.004 + r() * 0.004, f: near(r, 1350), q: 1, gain: 0.35, decay: 0.010 }); hiss(o, r, { at: 0.003, f: 420, q: 0.6, gain: 0.6, decay: 0.024, kind: 'low' }); ring(o, 0.003, [[near(r, 164, 0.07), 0.030, 1]], 0.4, 0.2); return press(level(o, 1), 1.3); },
  tap(r) { const o = buffer(0.12); hiss(o, r, { at: 0.002, f: near(r, 1750), q: 1, gain: 1, decay: 0.0065 }); hiss(o, r, { at: 0.004, f: near(r, 760), q: 0.9, gain: 0.6, decay: 0.010 }); return level(o, 1); },
  // only the mass of a blow; laid under the others by its power
  thud(r) { const o = buffer(0.5); ring(o, 0.002, [[near(r, 66, 0.08), 0.085, 1], [near(r, 108, 0.08), 0.055, 0.7], [near(r, 175, 0.1), 0.026, 0.3]], 1, 0.35, 0.003); hiss(o, r, { at: 0.002, f: 190, q: 0.6, gain: 0.5, decay: 0.045, kind: 'low' }); return level(o, 1); },
  slam(r) {
    const o = buffer(1.1), hit = (t: number, k: number): void => { ring(o, t, [[near(r, 47, 0.06), 0.17, 1], [near(r, 71, 0.06), 0.12, 0.8], [near(r, 104, 0.05), 0.09, 0.55], [near(r, 149, 0.05), 0.07, 0.42], [near(r, 212, 0.05), 0.05, 0.26], [near(r, 298, 0.06), 0.034, 0.22]], 0.40 * k, 0.12, 0.002); hiss(o, r, { at: t, f: 900, q: 0.55, gain: 1.25 * k, decay: 0.030, kind: 'low' }); hiss(o, r, { at: t + 0.002, f: near(r, 1450), q: 0.7, gain: 0.85 * k, decay: 0.018 }); };
    hit(0.003, 1); hit(0.055 + r() * 0.05, 0.5); hit(0.15 + r() * 0.06, 0.25); for (let i = 0; i < 7; i++) ring(o, 0.02 + r() * 0.12, [[near(r, 780, 0.4), 0.02, 1], [near(r, 1420, 0.3), 0.012, 0.6]], 0.03 * r()); return press(level(o, 1), 1.8); // bolts and brackets answer
  },
  // coated chain link: a push in the posts, then hundreds of small dull clinks that thin out
  fence(r) { const o = buffer(1.5); ring(o, 0.003, [[near(r, 84, 0.08), 0.09, 1], [near(r, 139, 0.08), 0.06, 0.6], [near(r, 322, 0.08), 0.04, 0.4]], 0.10, 0.1); hiss(o, r, { at: 0.002, f: 520, q: 0.6, gain: 0.2, decay: 0.035, kind: 'low' }); for (let i = 0; i < 150; i++) { const t = 0.004 + Math.pow(r(), 2.1) * 1.15, k = Math.exp(-t * 3.4) * (0.55 + 0.45 * Math.cos(t * 57)) * (0.3 + 0.7 * r()), f = 1500 * Math.pow(3.6, r()); ring(o, t, [[f, 0.006 + r() * 0.016, 1], [f * 1.58, 0.005 + r() * 0.008, 0.6], [f * 2.31, 0.004, 0.35]], 0.12 * k, 0, 0.0005); } for (let i = 0; i < 26; i++) { const t = Math.pow(r(), 1.6) * 0.8; hiss(o, r, { at: t, f: near(r, 3600, 0.4), q: 1.6, gain: 0.10 * Math.exp(-t * 3), decay: 0.02 }); } return level(o, 1); },
  // the ball of a bare foot
  step(r) { const o = buffer(0.2); hiss(o, r, { at: 0.002, f: near(r, 330, 0.2), q: 0.7, gain: 0.8, attack: 0.003, decay: 0.016, kind: 'low' }); ring(o, 0.002, [[near(r, 98, 0.15), 0.028, 1]], 0.26, 0.2, 0.003); hiss(o, r, { at: 0.004, f: near(r, 1300, 0.25), q: 0.8, gain: 0.16, decay: 0.010 }); return level(o, 1); },
  scuff(r) { const o = buffer(0.34), n = 0.08 + r() * 0.12, f = near(r, 1150, 0.3); hiss(o, r, { at: 0, f, to: f * (0.6 + r() * 0.3), q: 0.9, gain: 0.8, attack: n * 0.4, decay: n * 0.22 }); hiss(o, r, { at: 0, f: f * 2.4, q: 0.9, gain: 0.25, attack: n * 0.3, decay: n * 0.2 }); hiss(o, r, { at: n * 0.3, f: 300, q: 0.7, gain: 0.3, attack: 0.02, decay: 0.03, kind: 'low' }); return tail(level(o, 1), 0.03); },
  // damp sole turning on vinyl paint
  squeak(r) { const o = buffer(0.22), d = 0.05 + r() * 0.07, f = 780 + r() * 700; let ph = 0; for (let i = 0; i < d * RATE; i++) { const u = i / (d * RATE), e = Math.sin(Math.PI * u) ** 0.7; ph += (f * (1 + 0.25 * u + 0.02 * Math.sin(i * 0.05))) / RATE; o[i] = ((ph % 1) * 2 - 1) * e * (0.7 + 0.3 * r()); } const F = [f * 1.1, f * 2.2]; const p = buffer(0.22); for (const c of F) { let y1 = 0, y2 = 0; const w = (2 * Math.PI * c) / RATE, q = 0.985, a1 = 2 * q * Math.cos(w), a2 = -q * q; for (let i = 0; i < o.length; i++) { const y = o[i] * 0.03 + a1 * y1 + a2 * y2; y2 = y1; y1 = y; p[i] += y; } } return level(p, 1); },
  swish(r) { const o = buffer(0.26), f = near(r, 620, 0.2); hiss(o, r, { at: 0, f, to: f * 2.1, q: 1.1, gain: 1, attack: 0.055, decay: 0.022 }); return tail(level(o, 1), 0.02); },
  swoosh(r) { const o = buffer(0.42), f = near(r, 300, 0.2); hiss(o, r, { at: 0, f, to: f * 2.6, q: 1, gain: 1, attack: 0.11, decay: 0.04 }); hiss(o, r, { at: 0.03, f: 1400, q: 0.8, gain: 0.18, attack: 0.08, decay: 0.03 }); return tail(level(o, 1), 0.03); },
  // the breath a striker lets go with every punch
  puff(r) { const o = buffer(0.24), d = 0.03 + r() * 0.03; hiss(o, r, { at: 0, f: near(r, 4300, 0.2), q: 1.1, gain: 1, attack: 0.010, decay: d }); hiss(o, r, { at: 0, f: near(r, 1500, 0.2), q: 1.3, gain: 0.5, attack: 0.012, decay: d * 0.9 }); return tail(level(o, 1), 0.02); },
  grunt(r) { const o = buffer(0.5), t: Throat = { f0: 105 + r() * 45, effort: 0.45 + 0.3 * r(), size: 0.96 + r() * 0.08, breath: 0.7 }; speak(o, r, 0.004, t, [{ d: 0.10 + r() * 0.10, v: r() < 0.5 ? 'x' : 'a', p: 1.15, a: 1, on: r() < 0.5 ? 'stop' : undefined }], 1); hiss(o, r, { at: 0.06, f: 1500, q: 0.8, gain: 0.10, attack: 0.03, decay: 0.06 }); return tail(level(o, 1), 0.03); },
  // a man who has lost his wind
  gasp(r) { const o = buffer(0.7); hiss(o, r, { at: 0, f: near(r, 1100, 0.15), to: near(r, 1900, 0.1), q: 1.6, gain: 1, attack: 0.22, decay: 0.05 }); hiss(o, r, { at: 0.02, f: 2900, q: 1.5, gain: 0.5, attack: 0.2, decay: 0.05 }); return tail(level(o, 1), 0.05); },
  // bodies and cloth shifting on canvas
  rustle(r) { const o = buffer(0.8); for (let i = 0; i < 7; i++) hiss(o, r, { at: r() * 0.4, f: near(r, 700, 0.5), to: near(r, 480, 0.4), q: 0.7, gain: 0.3 + 0.7 * r(), attack: 0.03 + r() * 0.07, decay: 0.03 + r() * 0.05 }); hiss(o, r, { at: r() * 0.2, f: 200, q: 0.6, gain: 0.5, attack: 0.05, decay: 0.08, kind: 'low' }); return tail(level(o, 1), 0.05); },
  clack(r) { const o = buffer(0.9); for (const t of [0.004, 0.2, 0.39]) { ring(o, t, [[near(r, 930, 0.02), 0.016, 1], [near(r, 1710, 0.02), 0.011, 0.8], [near(r, 2840, 0.02), 0.007, 0.5]], 0.7, 0, 0.0003); hiss(o, r, { at: t, f: 2300, q: 0.8, gain: 0.5, decay: 0.004 }); } return level(o, 1); },
  // compressed air through three brass bells that are never quite in tune
  horn(r) { const T = 1.55, o = buffer(T + 0.25), bells: [number, number][] = [[311, 1], [370.5, 0.8], [466, 0.55]], ph = [0, 0, 0]; for (let i = 0; i < T * RATE; i++) { const t = i / RATE, e = Math.min(1, t / 0.035) * Math.min(1, (T - t) / 0.09), rise = 1 - 0.05 * Math.exp(-t / 0.03) + 0.0025 * Math.sin(t * 39); let y = 0; bells.forEach(([f, a], k) => { ph[k] += (f * rise) / RATE; const p = ph[k] % 1; for (let h = 1; h < 12; h++) y += (Math.sin(2 * Math.PI * h * p) * a * Math.exp(-((h - 3.2) ** 2) / 22)) / 3; }); o[i] = y * e + (r() * 2 - 1) * 0.02 * e; } return press(level(o, 1), 1.3); },
  // the referee: short, flat, meant
  order(r, k) { const o = buffer(1.0), t: Throat = { f0: 138, effort: 0.8, size: 1, breath: 0.12 }, W: Syllable[][] = [[{ d: 0.30, v: 'a', p: 1.25, a: 1, on: 'hiss' }], [{ d: 0.26, v: 'a', p: 1.2, a: 1, on: 'hiss' }, { d: 0.2, v: 'x', p: 1, a: 0.7 }], [{ d: 0.17, v: 'o', p: 1.35, a: 1, on: 'stop', gap: 0.05 }, { d: 0.22, v: 'o', p: 1.25, a: 1, on: 'stop' }], [{ d: 0.15, v: 'x', p: 1.1, a: 0.9, gap: 0.03 }, { d: 0.16, v: 'e', p: 1.15, a: 0.9, on: 'stop', gap: 0.02 }, { d: 0.2, v: 'x', p: 1, a: 0.8, on: 'soft' }], [{ d: 0.13, v: 'a', p: 1.2, a: 1, on: 'stop', gap: 0.03 }, { d: 0.24, v: 'i', p: 1.1, a: 0.9, on: 'soft' }], [{ d: 0.32, v: 'a', p: 1.3, a: 1, on: 'stop' }]]; speak(o, r, 0.005, t, W[k % W.length], 1); return tail(level(o, 1), 0.05); },
  // the corners: urgent, hoarse, no words
  corner(r, k) {
    const o = buffer(1.9), woman = k % 6 === 5, t: Throat = { f0: (woman ? 235 : 150) * (0.9 + 0.3 * r()), effort: 0.85 + 0.15 * r(), size: woman ? 1.15 : 0.97 + 0.08 * r(), breath: 0.22 + 0.2 * r() }, V: Vowel[] = ['a', 'e', 'o', 'x', 'i', 'a', 'u'], n = 1 + Math.floor(r() * 5), w: Syllable[] = []; for (let i = 0; i < n; i++) { const last = i === n - 1; w.push({ d: last ? 0.20 + r() * 0.22 : 0.09 + r() * 0.09, v: V[Math.floor(r() * V.length)], p: (last ? 1.05 : 1.15) + r() * 0.35, a: 0.7 + 0.3 * r(), on: (['stop', 'soft', 'hiss'] as const)[Math.floor(r() * 3)], gap: r() < 0.3 ? 0.05 + r() * 0.08 : 0.012 }); }
    speak(o, r, 0.004, t, w, 1); return tail(press(level(o, 1), 1.3), 0.05);
  },
  // sweat and wet skin
  splash(r) { const o = buffer(0.2); hiss(o, r, { at: 0.002, f: near(r, 5200), q: 0.7, gain: 1, attack: 0.002, decay: 0.022 }); return level(o, 1); },
};
/** Makes one take. The same number always gives the same sound. */
export const make = (name: Sound, take: number): Float32Array => MAKE[name](seeded(take * 7919 + [...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)), take);
