/**
 * Key press to visible motion, in ticks, through stepMatch and the animation (no browser).
 *   npx tsx tools/probe/latency.ts [--fighters 0,1]
 * For each command: ticks until the commanded body part has moved 3 cm from where it would otherwise be, and until 10 cm.
 */
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import { Btn, type InputFrame } from '../../src/shared/input';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, F = opt('fighters', '0,1').split(',').map(Number) as [number, number];
const N: InputFrame = { b: 0, mx: 0, mz: 0 };
const CASES: [string, InputFrame, string[]][] = [
  ['jab', { b: Btn.LeadPunch, mx: 0, mz: 0 }, ['handL', 'handR']], ['cross', { b: Btn.RearPunch, mx: 0, mz: 0 }, ['handL', 'handR']], ['lead hook', { b: Btn.LeadPunch | Btn.Mod, mx: 0, mz: 0 }, ['handL', 'handR']],
  ['rear low kick', { b: Btn.RearKick, mx: 0, mz: 0 }, ['footL', 'footR']], ['rear head kick', { b: Btn.RearKick | Btn.Power, mx: 0, mz: 0 }, ['footL', 'footR']], ['teep', { b: Btn.LeadKick | Btn.Mod, mx: 0, mz: 0 }, ['footL', 'footR']],
  ['guard', { b: Btn.Guard, mx: 0, mz: 0 }, ['handL', 'handR']], ['slip', { b: Btn.Head, mx: 0, mz: 127 }, ['head']], ['duck', { b: Btn.Head, mx: 127, mz: 0 }, ['head']],
  ['step forward', { b: 0, mx: 127, mz: 0 }, ['hips']], ['step back', { b: 0, mx: -127, mz: 0 }, ['hips']], ['step right', { b: 0, mx: 0, mz: 127 }, ['hips']], ['dash forward', { b: Btn.Burst, mx: 127, mz: 0 }, ['hips']],
  ['shoot', { b: Btn.Grapple | Btn.Body, mx: 0, mz: 0 }, ['hips', 'head']], ['tie up', { b: Btn.Grapple, mx: 0, mz: 0 }, ['handL', 'handR']], ['switch stance', { b: Btn.SwitchStance, mx: 0, mz: 0 }, ['footL', 'footR']],
];
const run = (inp: InputFrame | null, dist: number): number[][][] => {
  const s = createMatch({ seed: 3, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }); s.fighters[0].z = -dist / 2; s.fighters[1].z = dist / 2;
  const an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), out: number[][][] = [];
  for (let t = 0; t < 150; t++) { const p = cloneState(s); stepMatch(s, [inp && t >= 90 && (t < 92 || inp.mx || inp.mz || inp.b & (Btn.Guard | Btn.Head)) ? (t < 92 || !(inp.b & Btn.Burst) ? inp : { ...inp, b: 0 }) : N, N]); an.update(p, s, 1, 1 / 60); if (t >= 89) { const P = an.pose(0), id = P.rig.id; out.push(['handL', 'handR', 'footL', 'footR', 'head', 'hips'].map((n) => [...P.P[id[n]]])); } }
  return out;
};
const K = ['handL', 'handR', 'footL', 'footR', 'head', 'hips'];
console.log(`${ROSTER[F[0]].last}: ticks from the press until the part has moved (1 tick = 16.7 ms; +1 frame of display on top)`);
for (const d of [1.5]) { const base = run(null, d); for (const [name, inp, parts] of CASES) { const r = run(inp, d); let t3 = -1, t10 = -1, t1 = -1; for (let t = 1; t < r.length; t++) { let m = 0; for (const p of parts) { const k = K.indexOf(p); m = Math.max(m, Math.hypot(r[t][k][0] - base[t][k][0], r[t][k][1] - base[t][k][1], r[t][k][2] - base[t][k][2])); } if (t1 < 0 && m > 0.01) t1 = t; if (t3 < 0 && m > 0.03) t3 = t; if (t10 < 0 && m > 0.1) t10 = t; } console.log(`  ${name.padEnd(16)} 1 cm: ${String(t1).padStart(3)}   3 cm: ${String(t3).padStart(3)}   10 cm: ${String(t10).padStart(3)}`); } }
