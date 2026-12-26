/** Every step is a step: whoever walks, dashes or punches on his way has a foot under him, his body over his feet, and no foot that jumps or slides. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { Btn } from '../../src/shared/input';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { RefAnim } from '../../src/render/anim/referee';
import { Rig } from '../../src/render/body/rig';
import { AHEAD } from '../../src/shared/lag';
import { loadRaw, nodeReferee, nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';

const none = { b: 0, mx: 0, mz: 0 }, clips = nodeClips(), at = (x: number[], p: number): number => [...x].sort((a, b) => a - b)[Math.floor(p * (x.length - 1))];
/** Walks blue as `go` says and returns how he does: the longest he is off the canvas with both feet (ticks), the least and the most his feet are apart, share of what it is when he stands, how far the middle of his body is ahead of the middle of his feet, how far a standing foot moves in a tick (m). */
function walk(F: [number, number], go: (t: number) => { mx: number; mz: number; b?: number }, T = 110): { air: number; ahead: number; slip: number; near: number; wide: number } {
  const s = createMatch({ seed: 5, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), ahead: number[] = []; s.fighters[0].x = s.fighters[1].x = 0; s.fighters[0].z = -2.2; s.fighters[1].z = 2.2; let air = 0, up = 0, slip = 0, was: number[][] = [], down = [false, false], still = 1; const apart: number[] = [], late: boolean[][] = [];
  for (let t = -40; t < T; t++) {
    const p = cloneState(s); stepMatch(s, [t < 0 ? none : { b: 0, ...go(t) }, none]); an.update(p, s, 1, 1 / 60); const P = an.pose(0).P, id = an.pose(0).rig.id, f = s.fighters[0], fe = an.f[0].feet.f, sp = Math.hypot(f.vx, f.vz), toe = [P[id.toeL], P[id.toeR]].map((v) => [v[0], v[2]]), dn = (late.push(fe.map((q) => q.down)), late.length > AHEAD ? late[late.length - 1 - AHEAD] : late[0]); /* the picture is that far behind */
    const far = Math.hypot(toe[0][0] - toe[1][0], toe[0][1] - toe[1][1]); if (t === -1) still = far; up = dn[0] || dn[1] ? 0 : up + 1;
    if (t > 0 && sp > 0.4) { air = Math.max(air, up); apart.push(far / still); for (let i = 0; i < 2; i++) if (dn[i] && down[i]) slip = Math.max(slip, Math.hypot(toe[i][0] - was[i][0], toe[i][1] - was[i][1])); const d = [f.vx / sp, f.vz / sp], on = (b: number): number => P[b][0] * d[0] + P[b][2] * d[1]; ahead.push(0.55 * on(id.hips) + 0.45 * on(id.upper) - (on(id.toeL) + on(id.toeR) + on(id.footL) + on(id.footR)) / 4); }
    was = toe; down = dn;
  }
  return { air, ahead: at(ahead, 0.95), slip, near: at(apart, 0.03), wide: at(apart, 0.97) };
}
describe('walking', () => {
  // He pushes off one foot and brings the other after it: for an instant both are off the canvas, but his stance stays a stance. (Until December 25th one foot went past the other: 0.47 to 1.88.)
  for (const F of [[2, 3], [4, 5], [7, 6]] as [number, number][]) it(`${ROSTER[F[0]].last} keeps his stance and has a foot under him, whatever he does on his way`, () => {
    const cases: [string, (t: number) => { mx: number; mz: number; b?: number }, number, number, boolean][] = [['forward', () => ({ mx: 127, mz: 0 }), 8, 0.14, true], ['back', (t) => ({ mx: t < 40 ? 127 : -127, mz: 0 }), 8, 0.2, false], ['round him', () => ({ mx: 0, mz: 127 }), 8, 0.16, true], ['jabs', (t) => ({ mx: 127, mz: 0, b: t % 32 < 3 ? Btn.LeadPunch : 0 }), 10, 0.34, false], ['one-two', (t) => ({ mx: 127, mz: 0, b: t % 60 < 3 ? Btn.LeadPunch : t % 60 > 12 && t % 60 < 16 ? Btn.RearPunch : 0 }), 10, 0.34, false], ['dash', (t) => ({ mx: 127, mz: 0, b: t % 55 < 3 ? Btn.Burst : 0 }), 10, 0.32, false]];
    for (const [name, go, air, ahead, calm] of cases) { const r = walk(F, go); expect(r.air, `${name}: ticks with nothing on the canvas`).toBeLessThan(air); expect(r.ahead, `${name}: ahead of his feet`).toBeLessThan(ahead); expect(r.slip, `${name}: a standing foot moves`).toBeLessThan(0.075) /* 7.4: the first tick after a dash comes down */; if (calm) { expect(r.near, `${name}: his feet come together`).toBeGreaterThan(0.75); expect(r.wide, `${name}: a split`).toBeLessThan(1.75); } }
  }, 60000);
  it('the referee walks as people walk: hands down, one foot on the canvas, no foot that slides, and he stands still in between', () => {
    const raw = loadRaw(), ref = new RefAnim(nodeReferee()), id = ref.rig.id, s = createMatch({ seed: 3, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }), c = [createCpu(0, 2, 3), createCpu(1, 2, 12)], an = new MatchAnim([nodeRig(0), nodeRig(1)], [0, 1], clips), F = (ref as unknown as { feet: { f: { down: boolean }[] } }).feet.f; let air = 0, still = 0, slip = 0, high = 0, was: number[][] = [], down = [false, false]; const T = 2400;
    for (let t = 0; t < T; t++) { const p = cloneState(s); stepMatch(s, [c[0].think(s), c[1].think(s)]); an.update(p, s, 1, 1 / 60); ref.update(p, s, 1, 1 / 60, an.head, null); const P = ref.solver.pose.P, toe = [P[id.toeL], P[id.toeR]].map((v) => [v[0], v[2]]), dn = F.map((f) => f.down); if (!dn[0] && !dn[1]) air++; if (Math.hypot(s.ref.vx, s.ref.vz) < 0.05) still++; if (t) for (let i = 0; i < 2; i++) if (dn[i] && down[i]) slip = Math.max(slip, Math.hypot(toe[i][0] - was[i][0], toe[i][1] - was[i][1])); if (s.ref.signal <= 1 && Math.max(P[id.handL][1], P[id.handR][1]) > 1.25) high++; was = toe; down = dn; }
    expect(air / T).toBeLessThan(0.02); expect(slip).toBeLessThan(0.03); expect(still / T).toBeGreaterThan(0.1); expect(high / T).toBeLessThan(0.05);
  }, 60000);
});
