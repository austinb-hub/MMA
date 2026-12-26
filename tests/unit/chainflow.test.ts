import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { Btn } from '../../src/shared/input';
import { ActionKind, MatchPhase, StrikeId } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { knockDown } from '../../src/sim/combat';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { Inertia } from '../../src/render/anim/inertia';
import { Pose } from '../../src/render/anim/solver';
import { qaxis } from '../../src/render/core/q';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

const clips = nodeClips(), turnOf = (w: ArrayLike<number>): number => Math.atan2(2 * (w[0] * w[2] + w[3] * w[1]), 1 - 2 * (w[0] * w[0] + w[1] * w[1])) * 57.3;
/** Turn of the ribcage, tick by tick, and the ticks at which something landed in the picture. */
function typed(keys: number[], pair: [number, number] = [0, 1]): { chest: number[]; lands: number[]; ids: number[] } {
  const s = createMatch({ seed: 7, weightClass: ROSTER[pair[0]].weightClass, fighters: pair, rounds: 3, roundSeconds: 300, striking: true }), rig = [nodeRig(pair[0]), nodeRig(pair[1])] as [ReturnType<typeof nodeRig>, ReturnType<typeof nodeRig>], an = new MatchAnim(rig, pair, clips), chest: number[] = [], lands: number[] = [], ids: number[] = []; s.phase = MatchPhase.Fighting; s.fighters[0].z = -0.55; s.fighters[1].z = 0.55;
  for (let t = -40; t < 110; t++) { const p = cloneState(s), k = Math.floor(t / 10), v = s.fighters[1]; v.body.stun = v.body.stunTicks = v.body.head = 0; stepMatch(s, [{ b: t >= 0 && k < keys.length && t % 10 < 3 ? keys[k] : 0, mx: 0, mz: 0 }, { b: 0, mx: 0, mz: 0 }]); const a = s.fighters[0].action; if (a.kind === ActionKind.Strike && a.t === a.startup) { lands.push(chest.length + 2); ids.push(a.strike); } an.update(p, s, 1, 1 / 60); const y = turnOf(an.pose(0).W[rig[0].id.upper]), l = chest[chest.length - 1] ?? y; chest.push(y - 360 * Math.round((y - l) / 360)); }
  return { chest, lands, ids };
}
describe('one strike runs into the next (chainflow.ts)', () => {
  it('a one-two-hook is one swing after another: from blow to blow the chest turns the one way, and does not go home in between', () => {
    const { chest, lands, ids } = typed([Btn.LeadPunch, Btn.RearPunch, Btn.LeadPunch]); expect(ids).toEqual([StrikeId.Jab, StrikeId.Cross, StrikeId.LeadHook]);
    for (let i = 0; i + 1 < lands.length; i++) { const seg = chest.slice(lands[i], lands[i + 1] + 1), way = Math.sign(seg[seg.length - 1] - seg[0]), far = Math.min(...seg.map((x) => way * x)), from = seg.findIndex((x) => way * x === far); // it goes on for a moment, and from there
      let back = 0; for (let k = from + 1; k < seg.length; k++) back = Math.max(back, way * (seg[k - 1] - seg[k])); expect(back, `seam ${i} turns back`).toBeLessThan(0.6); expect(Math.abs(seg[seg.length - 1] - seg[0]), `seam ${i}`).toBeGreaterThan(35); }
  }, 60000);
});
describe('a seam upon a seam', () => {
  it('two jumps of the plan in two ticks are hidden like one: the trunk is not thrown', () => {
    const rig = nodeRig(0), I = new Inertia(rig), P = new Pose(rig), put = (lean: number): void => { P.copy(new Pose(rig)); for (let i = 0; i < rig.n; i++) qaxis(P.W[i], 1, 0, 0, i === 0 ? 0 : lean); for (let i = 1; i < rig.n; i++) P.fk(i); };
    let most = 0; for (let t = 0; t < 60; t++) { put(t < 20 ? 0.5 : t === 20 ? 0 : 0.05); I.apply(P, 1 / 60, t === 20 || t === 21, 0.05); const w = P.W[rig.id.upper], a = 2 * Math.atan2(w[0], w[3]); if (t >= 20) most = Math.max(most, -a, a - 0.5); } expect(most).toBeLessThan(0.06);
  });
});
describe('blows from the canvas', () => {
  it('a man who has been knocked down is seen to kick up', () => {
    const F: [number, number] = [0, 1], s = createMatch({ seed: 7, weightClass: ROSTER[0].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([nodeRig(0), nodeRig(1)], F, clips); s.phase = MatchPhase.Fighting; s.fighters[0].z = -0.45; s.fighters[1].z = 0.45; knockDown(s, 0, 1, 600, () => {}); let least = 9, most = 0;
    for (let t = 0; t < 220; t++) { const p = cloneState(s); s.fighters[1].downT = 600; stepMatch(s, [{ b: 0, mx: 0, mz: 0 }, { b: t > 150 && t < 154 ? Btn.RearKick : 0, mx: 0, mz: 0 }]); an.update(p, s, 1, 1 / 60); if (t < 140) continue; const P = an.pose(1), id = P.rig.id, y = Math.max(P.P[id.footL][1], P.P[id.footR][1]); least = Math.min(least, y); most = Math.max(most, y); }
    expect(most - least).toBeGreaterThan(0.15);
  }, 60000);
});
