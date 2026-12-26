/**
 * What makes a body jump? Whole fights, one picture a tick, thirteen places on each man. A jump is a place that goes off its road for one
 * picture and comes back to it (centimetres). For each: which layer it came in with, and what the man was doing.
 *   npx tsx tools/probe/jumps.ts [--by cpu,mash] [--pairs 0-1,2-3] [--ticks 4000] [--from 3] [--worst 12] [--raw 1: what the layers make, with the layer it came from]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, MatchPhase, Mode, Move, Pos, StrikeId } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import type { FighterAnim } from '../../src/render/anim/fighter';
import type { Pose } from '../../src/render/anim/solver';
import { AHEAD } from '../../src/shared/lag';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { masher } from './masher';

const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const BY = opt('by', 'cpu,mash').split(','), PAIRS = opt('pairs', '0-1,2-3,4-5').split(',').map((p) => p.split('-').map(Number) as [number, number]), T = +opt('ticks', '4000'), FROM = +opt('from', '3'), W = +opt('worst', '12'), /** what is drawn in the end, or what it was made of */ DRAWN = opt('raw', '0') === '0', LATE = DRAWN ? AHEAD : 0;
const PLACES = ['hips', 'upper', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'shinL', 'shinR', 'toeL', 'toeR'], NP = PLACES.length, STAGES = ['plan', 'seam', 'mass', 'limit', 'muscle', 'flesh', 'end', 'drawn'], NS = STAGES.length;
interface Tap { now: Float64Array[]; h: Float64Array[][] }
const read = (f: FighterAnim, o: Float64Array): void => readPose(f.solver.pose, o);
const readPose = (P: Pose, o: Float64Array): void => { const id = P.rig.id; for (let i = 0; i < NP; i++) { const p = P.P[id[PLACES[i]]]; for (let k = 0; k < 3; k++) o[i * 3 + k] = p[k] * 100; } };
function tap(f: FighterAnim): Tap {
  const t: Tap = { now: STAGES.map(() => new Float64Array(NP * 3)), h: STAGES.map(() => []) }; const wrap = (o: object, m: string, st: number, before = false): void => { const q = o as Record<string, (...x: unknown[]) => unknown>, was = q[m].bind(o); q[m] = (...x) => { if (before) for (let s = st; s < NS; s++) read(f, t.now[s]); const r = was(...x); if (!before) for (let s = st; s < NS; s++) read(f, t.now[s]); return r; }; };
  wrap(f, 'finish', 0, true); wrap(f, 'finish', 1); wrap(f.live, 'dress', 2); wrap(f, 'flow', 3, true); wrap(f, 'flow', 4); wrap(f, 'drew', 5, true); wrap(f, 'drew', 6); return t;
}
/** By how much it was off its road one picture ago, cm. */
export function jump(h: Float64Array[], i: number): number { const n = h.length; if (n < 4) return 0; let b = 0; for (let k = i * 3; k < i * 3 + 3; k++) { const v0 = h[n - 3][k] - h[n - 4][k], v1 = h[n - 2][k] - h[n - 3][k], v2 = h[n - 1][k] - h[n - 2][k]; b -= (v2 - v1) * (v1 - v0); } return b > 0 ? Math.sqrt(b) : 0; }
const what = (s: MatchState, i: number): string => { const f = s.fighters[i], g = s.grapple, m = f.action.kind; return g.pos ? `${g.pos >= Pos.FullGuard ? 'ground' : 'clinch'} ${g.sub.id ? 'submission' : g.move ? 'moving' : m === ActionKind.Strike ? 'blow' : 'holding'}` : f.mode !== Mode.Standing ? Mode[f.mode] : m === ActionKind.Strike ? (f.action.t < f.action.startup - 1 ? 'blow, on its way' : f.action.t <= f.action.startup + 2 ? 'blow, landing' : 'blow, coming back') : f.react.t < 30 ? 'hit' : m ? ActionKind[m] : 'stance'; };
const full = (s: MatchState, i: number): string => { const f = s.fighters[i], g = s.grapple; return `${f.action.kind === ActionKind.Strike ? StrikeId[f.action.strike] : ActionKind[f.action.kind]}@${f.action.t}/${f.action.startup} mode ${Mode[f.mode]}@${f.modeT}${f.react.t < 40 ? ` hit@${f.react.t}` : ''}${g.pos ? ` ${Pos[g.pos]}${g.move ? `>${Move[g.move]}@${g.mt}/${g.mdur}` : ''}` : ''}`; };
const clips = nodeClips();
for (const by of BY) {
  let body = 0; const all: { v: number; st: number; p: number; ctx: string; where: string }[] = [], time = new Map<string, number>();
  for (const F of PAIRS) {
    const seed = 3 + F[0], s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3), createCpu(1, 2, seed * 5)], man = [masher(seed), masher(seed + 7)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), t = an.f.map(tap); if (by === 'mash') s.phase = MatchPhase.Fighting;
    const tags: string[][] = [[], []], ctxs: string[][] = [[], []]; for (let n = 0; n < T && s.phase !== MatchPhase.Over; n++) {
      const p = cloneState(s); stepMatch(s, by === 'cpu' ? [cpu[0].think(s), cpu[1].think(s)] : [man[0](), man[1]()]); an.update(p, s, 1, 1 / 60);
      for (let i = 0; i < 2; i++) { body++; read(an.f[i], t[i].now[NS - 2]); readPose(an.road[i].out, t[i].now[NS - 1]); for (let q = 0; q < NS; q++) { const h = t[i].h[q]; h.push(Float64Array.from(t[i].now[q])); if (h.length > 4) h.shift(); }
        const ctx = ctxs[i][0] ?? '', tag = tags[i][0] ?? ''; time.set(ctx, (time.get(ctx) ?? 0) + 1); let top = 0, at = 0; for (let k = 0; k < NP; k++) { const v = jump(t[i].h[DRAWN ? NS - 1 : NS - 2], k); if (v > top) { top = v; at = k; } }
        if (top > FROM) { let st = NS - 1; for (let q = 0; q < NS; q++) if (!DRAWN && jump(t[i].h[q], at) > 0.6 * top) { st = q; break; } all.push({ v: top, st, p: at, ctx, where: `${F.join('v')} man ${i} tick ${n - 1 - LATE} ${tag}` }); }
        ctxs[i].push(what(s, i)); tags[i].push(full(s, i)); if (ctxs[i].length > LATE + 1) { ctxs[i].shift(); tags[i].shift(); } }
    }
  }
  const min = body / 2 / 3600; console.log(`\n=== ${by}: ${min.toFixed(1)} minutes. Jumps a second and man: over ${FROM} cm ${(all.length / body * 60).toFixed(2)}, over 6 cm ${(all.filter((x) => x.v > 6).length / body * 60).toFixed(2)}, over 12 cm ${(all.filter((x) => x.v > 12).length / body * 60).toFixed(3)}`);
  const C = [...new Set(all.map((x) => x.ctx))].map((c) => { const L = all.filter((x) => x.ctx === c); return { c, L, r: L.length / (time.get(c) ?? 1) * 60 }; }).sort((x, y) => y.L.length - x.L.length);
  console.log(`${'doing'.padEnd(24)}  share  a second   ${STAGES.map((q) => q.padStart(6)).join(' ')}`); for (const { c, L, r } of C) console.log(`${c.padEnd(24)} ${(100 * L.length / all.length).toFixed(0).padStart(5)}% ${r.toFixed(2).padStart(9)}   ${STAGES.map((_, q) => String(L.filter((x) => x.st === q).length).padStart(6)).join(' ')}`);
  console.log(`places: ${PLACES.map((p, i) => `${p} ${all.filter((x) => x.p === i).length}`).join('  ')}`);
  for (const x of all.sort((p, q) => q.v - p.v).slice(0, W)) console.log(`${x.v.toFixed(1).padStart(6)} cm ${PLACES[x.p].padEnd(6)} ${STAGES[x.st].padEnd(6)} ${x.where}`);
}
