/** OWNER: Arena. Building blocks for sound made sample by sample. No WebAudio in here, so all of it runs in a worker and in Node, where tools/audio-check measures it. */
export const RATE = 44100;
export type Rand = () => number;
export const seeded = (s: number): Rand => { let q = (s * 2654435761) | 0 || 1; return () => { q ^= q << 13; q ^= q >>> 17; q ^= q << 5; return (q >>> 0) / 4294967296; }; };
export const buffer = (seconds: number, rate = RATE): Float32Array => new Float32Array(Math.ceil(seconds * rate));
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/** Second-order filter whose settings may move while it runs. */
export class Filter {
  private b0 = 0; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0; private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(readonly kind: 'low' | 'high' | 'band', f: number, q: number, private readonly rate = RATE) { this.set(f, q); }
  set(f: number, q: number): this {
    const w = (2 * Math.PI * clamp(f, 10, this.rate * 0.47)) / this.rate, c = Math.cos(w), a = Math.sin(w) / (2 * q), n = 1 / (1 + a); this.a1 = -2 * c * n; this.a2 = (1 - a) * n;
    if (this.kind === 'band') { this.b0 = a * n; this.b1 = 0; this.b2 = -this.b0; } else if (this.kind === 'low') { this.b1 = (1 - c) * n; this.b0 = this.b2 = this.b1 / 2; } else { this.b1 = -(1 + c) * n; this.b0 = this.b2 = -this.b1 / 2; } return this;
  }
  run(x: number): number { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
export interface Hiss { at: number; f: number; to?: number; q: number; gain: number; attack?: number; decay: number; kind?: 'low' | 'high' | 'band' }
/** Noise through one filter with a struck envelope: leather, skin, cloth, air. */
export function hiss(o: Float32Array, r: Rand, h: Hiss): void {
  const n0 = Math.floor(h.at * RATE), att = Math.max(1, (h.attack ?? 0.0006) * RATE), len = Math.min(o.length - n0, Math.floor(att + h.decay * 7 * RATE)), F = new Filter(h.kind ?? 'band', h.f, h.q), k = Math.exp(-1 / (h.decay * RATE)), lift = h.kind === 'low' ? Math.sqrt(12000 / h.f) * 0.5 : Math.sqrt(((9000 * h.q) / h.f)) * 0.8; let e = 1;
  for (let i = 0; i < len; i++) { if (h.to && i % 32 === 0) F.set(h.f * Math.pow(h.to / h.f, Math.min(1, i / (att + h.decay * 2 * RATE))), h.q); const a = i < att ? i / att : (e *= k); o[n0 + i] += F.run(r() * 2 - 1) * a * h.gain * lift; }
}
/** Something with a pitch of its own being struck: [Hz, seconds to die away, loudness]. `sag`: how much the pitch drops as it loses energy. */
export function ring(o: Float32Array, at: number, modes: readonly (readonly [number, number, number])[], gain: number, sag = 0, attack = 0.0012): void {
  const n0 = Math.floor(at * RATE); for (const [f, d, a] of modes) { let ph = 0; const len = Math.min(o.length - n0, Math.floor(d * 7 * RATE)), k = Math.exp(-1 / (d * RATE)), att = attack * RATE; let e = 1; for (let i = 0; i < len; i++) { ph += (2 * Math.PI * f * (1 + sag * e)) / RATE; e *= k; o[n0 + i] += Math.sin(ph) * e * Math.min(1, i / att) * a * gain; } }
}
/** Soft limit: what a microphone close to a loud thing does. */
export function press(o: Float32Array, drive: number): Float32Array { const n = Math.tanh(drive); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * drive) / n; return o; }
export function peak(o: Float32Array): number { let p = 0; for (let i = 0; i < o.length; i++) { const v = Math.abs(o[i]); if (v > p) p = v; } return p; }
export function level(o: Float32Array, to: number): Float32Array { const p = peak(o) || 1; for (let i = 0; i < o.length; i++) o[i] *= to / p; return o; }
/** Ends without a click. */
export function tail(o: Float32Array, seconds = 0.01): Float32Array { const n = Math.min(o.length, Math.floor(seconds * RATE)); for (let i = 0; i < n; i++) o[o.length - 1 - i] *= i / n; return o; }

// ------------------------------------------------------------------------------------------------ voices
/** Resonances of an open throat per vowel, Hz. */
export const VOWELS = { a: [760, 1220, 2550, 3500], e: [560, 1780, 2500, 3500], i: [330, 2150, 2850, 3600], o: [520, 900, 2500, 3400], u: [370, 820, 2350, 3300], x: [580, 1350, 2450, 3400] } as const;
export type Vowel = keyof typeof VOWELS;
/** One syllable: how long, which vowel, pitch against the speaker's own, loudness, and what it starts with. */
export interface Syllable { d: number; v: Vowel; p: number; a: number; on?: 'stop' | 'soft' | 'hiss'; gap?: number }
export interface Throat { f0: number; /** 0 talking .. 1 at the top of his lungs. */ effort: number; /** Size of the head: 1 a man, 1.16 a woman. */ size: number; /** Share of breath in the voice. */ breath: number }
/** Somebody saying something nobody can make out. */
export function speak(o: Float32Array, r: Rand, at: number, t: Throat, words: readonly Syllable[], gain: number, rate = RATE): number {
  const F = [0, 1, 2, 3].map((k) => new Filter('band', 500, 6 + k * 2, rate)), tilt = new Filter('low', 900 + 5200 * t.effort, 0.6, rate), amp = [1, 0.75 + 0.5 * t.effort, 0.4 + 0.8 * t.effort, 0.2 + 0.5 * t.effort], bright = 0.9 * t.effort; let was = 0, n = Math.floor(at * rate), ph = 0, wob = 0, e = 0; const cur = [0, 1, 2, 3].map((k) => VOWELS.x[k] * t.size); let f = t.f0;
  for (const s of words) {
    const len = Math.floor(s.d * rate), goal = VOWELS[s.v].map((q, k) => q * t.size * (k === 0 ? 1 + 0.22 * t.effort : 1)), on = s.on === 'stop' ? Math.floor(0.018 * rate) : s.on === 'hiss' ? Math.floor(0.05 * rate) : 0, base = t.f0 * s.p;
    for (let i = 0; i < len && n < o.length; i++, n++) {
      const u = i / len; if (i % 24 === 0) { for (let k = 0; k < 4; k++) { cur[k] += (goal[k] - cur[k]) * 0.055; F[k].set(cur[k], (4.5 + k * 2) * (1 - 0.25 * t.effort)); } wob += ((r() - 0.5) * 0.02 - wob) * 0.2; f += (base * (1 + 0.06 * Math.sin(u * 3.14) - 0.10 * u) - f) * 0.05; }
      ph += (f * (1 + wob)) / rate; if (ph >= 1) ph -= 1; const open = 0.62 - 0.2 * t.effort, g = ph < open ? Math.sin((Math.PI * ph) / open) ** 2 : 0, d = g - 0.3 - (ph >= open && ph < open + 0.03 ? 0.6 * t.effort + 0.2 : 0), noise = (r() * 2 - 1) * (t.breath * (0.35 + g) + (i < on ? 0.9 : 0)), want = i < on ? 0.12 : s.a * Math.min(1, (1 - u) * 5); e += (want - e) * (i < on ? 0.02 : 0.0042); const src = tilt.run(d), x = (src - bright * was) * (1 + 2.2 * bright) * (i < on ? 0.15 : 1) + noise * 0.5; was = src;
      let y = 0; for (let k = 0; k < 4; k++) y += F[k].run(x) * amp[k]; o[n] += y * e * gain * 2.6;
    }
    const gap = Math.floor((s.gap ?? 0) * rate); for (let i = 0; i < gap && n < o.length; i++, n++) { e *= 0.995; let y = 0; for (let k = 0; k < 4; k++) y += F[k].run(0) * amp[k]; o[n] += y * e * gain; }
  }
  for (let i = 0; i < 0.06 * rate && n < o.length; i++, n++) { e *= 0.997; let y = 0; for (let k = 0; k < 4; k++) y += F[k].run((r() * 2 - 1) * t.breath * 0.3) * amp[k]; o[n] += y * e * gain * 2; }
  return n / rate;
}

// ------------------------------------------------------------------------------------------------ the hall
function fft(re: Float64Array, im: Float64Array, back: boolean): void {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const a = re[i], c = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = c; } }
  for (let l = 2; l <= n; l <<= 1) { const w = ((back ? 2 : -2) * Math.PI) / l, wr = Math.cos(w), wi = Math.sin(w), h = l >> 1; for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = i; k < i + h; k++) { const a = re[k + h] * cr - im[k + h] * ci, b = re[k + h] * ci + im[k + h] * cr; re[k + h] = re[k] - a; im[k + h] = im[k] - b; re[k] += a; im[k] += b; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  if (back) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** `loop`: what rings on past the end comes back at the start, so a bed can repeat without a seam. */
export function convolve(x: Float32Array, h: Float32Array, loop = false): Float32Array {
  const want = x.length + (loop ? 0 : h.length); let n = 1; while (n < x.length + h.length) n <<= 1; const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n); a.set(x); c.set(h); fft(a, b, false); fft(c, d, false); for (let i = 0; i < n; i++) { const t = a[i] * c[i] - b[i] * d[i]; b[i] = a[i] * d[i] + b[i] * c[i]; a[i] = t; } fft(a, b, true);
  const o = new Float32Array(want); for (let i = 0; i < x.length + h.length && i < n; i++) if (i < want) o[i] += a[i]; else if (loop) o[i % want] += a[i]; return o;
}
/**
 * What an arena of this size does to a sound at the cage: nothing for 25 ms, a few separate returns from the floor seats,
 * the screens and the far stand, then a wash that dies in about 1.5 s at the bottom (a broadcast filters the boom out of its
 * hall microphones), 1.7 in the middle and half a second at the top, because ten thousand people are made of cloth. Energy is one, so a send level is what it says.
 */
