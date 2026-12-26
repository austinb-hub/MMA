/** Introductions, gloves, celebrations: arms go up for a win and a name and no further than arms go, the gloves really meet, and nothing jumps. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchPhase, Mode } from '../../src/shared/ids';
import { BREAK, INTRO, DECISION } from '../../src/sim/match/timing';
import { Btn } from '../../src/shared/input';
import { AHEAD } from '../../src/shared/lag';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

const none = { b: 0, mx: 0, mz: 0 }, clips = nodeClips();
interface Seen { hand: number; elbow: number; gap: number; apart: number; turn: number; where: string }
function watch(F: [number, number], phase: 'intro' | 'won' | 'cards'): Seen {
  const s = createMatch({ seed: 5, weightClass: F[0] > 3 ? 1 : 0, fighters: F, rounds: 3, roundSeconds: 300, intro: phase === 'intro' }), an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), r: Seen = { hand: -9, elbow: -9, gap: 9, apart: 9, turn: 0, where: '' };
  if (phase === 'won') { s.fighters[1].mode = Mode.Unconscious; } else if (phase === 'cards') { s.phase = MatchPhase.Decision; s.phaseT = 0; s.winner = 0; for (const f of s.fighters) f.mode = Mode.Walkout; }
  const old: number[][] = []; for (let t = 0; t < (phase === 'intro' ? INTRO.marks : phase === 'won' ? 470 : DECISION.end - 5); t++) {
    const p = cloneState(s), press = phase === 'intro' && t >= INTRO.touch + 5 && t < INTRO.touch + 60 ? { b: Btn.LeadPunch, mx: 0, mz: 0 } : none; stepMatch(s, [press, press]); an.update(p, s, 1, 1 / 60); if (t < 60 && phase === 'won') continue;
    for (let i = 0; i < 2; i++) { const P = an.pose(i), id = P.rig.id, k = P.rig.k; if (s.fighters[i].mode === Mode.Unconscious) continue; for (const e of ['L', 'R']) { const sh = P.P[id['uarm' + e]][1], h = (P.P[id['hand' + e]][1] - sh) / k, b = (P.P[id['farm' + e]][1] - sh) / k; if (h > r.hand) { r.hand = h; r.where = `${ROSTER[F[i]].last} ${phase} tick ${t}`; } r.elbow = Math.max(r.elbow, b); const q = P.P[id['hand' + e]], o = old[i * 2 + (e === 'L' ? 0 : 1)]; if (o && t > 5) r.turn = Math.max(r.turn, Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2])); old[i * 2 + (e === 'L' ? 0 : 1)] = [q[0], q[1], q[2]]; } }
    if (phase === 'intro' && t > INTRO.touch + 5 && t < INTRO.touch + 40) for (const a of ['L', 'R']) for (const b of ['L', 'R']) { const x = an.pose(0), y = an.pose(1), k = x.rig.knuckle[a === 'L' ? 0 : 1], m = y.rig.knuckle[b === 'L' ? 0 : 1], u = new Float64Array(3), w = new Float64Array(3); x.point(u, x.rig.id['hand' + a], k); y.point(w, y.rig.id['hand' + b], m); r.gap = Math.min(r.gap, Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2])); }
  }
  return r;
}
/** From the walk-out of a scene until a second into the round: how far his hands are from where they are a second later, and the longest way any hand or foot goes in one tick. */
function intoTheFight(F: [number, number], intro: boolean, skip: boolean): { hands: number; jump: number; where: string; moving: number } {
  const s = createMatch({ seed: 5, weightClass: F[0] > 3 ? 1 : 0, fighters: F, rounds: 3, roundSeconds: 300, intro }), an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), r = { hands: 0, jump: 0, where: '', moving: 0 }, parts = ['handL', 'handR', 'footL', 'footR'], tap = { b: Btn.Guard, mx: 0, mz: 0 }; if (!intro) { s.phase = MatchPhase.Fighting; s.clock = 10; }
  const old: number[][] = [[], []], bell = [0, 0]; let after = 0, cut = 0; for (let t = 0; t < 2400 && after < 60; t++) {
    const p = cloneState(s), i = skip && s.phase !== MatchPhase.Fighting && s.phaseT > 200 && s.phaseT < 300 && t % 2 ? tap : none; stepMatch(s, [i, i]); an.update(p, s, 1, 1 / 60); if (s.phase === p.phase && s.phaseT > p.phaseT + 2) cut = 2 + AHEAD; if (s.phase === MatchPhase.Fighting && (intro || s.round > 1)) after++;
    const seen = after > 0 || (intro ? s.phaseT > INTRO.centre : s.phase === MatchPhase.RoundBreak && (s.phaseT > BREAK.up - 60 || s.phaseT < 88)); for (let m = 0; m < 2; m++) { const P = an.pose(m), now = parts.flatMap((n) => [...P.P[P.rig.id[n]]]), h = (now[1] + now[4]) / 2; if (after === 1) { bell[m] = h; r.moving = Math.abs(s.fighters[m].vz); } if (after === 59) r.hands = Math.max(r.hands, Math.abs(h - bell[m])); if (seen && !cut && old[m].length) for (let k = 0; k < 4; k++) { const d = Math.hypot(now[k * 3] - old[m][k * 3], now[k * 3 + 1] - old[m][k * 3 + 1], now[k * 3 + 2] - old[m][k * 3 + 2]); if (d > r.jump) { r.jump = d; r.where = `${ROSTER[F[m]].last} ${parts[k]} phase ${s.phase} tick ${s.phaseT}`; } } old[m] = now; } if (cut) cut--; }
  return r;
}
describe('the scenes run into the fight', () => {
  for (const F of [[0, 1], [2, 3], [4, 5], [6, 7]] as [number, number][]) for (const [name, intro, skip] of [['introduction', true, false], ['skipped introduction', true, true], ['break', false, false], ['skipped break', false, true]] as const) it(`${ROSTER[F[0]].last} and ${ROSTER[F[1]].last}, ${name}`, () => {
    const r = intoTheFight(F, intro, skip); expect(r.hands, 'his guard is up when the bell goes').toBeLessThan(0.1); expect(r.jump, `one tick, ${r.where}`).toBeLessThan(0.19); if (!intro) expect(r.moving, 'and he is on his way').toBeGreaterThan(0.15);
  }, 60000);
});
describe('around the fighting', () => {
  for (const F of [[0, 1], [2, 3], [4, 5], [6, 7]] as [number, number][]) it(`${ROSTER[F[0]].last} and ${ROSTER[F[1]].last}`, () => {
    for (const phase of ['intro', 'won', 'cards'] as const) for (const G of [F, [F[1], F[0]] as [number, number]]) { const r = watch(G, phase); expect(r.hand, `hand above the shoulder, ${r.where}`).toBeLessThan(0.62); expect(r.elbow, `elbow above the shoulder, ${phase}`).toBeLessThan(0.3); if (phase === 'cards') expect(r.hand, 'the winner has his hand raised').toBeGreaterThan(0.35); expect(r.turn, `hand in one tick, ${phase} (metres)`).toBeLessThan(0.17); if (phase === 'intro') expect(r.gap, 'knuckle to knuckle at the glove touch').toBeLessThan(0.09); }
  }, 90000);
});
