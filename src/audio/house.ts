/**
 * OWNER: Arena. The crowd, the hall's music, everything that comes from the seats. Hundreds of throats and hands made one by one, then
 * sent through the hall: people far away blur into a wash, a few near the microphones stay people. Noise alone sounds
 * like the sea; voices without the hall sound like a pub.
 */
import { Filter, type Rand, VOWELS, type Vowel, buffer, convolve, hallResponse, peak, seeded, tail } from './dsp';

/** Half the usual rate: nothing up there comes from forty metres away, and it is made in half the time. */
export const HOUSE_RATE = 22050;
export type House = 'murmur' | 'buzz' | 'clap' | 'roar' | 'ooh' | 'boo' | 'chant' | 'whistle' | 'music';
export const HOUSE_TAKES: Record<House, number> = { murmur: 1, buzz: 1, clap: 1, roar: 3, ooh: 4, boo: 1, chant: 2, whistle: 4, music: 1 };
/** Beds that go round for ever: no seam, because what rings past the end is folded back to the start. */
export const LOOPS: ReadonlySet<House> = new Set<House>(['murmur', 'buzz', 'clap', 'chant', 'music']);
/** Seconds of one chant: four beats. */
export const CHANT_BAR = 4 / 1.05;
const R2 = HOUSE_RATE, PULSE = 1024;
/** One opening and closing of the vocal cords, for a relaxed and for a straining throat. */
const pulse = (effort: number): Float32Array => { const t = new Float32Array(PULSE), open = 0.64 - 0.22 * effort; let m = 0; for (let i = 0; i < PULSE; i++) { const p = i / PULSE, g = p < open ? Math.sin((Math.PI * p) / open) ** 2 : 0, q = p + 1 / PULSE < open ? Math.sin((Math.PI * (p + 1 / PULSE)) / open) ** 2 : 0; t[i] = (q - g) * 60 * effort + g * (1 - effort) - (p > open && p < open + 0.02 ? effort * 1.2 : 0); m += t[i]; } m /= PULSE; for (let i = 0; i < PULSE; i++) t[i] -= m; return t; };
const CALM = pulse(0.25), LOUD = pulse(0.85);
/** One stretch of one voice: pitch and loudness move in straight lines from start to end. The inner loop of the whole crowd, so it is written out by hand. */
function throat(L: Float32Array, R: Float32Array, at: number, len: number, f0: number, f1: number, v: Vowel, size: number, gain: number, pan: number, rise: number, fall: number, loud: boolean, loop: boolean): void {
  const n = Math.floor(len * R2), start = Math.floor(at * R2), N = L.length, tab = loud ? LOUD : CALM, F = VOWELS[v], up = loud ? 1.18 : 1, c = (f: number, q: number): [number, number, number] => { const w = (2 * Math.PI * Math.min(f, 9500)) / R2, a = Math.sin(w) / (2 * q), k = 1 / (1 + a); return [a * k, -2 * Math.cos(w) * k, (1 - a) * k]; }, [b1, p1, q1] = c(F[0] * size * up, 4), [b2, p2, q2] = c(F[1] * size, 5.5), [b3, p3, q3] = c(F[2] * size, 6), g2 = loud ? 1.1 : 0.6, g3 = loud ? 0.8 : 0.28, gl = gain * Math.sqrt(0.5 * (1 - pan)), gr = gain * Math.sqrt(0.5 * (1 + pan));
  let ph = 0, x1 = 0, x2 = 0, a1 = 0, a2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0; const df = (f1 - f0) / n, r = Math.max(1, rise * R2), f = Math.max(1, fall * R2);
  for (let i = 0, k = loop ? start % N : start; i < n; i++, k++) { if (k >= N) { if (!loop) break; k = 0; } ph += ((f0 + df * i) * PULSE) / R2; if (ph >= PULSE) ph -= PULSE; const x = tab[ph | 0], dx = x - x2, y = b1 * dx - p1 * a1 - q1 * a2, z = b2 * dx - p2 * c1 - q2 * c2, w = b3 * dx - p3 * d1 - q3 * d2; x2 = x1; x1 = x; a2 = a1; a1 = y; c2 = c1; c1 = z; d2 = d1; d1 = w; const e = (i < r ? i / r : 1) * (n - i < f ? (n - i) / f : 1), s = (y + z * g2 + w * g3) * e; L[k] += s * gl; R[k] += s * gr; }
}
/** Pairs of hands. Each clap is a few milliseconds of its own noise. */
function hands(L: Float32Array, R: Float32Array, r: Rand, at: number, seconds: number, perSecond: number, gain: number, loop: boolean, swell?: (t: number) => number): void {
  const N = L.length, count = Math.floor(seconds * perSecond); for (let i = 0; i < count; i++) { const t = r() * seconds, g = gain * (0.25 + 0.75 * r() * r()) * (swell?.(t) ?? 1), pan = r() * 1.7 - 0.85, F = new Filter('band', 800 + 1500 * r(), 1.1 + r(), R2), k0 = Math.floor((at + t) * R2), len = 110 + Math.floor(r() * 90), gl = g * Math.sqrt(0.5 * (1 - pan)), gr = g * Math.sqrt(0.5 * (1 + pan)); let e = 1; for (let j = 0; j < len; j++) { let k = k0 + j; if (k >= N) { if (!loop) break; k %= N; } e *= 0.965; const y = F.run(r() * 2 - 1) * e * 3; L[k] += y * gl; R[k] += y * gr; } }
}
/** Air and distance: what is left of ten thousand people when no single one can be heard. */
function wash(L: Float32Array, R: Float32Array, r: Rand, f: number, q: number, gain: (t: number) => number, slow: number): void { for (const o of [L, R]) { const A = new Filter('band', f, q, R2), B = new Filter('band', f * 2.3, q, R2); let m = 0, w = 0; for (let i = 0; i < o.length; i++) { if (i % 256 === 0) { w += (r() * 2 - 1 - w) * 0.03; m = 1 + slow * w * 4; } const n = r() * 2 - 1; o[i] += (A.run(n) + 0.4 * B.run(n)) * gain(i / R2) * m; } } }

