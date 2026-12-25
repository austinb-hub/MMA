import { describe, expect, it } from 'vitest';
import { Move, Pos, Sub } from '../../src/shared/ids';
import { ROSTER } from '../../src/data/roster';
import { EDGES, HEADS, POSITIONS, frameDelta } from '../../src/sim/grapple/graph';
import { SUB_ENTRIES } from '../../src/sim/grapple/subTable';
import { POSES, SUBS_AT, clipFor } from '../../src/render/anim/grapple/poses';
import type { BodyPose } from '../../src/render/anim/grapple/poseSpec';
import { PairPlayer, floorPush, type Frame, type PairKeyGoals } from '../../src/render/anim/pair';
import { BodySolver } from '../../src/render/anim/solver';
import { closest, segSeg } from '../../src/render/anim/collide';
import { nodeRig } from '../../src/render/body/loadNode';

const O: Frame = { x: 0, z: 0, yaw: 0 }, hit = closest();
const positions = Object.values(Pos).filter((p): p is Pos => typeof p === 'number' && p > 0 && p < Pos.COUNT);
/** The most mismatched pairs in each class, both ways round. */
const PAIRS: [number, number][] = [[1, 3], [3, 1], [7, 5], [5, 7]];
const couple = (a: number, b: number): { S: [BodySolver, BodySolver]; pp: PairPlayer } => { const S: [BodySolver, BodySolver] = [new BodySolver(nodeRig(a)), new BodySolver(nodeRig(b))]; return { S, pp: new PairPlayer(S) }; };
function overlap(S: [BodySolver, BodySolver]): { torso: number; limb: number; floor: number } {
  let torso = 0, limb = 0; const T = (s: BodySolver) => s.caps.torso.filter((q) => q.name !== 'neck');
  for (const p of T(S[0])) for (const q of T(S[1])) torso = Math.max(torso, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
  for (const [a, b] of [[S[0], S[1]], [S[1], S[0]]]) for (const p of [...a.caps.legs, ...a.caps.arms]) for (const q of T(b)) limb = Math.max(limb, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
  return { torso, limb, floor: Math.max(floorPush(S[0].caps), floorPush(S[1].caps)) };
}
const still = (pp: PairPlayer, k: PairKeyGoals, top = 0): void => { pp.mix(k, O, k, O, 0); pp.finish(top); };

const over = (bad: string[], v: number, max: number, what: string): void => { if (!(v < max)) bad.push(`${what} ${(v * 100).toFixed(1)} > ${max * 100} cm`); };

describe('grapple pose library', () => {
  it('has a picture for every position, a clip for every changing move, three stages for every submission', () => {
    for (const p of positions) expect(POSES[p], Pos[p]).toBeDefined();
    for (const e of EDGES) if (e.to !== Pos.None && e.move !== Move.PushToFence) expect(clipFor(e.from, e.move, e.by === 1 ? 1 : 0), `${Pos[e.from]} ${Move[e.move]}`).toBeDefined();
    for (const u of SUB_ENTRIES) { const who = u.role === 0 ? 'top' : 'bottom', d = SUBS_AT[`${u.sub}:${u.pos}:${who}`]; expect(d, `${Sub[u.sub]} ${Pos[u.pos]} ${who}`).toBeDefined(); expect(d.by).toBe(who); }
    const check = (b: BodyPose): void => { for (const v of [b.pelvis.at, b.pelvis.fwd, b.pelvis.up, b.chest.fwd, b.chest.up, b.head.look]) for (const x of v) expect(Number.isFinite(x)).toBe(true); };
    for (const p of positions) { check(POSES[p]!.top); check(POSES[p]!.bottom); }
  });
  it('settled positions hold on mismatched bodies: no deep overlap, nobody under the canvas', () => {
    const bad: string[] = [];
    for (const [a, b] of PAIRS) { const { S, pp } = couple(a, b); for (const p of positions) { still(pp, pp.key(`p${p}`, POSES[p]!, 0, false)); const m = overlap(S), n = `${Pos[p]} ${a}v${b}`; over(bad, m.torso, 0.055 /* 5.2 on the bodies of December 25th */, `${n} torso`); over(bad, m.limb, 0.17, `${n} limb`); over(bad, m.floor, 0.02, `${n} floor`); } }
    expect(bad).toEqual([]);
  }, 60000);
  it('submissions hold on mismatched bodies', () => {
    const bad: string[] = [];
    for (const [a, b] of PAIRS) { const { S, pp } = couple(a, b); for (const u of SUB_ENTRIES) { const d = SUBS_AT[`${u.sub}:${u.pos}:${u.role === 0 ? 'top' : 'bottom'}`]; for (const st of ['setup', 'locked', 'finishing'] as const) { still(pp, pp.key(`${u.sub}${u.pos}${u.role}${st}`, d[st], 0, false)); const m = overlap(S), n = `${Sub[u.sub]} ${Pos[u.pos]} ${st} ${a}v${b}`; over(bad, m.torso, 0.15, `${n} torso`); over(bad, m.floor, 0.05, `${n} floor`); } } }
    expect(bad).toEqual([]);
  }, 60000);
  it('the simulation has bodies and heads where the picture has them', () => {
    const { S, pp } = couple(2, 0);
    for (const p of positions) {
      still(pp, pp.key(`p${p}`, POSES[p]!, 0, false));
      for (const r of [0, 1]) {
        const k = ROSTER[[2, 0][r]].physique.heightM / 1.8, d = r ? POSITIONS[p].bottom : POSITIONS[p].top, q = S[r].pose.P[0], o = new Float64Array(3) as never as number[], h = HEADS[p * 2 + r];
        expect(Math.hypot(q[0] / k - d.x, q[2] / k - d.z), `${Pos[p]} ${r} root`).toBeLessThan(0.24);
        S[r].pose.anchor(o as never, 'head'); expect(Math.hypot(o[0] / k - h.x, o[1] / k - h.y, o[2] / k - h.z), `${Pos[p]} ${r} head`).toBeLessThan(p === Pos.SeatedFence ? 0.38 /* from a cold start only; in a fight he sits upright */ : 0.27);
      }
    }
  });
  it('transitions never teleport a body: hips move under 58 cm between twelfths of a move, and stay off each other', () => {
    const bad: string[] = [];
    const { S, pp } = couple(2, 0);
    for (const e of EDGES) {
      if (e.to === Pos.None || e.from === e.to && !e.label.length) continue;
      const mr = e.by === 1 ? 1 : 0, d = frameDelta(e, mr, 0, 0), end: Frame = { x: d.x, z: d.z, yaw: d.yaw }, topAfter = e.moverTop ? mr : 1 - mr;
      const ks = [{ t: 0, k: pp.key(`p${e.from}`, POSES[e.from]!, 0, false), f: O }];
      clipFor(e.from, e.move, mr)?.keys.forEach((c, i) => ks.push({ t: c.t, k: pp.key(`m${e.i}.${i}`, c.pose, 0, false), f: O }));
      ks.push({ t: 1, k: pp.key(`p${e.to}`, POSES[e.to]!, topAfter, false), f: end });
      let last: number[] | null = null;
      for (let i = 0; i <= 12; i++) {
        const p = i / 12; let j = 0; while (j < ks.length - 2 && p > ks[j + 1].t) j++; const a = ks[j], b = ks[j + 1], u = Math.max(0, Math.min(1, (p - a.t) / (b.t - a.t)));
        pp.mix(a.k, a.f, b.k, b.f, u * u * (3 - 2 * u)); pp.finish(p < 0.5 ? 0 : topAfter);
        const q = S.flatMap((s) => [...s.pose.P[0]]), n = `${Pos[e.from]}>${Move[e.move]}>${Pos[e.to]} at ${p.toFixed(2)}`;
        if (last) for (const o of [0, 3]) over(bad, Math.hypot(q[o] - last[o], q[o + 1] - last[o + 1], q[o + 2] - last[o + 2]), 0.58, `${n} hips`);
        const m = overlap(S); over(bad, m.torso, 0.19, `${n} torso`); over(bad, m.floor, 0.09, `${n} floor`); last = q;
      }
    }
    expect(bad).toEqual([]);
  }, 60000);
});
