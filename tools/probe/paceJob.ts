/** How much the computer throws against one kind of person, for tools/probe/pace.ts and tests/unit/ai-pace.test.ts. */
import { ROSTER } from '../../src/data/roster';
import { Btn, type InputFrame } from '../../src/shared/input';
import { ActionKind, MatchPhase, Mode, StrikeId } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Learned, type Level } from '../../src/sim/ai';
import { fenceGap } from '../../src/sim/combat';
import { masher } from './masher';
import { HABITS, HANDS, person } from './players';
export interface PaceJob { cpu: number; man: number; who: string; level: number; seed: number; rounds: number; secs: number; /** fights with the same man before this one, remembered */ before: number }
export interface PaceRound { thrown: number; landed: number; /** takedowns, clinches begun and submissions tried */ grabs: number; /** seconds fought */ secs: number; /** and of those on their feet and apart */ apart: number; /** and within reach */ near: number; stamina: number; feints: number; combos: number }
export interface PaceReport { rounds: PaceRound[]; kinds: Record<string, number>; winner: number; finish: number }
/** People who do one thing and nothing else. None of them is trying to win. */
export const FOILS: Record<string, (seed: number) => (s: MatchState, me: number) => InputFrame> = {
  stands: () => () => ({ b: 0, mx: 0, mz: 0 }),
  backs: () => (s, me) => ({ b: 0, mx: -110, mz: fenceGap(s.fighters[me]) < 0.8 ? 127 : 0 }),
  circles: () => (s, me) => { const f = s.fighters[me], o = s.fighters[1 - me], d = Math.hypot(f.x - o.x, f.z - o.z); return { b: 0, mx: Math.max(-127, Math.min(127, Math.round((d - 1.7) * 300))), mz: 120 }; },
  shells: () => (s) => ({ b: Btn.Guard | (s.tick % 200 < 60 ? Btn.Body : 0), mx: 0, mz: 0 }),
  counters: (seed) => { let wait = 0, was = 0; void seed; return (s, me) => { const f = s.fighters[me], o = s.fighters[1 - me], d = Math.hypot(f.x - o.x, f.z - o.z), hit = o.action.kind === ActionKind.Strike && o.action.t > 14 && was !== o.action.strike * 100000 + s.tick - o.action.t; if (hit && wait <= 0 && d < 1.5) { was = o.action.strike * 100000 + s.tick - o.action.t; wait = 40; } if (wait > 0) wait--; return { b: wait === 24 ? Btn.RearPunch : wait === 12 ? Btn.LeadPunch | Btn.Mod : wait === 0 ? Btn.Guard : 0, mx: Math.max(-127, Math.min(127, Math.round((d - 1.6) * 250))), mz: 0 }; }; },
  masher: (seed) => { const m = masher(seed + 1); return () => m(); },
  normal: (seed) => person(HABITS.normal, HANDS.normal, seed), mixer: (seed) => person(HABITS.mixer, HANDS.expert, seed),
};
export function run(j: PaceJob): PaceReport {
  let learned: Learned | null = null, out: PaceReport | null = null;
  for (let k = j.before; k >= 0; k--) {
    const seed = j.seed + k * 7919, w = ROSTER[j.cpu].weightClass, s = createMatch({ seed, weightClass: w, fighters: [j.man, j.cpu], rounds: j.rounds, roundSeconds: j.secs }), c = createCpu(1, j.level as Level, seed * 5 + 2, learned), foe = j.who === 'computer' ? createCpu(0, j.level as Level, seed * 3 + 1) : null, man = foe ? (q: MatchState): InputFrame => foe.think(q) : FOILS[j.who](seed);
    const rounds: PaceRound[] = [], kinds: Record<string, number> = {}, st = s.fighters[1].stats; let r: PaceRound | null = null, t0 = 0, l0 = 0, g0 = 0, kind = 0, st0 = 0;
    while (s.phase !== MatchPhase.Over) {
      const f = s.fighters[0], i = f.mode === Mode.KnockedDown ? { b: Btn.Guard | Btn.Disengage, mx: -127, mz: 0 } : s.phase !== MatchPhase.Fighting ? { b: s.phaseT % 30 === 5 && s.phaseT > 95 ? Btn.LeadPunch : 0, mx: 0, mz: 0 } : man(s, 0);
      stepMatch(s, [i, c.think(s)], (e) => { if (e.type === 'grapple' && e.who === 1 && e.outcome === 'start' && s.grapple.entry) g0++; if (e.type === 'sub' && e.who === 1 && e.outcome === 'attempt') g0++; if (e.type === 'strike' && e.who === 1) { kinds[StrikeId[e.strike]] = (kinds[StrikeId[e.strike]] ?? 0) + 1; if (r && s.fighters[1].action.combo > 0) r.combos++; } });
      if (s.phase !== MatchPhase.Fighting) { r = null; continue; }
      if (!r) { r = { thrown: 0, landed: 0, grabs: 0, secs: 0, apart: 0, near: 0, stamina: 0, feints: 0, combos: 0 }; rounds.push(r); t0 = st.thrown; l0 = st.landed; g0 = 0; st0 = 0; }
      const a = s.fighters[1], d = Math.hypot(f.x - a.x, f.z - a.z); r.thrown = st.thrown - t0; r.landed = st.landed - l0; r.grabs = g0; r.secs += 1 / 60; if (!s.grapple.pos) { r.apart += 1 / 60; if (d < 1.5) r.near += 1 / 60; } st0 += a.stamina; r.stamina = st0 / (r.secs * 60); if (a.action.kind === ActionKind.Burst && kind !== ActionKind.Burst) r.feints++; kind = a.action.kind;
    }
    learned = JSON.parse(JSON.stringify(c.remember())) as Learned; out = { rounds, kinds, winner: s.winner, finish: s.finish };
  }
  return out!;
}