interface Person { f0: number; size: number; pan: number; near: number }
const person = (r: Rand): Person => { const woman = r() < 0.3; return { f0: woman ? 185 + r() * 80 : 95 + r() * 60, size: woman ? 1.13 + r() * 0.08 : 0.94 + r() * 0.1, pan: r() * 1.8 - 0.9, near: 0.2 + 0.8 * r() * r() }; };
type Pair = [Float32Array, Float32Array];
const pair = (s: number): Pair => [buffer(s, R2), buffer(s, R2)];
let halls: Pair | null = null; const hall = (): Pair => (halls ??= [hallResponse(11, R2), hallResponse(12, R2)]);
/** `far` through the hall, `close` nearly as it is; both to one level. */
function place(far: Pair, close: Pair | null, wet: number, loop: boolean, to: number, dark = 6000): Pair {
  { const k = 1 - Math.exp((-2 * Math.PI * dark) / R2); for (const x of far) { let y = 0; for (let i = 0; i < x.length; i++) x[i] = y += (x[i] - y) * k; } } // air and clothes swallow the top on the way
  const H = hall(), o: Pair = [convolve(far[0], H[0], loop), convolve(far[1], H[1], loop)]; for (const c of [0, 1]) { const x = o[c]; for (let i = 0; i < x.length; i++) x[i] = x[i] * wet + (i < far[c].length ? far[c][i] * 0.16 + (close ? close[c][i] : 0) : 0); }
  for (let i = 0, n = o[0].length; i < n; i++) { const a = o[0][i], b = o[1][i]; o[0][i] = a + 0.22 * b; o[1][i] = b + 0.22 * a; } // two microphones hear partly the same
  const k = to / Math.max(peak(o[0]), peak(o[1]), 1e-6); for (const x of o) { for (let i = 0; i < x.length; i++) x[i] *= k; if (!loop) tail(x, 0.15); } return o;
}
const V: Vowel[] = ['a', 'e', 'o', 'x', 'i', 'u'];
/** People talking: phrases of syllables, then listening. */
function chatter(L: Float32Array, R: Float32Array, r: Rand, voices: number, seconds: number, loud: number, gain: number): void {
  for (let i = 0; i < voices; i++) { const p = person(r), shout = r() < loud; let t = r() * seconds; const end = t + seconds; while (t < end) { const n = 2 + Math.floor(r() * 8), pitch = p.f0 * (shout ? 1.7 : 1) * (0.9 + r() * 0.2); for (let k = 0; k < n && t < end; k++) { const d = 0.08 + r() * 0.13; throat(L, R, t % seconds, d, pitch * (0.95 + r() * 0.25), pitch * (0.85 + r() * 0.2), V[Math.floor(r() * 6)], p.size, gain * p.near * (0.5 + 0.5 * r()) * (shout ? 1.6 : 1), p.pan, 0.02, 0.04, shout, true); t += d + r() * 0.03; } t += shout ? 0.6 + r() * 3 : 0.3 + r() * 1.5; } }
}

