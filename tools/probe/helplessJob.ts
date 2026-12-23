/** One attack repeated on one man for tools/probe/helpless.ts. */
import { DRAFT, putFighter } from '../../src/data/registry';
import { ROSTER } from '../../src/data/roster';
import { decodeCustom } from '../../src/shared/custom';
import { buildDef } from '../../src/shared/customBuild';
import { Btn } from '../../src/shared/input';
import { ActionKind, MatchPhase, Mode, Phase, StrikeId } from '../../src/shared/ids';
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKES, isLegStrike, rangeScale } from '../../src/sim/combat';
import { pressFor } from '../../src/sim/ai/combos';
export interface HelplessJob { f: [number | string, number | string]; seed: number; beats: number[]; load: boolean; answer: number; fence: boolean; breath: boolean }
export interface HelplessReport { /** longest stretch of ticks on his feet in which nothing he presses does anything */ worst: number; /** worst five seconds: share of them */ share: number; downs: number; /** ticks from getting up to the next fall, shortest */ again: number; secs: number; over: boolean; moved: number }
const HELD: readonly number[] = [ActionKind.HitReact, ActionKind.Stunned, ActionKind.Stumble];
export function run(j: HelplessJob): HelplessReport {
  const at = j.f.map((x, i) => { if (typeof x === 'number') return x; const s = decodeCustom(x); if (typeof s === 'string') throw new Error(s); putFighter(DRAFT + 1 + i, buildDef(s)); return DRAFT + 1 + i; }) as [number, number];
  const s = createMatch({ seed: j.seed, weightClass: ROSTER[at[0]].weightClass, fighters: at, rounds: 1, roundSeconds: 60 }), [a, v] = s.fighters; if (j.fence) { a.z = 3.0; v.z = 4.1; } else { a.z = -0.6; v.z = 0.6; }
  let n = 0, cur = 0, worst = 0, up = 9999, again = 9999, best = 0; const line: number[] = []; let last = 0, moved = 0, falls = 0;
  while (s.phase === MatchPhase.Fighting) {
    if (j.breath) { a.stamina = Math.max(a.stamina, 0.7); a.staminaMax = 1; }
    const d = Math.hypot(v.x - a.x, v.z - a.z), id = j.beats[n % j.beats.length] as StrikeId, k = STRIKES[id], sc = d / rangeScale(ROSTER[a.def], isLegStrike(k)); let b = 0, mx = 0;
    if (a.action.kind === ActionKind.Strike && a.action.t === 1 && a.action.strike !== last) n++; last = a.action.kind === ActionKind.Strike && a.action.phase !== Phase.Recovery ? a.action.strike : 0;
    mx = sc > k.bestRange * 0.97 ? 127 : sc < k.minRange ? -100 : 30; if (sc < k.maxRange - 0.05 && s.tick % 3 === 0) b = pressFor(id, sc, j.load); if (v.mode !== Mode.Standing) { b = 0; mx = d < 1.3 ? -100 : 0; }
    // what he does about it: cover and back out, cover and get out sideways, dash out, swing back, sprint
    const w = j.answer, t = s.tick, i = w === 0 ? { b: Btn.Guard, mx: -127, mz: 0 } : w === 1 ? { b: Btn.Guard, mx: 0, mz: 127 } : w === 2 ? { b: t % 4 < 2 ? Btn.Burst : 0, mx: -60, mz: 127 } : w === 3 ? { b: t % 6 < 2 ? Btn.RearPunch : 0, mx: 0, mz: 0 } : { b: 0, mx: 0, mz: 127 }, in1 = v.mode === Mode.KnockedDown ? { b: Btn.Guard | Btn.Disengage, mx: -127, mz: 0 } : i, x = v.x, z = v.z;
    stepMatch(s, [{ b, mx, mz: 0 }, in1]); if (s.grapple.pos) break;
    if (v.mode === Mode.Standing) { const h = HELD.includes(v.action.kind) ? 1 : 0; cur = h ? cur + 1 : 0; worst = Math.max(worst, cur); line.push(h); moved += Math.hypot(v.x - x, v.z - z); if (line.length >= 300) { let q = 0; for (let y = line.length - 300; y < line.length; y++) q += line[y]; best = Math.max(best, q / 300); } if (up < 9999) up++; }
    else { if (cur) cur = 0; if (v.body.knockdowns > falls) { falls = v.body.knockdowns; if (up < 9999) again = Math.min(again, up); } up = 0; }
  }
  return { worst, share: best, downs: v.body.knockdowns, again, secs: s.tick / 60, over: s.finish !== 0 && s.finish < 7, moved };
}
