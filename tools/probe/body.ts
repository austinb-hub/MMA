/**
 * Does it look like two people? Fights drawn tick by tick, and for every drawn man:
 *   joints   any joint outside its human range (anatomy.ts), more than half a degree
 *   jumps    a joint that turns out of line for one picture, by which change of action it happened in (from > to)
 *            (a landing blow stops in one tick, and counts: `flicks` and `hop` are the ones a person sees)
 *   through  how deep he is inside the other man, by the pair of parts; `own`: inside himself. The part that is landing a blow may press in.
 *   under    how far under the canvas
 *   air      nothing of him touches the canvas
 *   npx tsx tools/probe/body.ts [--by mash|cpu] [--pairs 0-1,2-3,giant-block] [--ticks 4000] [--seed 3] [--worst 10] [--where standing|held|down]
 * mash: two people who press attack after attack as fast as the buttons let them, move, cover up and grab. cpu: the computer against itself.
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { STRIKES } from '../../src/sim/combat/strikes';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Limb, MatchPhase, Mode, Move, Pos, StrikeId } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { Anatomy, CHANNELS, bounds, nameOf, read } from '../../src/render/anim/anatomy';
import { closest, segSeg } from '../../src/render/anim/collide';
import { masher } from './masher';
import { nodeClips } from '../../src/render/body/loadNode';
import { callOf, pairOf, rigOf } from './people';
import { len, q4, qconj, qlog, qmul, qrel, v3, vsub } from '../../src/render/core/q';

const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const BY = opt('by', 'mash'), PAIRS = opt('pairs', '0-1,2-3,4-5,6-7').split(',').map(pairOf), T = +opt('ticks', '4000'), SEED = +opt('seed', '3'), W = +opt('worst', '10'), ONLY = opt('where', '');
const D = 180 / Math.PI, clips = nodeClips(), hit = closest(), Q = q4(), R = q4();
const act = (s: MatchState, i: number): string => { const x = s.fighters[i].action; return x.kind === ActionKind.Strike ? StrikeId[x.strike] : x.kind ? ActionKind[x.kind] : 'None'; };
const where = (s: MatchState): string => (s.grapple.pos ? 'held' : s.fighters.some((f) => f.mode !== Mode.Standing && f.mode !== Mode.Walkout) ? 'down' : 'standing');
const JOINTS = ['hips', 'spine2', 'chest', 'upper', 'neck', 'head', 'clavL', 'clavR', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
/** Neighbours share skin; these are joined or lie against each other all the time. */
const NEAR = new Set(['pelvis belly', 'pelvis chest', 'belly chest', 'chest shoulders', 'belly shoulders', 'shoulders neck', 'chest neck', 'neck head', 'shoulders head', 'uarm farm', 'farm hand', 'uarm hand', 'thigh shin', 'shin foot', 'thigh foot', 'uarm shoulders', 'uarm chest', 'uarm neck', 'uarm belly', 'thigh pelvis', 'thigh belly', 'thigh thigh', 'uarm head']);
const bare = (n: string): string => n.replace(/[LR]$/, ''), near = (p: string, q: string): boolean => (NEAR.has(`${bare(p)} ${bare(q)}`) || NEAR.has(`${bare(q)} ${bare(p)}`)) && (bare(p) === bare(q) || !/[LR]$/.test(p) || !/[LR]$/.test(q) || p.slice(-1) === q.slice(-1));
/** Turns out of line a person sees as a flick, degrees; and how far a joint is out of line in space, cm, by the same measure. */ const FLICK = 20, HOP = 7, PLACES = ['farmL', 'farmR', 'handL', 'handR', 'shinL', 'shinR', 'footL', 'footR', 'head', 'hips'];
interface Hit { v: number; at: string } interface Tally { n: number; worst: Hit }
const note = (m: Map<string, Tally>, k: string, v: number, at: string): void => { const e = m.get(k) ?? { n: 0, worst: { v: 0, at: '' } }; e.n++; if (v > e.worst.v) e.worst = { v, at }; m.set(k, e); };
const zone = new Map<string, { men: number; out: number; jump: number; flick: number; hop: number; two: number[]; own: number[]; low: number[]; air: number[] }>(), joint = new Map<string, Tally>(), jump = new Map<string, Tally>(), when = new Map<string, Tally>(), two = new Map<string, Tally>(), own = new Map<string, Tally>(), flick = new Map<string, Tally>(), hop = new Map<string, Tally>(), held = new Map<string, Tally>(), under = new Map<string, Tally>(), airy = new Map<string, Tally>();
for (const F of PAIRS) {
  const seed = SEED * 10 + F[0], s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), men = BY === 'cpu' ? [0, 1].map((i) => { const c = createCpu(i as 0 | 1, 2, seed + i); return () => c.think(s); }) : [masher(seed + 1), masher(seed + 77)], an = new MatchAnim([rigOf(F[0]), rigOf(F[1])], F, clips), books = [0, 1].map((i) => new Anatomy(an.f[i].rig)), v = new Float64Array(CHANNELS), lo = new Float64Array(CHANNELS), hi = new Float64Array(CHANNELS);
  const old = [0, 1].map(() => ({ q: JOINTS.map(() => q4()), w: JOINTS.map(() => v3()), w1: JOINTS.map(() => v3()), p: PLACES.map(() => [v3(), v3(), v3(), v3()]), n: 0, from: 'None', act: 'None', at: '', since: 99 }));
  for (let t = 0; t < T && s.phase !== MatchPhase.Over; t++) {
    const p = cloneState(s); stepMatch(s, [men[0](), men[1]()]); an.update(p, s, 1, 1 / 60); const w = where(s); if (ONLY && w !== ONLY) { for (const o of old) o.n = 0; continue; } const z = zone.get(w) ?? { men: 0, out: 0, jump: 0, flick: 0, hop: 0, two: [], own: [], low: [], air: [] }; zone.set(w, z);
    for (let i = 0; i < 2; i++) {
      const f = an.f[i], S = f.solver, P = S.pose, id = P.rig.id, o = old[i], A = s.fighters[i].action, sd = A.kind === ActionKind.Strike ? STRIKES[A.strike] : null, now = act(s, i); if (now !== o.act || A.t < p.fighters[i].action.t) { o.from = o.act; o.act = now; o.since = 0; } else o.since++;
      const tag = `${F.map(callOf).join('v')} t${s.tick} man${i} ${Mode[s.fighters[i].mode]} ${o.since < 30 ? o.from + '>' : ''}${now}@${A.t}/${A.startup}${s.fighters[i].react.t < 30 ? ` hit@${s.fighters[i].react.t}` : ''}${s.grapple.pos ? ` ${Pos[s.grapple.pos]}${s.grapple.move ? ` move${s.grapple.move}` : ''}${s.grapple.sub.id ? ` sub${s.grapple.sub.id}` : ''}` : ''}`; z.men++;
      read(S, books[i], v); bounds(v, f.grounded ? 1 : 0, lo, hi); let bad = false; for (let c = 0; c < CHANNELS; c++) { const x = Math.max(v[c] - hi[c], lo[c] - v[c]); if (x > 0.5) { bad = true; note(joint, `${w} ${bare(nameOf(c)).trim()}`, x, tag); } } if (bad) z.out++;
      for (let j = 0; j < JOINTS.length; j++) {
        const b = id[JOINTS[j]], pa = P.rig.parent[b]; if (pa < 0) Q.set(P.W[b]); else qrel(Q, P.W[pa], P.W[b]); const u = v3(); if (o.n) { qconj(R, o.q[j]); qmul(R, R, Q); if (R[3] < 0) for (let k = 0; k < 4; k++) R[k] *= -1; qlog(u, R); } o.q[j].set(Q);
        if (o.n > 2) { const d1 = v3(), d0 = v3(); vsub(d1, u, o.w[j]); vsub(d0, o.w[j], o.w1[j]); const back = -(d1[0] * d0[0] + d1[1] * d0[1] + d1[2] * d0[2]), sp = back > 0 ? Math.sqrt(back) * D : 0; if (sp > 4) { z.jump++; if (sp > FLICK) { z.flick++; note(flick, `${w} ${bare(JOINTS[j])} ${o.since < 30 ? o.from + ' > ' : ''}${now}`, sp, `${JOINTS[j]} ${o.at}`); } note(jump, `${w} ${bare(JOINTS[j])}`, sp, o.at); note(when, `${w} ${bare(JOINTS[j])} ${A.kind !== ActionKind.Strike ? (s.fighters[i].react.t < 15 ? 'just hit' : 'free') : Math.abs(A.t - A.startup - 1) < 3 ? 'landing' : A.t < A.startup ? 'going' : 'after'}`, sp, tag); note(jump, `= ${o.since < 30 ? o.from + ' > ' : ''}${now}`, sp, `${JOINTS[j]} ${o.at}`); } } o.w1[j].set(o.w[j]); o.w[j].set(u);
      }
      PLACES.forEach((n, j) => { const H = o.p[j], x = H.pop()!; x.set(P.P[id[n]]); H.unshift(x); if (o.n < 4) return; let back = 0; for (let k = 0; k < 3; k++) back -= (H[0][k] - 2 * H[1][k] + H[2][k]) * (H[1][k] - 2 * H[2][k] + H[3][k]); const sp = back > 0 ? Math.sqrt(back) * 100 : 0; if (sp > HOP) { z.hop++; note(hop, `${w} ${bare(n)} ${o.since < 30 ? o.from + ' > ' : ''}${now}`, sp, `${n} ${o.at}`); } });
      o.n++; o.at = tag;
      // what is inside what
      const hold = s.grapple.pos ? `${Pos[s.grapple.pos]}${s.grapple.move ? ' ' + Move[s.grapple.move] : ''}${s.grapple.sub.id ? ' sub' + s.grapple.sub.id : ''}` : w; let deep = ''; const C = S.caps.all, E = an.f[1 - i].solver.caps.all, lead = s.fighters[i].stance === 0 ? 'L' : 'R', other = lead === 'L' ? 'R' : 'L', far = sd && Math.abs(A.t - A.startup) < 8 ? (sd.limb === Limb.LeadHand || sd.limb === Limb.LeadLeg ? lead : other) : '', leg = !!sd && sd.limb >= Limb.LeadLeg, strikes = (n: string): boolean => !!far && n.endsWith(far) && (leg ? /thigh|shin|foot/ : /farm|hand|uarm/).test(n); let m = 0;
      for (const c of C) for (const e of E) { if (i && !/x/.test('x')) continue; segSeg(hit, c.a, c.b, e.a, e.b); const d = c.r + e.r - hit.d - (strikes(c.name) ? 0.03 : 0); if (d > m) { m = d; deep = `${c.name} in his ${e.name}`; } if (d > 0.025 && !(i && true)) note(two, `${w} ${[bare(c.name), bare(e.name)].sort().join(' ')}`, d * 100, tag + ` ${c.name} in ${e.name}`); } z.two.push(m); if (m > 0.05 && !i) note(held, `${hold}: ${deep.replace(/[LR]\b/g, '')}`, m * 100, tag); m = 0; deep = '';
      for (let x = 0; x < C.length; x++) for (let y = x + 1; y < C.length; y++) { const c = C[x], e = C[y]; if (near(c.name, e.name)) continue; segSeg(hit, c.a, c.b, e.a, e.b); const d = c.r + e.r - hit.d; if (d > m) { m = d; deep = `${c.name} in own ${e.name}`; } if (d > 0.025) note(own, `${w} ${[bare(c.name), bare(e.name)].sort().join(' ')}`, d * 100, tag + ` ${c.name} in ${e.name}`); } z.own.push(m); { let y = 0, n = ''; for (const c of C) { const d = c.r - Math.min(c.a[1], c.b[1]); if (d > y) { y = d; n = c.name; } } z.low.push(y); let h = 9; for (const c of C) h = Math.min(h, Math.min(c.a[1], c.b[1]) - c.r); z.air.push(h); if (h > 0.06 && !(sd && sd.limb >= Limb.LeadLeg)) note(airy, `${hold}`, h * 100, tag); if (y > 0.04) note(under, `${hold}: ${bare(n)}`, y * 100, tag); } if (m > 0.05) note(held, `${hold}: ${deep.replace(/[LR]\b/g, '')}`, m * 100, tag);
    }
  }
}
const share = (v: number[], x: number): string => ((100 * v.filter((q) => q > x).length) / Math.max(1, v.length)).toFixed(2) + '%', top = (v: number[]): string => (100 * v.reduce((p, q) => Math.max(p, q), 0)).toFixed(1);
console.log(`${BY} ${PAIRS.map((p) => p.map(callOf).join('v')).join(' ')} seed ${SEED}`);
for (const [k, z] of zone) console.log(`${k.padEnd(9)} men ${z.men}   joints outside ${((100 * z.out) / z.men).toFixed(2)}%   jumps ${((1000 * z.jump) / z.men).toFixed(1)} per 1000 (over ${FLICK} deg: ${((1000 * z.flick) / z.men).toFixed(1)}, places over ${HOP} cm: ${((1000 * z.hop) / z.men).toFixed(1)})   in the other: >2.5cm ${share(z.two, 0.025)} >5cm ${share(z.two, 0.05)} worst ${top(z.two)} cm   in himself: >2.5cm ${share(z.own, 0.025)} >5cm ${share(z.own, 0.05)} worst ${top(z.own)} cm   under the canvas: >4cm ${share(z.low, 0.04)} worst ${top(z.low)} cm   in the air: >6cm ${share(z.air, 0.06)} worst ${top(z.air)} cm`);
const table = (n: string, m: Map<string, Tally>, pick = (_: string): boolean => true): void => { console.log(`\n${n}`); for (const [k, e] of [...m].filter(([k]) => pick(k)).sort((x, y) => y[1].n - x[1].n).slice(0, W)) console.log(`  ${String(e.n).padStart(6)}  ${k.padEnd(34)} worst ${e.worst.v.toFixed(1).padStart(6)}  ${e.worst.at}`); };
table('joints outside (degrees)', joint); table('jumps by joint (degrees)', jump, (k) => k[0] !== '='); table('jumps by moment', when); table('jumps by change of action', jump, (k) => k[0] === '='); table('flicks (degrees)', flick); table('places that hop (cm)', hop); table('inside the other man (cm)', two); table('inside himself (cm)', own); table('more than 4 cm under the canvas (cm), by hold', under); table('nothing of him on the canvas (lowest point, cm), by hold', airy); table('more than 5 cm, by hold (deepest pair)', held);
