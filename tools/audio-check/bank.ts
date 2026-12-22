/**
 * Every sound of the bank and the house, measured without a browser: where its energy lies, how fast it dies, how much
 * its takes differ.   npx tsx tools/audio-check/bank.ts [--wav /tmp/sounds]
 * A whole fight, mixed as in the game, with its loudness: tools/film/run.mjs --sound only.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { type Sound, TAKES, make } from '../../src/audio/bank';
import { Filter, RATE, peak } from '../../src/audio/dsp';
import { HOUSE_RATE, HOUSE_TAKES, type House, makeHouse } from '../../src/audio/house';

const at = process.argv.indexOf('--wav'), dir = at < 0 ? '' : process.argv[at + 1]; if (dir) mkdirSync(dir, { recursive: true });
const db = (v: number): string => (20 * Math.log10(Math.max(1e-6, v))).toFixed(1), rms = (x: Float32Array): number => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
const band = (x: Float32Array, rate: number, lo: number, hi: number): number => { const a = new Filter('high', lo, 0.7, rate), b = new Filter('low', hi, 0.7, rate), c = new Filter('high', lo, 0.7, rate), d = new Filter('low', hi, 0.7, rate); let e = 0; for (const v of x) e += d.run(c.run(b.run(a.run(v)))) ** 2; return e; };
const bands = (x: Float32Array, rate: number): string => { const e = [[20, 200], [200, 800], [800, 3000], [3000, rate * 0.46]].map(([a, b]) => band(x, rate, a, b)), t = e.reduce((a, v) => a + v, 0); return e.map((v) => `${Math.round((100 * v) / t)}%`.padStart(5)).join(' '); };
const die = (x: Float32Array, rate: number): number => { const n = Math.floor(rate / 200); let top = 0, i0 = 0; const e: number[] = []; for (let i = 0; i + n < x.length; i += n) { const v = rms(x.subarray(i, i + n)); e.push(v); if (v > top) { top = v; i0 = e.length - 1; } } let last = i0; for (let i = i0; i < e.length; i++) if (e[i] > top / 10) last = i; return (last - i0) * 5; };
const wav = (name: string, d: Float32Array[], rate: number): void => { const n = d[0].length, c = d.length, h = Buffer.alloc(44 + n * c * 2); h.write('RIFF', 0); h.writeUInt32LE(36 + n * c * 2, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(c, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * c * 2, 28); h.writeUInt16LE(c * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n * c * 2, 40); for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) h.writeInt16LE(Math.round(Math.max(-1, Math.min(1, d[k][i])) * 32767), 44 + (i * c + k) * 2); writeFileSync(`${dir}/${name}.wav`, h); };
console.log('sound      peak    rms   <200  -800   -3k   >3k   dies in ms');
for (const n of Object.keys(TAKES) as Sound[]) for (let i = 0; i < TAKES[n]; i++) { const x = make(n, i); if (dir) wav(`${n}-${i}`, [x], RATE); if (!i) console.log(n.padEnd(9), db(peak(x)).padStart(5), db(rms(x)).padStart(6), bands(x, RATE), String(die(x, RATE)).padStart(6)); }
for (const n of Object.keys(HOUSE_TAKES) as House[]) for (let i = 0; i < HOUSE_TAKES[n]; i++) { const [a, b] = makeHouse(n, i); if (dir) wav(`${n}-${i}`, [a, b], HOUSE_RATE); if (!i) console.log(n.padEnd(9), db(peak(a)).padStart(5), db(rms(a)).padStart(6), bands(a, HOUSE_RATE), String(die(a, HOUSE_RATE)).padStart(6)); }
