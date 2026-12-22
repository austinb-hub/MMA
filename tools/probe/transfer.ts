/**
 * Weight transfer against the motion capture. From launch to contact: how far the hips travel toward the target (cm on this body),
 * how far they drop, and how far hips and shoulders turn (degrees), captured and drawn.
 *   npx tsx tools/probe/transfer.ts [--fighters 0,4]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKES } from '../../src/sim/combat/strikes';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { ActionKind, StrikeId } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { SPECS } from '../../src/render/anim/strikeSpecs';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { type Quat, q4, v3 } from '../../src/render/core/q';
const a = process.argv.slice(2), i = a.indexOf('--fighters'), who = (i < 0 ? '0,1,4,6' : a[i + 1]).split(',').map(Number), lib = nodeClips(), none = { b: 0, mx: 0, mz: 0 }, D = 57.3;
const yaw = (q: Quat): number => Math.atan2(2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])) * D, turn = (x: number, y: number): number => { const d = y - x; return d - 360 * Math.round(d / 360); }, row = (v: number[]): string => v.map((x) => x.toFixed(0).padStart(6)).join('');
console.log(`${''.padEnd(16)}     captured: fwd  drop  hips  chest         drawn: fwd  drop  hips  chest`); const err = [0, 0, 0, 0]; let n = 0;
for (const name of ['Jab', 'Cross', 'LeadHook', 'RearHook', 'LeadUppercut', 'RearUppercut', 'Overhand', 'BodyCross', 'LeadBodyHook', 'RearTeep', 'RearLowKick', 'RearBodyKick', 'RearHeadKick', 'LeadBodyKick']) {
  const id = StrikeId[name as keyof typeof StrikeId], sp = SPECS[id]!, clip = lib.clips[sp.clip], P0 = v3(), P1 = v3(), Q = q4(), cap = [0, 0, 0, 0], got = [0, 0, 0, 0]; clip.vec(P0, 'pelvis', -1); clip.vec(P1, 'pelvis', 0); const y = (k: 'pq' | 'cq', t: number): number => yaw(clip.quat(Q, k, t)); cap[2] = turn(y('pq', -1), y('pq', 0)); cap[3] = turn(y('cq', -1), y('cq', 0));
  for (const w of who) {
    const foe = fightersIn(ROSTER[w].weightClass).find((x) => x !== w)!, F: [number, number] = [w, foe], d = STRIKES[id], e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id || x.far === id)!, s = createMatch({ seed: 5, weightClass: ROSTER[w].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([nodeRig(w), nodeRig(foe)], F, lib), sgn = s.fighters[0].stance === 0 ? 1 : -1, L = an.f[0].rig.legLen * 100; s.fighters[0].z = -d.bestRange / 2; s.fighters[1].z = d.bestRange / 2; let st: number[] | null = null;
    for (let t = -20; t < 60; t++) { const p = cloneState(s); if (t === 0) { const P = an.f[0].pose; st = [P.P[0][2], P.P[0][1], yaw(P.W[0]), yaw(P.W[P.rig.id.chest])]; } stepMatch(s, [t >= 0 && t < 2 ? { b: e.button | e.mods, mx: 0, mz: 0 } : none, none]); an.update(p, s, 1, 1 / 60); const c = s.fighters[0].action; if (st && c.kind === ActionKind.Strike && c.t === c.startup) { const P = an.f[0].pose; got[0] += (P.P[0][2] - st[0]) * 100; got[1] += (st[1] - P.P[0][1]) * 100; got[2] += turn(st[2], yaw(P.W[0])) * sgn; got[3] += turn(st[3], yaw(P.W[P.rig.id.chest])) * sgn; cap[0] += (P1[2] - P0[2]) * L; cap[1] += (P0[1] - P1[1]) * L; break; } }
  }
  for (const k of [0, 1]) cap[k] /= who.length; for (let k = 0; k < 4; k++) { got[k] /= who.length; err[k] += Math.abs(got[k] - cap[k]); } n++; console.log(`${name.padEnd(16)}             ${row(cap)}              ${row(got)}`);
}
console.log(`mean difference                                              ${row(err.map((x) => x / n))}`);
