/**
 * Every flick a person can see (a joint more than 20 degrees out of line for one picture, or a hand, foot, knee, elbow or head 7 cm) and the layer it came in with:
 * the last one after which it was there and before which it was not. The limb that is landing a blow is left out for the ticks in which it is stopped: that is meant to be hard.
 *   npx tsx tools/probe/blame.ts [--pairs 0-1,2-3] [--ticks 3000] [--seed 3] [--worst 20] [--by mash|cpu] [--where standing|held|down]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Limb, MatchPhase, Mode, Move, Pos, StrikeId } from '../../src/shared/ids';
import { STRIKES } from '../../src/sim/combat/strikes';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips } from '../../src/render/body/loadNode';
import { type Quat, type Vec, q4, qconj, qcopy, qlog, qmul, qrel, v3, vcopy, vsub } from '../../src/render/core/q';
import { masher } from './masher';
import { callOf, pairOf, rigOf } from './people';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, PAIRS = opt('pairs', '0-1,2-3,4-5,6-7').split(',').map(pairOf), T = +opt('ticks', '3000'), SEED = +opt('seed', '3'), W = +opt('worst', '24'), ONLY = opt('where', ''), D = 180 / Math.PI;
const JOINTS = ['hips', 'spine2', 'upper', 'neck', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'], SPOTS = ['farmL', 'farmR', 'handL', 'handR', 'shinL', 'shinR', 'footL', 'footR', 'head', 'hips'];
interface Snap { n: string; q: Quat[]; p: Vec[] } interface Man { log: Snap[]; w: Vec[]; w1: Vec[]; p: Vec[][]; q: Quat[]; n: number }
const total = new Map<string, { n: number; sum: number; v: number; at: string }>(), kinds = new Map<string, { n: number; sum: number; v: number; at: string }>(); let men = 0;
const note = (m: typeof total, k: string, v: number, at: string): void => { const e = m.get(k) ?? { n: 0, sum: 0, v: 0, at: '' }; e.n++; e.sum += v; if (v > e.v) { e.v = v; e.at = at; } m.set(k, e); };
for (const F of PAIRS) {
  const seed = SEED * 10 + F[0], s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), who = opt('by', 'mash') === 'cpu' ? [0, 1].map((i) => { const c = createCpu(i as 0 | 1, 2, seed + i); return () => c.think(s); }) : [masher(seed + 1), masher(seed + 77)], an = new MatchAnim([rigOf(F[0]), rigOf(F[1])], F, nodeClips());
  const M: Man[] = [0, 1].map(() => ({ log: [], w: JOINTS.map(() => v3()), w1: JOINTS.map(() => v3()), p: SPOTS.map(() => [v3(), v3(), v3()]), q: JOINTS.map(() => q4()), n: 0 }));
  const mark = (i: number, n: string): void => { const S = an.f[i].solver.pose, id = S.rig.id; M[i].log.push({ n, q: JOINTS.map((b) => { const k = id[b], pa = S.rig.parent[k], q = q4(); if (pa < 0) qcopy(q, S.W[k]); else qrel(q, S.W[pa], S.W[k]); return q; }), p: SPOTS.map((b) => { const v = v3(); vcopy(v, S.P[id[b]]); return v; }) }); };
  const wrap = (o: object, k: string, after: () => void, before?: () => void): void => { const w = o as Record<string, (...x: unknown[]) => unknown>, was = w[k].bind(o); w[k] = (...x: unknown[]) => { before?.(); const r = was(...x); after(); return r; }; };
  for (const i of [0, 1]) { const f = an.f[i]; wrap(f, 'finish', () => mark(i, 'seam'), () => mark(i, 'pose')); wrap(f.live, 'dress', () => mark(i, 'mass')); wrap(f, 'human', () => mark(i, 'joints')); wrap(f, 'flow', () => mark(i, 'muscle')); }
  const inner = an as unknown as { flesh: object; pair: { pp: object } }, both = (n: string) => () => { mark(0, n); mark(1, n); }; wrap(inner.flesh, 'part', both('flesh')); wrap(inner.pair.pp, 'finish', both('pair'));
  for (let t = 0; t < T && s.phase !== MatchPhase.Over; t++) {
    const p = cloneState(s); stepMatch(s, [who[0](), who[1]()]); for (const m of M) m.log.length = 0; an.update(p, s, 1, 1 / 60); const w = s.grapple.pos ? 'held' : s.fighters.some((f) => f.mode !== Mode.Standing && f.mode !== Mode.Walkout) ? 'down' : 'standing';
    for (const i of [0, 1]) {
      mark(i, 'drawn'); const m = M[i], L = m.log, last = L[L.length - 1], A = s.fighters[i].action, g = s.grapple, what = A.kind === ActionKind.Strike ? StrikeId[A.strike] : A.kind ? ActionKind[A.kind] : 'None', at = `${callOf(F[0])}-${callOf(F[1])}:${SEED}:${s.tick} man ${i} ${what}@${A.t}/${A.startup} ${s.fighters[i].react.t < 20 ? `hit@${s.fighters[i].react.t} ` : ''}${g.pos ? `${Pos[g.pos]} ${g.move ? Move[g.move] : ''}` : ''}`; men++;
      const d = A.kind === ActionKind.Strike && Math.abs(A.t - A.startup - 1) < 3 ? STRIKES[A.strike] : null, lead = s.fighters[i].stance === 0 ? 'L' : 'R', other = lead === 'L' ? 'R' : 'L', hits = d ? new RegExp(`(${d.limb >= Limb.LeadLeg ? 'thigh|shin|foot' : 'uarm|farm|hand'})${d.limb === Limb.LeadHand || d.limb === Limb.LeadLeg ? lead : other}`) : null;
      const blame = (v: number[], most: number, bone: string): void => { const x = v[v.length - 1]; if (hits && hits.test(bone)) return; if (x <= most || ONLY && w !== ONLY) return; let k = v.length - 1; while (k > 0 && v[k - 1] > most * 0.8) k--; note(total, `${w} ${L[k].n}`, x, `${bone} ${at}`); note(kinds, `${w} ${L[k].n} ${bone.replace(/[LR]$/, '')} ${g.pos && g.move ? Move[g.move] : what}`, x, `${bone} ${at}`); };
      if (m.n > 2) { JOINTS.forEach((b, j) => { const R = q4(), u = v3(); blame(L.map((l) => { qconj(R, m.q[j]); qmul(R, R, l.q[j]); if (R[3] < 0) for (let k = 0; k < 4; k++) R[k] *= -1; qlog(u, R); let back = 0; for (let k = 0; k < 3; k++) back -= (u[k] - m.w[j][k]) * (m.w[j][k] - m.w1[j][k]); return back > 0 ? Math.sqrt(back) * D : 0; }), 20, b); });
        SPOTS.forEach((b, j) => { const H = m.p[j]; blame(L.map((l) => { let back = 0; for (let k = 0; k < 3; k++) back -= (l.p[j][k] - 2 * H[0][k] + H[1][k]) * (H[0][k] - 2 * H[1][k] + H[2][k]); return back > 0 ? Math.sqrt(back) * 100 : 0; }), 7, `@${b}`); }); }
      JOINTS.forEach((_, j) => { const R = q4(), u = v3(); if (m.n) { qconj(R, m.q[j]); qmul(R, R, last.q[j]); if (R[3] < 0) for (let k = 0; k < 4; k++) R[k] *= -1; qlog(u, R); } vcopy(m.w1[j], m.w[j]); vcopy(m.w[j], u); qcopy(m.q[j], last.q[j]); }); SPOTS.forEach((_, j) => { const H = m.p[j], x = H.pop()!; vcopy(x, last.p[j]); H.unshift(x); }); m.n++; void vsub;
    }
  }
}
console.log(`men ${men}`); for (const [n, m, k] of [['by layer', total, 40], ['by layer and what he does', kinds, W]] as const) { console.log(`\n${n}  (places start with @, cm; joints, degrees)`); for (const [q, e] of [...m].sort((x, y) => y[1].sum - x[1].sum).slice(0, k)) console.log(`  ${String(e.n).padStart(5)}  ${q.padEnd(44)} worst ${e.v.toFixed(0).padStart(4)}  ${e.at}`); }
