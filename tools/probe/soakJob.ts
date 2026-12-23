/** One fight between any two players and bodies for tools/probe/soak.ts, with everything that must always be true checked on every tick. */
import { ROSTER } from '../../src/data/roster';
import { DRAFT, putFighter } from '../../src/data/registry';
import { decodeCustom } from '../../src/shared/custom';
import { buildDef } from '../../src/shared/customBuild';
import { Btn, type InputFrame } from '../../src/shared/input';
import { Finish, MatchPhase, Mode, Pos } from '../../src/shared/ids';
import { MAX_ROUNDS, type MatchState } from '../../src/shared/state';
import { cloneState, describeSlots, flatten, hashState } from '../../src/shared/stateCodec';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { decide, totals } from '../../src/sim/match';
import { fenceDistance } from '../../src/sim/cage';
import { fuzzer } from '../../tests/integration/net/bots';
import { masher } from './masher';
export interface SoakJob { f: (number | string)[]; seed: number; rounds: number; secs: number; intro: boolean; hands: number[] }
export interface SoakReport { finish: string; wrong: string[]; ticks: number; us: number; minutes: number; heldLong: number }
/** Hands: 0 to 3 the computer, 4 a fuzzer, 5 a masher, 6 nobody, 7 the computer whose corner throws in the towel, 8 one who only walks away. */
export function run(j: SoakJob): SoakReport {
  const at = j.f.map((x, i) => { if (typeof x === 'number') return x; const s = decodeCustom(x); if (typeof s === 'string') throw new Error(s); putFighter(DRAFT + 1 + i, buildDef(s)); return DRAFT + 1 + i; }) as [number, number];
  const s = createMatch({ seed: j.seed, weightClass: ROSTER[at[0]].weightClass, fighters: at, rounds: j.rounds, roundSeconds: j.secs, intro: j.intro }), wrong: string[] = [], bad = (t: string): void => { if (wrong.length < 4) wrong.push(`${t} (tick ${s.tick}, ${MatchPhase[s.phase]}, round ${s.round}, seed ${j.seed}, ${ROSTER[at[0]].last} and ${ROSTER[at[1]].last}, hands ${j.hands})`); };
  const hand = (k: number, i: number): ((s: MatchState) => InputFrame) => { if (k < 4 || k === 7) { const c = createCpu(i as 0, (k === 7 ? 2 : k) as 0, j.seed + i); return (q) => (k === 7 && q.phase === MatchPhase.RoundBreak && q.round >= 2 ? { b: Btn.Disengage, mx: 0, mz: 0 } : c.think(q)); } if (k === 4) return fuzzer(j.seed + i); if (k === 5) return masher(j.seed + i + 1); return () => ({ b: 0, mx: k === 8 ? -127 : 0, mz: 0 }); }, h = [hand(j.hands[0], 0), hand(j.hands[1], 1)];
  const limit = (j.rounds * (j.secs + 70) + 60) * 60; let fight = 0, us = 0, save = cloneState(s), log: [InputFrame, InputFrame][] = [], ends = 0, held = 0, heldLong = 0, phase = s.phase, clock = s.clock;
  while (s.phase !== MatchPhase.Over) {
    const i: [InputFrame, InputFrame] = [h[0](s), h[1](s)], t0 = performance.now(); stepMatch(s, i, (e) => { if (e.type === 'finish') ends++; }); us += performance.now() - t0; log.push(i);
    if (s.phase === MatchPhase.Fighting) { fight++; if (phase === MatchPhase.Fighting && s.clock !== clock - 1) bad(`the clock went from ${clock} to ${s.clock}`); } phase = s.phase; clock = s.clock;
    if (s.tick > limit) { bad('it does not end'); break; }
    for (let k = 0; k < 2; k++) {
      const f = s.fighters[k]; if (!(f.stamina >= 0 && f.stamina <= f.staminaMax + 1e-9 && f.staminaMax <= 1)) bad(`breath ${f.stamina} of ${f.staminaMax}`);
      if (fenceDistance(f.x, f.z).dist < (s.grapple.pos ? -0.05 : 0.2) && (s.phase === MatchPhase.Fighting)) bad(`fighter ${k} in the fence, ${fenceDistance(f.x, f.z).dist.toFixed(2)}`);
      if (f.mode !== Mode.Unconscious && f.mode !== Mode.Tapped && (f.mode === Mode.Grappling) !== (s.grapple.pos !== Pos.None) && s.phase === MatchPhase.Fighting) bad(`mode ${Mode[f.mode]} in ${Pos[s.grapple.pos]}`);
      if (Math.hypot(f.kx, f.kz) > 2.01) bad('shot across the cage'); if (f.body.trauma < 0 || f.body.trauma > 1 || f.body.body > 1 || f.body.leftLeg > 1) bad('damage out of range');
    }
    const [a, b] = s.fighters, d = Math.hypot(a.x - b.x, a.z - b.z); if (s.phase === MatchPhase.Fighting && !s.grapple.pos && a.mode === Mode.Standing && b.mode === Mode.Standing && a.modeT > 30 && b.modeT > 30 && d < 0.74) bad(`${d.toFixed(2)} m apart on their feet`);
    held = s.grapple.pos && !s.grapple.sub.id ? held + 1 : 0; heldLong = Math.max(heldLong, held);
    if (s.tick % 401 === 0) { for (const q of log) stepMatch(save, q); if (hashState(save) !== hashState(s)) { const x = flatten(s), y = flatten(save); bad(`played again it is another fight: ${describeSlots(s)[x.findIndex((v, n) => v !== y[n])]}`); } save = cloneState(s); log = []; const n = flatten(s).findIndex((v) => !Number.isFinite(v)); if (n >= 0) bad(`${describeSlots(s)[n]} is not a number`); }
  }
  // --- was it called right?
  if (!s.finish) bad('no result'); if (ends !== 1 && s.finish < Finish.Disconnect) bad(`${ends} results announced`);
  const cards = totals(s), rounds = cards.map(([x, y]) => [x, y]), points = s.finish >= Finish.UnanimousDecision && s.finish <= Finish.Draw && !(s.fighters[0].mode === Mode.Unconscious && s.fighters[1].mode === Mode.Unconscious);
  if (points) { const w = decide(cards); if (w.winner !== s.winner || w.finish !== s.finish) bad(`cards ${JSON.stringify(cards)} say ${Finish[w.finish]} ${w.winner}, the game ${Finish[s.finish]} ${s.winner}`); for (let r = 0; r < MAX_ROUNDS; r++) for (let q = 0; q < 3; q++) { const x = s.scoreA[q * MAX_ROUNDS + r], y = s.scoreB[q * MAX_ROUNDS + r]; if (r < j.rounds ? Math.max(x, y) !== 10 || Math.min(x, y) < 7 : x + y > 0) bad(`round ${r + 1} scored ${x} to ${y}`); } } else if (s.winner < 0 && s.finish !== Finish.Draw) bad('nobody won and it is no draw');
  void rounds; return { finish: Finish[s.finish], wrong, ticks: s.tick, us: (1000 * us) / s.tick, minutes: fight / 3600, heldLong: heldLong / 60 };
}