const MAKE: Record<House, (r: Rand, take: number) => Pair> = {
  murmur(r) { const T = 14, f = pair(T), c = pair(T); chatter(f[0], f[1], r, 130, T, 0.04, 0.09); chatter(c[0], c[1], r, 7, T, 0, 0.05); wash(f[0], f[1], r, 400, 0.5, () => 0.22, 0.3); return place(f, c, 1, true, 0.8, 620); },
  buzz(r) {
    const T = 11, f = pair(T), c = pair(T); chatter(f[0], f[1], r, 90, T, 0.75, 0.085); chatter(c[0], c[1], r, 5, T, 0.8, 0.05); for (let i = 0; i < 46; i++) { const p = person(r), t = r() * T, d = 0.5 + r() * 1.3; throat(f[0], f[1], t, d, p.f0 * 1.7, p.f0 * (1.9 + r() * 0.5), r() < 0.6 ? 'a' : 'e', p.size, 0.12 * p.near, p.pan, 0.12, 0.35, true, true); }
    hands(f[0], f[1], r, 0, T, 60, 0.12, true); wash(f[0], f[1], r, 700, 0.5, () => 0.28, 0.35); return place(f, c, 1, true, 0.8, 1500);
  },
  clap(r) { const T = 7, f = pair(T), c = pair(T); hands(f[0], f[1], r, 0, T, 900, 0.22, true); hands(c[0], c[1], r, 0, T, 26, 0.10, true); return place(f, c, 1, true, 0.8); },
  roar(r) {
    const T = 5.2, f = pair(T), c = pair(T); for (let i = 0; i < 150; i++) { const p = person(r), close = i < 12, o = close ? c : f, t = 0.02 + r() * r() * 0.55, d = 1.2 + r() * 2.6, v: Vowel = r() < 0.7 ? 'a' : r() < 0.6 ? 'e' : 'o', top = p.f0 * (1.75 + r() * 0.7); throat(o[0], o[1], t, Math.min(d, T - t - 0.1), top * 0.8, top, v, p.size, (close ? 0.05 : 0.14) * p.near, p.pan, 0.09 + r() * 0.1, 0.5 + r() * 0.8, true, false); if (r() < 0.4 && t + d + 0.5 < T) throat(o[0], o[1], t + d * 0.8, 0.8, top, top * 0.85, v, p.size, 0.09 * p.near, p.pan, 0.1, 0.5, true, false); }
    const env = (t: number): number => Math.min(1, t / 0.22) * Math.exp(-Math.max(0, t - 1.2) / 1.5); hands(f[0], f[1], r, 0.4, T - 1, 420, 0.24, false, (t) => Math.min(1, t) * Math.exp(-Math.max(0, t - 2) / 1.3)); wash(f[0], f[1], r, 1050, 0.45, (t) => 0.75 * env(t), 0.2); return place(f, c, 1, false, 0.9);
  },
  ooh(r, k) {
    const T = 2.1, f = pair(T), c = pair(T), v: Vowel = k % 2 ? 'o' : 'u'; for (let i = 0; i < 120; i++) { const p = person(r), close = i < 8, o = close ? c : f, t = 0.02 + r() * 0.17, d = 0.45 + r() * 0.65, hi = p.f0 * (1.45 + r() * 0.25); throat(o[0], o[1], t, d, hi, hi * (0.68 + r() * 0.12), r() < 0.8 ? v : 'a', p.size, (close ? 0.05 : 0.13) * p.near, p.pan, 0.05, 0.3, r() < 0.5, false); }
    wash(f[0], f[1], r, 620, 0.6, (t) => 0.36 * Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.4) / 0.35), 0.1); return place(f, c, 1, false, 0.85, 1100);
  },
  boo(r) { const T = 4, f = pair(T), c = pair(T); for (let i = 0; i < 70; i++) { const p = person(r), t = r() * 1.3, o = i < 6 ? c : f; throat(o[0], o[1], t, 1 + r() * 1.5, p.f0 * 1.2, p.f0 * 1.0, 'u', p.size * 0.95, (i < 6 ? 0.05 : 0.14) * p.near, p.pan, 0.15, 0.6, r() < 0.4, false); } wash(f[0], f[1], r, 380, 0.6, (t) => 0.2 * Math.min(1, t / 0.8) * Math.exp(-Math.max(0, t - 2) / 0.8), 0.1); return place(f, c, 1, false, 0.7, 800); },
  // two long calls and a clapped answer, over four beats; nobody is quite together
  chant(r, k) {
    const T = CHANT_BAR, beat = T / 4, f = pair(T), c = pair(T), call: [number, number, Vowel, number][] = k ? [[0, 0.32, 'a', 1], [0.5, 0.28, 'i', 1.12], [1, 0.62, 'o', 0.94]] : [[0, 0.62, 'e', 1.06], [1, 0.70, 'o', 0.94]];
    for (let i = 0; i < 110; i++) { const p = person(r), late = (r() - 0.35) * 0.10, o = i < 9 ? c : f; for (const [b, d, v, q] of call) throat(o[0], o[1], (b * beat + late + T) % T, d * (0.85 + 0.25 * r()), p.f0 * 1.5 * q, p.f0 * 1.42 * q, v, p.size, (i < 9 ? 0.05 : 0.14) * p.near, p.pan, 0.035, 0.09, r() < 0.7, true); }
    for (const b of [2, 2.5, 3, 3.25, 3.5]) for (let i = 0; i < 70; i++) hands(f[0], f[1], r, (b * beat + (r() - 0.4) * 0.05 + T) % T, 0.001, 1000, 0.5, true); wash(f[0], f[1], r, 620, 0.5, () => 0.06, 0.2); return place(f, c, 0.8, true, 0.8);
  },
  whistle(r) { const T = 1.2, f = pair(T), pan = r() * 1.4 - 0.7, a = 1700 + r() * 900, d = 0.35 + r() * 0.4; let ph = 0; const F = new Filter('band', a, 6, R2); for (let i = 0; i < d * R2; i++) { const u = i / (d * R2), fr = a * (1 + 0.35 * Math.sin(u * 3.1) + (u > 0.6 ? 0.25 * (u - 0.6) : 0)); ph += (2 * Math.PI * fr) / R2; const y = (Math.sin(ph) * 0.8 + F.run(r() * 2 - 1) * 0.5) * Math.sin(Math.PI * u) ** 0.6; f[0][i] += y * Math.sqrt(0.5 * (1 - pan)); f[1][i] += y * Math.sqrt(0.5 * (1 + pan)); } return place(f, null, 0.9, false, 0.7); },
  // what the hall plays between rounds and for the walk: drums and a bass line, through a public address system in a big room
  music(r) {
    const beat = 60 / 88, T = beat * 32, m = buffer(T, R2), N = m.length, add = (t: number, d: number, g: (u: number, i: number) => number): void => { const k0 = Math.floor(t * R2), n = Math.floor(d * R2); for (let i = 0; i < n; i++) m[(k0 + i) % N] += g(i / R2, i); };
    const kick = (t: number, a = 1): void => { let p = 0; add(t, 0.32, (u) => { p += (2 * Math.PI * (46 + 95 * Math.exp(-u * 32))) / R2; return Math.sin(p) * Math.exp(-u * 9) * a; }); }, snare = (t: number): void => { const F = new Filter('band', 1700, 0.6, R2); let p = 0; add(t, 0.25, (u) => { p += (2 * Math.PI * 185) / R2; return (F.run(r() * 2 - 1) * 2.4 * Math.exp(-u * 17) + Math.sin(p) * 0.5 * Math.exp(-u * 26)) * 0.6; }); }, hat = (t: number, a: number): void => { const F = new Filter('high', 6500, 0.7, R2); add(t, 0.06, (u) => F.run(r() * 2 - 1) * Math.exp(-u * 75) * 0.35 * a); };
    const bass = (t: number, d: number, f: number): void => { let p = 0; const F = new Filter('low', 420, 1.2, R2); add(t, d, (u) => { p = (p + f / R2) % 1; return F.run((p * 2 - 1) * 0.6 + Math.sin(6.283 * p) * 0.6) * Math.min(1, u * 90) * Math.min(1, (d - u) * 40) * 0.55; }); }, stab = (t: number, f: number): void => { for (const q of [1, 1.1892, 1.4983]) { let p = 0; const F = new Filter('band', 900, 0.8, R2); add(t, 0.5, (u) => { p = (p + (f * q) / R2) % 1; return F.run(p * 2 - 1) * Math.exp(-u * 7) * 0.22; }); } };
    const root = [43.65, 43.65, 51.91, 38.89]; for (let b = 0; b < 32; b++) { const t = b * beat, bar = b >> 2, f = root[(bar >> 1) % 4], q = b % 4; if (q === 0) kick(t); if (q === 2) { snare(t); kick(t + beat * 0.75, 0.7); } if (q === 1) kick(t + beat * 0.5, 0.85); for (let h = 0; h < 2; h++) hat(t + (h * beat) / 2, h ? 0.6 : 1); if (b % 8 === 7) hat(t + beat * 0.75, 0.8); if (q === 0) { bass(t, beat * 0.9, f); stab(t, f * 4); } if (q === 1) bass(t + beat * 0.5, beat * 0.4, f); if (q === 2) bass(t + beat * 0.25, beat * 0.6, f * 1.1892); if (q === 3) bass(t + beat * 0.5, beat * 0.45, f * 0.8909); if (bar % 4 === 3 && q > 1) snare(t + beat * 0.5); }
    const A = new Filter('high', 70, 0.7, R2), B = new Filter('low', 5200, 0.7, R2); for (let i = 0; i < N; i++) m[i] = Math.tanh(B.run(A.run(m[i])) * 1.4); const f: Pair = [m, m.slice()]; return place(f, null, 0.75, true, 0.8);
  },
};
export const makeHouse = (name: House, take: number): Pair => MAKE[name](seeded(take * 104729 + name.length * 977 + name.charCodeAt(0) * 31), take);
