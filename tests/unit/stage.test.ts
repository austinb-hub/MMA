/** Introductions, gloves, celebrations: nobody lifts his arms, the gloves really meet, and nothing jumps. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchPhase, Mode } from '../../src/shared/ids';
import { INTRO, DECISION } from '../../src/sim/match/timing';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

const none = { b: 0, mx: 0, mz: 0 }, clips = nodeClips();
interface Seen { hand: number; elbow: number; gap: number; apart: number; turn: number; where: string }
function watch(F: [number, number], phase: 'intro' | 'won' | 'cards'): Seen {
  const s = createMatch({ seed: 5, weightClass: F[0] > 3 ? 1 : 0, fighters: F, rounds: 3, roundSeconds: 300, intro: phase === 'intro' }), an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), r: Seen = { hand: -9, elbow: -9, gap: 9, apart: 9, turn: 0, where: '' };
  if (phase === 'won') { s.fighters[1].mode = Mode.Unconscious; } else if (phase === 'cards') { s.phase = MatchPhase.Decision; s.phaseT = 0; s.winner = 0; for (const f of s.fighters) f.mode = Mode.Walkout; }
  const old: number[][] = []; for (let t = 0; t < (phase === 'intro' ? INTRO.marks : phase === 'won' ? 470 : DECISION.end - 5); t++) {
    const p = cloneState(s); stepMatch(s, [none, none]); an.update(p, s, 1, 1 / 60); if (t < 60 && phase === 'won') continue;
    for (let i = 0; i < 2; i++) { const P = an.pose(i), id = P.rig.id, k = P.rig.k; if (s.fighters[i].mode === Mode.Unconscious) continue; for (const e of ['L', 'R']) { const sh = P.P[id['uarm' + e]][1], h = (P.P[id['hand' + e]][1] - sh) / k, b = (P.P[id['farm' + e]][1] - sh) / k; if (h > r.hand) { r.hand = h; r.where = `${ROSTER[F[i]].last} ${phase} tick ${t}`; } r.elbow = Math.max(r.elbow, b); const q = P.P[id['hand' + e]], o = old[i * 2 + (e === 'L' ? 0 : 1)]; if (o && t > 5) r.turn = Math.max(r.turn, Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2])); old[i * 2 + (e === 'L' ? 0 : 1)] = [q[0], q[1], q[2]]; } }
    if (phase === 'intro' && t > INTRO.touch && t < INTRO.touch + 26) for (const a of ['L', 'R']) for (const b of ['L', 'R']) { const x = an.pose(0), y = an.pose(1), k = x.rig.knuckle[a === 'L' ? 0 : 1], m = y.rig.knuckle[b === 'L' ? 0 : 1], u = new Float64Array(3), w = new Float64Array(3); x.point(u, x.rig.id['hand' + a], k); y.point(w, y.rig.id['hand' + b], m); r.gap = Math.min(r.gap, Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2])); }
  }
  return r;
}
describe('around the fighting', () => {
  for (const F of [[0, 1], [2, 3], [4, 5], [6, 7]] as [number, number][]) it(`${ROSTER[F[0]].last} and ${ROSTER[F[1]].last}`, () => {
    for (const phase of ['intro', 'won', 'cards'] as const) for (const G of [F, [F[1], F[0]] as [number, number]]) { const r = watch(G, phase); expect(r.hand, `hand above the shoulder, ${r.where}`).toBeLessThan(0.16); expect(r.elbow, `elbow above the shoulder, ${phase}`).toBeLessThan(0.05); expect(r.turn, `hand in one tick, ${phase} (metres)`).toBeLessThan(0.17); if (phase === 'intro') expect(r.gap, 'knuckle to knuckle at the glove touch').toBeLessThan(0.09); }
  }, 90000);
});