export function hallResponse(seed: number, rate = RATE): Float32Array {
  const r = seeded(seed), o = buffer(2.6, rate), low = new Filter('low', 260, 0.6, rate), mid = new Filter('band', 900, 0.45, rate), high = new Filter('high', 2600, 0.6, rate), slope = new Filter('low', 5200, 0.6, rate); let e = 0;
  for (let i = 0; i < o.length; i++) { const t = i / rate, w = r() * 2 - 1, on = t < 0.025 ? 0 : Math.min(1, (t - 0.025) / 0.05); o[i] = slope.run(low.run(w) * 0.62 * Math.exp((-6.9 * t) / 1.5) + mid.run(w) * 1.25 * Math.exp((-6.9 * t) / 1.75) + high.run(w) * 0.5 * Math.exp((-6.9 * t) / 0.55)) * on; }
  for (const [ms, g] of [[29, 0.5], [37, -0.35], [52, 0.42], [71, 0.3], [94, -0.26], [128, 0.2]] as const) { const at = Math.floor(((ms + r() * 7) / 1000) * rate); for (let k = 0; k < 12; k++) o[at + k] += g * 0.32 * Math.exp(-k / 4) * (k % 2 ? 0.7 : 1); } // struck cloth and people blur a return
  for (let i = 0; i < o.length; i++) e += o[i] * o[i]; const k = 1 / Math.sqrt(e); for (let i = 0; i < o.length; i++) o[i] *= k; return tail(o, 0.1);
}
