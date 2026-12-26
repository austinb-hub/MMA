/** Tunes `anim/road.ts` on recorded fights: jumps left, and what it costs in blows that land and feet that stand. */
import { readFileSync } from 'node:fs';
import { nodeRig } from '../../src/render/body/loadNode'; import { Pose } from '../../src/render/anim/solver'; import { AHEAD, COST, Road } from '../../src/render/anim/road';
const files: [string, number[]][] = [['cpu_01', [0, 1]], ['mash_23', [2, 3]], ['mash_45', [4, 5]]], PL = ['hips', 'upper', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'shinL', 'shinR', 'toeL', 'toeR'];
const pct = (v: number[], q: number): number => { const s = Float64Array.from(v).sort(); return s[Math.floor(q * (s.length - 1))] ?? 0; };
const jumps = (tr: Float64Array[], i: number): number => 0;
const data = files.map(([n, F]) => ({ F, raw: new Float32Array(readFileSync(`/tmp/rec_${n}.bin`).buffer.slice(0)), n }));
export function run(label: string, on: boolean): void {
  let bodies = 0; const J: number[] = [], miss: number[] = [], slide: number[] = [], off: number[] = [], turn: number[] = [];
  for (const { F, raw } of data) { const N = raw.length / 275 / 2; for (let i = 0; i < 2; i++) { const rig = nodeRig(F[i]), P = new Pose(rig), road = new Road(rig), id = rig.id, h: number[][] = [], past: { p: number[]; l: number[]; s: number[]; since: number }[] = []; let lx = 0, lz = 0;
    for (let t = 0; t < N; t++) { const o = (t * 2 + i) * 275; P.w.set(raw.subarray(o, o + 260)); P.P[0].set(raw.subarray(o + 260, o + 263)); for (let b = 1; b < rig.n; b++) P.fk(b); const q = o + 263, cut = Math.hypot(P.P[0][0] - lx, P.P[0][2] - lz) > 0.5; lx = P.P[0][0]; lz = P.P[0][2]; if (cut) { road.clear(); h.length = 0; }
      const all = (X: Pose): number[] => PL.flatMap((n) => Array.from(X.P[id[n]], (v) => v * 100)); past.push({ p: all(P), l: [...raw.subarray(q, q + 4)], s: [raw[q + 4], raw[q + 5]], since: raw[q + 6] }); if (past.length > AHEAD + 1) past.shift();
      const O = on ? road.step(P, raw.subarray(q, q + 4), [raw[q + 4] > 0, raw[q + 5] > 0]) : P, now = all(O), w = on ? past[0] : past[past.length - 1]; h.push(now); if (h.length > 4) h.shift(); bodies++;
      const d = (k: number): number => Math.hypot(now[k * 3] - w.p[k * 3], now[k * 3 + 1] - w.p[k * 3 + 1], now[k * 3 + 2] - w.p[k * 3 + 2]); for (let k = 0; k < 13; k += 3) off.push(d(k)); if (w.since === 0) { const l = [0, 1, 2, 3].reduce((a, b) => (w.l[b] > w.l[a] ? b : a)); if (w.l[l] > 0.5) miss.push(d(l < 2 ? 7 + l : 9 + l)); } if (h.length > 1) for (const s of [0, 1]) if (w.s[s]) slide.push(Math.hypot(h[h.length - 1][33 + s * 3] - h[h.length - 2][33 + s * 3], h[h.length - 1][35 + s * 3] - h[h.length - 2][35 + s * 3]));
      if (h.length === 4) { let top = 0; for (let k = 0; k < 13; k++) { let b = 0; for (let c = k * 3; c < k * 3 + 3; c++) { const v0 = h[1][c] - h[0][c], v1 = h[2][c] - h[1][c], v2 = h[3][c] - h[2][c]; b -= (v2 - v1) * (v1 - v0); } if (b > 0) top = Math.max(top, Math.sqrt(b)); } J.push(top); }
    } } }
  const per = (c: number): string => ((J.filter((x) => x > c).length / bodies) * 60).toFixed(3).padStart(7);
  console.log(`${label.padEnd(26)} jumps/s >2 ${per(2)} >3 ${per(3)} >6 ${per(6)} >12 ${per(12)} | blow off cm p50 ${pct(miss, 0.5).toFixed(1)} p90 ${pct(miss, 0.9).toFixed(1)} max ${pct(miss, 1).toFixed(1)} (${miss.length}) | standing foot cm/tick p99 ${pct(slide, 0.99).toFixed(2)} | off p50 ${pct(off, 0.5).toFixed(2)} p99 ${pct(off, 0.99).toFixed(1)}`);
}
for (const spec of (process.argv[2] ?? '0.6,1.2,30,12').split('/')) { const [acc, jerk, land, stand] = spec.split(',').map(Number); Object.assign(COST, { acc, jerk, land, stand }); run(`${AHEAD}: ${spec}`, true); }
