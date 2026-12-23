/**
 * Which layer moved it? For one joint of one man and some ticks round a moment that body.ts has named: how far the joint has turned (degrees, against its
 * parent) and where it is (cm from where it was drawn last tick), after every layer in turn.
 *   npx tsx tools/probe/who.ts 4-5:21:571 --man 0 --bone uarmL [--back 4] [--n 10] [--by mash|cpu] [--limb 0..3]
 *   --limb (0, 1 arms, 2, 3 legs): also where elbow and hand (knee and foot) are from the shoulder (hip), cm: out to the side, up, forward, seen from the chest (hips), as wanted and as drawn
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Move, Pos, StrikeId } from '../../src/shared/ids';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips } from '../../src/render/body/loadNode';
import { q4, qangle, qcopy, qrel, v3, vcopy, dist, qrotInv, vsub } from '../../src/render/core/q';
import { masher } from './masher';
import { pairOf, rigOf } from './people';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, [P, SD, T] = a[0].split(':'), F = pairOf(P), seed = +SD * 10 + F[0], man = +opt('man', '0'), bones = opt('bone', 'uarmL').split(','), at = +T, back = +opt('back', '4'), N = +opt('n', '10');
const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), men = opt('by', 'mash') === 'cpu' ? [0, 1].map((i) => { const c = createCpu(i as 0 | 1, 2, seed + i); return () => c.think(s); }) : [masher(seed + 1), masher(seed + 77)], an = new MatchAnim([rigOf(F[0]), rigOf(F[1])], F, nodeClips()), f = an.f[man], S = f.solver, id = S.rig.id;
const log: { n: string; q: Float64Array[]; p: Float64Array[] }[] = []; let on = false;
const mark = (n: string): void => { if (!on) return; log.push({ n, q: bones.map((b) => { const i = id[b], pa = S.rig.parent[i], q = q4(); if (pa < 0) qcopy(q, S.pose.W[i]); else qrel(q, S.pose.W[pa], S.pose.W[i]); return q as Float64Array; }), p: bones.map((b) => { const v = v3(); vcopy(v, S.pose.P[id[b]]); return v as Float64Array; }) }); };
const wrap = (o: object, k: string, n: string, before = ''): void => { const w = o as Record<string, (...x: unknown[]) => unknown>, was = w[k].bind(o); w[k] = (...x: unknown[]) => { if (before) mark(before); const r = was(...x); mark(n); return r; }; };
const LIMB = +opt('limb', '-1'), local = (): string => { const P = S.pose, arm = LIMB < 2, l = arm ? S.rig.arm[LIMB] : S.rig.leg[LIMB - 2], b = P.W[arm ? id.upper : id.hips], e = LIMB & 1 ? -1 : 1; return [l.mid, l.end].map((j) => { const v = v3(), o = v3(); vsub(v, P.P[j], P.P[l.root]); qrotInv(o, b, v); return [o[0] * e, o[1], o[2]].map((x) => (100 * x).toFixed(0)).join(','); }).join(' > '); }; let wanted = '';
wrap(f, 'finish', 'seam', 'pose'); if (LIMB >= 0) { const w = f as unknown as Record<string, (...x: unknown[]) => unknown>, was = w.finish.bind(f); w.finish = (...x) => { wanted = local(); return was(...x); }; } wrap(f.live, 'dress', 'mass'); wrap(f, 'human', 'joints'); wrap(f, 'flow', 'muscle'); wrap((an as unknown as { flesh: object }).flesh, 'part', 'flesh'); wrap((an as unknown as { pair: { pp: object } }).pair.pp, 'finish', 'pair');
let was: { q: Float64Array[]; p: Float64Array[] } | null = null;
for (let t = 0; s.tick < at - back + N; t++) {
  const p = cloneState(s); stepMatch(s, [men[0](), men[1]()]); on = s.tick >= at - back - 1; log.length = 0; an.update(p, s, 1, 1 / 60); if (!on) continue; mark('drawn'); const now = log[log.length - 1], A = s.fighters[man].action, g = s.grapple;
  if (was && s.tick >= at - back) { console.log(`t${s.tick} ${A.kind === ActionKind.Strike ? StrikeId[A.strike] : ActionKind[A.kind]}@${A.t}/${A.startup}+${A.recovery} react ${s.fighters[man].react.t} ${g.pos ? `${Pos[g.pos]} ${Move[g.move]} ${(g.mt / Math.max(1, g.mdur)).toFixed(2)} top${g.top}` : ''}`); bones.forEach((b, i) => console.log(`   ${b.padEnd(6)} ${log.map((l) => `${l.n} ${((qangle(was!.q[i] as never, l.q[i] as never) * 180) / Math.PI).toFixed(0)}°/${(100 * dist(was!.p[i] as never, l.p[i] as never)).toFixed(0)}`)  .join('  ')}`)); if (LIMB >= 0) console.log(`   wanted ${wanted}   drawn ${local()}`); }
  was = now;
}
