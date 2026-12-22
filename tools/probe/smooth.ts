/**
 * How smooth is what reaches the screen? CPU fights drawn at a given screen rate, between ticks, as the page does it.
 * Per joint: turning speed, its change per frame (acceleration) and the change of that (jerk), in the joint's own frame, plus the
 * travel of hips, head, hands and feet. A discontinuity is a frame whose turning speed differs from BOTH neighbours: people
 * accelerate over several frames, only a machine does it in one and takes it back in the next.
 *   npx tsx tools/probe/smooth.ts [--hz 60,90,120,144] [--pairs 0-1,4-5] [--ticks 6000] [--worst 12] [--standing 1] [--seed 3]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, MatchPhase, Mode, Move, Pos, StrikeId } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { len, q4, qconj, qlog, qmul, qrel, v3, vsub } from '../../src/render/core/q';

const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const HZ = opt('hz', '60').split(',').map(Number), PAIRS = opt('pairs', '0-1,2-3,4-5,6-7').split(',').map((p) => p.split('-').map(Number) as [number, number]), T = +opt('ticks', '6000'), W = +opt('worst', '10'), ST = opt('standing', '0') === '1', SEED = +opt('seed', '3');
const JOINTS = ['hips', 'spine2', 'chest', 'upper', 'neck', 'head', 'clavL', 'clavR', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'], POINTS = ['hips', 'head', 'handL', 'handR', 'footL', 'footR'];
const clips = nodeClips(), D = 180 / Math.PI, Q = q4(), R = q4();
interface Bad { v: number; where: string }
const pct = (v: number[], q: number): number => { const o = Float64Array.from(v).sort(); return o[Math.min(o.length - 1, Math.floor(q * o.length))] ?? 0; };
const label = (s: MatchState, i: number): string => { const f = s.fighters[i], g = s.grapple; return `${Mode[f.mode]} ${f.action.kind === ActionKind.Strike ? StrikeId[f.action.strike] : ActionKind[f.action.kind]}@${f.action.t}/${f.action.startup}${f.react.t < 40 ? ` react@${f.react.t}` : ''}${g.pos ? ` ${Pos[g.pos]}${g.move ? '>' + Move[g.move] : ''}` : ''}`; };
for (const hz of HZ) {
  const speed: number[] = [], acc: number[] = [], jerk: number[] = [], spike: number[] = [], bad: Bad[] = [], hop: number[] = [], per = new Map<string, { n: number; s: number; at: string }>(); let frames = 0;
  for (const F of PAIRS) {
    const s = createMatch({ seed: SEED + F[0], weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, SEED * 3 + F[0]), createCpu(1, 2, SEED * 5 + F[1])], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips);
    let prev = cloneState(s), clock = 0, tick = 0; const L = JOINTS.length;
    const old = [0, 1].map(() => ({ q: JOINTS.map(() => q4()), w: JOINTS.map(() => v3()), w1: JOINTS.map(() => v3()), p: POINTS.map(() => v3()), d: POINTS.map(() => v3()), n: 0, tag: '' }));
    while (tick < T && s.phase !== MatchPhase.Over) {
      clock += 60 / hz; while (tick < Math.ceil(clock - 1e-9)) { prev = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); tick++; }
      an.update(prev, s, 1 - (tick - clock), 1 / hz); frames++; if (ST && s.grapple.pos) { for (const o of old) o.n = 0; continue; }
      for (let i = 0; i < 2; i++) {
        const P = an.pose(i), id = P.rig.id, o = old[i], tag = `${F.join('v')} seed ${SEED + F[0]} fighter ${i} tick ${clock.toFixed(1)} ${label(s, i)}${an.f[i].inertia.active ? ` (seam: ${an.f[i].inertia.why})` : ''}`;
        for (let j = 0; j < L; j++) {
          const b = id[JOINTS[j]], pa = P.rig.parent[b]; if (pa < 0) Q.set(P.W[b]); else qrel(Q, P.W[pa], P.W[b]); const w = v3(); if (o.n) { qconj(R, o.q[j]); qmul(R, R, Q); if (R[3] < 0) for (let k = 0; k < 4; k++) R[k] *= -1; qlog(w, R); for (let k = 0; k < 3; k++) w[k] *= hz; } o.q[j].set(Q);
          if (o.n > 1) {
            const v = len(w) * D, d1 = v3(), d0 = v3(); vsub(d1, w, o.w[j]); vsub(d0, o.w[j], o.w1[j]); const A = len(d1) * D; speed.push(v); acc.push(A * hz);
            if (o.n > 2) { const J = v3(); vsub(J, d1, d0); jerk.push(len(J) * D * hz * hz); // one frame out of line: turned in, and straight back
              const back = -(d1[0] * d0[0] + d1[1] * d0[1] + d1[2] * d0[2]), sp = back > 0 ? (Math.sqrt(back) * D) / hz : 0; spike.push(sp); if (sp > 4) { bad.push({ v: sp, where: `${JOINTS[j]} ${o.tag}` }); const k = JOINTS[j].replace(/[LR]$/, ''), e = per.get(k) ?? { n: 0, s: 0, at: '' }; e.n++; if (sp > e.s) { e.s = sp; e.at = o.tag; } per.set(k, e); } }
          }
          o.w1[j].set(o.w[j]); o.w[j].set(w);
        }
        for (let j = 0; j < POINTS.length; j++) { const p = P.P[id[POINTS[j]]], d = v3(); vsub(d, p, o.p[j]); if (o.n > 1) { const e = v3(); vsub(e, d, o.d[j]); hop.push(len(e) * 100 * (hz / 60)); } o.d[j].set(d); o.p[j].set(p); }
        o.n++; o.tag = tag;
      }
    }
  }
  const row = (n: string, v: number[], k = 1): string => `${n.padEnd(34)} p50 ${(pct(v, 0.5) * k).toFixed(1).padStart(8)}  p99 ${(pct(v, 0.99) * k).toFixed(1).padStart(8)}  p99.9 ${(pct(v, 0.999) * k).toFixed(1).padStart(9)}  max ${(pct(v, 1) * k).toFixed(1).padStart(9)}`;
  console.log(`\n=== ${hz} Hz, ${frames} frames, ${PAIRS.map((p) => p.join('v')).join(' ')}${ST ? ', standing only' : ''}`);
  console.log(row('turning speed, degrees/s', speed)); console.log(row('acceleration, 1000 degrees/s2', acc, 1e-3)); console.log(row('jerk, 100000 degrees/s3', jerk, 1e-5)); console.log(row('spike in one frame, degrees', spike)); console.log(row('change of travel per 1/60 s, cm', hop));
  console.log(`spikes over 4 degrees: ${bad.length} (${((1000 * bad.length) / (frames * 2)).toFixed(1)} per 1000 body frames)   ${[...per].sort((x, y) => y[1].n - x[1].n).map(([k, e]) => `${k} ${e.n}`).join('  ')}`);
  bad.sort((x, y) => y.v - x.v); const seen = new Set<string>(); let n = 0; for (const b of bad) { const k = b.where.replace(/tick (\d+)\d\.\d/, '$1').split(' ').slice(0, 7).join(' '); if (seen.has(k)) continue; seen.add(k); console.log(`  ${b.v.toFixed(1).padStart(6)}  ${b.where}`); if (++n >= W) break; }
}
